import test from 'node:test'
import assert from 'node:assert/strict'
import { STYLES, TRIGGERS, defaultPrefs, normalizePrefs, resolveCelebration } from '../src/shared.mjs'

test('the style picker offers the seven styles, each with a one-line description', () => {
  assert.deepEqual(STYLES.map((s) => s.label), ['Classic', 'Streamers', 'Stars', 'Hearts', 'Emoji', 'Fireworks', 'Sparkle'])
  for (const style of STYLES) assert.match(style.description, /^[^\n]{10,70}$/)
})

test('defaults are lively classic confetti with every trigger configured', () => {
  const prefs = defaultPrefs()
  assert.equal(prefs.amount, 'lively')
  assert.equal(prefs.style, 'classic')
  assert.deepEqual(Object.keys(prefs.triggers), TRIGGERS.map((t) => t.id))
  assert.equal(prefs.triggers['pr-merged'].size, 'big')
  assert.equal(prefs.triggers['tests-pass'].enabled, false)
})

test('normalizePrefs repairs junk and keeps valid choices', () => {
  assert.deepEqual(normalizePrefs('nope'), defaultPrefs())
  const prefs = normalizePrefs({
    amount: 'party',
    style: 'glitter',
    reduceMotion: 'on',
    statusBar: 'yes',
    triggers: { commit: { enabled: false, style: 'hearts', size: 'huge' }, bogus: { enabled: true } }
  })
  assert.equal(prefs.amount, 'party')
  assert.equal(prefs.style, 'classic')
  assert.equal(prefs.reduceMotion, 'on')
  assert.equal(prefs.statusBar, true)
  assert.deepEqual(prefs.triggers.commit, { enabled: false, style: 'hearts', size: 'small' })
  assert.equal(prefs.triggers.bogus, undefined)
})

test('resolveCelebration applies the usual style, overrides and the amount', () => {
  const prefs = normalizePrefs({ style: 'stars', triggers: { 'pr-merged': { style: 'fireworks' } } })
  assert.equal(resolveCelebration(prefs, 'commit').style, 'stars')
  assert.equal(resolveCelebration(prefs, 'pr-merged').style, 'fireworks')
  assert.equal(resolveCelebration(prefs, 'pr-merged').size, 'big')
  assert.equal(resolveCelebration(prefs, 'tests-pass'), null)
  assert.equal(resolveCelebration(prefs, 'tests-pass', { force: true }).size, 'small')
  assert.equal(resolveCelebration(prefs, 'manual', { style: 'hearts', size: 'big' }).style, 'hearts')
  assert.equal(resolveCelebration(prefs, 'nonsense'), null)
  assert.equal(resolveCelebration({ ...prefs, amount: 'off' }, 'manual', { force: true }), null)
})

test('Show on defaults to the panel and accepts the window or the screen', () => {
  assert.equal(normalizePrefs(null).stage, 'panel')
  assert.equal(normalizePrefs({ stage: 'window' }).stage, 'window')
  assert.equal(normalizePrefs({ stage: 'screen' }).stage, 'screen')
  assert.equal(normalizePrefs({ stage: 'desktop' }).stage, 'panel')
})
