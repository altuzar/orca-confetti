import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildPanel } from '../scripts/build.mjs'

test('the committed panel matches a fresh build', () => {
  const committed = readFileSync(new URL('../panel/index.html', import.meta.url), 'utf8')
  assert.equal(committed, buildPanel(), 'run npm run build')
})

test('the panel is self-contained and closed to the network', () => {
  const html = buildPanel()
  assert.doesNotMatch(html, /\/\* (PANEL_STYLES|SHARED_MODEL|CONFETTI_ENGINE|PANEL_CONTROLLER) \*\//)
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|https?:\/\/(?!github\.com)/)
  assert.match(html, /connect-src 'none'/)
})

test('the panel has the reference sections', () => {
  const html = buildPanel()
  for (const heading of ['Amount', 'Style', 'When to celebrate']) assert.match(html, new RegExp(`<h2[^>]*>${heading}</h2>`))
  assert.match(html, /id="preview"/)
  assert.match(html, /Reduce Motion/)
})
