import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import activate, { createCelebrator } from '../worker/main.mjs'

const commit = JSON.parse(readFileSync(new URL('./fixtures/claude-commit.json', import.meta.url), 'utf8'))

function fakeOrca(saved = null) {
  const handlers = { commands: {}, events: {}, hooks: {}, panels: {}, storage: [] }
  const orca = {
    posts: [],
    calls: [],
    logs: [],
    store: { prefs: saved },
    log: (line) => orca.logs.push(line),
    host: { call: async (method, params) => { orca.calls.push([method, params]); return { ok: true } } },
    panels: { post: (event, payload) => orca.posts.push([event, payload]), handle: (name, fn) => (handlers.panels[name] = fn) },
    storage: {
      get: async (key) => orca.store[key] ?? null,
      onDidChange: (fn) => handlers.storage.push(fn)
    },
    commands: { register: (id, fn) => (handlers.commands[id] = fn) },
    events: { on: (name, fn) => (handlers.events[name] = fn) },
    hooks: { on: (name, fn) => (handlers.hooks[name] = fn) },
    handlers
  }
  return orca
}

test('activate wires the command, events, hook and panel request', async () => {
  const orca = fakeOrca()
  await activate(orca)
  assert.deepEqual(Object.keys(orca.handlers.commands), ['confetti.throw'])
  assert.deepEqual(Object.keys(orca.handlers.events).sort(), ['agent.status.changed', 'workspace.created'])
  assert.deepEqual(Object.keys(orca.handlers.hooks), ['agent.tool.after'])
  assert.equal(orca.calls[0][0], 'statusBar.update')
  assert.equal(orca.calls[0][1].visible, true)
})

test('the throw command always fires and reports when confetti is off', async () => {
  const orca = fakeOrca()
  await activate(orca)
  assert.equal(orca.handlers.commands['confetti.throw'](), '🎉')
  assert.equal(orca.posts.at(-1)[0], 'confetti.fire')
  assert.equal(orca.posts.at(-1)[1].trigger, 'manual')
  orca.store.prefs = { amount: 'off' }
  await orca.handlers.storage[0]({ key: 'prefs' })
  assert.match(orca.handlers.commands['confetti.throw'](), /off/)
})

test('a real commit from an agent celebrates with the commit settings', async () => {
  const orca = fakeOrca({ style: 'stars', triggers: { commit: { size: 'medium' } } })
  await activate(orca)
  orca.handlers.hooks['agent.tool.after'](commit)
  const [event, payload] = orca.posts.at(-1)
  assert.equal(event, 'confetti.fire')
  assert.equal(payload.trigger, 'commit')
  assert.equal(payload.style, 'stars')
  assert.equal(payload.size, 'medium')
  const flash = orca.calls.find(([m, p]) => m === 'statusBar.update' && p.tone === 'success')
  assert.match(flash[1].text, /A commit is made/)
})

test('disabled triggers stay quiet and the next enabled one in a chain wins', async () => {
  const orca = fakeOrca({ triggers: { 'pr-opened': { enabled: false } } })
  const celebrator = createCelebrator(orca)
  await celebrator.loadPrefs()
  const fired = celebrator.onToolAfter({
    tool: 'Bash',
    input: { command: 'git commit -m x && gh pr create --fill' },
    output: { stdout: '[main abc1234] x\nhttps://github.com/me/app/pull/9' }
  })
  assert.equal(fired.trigger, 'commit')
})

test('agent status and worktree events map to their triggers', async () => {
  let now = 0
  const orca = fakeOrca()
  const celebrator = createCelebrator(orca, { now: () => now, setTimer: () => 1, clearTimer: () => {} })
  await celebrator.loadPrefs()
  celebrator.onAgentStatus({ paneKey: 'p', state: 'working', receivedAt: 0, workspaceId: null })
  assert.equal(celebrator.onAgentStatus({ paneKey: 'p', state: 'done', receivedAt: 1, workspaceId: null }).trigger, 'agent-done')
  now = 10_000
  assert.equal(celebrator.onWorkspaceCreated({ kind: 'folder' }), null)
  assert.equal(celebrator.onWorkspaceCreated({ kind: 'worktree', workspaceId: 'w', path: '/x', branch: 'b' }).trigger, 'worktree-created')
})

test('host failures are logged instead of crashing the worker', async () => {
  const orca = fakeOrca()
  orca.host.call = async () => { throw Object.assign(new Error('nope'), { code: 'unavailable' }) }
  const celebrator = createCelebrator(orca, { setTimer: () => 1, clearTimer: () => {} })
  await celebrator.loadPrefs()
  celebrator.celebrate('manual', { force: true })
  await new Promise((resolve) => setImmediate(resolve))
  assert.ok(orca.logs.some((line) => /statusBar.update failed: unavailable/.test(line)))
})
