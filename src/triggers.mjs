export const TRIGGER_PRIORITY = [
  'pr-merged',
  'checks-pass',
  'pr-opened',
  'worker-done',
  'agent-done',
  'push',
  'commit',
  'tests-pass',
  'worktree-created'
]

const MAX_TEXT = 40_000

export function flattenText(value, budget = { left: MAX_TEXT }, depth = 0) {
  if (value == null || budget.left <= 0 || depth > 8) return ''
  if (typeof value === 'string') {
    const slice = value.slice(0, budget.left)
    budget.left -= slice.length
    return slice
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) {
    return value.map((item) => flattenText(item, budget, depth + 1)).filter(Boolean).join('\n')
  }
  if (typeof value === 'object') {
    return Object.values(value)
      .map((item) => flattenText(item, budget, depth + 1))
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

export function commandOf(input) {
  if (typeof input === 'string') return input
  if (!input || typeof input !== 'object') return ''
  for (const key of ['command', 'cmd', 'script']) {
    const value = input[key]
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value.filter((part) => typeof part === 'string').join(' ')
  }
  return ''
}

const GIT_OP_FAILED = /reject|fail|error|up.to.date|nothing/i

function gitOperation(output) {
  const operation = output && typeof output === 'object' ? output.gitOperation : null
  return operation && typeof operation === 'object' ? operation : null
}

function reportsFailure(output) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return false
  if (output.interrupted === true || output.is_error === true || output.isError === true) return true
  for (const key of ['exit_code', 'exitCode', 'code', 'status']) {
    if (typeof output[key] === 'number' && output[key] !== 0) return true
  }
  return false
}

const WORD = String.raw`(?:'[^']*'|"[^"]*"|[^\s'"])+`
const GIT = String.raw`\bgit(?:\s+-[Cc]\s+${WORD}|\s+--?(?![Cc]\s)\w[\w-]*(?:=${WORD})?)*\s+`
const COMMIT_COMMAND = new RegExp(`${GIT}commit\\b`)
const PUSH_COMMAND = new RegExp(`${GIT}push\\b`)
const COMMIT_SUMMARY = /\[[^\]\n]+ [0-9a-f]{7,40}\]/
const PUSH_REF_UPDATE = /^\s*(?:[+*=!-]\s+)?(?:\[new [\w ]+\]|[0-9a-f]{7,40}\.\.\.?[0-9a-f]{7,40})\s+\S+\s+->\s+\S+/m
const PUSH_REJECTED = /\[rejected\]|\[remote rejected\]|error: failed to push/i

const PR_CREATE_COMMAND = /\b(?:gh\s+pr\s+create|glab\s+mr\s+create)\b/
const PR_URL = /https?:\/\/\S+\/(?:pull|merge_requests)\/\d+/
const PR_MERGE_COMMAND = /\bgh\s+pr\s+merge\b/
const PR_MERGED = /\b(?:merged|squashed and merged|rebased and merged)\s+(?:pull|merge) request\b/i
const PR_MERGE_DEFERRED = /will be (?:automatically )?merged|already merged|auto-?merge/i

