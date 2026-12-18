import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/confetti.js', import.meta.url), 'utf8')

function fakeContext() {
  const calls = {}
  const count = (name) => (...args) => { calls[name] = (calls[name] || 0) + 1 }
  const gradient = { addColorStop() {} }
  return new Proxy({ calls, createRadialGradient: () => gradient, createLinearGradient: () => gradient }, {
    get(target, prop) { return prop in target ? target[prop] : count(prop) },
    set(target, prop, value) { target[prop] = value; return true }
  })
}

function load() {
  const root = { devicePixelRatio: 2 }
  vm.runInNewContext(source, { window: root, globalThis: root, Math, Object })
  return root.OrcaConfetti
}

function makeStage(seed = 1) {
  let state = seed
  const random = () => ((state = (state * 16807) % 2147483647) / 2147483647)
  const ctx = fakeContext()
  const canvas = { clientWidth: 360, clientHeight: 800, width: 0, height: 0, getContext: () => ctx }
  const frames = []
  const stage = load().createConfetti(canvas, { random, requestFrame: (cb) => frames.push(cb), cancelFrame: () => {} })
  return { stage, ctx, canvas, frames }
}

const STYLES = ['classic', 'streamers', 'stars', 'hearts', 'emoji', 'fireworks', 'sparkle']

test('canvas is sized for the device pixel ratio', () => {
  const { canvas } = makeStage()
  assert.equal(canvas.width, 720)
  assert.equal(canvas.height, 1600)
})

for (const style of STYLES) {
  test(`${style} flies, draws and finishes on its own`, () => {
    const { stage, ctx } = makeStage()
    const born = stage.fire({ style, size: 'medium', amount: 'lively' })
    assert.ok(born > 0)
    assert.equal(stage.running, true)
    let frames = 0
    while (stage.step(1 / 30) > 0 && frames < 30 * 12) frames++
    assert.ok(frames < 30 * 12, `${style} still had ${stage.active} pieces after 12s`)
    assert.ok(ctx.calls.save > 0)
  })
}

test('amount scales the number of pieces', () => {
  const counts = ['subtle', 'lively', 'party'].map((amount) => makeStage().stage.fire({ style: 'classic', size: 'big', amount }))
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2], counts.join(' < '))
  assert.equal(makeStage().stage.fire({ style: 'classic', size: 'big', amount: 'off' }), 0)
})

test('size scales the burst', () => {
  const counts = ['small', 'medium', 'big'].map((size) => makeStage().stage.fire({ style: 'classic', size, amount: 'lively' }))
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2], counts.join(' < '))
})

test('fireworks rockets burst into sparks', () => {
  const { stage } = makeStage()
  stage.fire({ style: 'fireworks', size: 'small', amount: 'lively' })
  let sawSparks = false
  for (let i = 0; i < 120 && !sawSparks; i++) {
    stage.step(1 / 60)
    sawSparks = stage.particles.some((p) => p.kind === 'spark')
  }
  assert.ok(sawSparks)
})

for (const style of STYLES) {
  test(`reduced motion keeps ${style} in place`, () => {
    const { stage } = makeStage()
    stage.fire({ style, size: 'big', amount: 'party', reducedMotion: true })
    const before = stage.particles.map((p) => [p.x, p.y, p.rot])
    for (let i = 0; i < 20; i++) stage.step(1 / 60)
    const moved = stage.particles.filter((p, i) => before[i] && (p.x !== before[i][0] || p.y !== before[i][1] || p.rot !== before[i][2]))
    assert.equal(moved.length, 0)
    assert.ok(stage.particles.every((p) => p.kind === 'still' || p.kind === 'halo'))
    for (let i = 0; i < 200; i++) stage.step(1 / 60)
    assert.equal(stage.active, 0, 'the glow fades within a few seconds')
  })
}

test('the particle count is capped when celebrations pile up', () => {
  const { stage } = makeStage()
  for (let i = 0; i < 20; i++) stage.fire({ style: 'classic', size: 'big', amount: 'party' })
  assert.ok(stage.active <= 1400)
})

test('clear stops everything', () => {
  const { stage } = makeStage()
  stage.fire({ style: 'stars', size: 'big', amount: 'party' })
  stage.clear()
  assert.equal(stage.active, 0)
  assert.equal(stage.running, false)
})

test('every style has a picker icon', () => {
  const api = load()
  for (const style of STYLES) {
    const ctx = fakeContext()
    api.drawStyleIcon(ctx, style, 34)
    const drew = (ctx.calls.fill || 0) + (ctx.calls.fillRect || 0) + (ctx.calls.stroke || 0) + (ctx.calls.fillText || 0)
    assert.ok(drew > 0, style)
  }
})
