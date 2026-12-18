import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { createOverlayLauncher, overlaySupported, OSASCRIPT, OVERLAY_SCRIPT, OVERLAY_STAGE } from '../worker/overlay.mjs'
import { createCelebrator } from '../worker/main.mjs'
import { buildOverlayStage } from '../scripts/build.mjs'

function fakeChild() {
  const child = new EventEmitter()
  child.stdout = new EventEmitter()
  child.killed = false
  child.kill = () => {
    child.killed = true
    child.emit('close', null)
  }
  return child
}

function fakeSpawn() {
  const calls = []
  const spawnProcess = (command, args, options) => {
    const child = fakeChild()
    calls.push({ command, args, options, child })
    return child
  }
  return { calls, spawnProcess }
}

const celebration = { trigger: 'commit', label: 'A commit is made', style: 'stars', size: 'big', amount: 'party', reduceMotion: 'system' }

test('overlay support needs macOS and the shipped files', () => {
  assert.equal(overlaySupported({ platform: 'linux', exists: () => true }), false)
  assert.equal(overlaySupported({ platform: 'win32', exists: () => true }), false)
  assert.equal(overlaySupported({ platform: 'darwin', exists: (path) => path !== OSASCRIPT }), false)
  assert.equal(overlaySupported({ platform: 'darwin', exists: () => true }), true)
})

test('the launcher runs the JXA script without a shell and passes only the drawing fields', async () => {
  const { calls, spawnProcess } = fakeSpawn()
  const overlay = createOverlayLauncher({ supported: true, spawnProcess, ownerPid: 42 })
  const result = overlay.launch('window', celebration)
  const { command, args, options, child } = calls[0]
  assert.equal(command, '/usr/bin/osascript')
  assert.deepEqual(args.slice(0, 4), ['-l', 'JavaScript', OVERLAY_SCRIPT, OVERLAY_STAGE])
  assert.equal(options.shell, undefined)
  assert.deepEqual(JSON.parse(args[4]), {
    target: 'window',
    ownerPid: 42,
    ownerName: 'Orca',
    celebration: { style: 'stars', size: 'big', amount: 'party', reduceMotion: 'system' }
  })
  child.stdout.emit('data', '{"ok":true,"finished":true}\n')
  child.emit('close', 0)
  assert.deepEqual(await result, { ok: true, finished: true })
  assert.equal(overlay.running, 0)
})

test('the launcher reports a missing Orca window, failures and bad output', async () => {
  const { calls, spawnProcess } = fakeSpawn()
  const overlay = createOverlayLauncher({ supported: true, spawnProcess })
  const missing = overlay.launch('window', celebration)
  calls[0].child.stdout.emit('data', '{"ok":false,"reason":"no-window"}')
  calls[0].child.emit('close', 0)
  assert.deepEqual(await missing, { ok: false, reason: 'no-window' })

  const crashed = overlay.launch('screen', celebration)
  calls[1].child.emit('close', 1)
  assert.deepEqual(await crashed, { ok: false, reason: 'exit-1' })

  const garbled = overlay.launch('screen', celebration)
  calls[2].child.stdout.emit('data', 'not json')
  calls[2].child.emit('close', 0)
  assert.deepEqual(await garbled, { ok: false, reason: 'bad-output' })

  const unspawnable = overlay.launch('screen', celebration)
  calls[3].child.emit('error', Object.assign(new Error('nope'), { code: 'ENOENT' }))
  assert.deepEqual(await unspawnable, { ok: false, reason: 'ENOENT' })
})

test('the launcher caps concurrent overlays and kills a stuck one', async () => {
  const { calls, spawnProcess } = fakeSpawn()
  const timers = []
  const overlay = createOverlayLauncher({
    supported: true,
    spawnProcess,
    maxRunning: 1,
    setTimer: (fn) => (timers.push(fn), timers.length),
    clearTimer: () => {}
  })
  const first = overlay.launch('window', celebration)
  assert.deepEqual(await overlay.launch('window', celebration), { ok: true, reason: 'busy' })
  assert.equal(calls.length, 1)
  timers[0]()
  assert.equal(calls[0].child.killed, true)
  assert.deepEqual(await first, { ok: true, reason: 'timeout' })
})

test('an unsupported launcher never spawns', async () => {
  const { calls, spawnProcess } = fakeSpawn()
  const overlay = createOverlayLauncher({ supported: false, spawnProcess })
  assert.deepEqual(await overlay.launch('window', celebration), { ok: false, reason: 'unsupported' })
  assert.equal(calls.length, 0)
})

function fakeOrca(prefs) {
  const orca = {
    posts: [],
    logs: [],
    log: (line) => orca.logs.push(line),
    host: { call: async () => ({ ok: true }) },
    panels: { post: (event, payload) => orca.posts.push([event, payload]) },
    storage: { get: async () => prefs }
  }
  return orca
}

