export const PREFS_KEY = 'prefs'

export const AMOUNTS = [
  { id: 'off', label: 'Off', count: 0, scale: 0, life: 0 },
  { id: 'subtle', label: 'Subtle', count: 0.45, scale: 0.85, life: 0.75 },
  { id: 'lively', label: 'Lively', count: 1, scale: 1, life: 1 },
  { id: 'party', label: 'Party', count: 1.9, scale: 1.2, life: 1.35 }
]

export const STYLES = [
  { id: 'classic', label: 'Classic', description: 'Ribbons, squares and dots of paper' },
  { id: 'streamers', label: 'Streamers', description: 'Long curly ribbons that drift down slowly' },
  { id: 'stars', label: 'Stars', description: 'Twinkling stars in gold and teal' },
  { id: 'hearts', label: 'Hearts', description: 'Hearts that float up and sway like balloons' },
  { id: 'emoji', label: 'Emoji', description: 'A handful of party emoji tossed in the air' },
  { id: 'fireworks', label: 'Fireworks', description: 'Rockets that climb and burst into sparks' },
  { id: 'sparkle', label: 'Sparkle', description: 'Quiet glints that shimmer and fade' }
]

export const SIZES = [
  { id: 'small', label: 'Small' },
  { id: 'medium', label: 'Medium' },
  { id: 'big', label: 'Big' }
]

export const TRIGGERS = [
  { id: 'agent-done', label: 'An agent finishes a task', size: 'medium', enabled: true },
  { id: 'worker-done', label: 'A worker reports done', size: 'small', enabled: true },
  { id: 'pr-merged', label: 'A pull request is merged', size: 'big', enabled: true },
  { id: 'pr-opened', label: 'A pull request is opened', size: 'medium', enabled: true },
  { id: 'checks-pass', label: 'Checks pass', size: 'medium', enabled: true },
  { id: 'tests-pass', label: 'Tests pass', size: 'small', enabled: false },
  { id: 'commit', label: 'A commit is made', size: 'small', enabled: true },
  { id: 'push', label: 'A branch is pushed', size: 'small', enabled: false },
  { id: 'worktree-created', label: 'A worktree is created', size: 'small', enabled: true }
]

export const MANUAL_TRIGGER = { id: 'manual', label: 'Confetti!', size: 'medium' }

export const REDUCE_MOTION_MODES = [
  { id: 'system', label: 'Follow system' },
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' }
]

export const STAGES = [
  { id: 'panel', label: 'This panel' },
  { id: 'window', label: 'Orca window' },
  { id: 'screen', label: 'Whole screen' }
]

const has = (list, id) => list.some((item) => item.id === id)
const pick = (value, list, fallback) => (has(list, value) ? value : fallback)
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

export function defaultPrefs() {
  return {
    amount: 'lively',
    style: 'classic',
    reduceMotion: 'system',
    stage: 'panel',
    statusBar: true,
    triggers: Object.fromEntries(
      TRIGGERS.map((trigger) => [
        trigger.id,
        { enabled: trigger.enabled, style: 'usual', size: trigger.size }
      ])
    )
  }
}

export function normalizePrefs(raw) {
  const defaults = defaultPrefs()
  if (!isRecord(raw)) return defaults
  const triggers = isRecord(raw.triggers) ? raw.triggers : {}
  return {
    amount: pick(raw.amount, AMOUNTS, defaults.amount),
    style: pick(raw.style, STYLES, defaults.style),
    reduceMotion: pick(raw.reduceMotion, REDUCE_MOTION_MODES, defaults.reduceMotion),
    stage: pick(raw.stage, STAGES, defaults.stage),
    statusBar: typeof raw.statusBar === 'boolean' ? raw.statusBar : defaults.statusBar,
    triggers: Object.fromEntries(
      TRIGGERS.map((trigger) => {
        const base = defaults.triggers[trigger.id]
        const saved = isRecord(triggers[trigger.id]) ? triggers[trigger.id] : {}
        return [
          trigger.id,
          {
            enabled: typeof saved.enabled === 'boolean' ? saved.enabled : base.enabled,
            style: saved.style === 'usual' ? 'usual' : pick(saved.style, STYLES, base.style),
            size: pick(saved.size, SIZES, base.size)
          }
        ]
      })
    )
  }
}

export function triggerLabel(triggerId) {
  if (triggerId === MANUAL_TRIGGER.id) return MANUAL_TRIGGER.label
  return TRIGGERS.find((trigger) => trigger.id === triggerId)?.label ?? triggerId
}

export function resolveCelebration(prefs, triggerId, overrides = {}) {
  const normalized = normalizePrefs(prefs)
  if (normalized.amount === 'off') return null
  const isManual = triggerId === MANUAL_TRIGGER.id
  const trigger = isManual ? null : normalized.triggers[triggerId]
  if (!isManual && !trigger) return null
  if (trigger && !trigger.enabled && !overrides.force) return null
  const style = pick(
    overrides.style,
    STYLES,
    trigger && trigger.style !== 'usual' ? trigger.style : normalized.style
  )
  const size = pick(overrides.size, SIZES, trigger ? trigger.size : MANUAL_TRIGGER.size)
  return {
    trigger: triggerId,
    label: triggerLabel(triggerId),
    style,
    size,
    amount: normalized.amount,
    reduceMotion: pick(overrides.reduceMotion, REDUCE_MOTION_MODES, normalized.reduceMotion)
  }
}
