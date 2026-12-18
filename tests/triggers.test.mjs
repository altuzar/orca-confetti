import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classifyToolCall, createAgentTracker, createCooldown, commandOf, flattenText } from '../src/triggers.mjs'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/claude-commit.json', import.meta.url), 'utf8'))
const bash = (command, stdout = '', extra = {}) => ({ agent: 'claude', tool: 'Bash', input: { command }, output: { stdout, stderr: '', interrupted: false, ...extra } })

test('a real Claude Code commit payload captured from Orca is a commit', () => {
  assert.deepEqual(classifyToolCall(fixture), ['commit'])
})

test('commit is found from the git summary line when gitOperation is absent', () => {
  const event = structuredClone(fixture)
  delete event.output.gitOperation
  assert.deepEqual(classifyToolCall(event), ['commit'])
  assert.deepEqual(classifyToolCall(bash('git -C ../app commit -am "x"', '[feature/x 1a2b3c4d] x')), ['commit'])
})

test('failed, empty and dry-run commits are not celebrated', () => {
  assert.deepEqual(classifyToolCall(bash('git commit -m x', 'nothing to commit, working tree clean')), [])
  assert.deepEqual(classifyToolCall(bash('git commit --dry-run', '[main 1234567] x')), [])
  assert.deepEqual(classifyToolCall(bash('git commit -m x', '[main 1234567] x', { interrupted: true })), [])
  assert.deepEqual(classifyToolCall(bash('git commit -m x', '[main 1234567] x', { exit_code: 1 })), [])
  assert.deepEqual(classifyToolCall(bash('git log --oneline', '[main 1234567] x')), [])
})

test('push needs a ref update and no rejection', () => {
  const ok = 'To github.com:me/app.git\n   1a2b3c4..5d6e7f8  main -> main'
  const created = 'To github.com:me/app.git\n * [new branch]      feat -> feat'
  assert.deepEqual(classifyToolCall(bash('git push', '', { stderr: ok })), ['push'])
  assert.deepEqual(classifyToolCall(bash('git push -u origin feat', '', { stderr: created })), ['push'])
  assert.deepEqual(classifyToolCall(bash('git push', '', { stderr: 'Everything up-to-date' })), [])
  assert.deepEqual(classifyToolCall(bash('git push', '', { stderr: ' ! [rejected]        main -> main (fetch first)\nerror: failed to push' })), [])
})

test('pull requests opened and merged', () => {
  assert.deepEqual(classifyToolCall(bash('gh pr create --draft --fill', 'https://github.com/me/app/pull/42')), ['pr-opened'])
  assert.deepEqual(classifyToolCall(bash('gh pr create --fill', 'pull request create failed: GraphQL error')), [])
  assert.deepEqual(classifyToolCall(bash('gh pr merge 42 --squash', '✓ Squashed and merged pull request me/app#42 (Add thing)')), ['pr-merged'])
  assert.deepEqual(classifyToolCall(bash('gh pr merge 42 --auto', '✓ Pull request me/app#42 will be automatically merged via squash when all requirements are met')), [])
  assert.deepEqual(classifyToolCall(bash('gh pr merge 42', 'X Pull request me/app#42 was already merged')), [])
  assert.deepEqual(classifyToolCall({ tool: 'mcp__github__merge_pull_request', input: {}, output: [{ type: 'text', text: '{"merged":true}' }] }), ['pr-merged'])
  assert.deepEqual(classifyToolCall({ tool: 'mcp__github__create_pull_request', input: {}, output: { isError: true } }), [])
})

test('checks pass only when every check passed', () => {
  assert.deepEqual(classifyToolCall(bash('gh pr checks 42 --watch', 'All checks were successful\n0 failing, 3 successful')), ['checks-pass'])
  assert.deepEqual(classifyToolCall(bash('gh pr checks', 'build\tpass\t1m\nlint\tpass\t20s')), ['checks-pass'])
  assert.deepEqual(classifyToolCall(bash('gh pr checks', 'build\tpass\t1m\nlint\tfail\t20s')), [])
  assert.deepEqual(classifyToolCall(bash('gh pr checks', 'build\tpending\t0')), [])
  assert.deepEqual(classifyToolCall(bash('gh run watch 123', "✓ main CI · 123\nRun CI (123) completed with 'success'")), ['checks-pass'])
})