const CHECKS_COMMAND = /\bgh\s+(?:pr\s+checks|run\s+watch)\b/
const CHECKS_PASSED = /All checks were successful|completed with ['"]?success|run\s+\S+\s+.*\bsucceeded\b/i
const CHECKS_FAILED = /\bfail(?:ed|ing|ure)?\b|\bpending\b|\bcancel+ed\b|Some checks were not successful/i
const CHECK_PASS_ROW = /\tpass\t|\bpass\b/

const TEST_COMMAND = new RegExp(
  [
    String.raw`\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b`,
    String.raw`\bnpx\s+(?:jest|vitest|mocha|playwright\s+test)\b`,
    String.raw`\b(?:jest|vitest|mocha)\b(?!\S)`,
    String.raw`\bnode\s+--test\b`,
    String.raw`\b(?:python3?\s+-m\s+)?pytest\b`,
    String.raw`\bgo\s+test\b`,
    String.raw`\bcargo\s+(?:test|nextest)\b`,
    String.raw`\b(?:bundle\s+exec\s+)?(?:rspec|rails\s+test)\b`,
    String.raw`\bmix\s+test\b`,
    String.raw`\b(?:mvn|\.\/mvnw)\b.*\btest\b`,
    String.raw`\b(?:gradle|\.\/gradlew)\b.*\btest\b`,
    String.raw`\bdotnet\s+test\b`,
    String.raw`\bmake\s+test\b`,
    String.raw`\bdeno\s+test\b`
  ].join('|')
)
const TESTS_FAILED = new RegExp(
  [
    String.raw`\b[1-9]\d*\s+(?:failed|failing|failures?|errors?)\b`,
    String.raw`^#\s*fail\s+[1-9]`,
    String.raw`^\s*[1-9]\d*\s+fail\b`,
    String.raw`^ℹ\s*fail\s+[1-9]`,
    String.raw`^\s*FAIL\b`,
    String.raw`^FAILED\b`,
    String.raw`\btest result: FAILED\b`,
    String.raw`\bBUILD FAILURE\b`,
    String.raw`\bERR!`,
    String.raw`\bTraceback \(most recent call last\)`,
    String.raw`\bcommand not found\b`,
    String.raw`\bno tests? (?:ran|found|to run)\b`
  ].join('|'),
  'mi'
)
const TESTS_PASSED = new RegExp(
  [
    String.raw`\b[1-9]\d*\s+(?:passed|passing)\b`,
    String.raw`^#\s*pass\s+[1-9]`,
    String.raw`^\s*[1-9]\d*\s+pass\b`,
    String.raw`^ℹ\s*pass\s+[1-9]`,
    String.raw`\bTests?:\s+[1-9]\d*\s+passed\b`,
    String.raw`^\s*PASS\b`,
    String.raw`^ok\s+\S+`,
    String.raw`\btest result: ok\b`,
    String.raw`\b[1-9]\d*\s+examples?,\s+0\s+failures\b`,
    String.raw`\bBUILD SUCCESS\b`,
    String.raw`^OK\b`
  ].join('|'),
  'mi'
)

const WORKER_DONE_COMMAND = /\borca(?:-ide)?\s+orchestration\s+send\b(?=.*--type[\s=]+['"]?worker_done\b)/s
const WORKER_DONE_FAILED_OUTCOME = /--outcome[\s=]+['"]?failed\b/

const MCP_MERGE_TOOL = /merge_pull_request|merge_merge_request/i
const MCP_CREATE_TOOL = /create_pull_request|create_merge_request/i
const MCP_ERROR = /"?(?:is_?error|isError)"?\s*[:=]\s*true|\berror\b.*\b(?:not found|failed|forbidden|unprocessable)\b/i

export function classifyToolCall(event) {
  if (!event || typeof event !== 'object') return []
  const output = event.output
  if (reportsFailure(output)) return []
  const tool = typeof event.tool === 'string' ? event.tool : ''
  const text = flattenText(output)
  const found = new Set()

  if (MCP_MERGE_TOOL.test(tool) && !MCP_ERROR.test(text)) found.add('pr-merged')
  if (MCP_CREATE_TOOL.test(tool) && !MCP_ERROR.test(text)) found.add('pr-opened')

  const operation = gitOperation(output)
  if (operation?.commit?.kind === 'committed') found.add('commit')
  if (operation?.push && typeof operation.push === 'object' && !GIT_OP_FAILED.test(JSON.stringify(operation.push))) {
    found.add('push')
  }

  const command = commandOf(event.input)
  if (command) {
    if (WORKER_DONE_COMMAND.test(command) && !WORKER_DONE_FAILED_OUTCOME.test(command)) {
      found.add('worker-done')
    }
    if (PR_MERGE_COMMAND.test(command) && PR_MERGED.test(text) && !PR_MERGE_DEFERRED.test(text)) {
      found.add('pr-merged')
    }
    if (PR_CREATE_COMMAND.test(command) && PR_URL.test(text)) found.add('pr-opened')
    if (CHECKS_COMMAND.test(command)) {
      const passed = CHECKS_PASSED.test(text) || (CHECK_PASS_ROW.test(text) && !CHECKS_FAILED.test(text))
      if (passed && !/Some checks were not successful/i.test(text)) found.add('checks-pass')
    }
    if (COMMIT_COMMAND.test(command) && !/--dry-run/.test(command) && COMMIT_SUMMARY.test(text)) {
      found.add('commit')
    }
    if (PUSH_COMMAND.test(command) && !/--dry-run|\s-n\b/.test(command)) {
      if (PUSH_REF_UPDATE.test(text) && !PUSH_REJECTED.test(text)) found.add('push')
    }
    if (TEST_COMMAND.test(command) && TESTS_PASSED.test(text) && !TESTS_FAILED.test(text)) {
      found.add('tests-pass')
    }
  }
  return TRIGGER_PRIORITY.filter((id) => found.has(id))
}

const FAILED_OUTCOMES = new Set(['failure', 'cancellation', 'superseded', 'interruption'])

export function createAgentTracker({ maxPanes = 500 } = {}) {
  const lastState = new Map()
  return {
    observe(payload) {
      if (!payload || typeof payload !== 'object' || typeof payload.paneKey !== 'string') return null
      const previous = lastState.get(payload.paneKey)
      lastState.delete(payload.paneKey)
      lastState.set(payload.paneKey, payload.state)
      if (lastState.size > maxPanes) lastState.delete(lastState.keys().next().value)
      if (payload.state !== 'done' || previous !== 'working') return null
      const outcome = payload.mainAgent?.outcome
      if (outcome && FAILED_OUTCOMES.has(outcome)) return null
      return 'agent-done'
    }
  }
}

export function createCooldown({ windowMs = 2500, now = () => Date.now() } = {}) {
  let last = { at: -Infinity, rank: Infinity }
  const rankOf = (id) => {
    const index = TRIGGER_PRIORITY.indexOf(id)
    return index === -1 ? TRIGGER_PRIORITY.length : index
  }
  return {
    allow(triggerId, { force = false } = {}) {
      const at = now()
      const rank = rankOf(triggerId)
      const inWindow = at - last.at < windowMs
      if (!force && inWindow && rank >= last.rank) return false
      last = { at, rank }
      return true
    }
  }
}