function fakeOverlay(supported, result) {
  const launches = []
  return {
    launches,
    supported,
    launch: async (stage, payload) => (launches.push([stage, payload]), result),
    stopAll() {}
  }
}

const noTimers = { setTimer: () => 0, clearTimer: () => {} }

test('with Show on set to the window, the worker throws an overlay and tells the panel not to play', async () => {
  const orca = fakeOrca({ stage: 'window' })
  const overlay = fakeOverlay(true, { ok: true })
  const celebrator = createCelebrator(orca, { overlay, ...noTimers })
  await celebrator.loadPrefs()
  const fired = celebrator.celebrate('manual', { force: true })
  assert.equal(fired.stage, 'window')
  assert.equal(overlay.launches[0][0], 'window')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(orca.posts.length, 1)
  assert.equal(orca.posts[0][1].stage, 'window')
})

test('when the overlay cannot open, the panel plays instead', async () => {
  const orca = fakeOrca({ stage: 'screen' })
  const overlay = fakeOverlay(true, { ok: false, reason: 'no-window' })
  const celebrator = createCelebrator(orca, { overlay, ...noTimers })
  await celebrator.loadPrefs()
  celebrator.celebrate('commit')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(orca.posts.length, 2)
  assert.deepEqual([orca.posts[1][1].stage, orca.posts[1][1].fallback], ['panel', true])
  assert.equal(orca.posts[0][1].id, orca.posts[1][1].id)
  assert.match(orca.logs.at(-1), /no-window/)
})

test('without overlay support the worker stays in the panel whatever the setting', async () => {
  const orca = fakeOrca({ stage: 'screen' })
  const overlay = fakeOverlay(false, { ok: true })
  const celebrator = createCelebrator(orca, { overlay, ...noTimers })
  await celebrator.loadPrefs()
  assert.equal(celebrator.celebrate('manual', { force: true }).stage, 'panel')
  assert.equal(overlay.launches.length, 0)
  assert.equal(orca.posts[0][1].stage, 'panel')
})

test('the committed overlay stage matches a fresh build and keeps the celebration slot', () => {
  const built = buildOverlayStage()
  assert.equal(readFileSync(new URL('../overlay/stage.html', import.meta.url), 'utf8'), built)
  assert.equal(built.split('/* CELEBRATION */null').length, 2)
  assert.match(built, /connect-src|default-src 'none'/)
  assert.doesNotMatch(built, /<script[^>]+src=/)
})

test('the stage boots the engine from the edges and reports when it is done', () => {
  const html = buildOverlayStage().replace('/* CELEBRATION */null', JSON.stringify(celebration))
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
  const fired = []
  const frames = []
  const intervals = []
  const doc = { title: 'Confetti', getElementById: () => ({}) }
  const window = {
    matchMedia: () => ({ matches: true }),
    requestAnimationFrame: (cb) => frames.push(cb),
    OrcaConfetti: null
  }
  const engine = { active: 3, resize() {}, fire: (request) => (fired.push(request), 3) }
  const context = { window, document: doc, setInterval: (fn) => (intervals.push(fn), 1), clearInterval: () => {} }
  vm.runInNewContext(scripts[0], context)
  window.OrcaConfetti = { createConfetti: () => engine }
  vm.runInNewContext(scripts[2], context)
  frames[0]()
  assert.deepEqual(JSON.parse(JSON.stringify(fired[0])), { style: 'stars', size: 'big', amount: 'party', reducedMotion: true, origin: 'edges' })
  assert.equal(doc.title, 'playing')
  engine.active = 0
  intervals[0]()
  assert.equal(doc.title, 'done')
})

test('the JXA script fills the slot safely and closes its window', () => {
  const script = readFileSync(new URL('../overlay/overlay.jxa.js', import.meta.url), 'utf8')
  assert.match(script, /replace\(\/<\/g, '\\\\u003c'\)/)
  assert.match(script, /ignoresMouseEvents = true/)
  assert.match(script, /NSApplicationActivationPolicyAccessory/)
  assert.match(script, /orderOut/)
})

test('a preview can pick where it plays, and junk falls back to the saved choice', async () => {
  const orca = fakeOrca({ stage: 'panel' })
  const overlay = fakeOverlay(true, { ok: true })
  const celebrator = createCelebrator(orca, { overlay, ...noTimers })
  await celebrator.loadPrefs()
  assert.equal(celebrator.celebrate('manual', { force: true, stage: 'screen' }).stage, 'screen')
  assert.equal(celebrator.celebrate('manual', { force: true, stage: 'moon' }).stage, 'panel')
  assert.deepEqual(overlay.launches.map(([stage]) => stage), ['screen'])
})