test('tests pass for common runners, and failures are ignored', () => {
  assert.deepEqual(classifyToolCall(bash('npm test', 'Tests:       12 passed, 12 total')), ['tests-pass'])
  assert.deepEqual(classifyToolCall(bash('pnpm vitest run', ' Test Files  3 passed (3)')), ['tests-pass'])
  assert.deepEqual(classifyToolCall(bash('npx vitest run', ' Tests  9 passed (9)')), ['tests-pass'])
  assert.deepEqual(classifyToolCall(bash('python -m pytest -q', '....\n4 passed in 0.12s')), ['tests-pass'])
  assert.deepEqual(classifyToolCall(bash('pytest', '1 failed, 3 passed in 0.2s')), [])
  assert.deepEqual(classifyToolCall(bash('node --test tests/', 'ℹ tests 8\nℹ pass 8\nℹ fail 0')), ['tests-pass'])
  assert.deepEqual(classifyToolCall(bash('node --test tests/', 'ℹ pass 7\nℹ fail 1')), [])
  assert.deepEqual(classifyToolCall(bash('go test ./...', 'ok  \texample.com/app\t0.31s')), ['tests-pass'])
  assert.deepEqual(classifyToolCall(bash('cargo test', 'test result: FAILED. 3 passed; 1 failed')), [])
  assert.deepEqual(classifyToolCall(bash('bun test', ' 12 pass\n 0 fail\n 30 expect() calls')), ['tests-pass'])
  assert.deepEqual(classifyToolCall(bash('bun test', ' 11 pass\n 1 fail')), [])
  assert.deepEqual(classifyToolCall(bash('bundle exec rspec', '42 examples, 0 failures')), ['tests-pass'])
})

test('worker_done reports from orchestration count unless they failed', () => {
  const done = 'orca orchestration send --from x --type worker_done --subject "ok" --body "b" --task-id t --outcome succeeded'
  assert.deepEqual(classifyToolCall(bash(done, '{"ok":true}')), ['worker-done'])
  assert.deepEqual(classifyToolCall(bash(done.replace('succeeded', 'failed'), '{"ok":true}')), [])
  assert.deepEqual(classifyToolCall(bash('orca orchestration send --type escalation --subject "Blocked"', '{}')), [])
})

test('a chained command reports every trigger, highest priority first', () => {
  const stdout = '[main abc1234] ship it\nhttps://github.com/me/app/pull/7'
  const stderr = 'To github.com:me/app.git\n   1a2b3c4..5d6e7f8  main -> main'
  assert.deepEqual(classifyToolCall(bash('git commit -m ship && git push && gh pr create --fill', stdout, { stderr })), ['pr-opened', 'push', 'commit'])
})

test('commandOf reads string, array and missing commands', () => {
  assert.equal(commandOf({ command: 'git status' }), 'git status')
  assert.equal(commandOf({ command: ['bash', '-lc', 'git push'] }), 'bash -lc git push')
  assert.equal(commandOf({ cmd: 'ls' }), 'ls')
  assert.equal(commandOf(null), '')
})

test('flattenText walks nested output and stays bounded', () => {
  assert.equal(flattenText({ a: 'x', b: [{ text: 'y' }, 3] }), 'x\ny\n3')
  assert.equal(flattenText('z'.repeat(50_000)).length, 40_000)
})

test('agent-done fires once per working to done transition', () => {
  const tracker = createAgentTracker()
  const at = (state, extra = {}) => tracker.observe({ paneKey: 'p1', state, receivedAt: 1, workspaceId: null, ...extra })
  assert.equal(at('done'), null, 'a pane first seen as done is not a fresh finish')
  assert.equal(at('working'), null)
  assert.equal(at('done'), 'agent-done')
  assert.equal(at('done'), null, 'repeated done does not fire again')
  at('working')
  assert.equal(at('done', { mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 0 } }), null)
  at('working')
  assert.equal(at('blocked'), null)
  assert.equal(at('done'), null, 'done after waiting on a person is not a finished task')
  at('working')
  assert.equal(at('done', { mainAgent: { state: 'done', outcome: 'success', stateStartedAt: 0 } }), 'agent-done')
})

test('agent tracker forgets the oldest panes past its limit', () => {
  const tracker = createAgentTracker({ maxPanes: 2 })
  tracker.observe({ paneKey: 'a', state: 'working' })
  tracker.observe({ paneKey: 'b', state: 'working' })
  tracker.observe({ paneKey: 'c', state: 'working' })
  assert.equal(tracker.observe({ paneKey: 'a', state: 'done' }), null)
  assert.equal(tracker.observe({ paneKey: 'c', state: 'done' }), 'agent-done')
})

test('cooldown drops lesser celebrations but lets bigger ones through', () => {
  let now = 0
  const cooldown = createCooldown({ windowMs: 2500, now: () => now })
  assert.equal(cooldown.allow('commit'), true)
  now = 500
  assert.equal(cooldown.allow('commit'), false)
  assert.equal(cooldown.allow('agent-done'), true)
  now = 900
  assert.equal(cooldown.allow('worker-done'), true)
  assert.equal(cooldown.allow('agent-done'), false)
  assert.equal(cooldown.allow('manual', { force: true }), true)
  now = 10_000
  assert.equal(cooldown.allow('commit'), true)
})

test('pathological commands classify quickly', () => {
  const started = Date.now()
  const flags = Array.from({ length: 40 }, (_, i) => `-c k${i}='a b' --flag${i}=x`).join(' ')
  classifyToolCall(bash(`git ${flags} statuss ${"'".repeat(200)}`, 'x'.repeat(30_000)))
  classifyToolCall(bash('git ' + '-c '.repeat(500) + 'commit', '[main abc1234] x'))
  assert.ok(Date.now() - started < 500, `took ${Date.now() - started}ms`)
})
