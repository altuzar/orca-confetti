import { PREFS_KEY, MANUAL_TRIGGER, normalizePrefs, resolveCelebration } from '../src/shared.mjs'
import { classifyToolCall, createAgentTracker, createCooldown } from '../src/triggers.mjs'

const STATUS_ITEM = 'confetti'
const STATUS_IDLE = { text: '', icon: 'star', tone: 'neutral', tooltip: 'Throw confetti' }
const FLASH_MS = 4000

export function createCelebrator(orca, { now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let prefs = normalizePrefs(null)
  let flashTimer = null
  const cooldown = createCooldown({ now })
  const tracker = createAgentTracker()

  const safely = (promise, what) =>
    Promise.resolve(promise).catch((error) => orca.log(`${what} failed: ${error?.code ?? ''} ${error?.message ?? error}`))

  async function loadPrefs() {
    try {
      prefs = normalizePrefs(await orca.storage.get(PREFS_KEY))
    } catch (error) {
      orca.log(`reading prefs failed: ${error?.message ?? error}`)
    }
    return prefs
  }

  function statusIdle() {
    return safely(
      orca.host.call('statusBar.update', { id: STATUS_ITEM, ...STATUS_IDLE, visible: prefs.statusBar }),
      'statusBar.update'
    )
  }

  function flashStatus(label) {
    if (flashTimer) clearTimer(flashTimer)
    safely(
      orca.host.call('statusBar.update', {
        id: STATUS_ITEM,
        text: `🎉 ${label}`,
        icon: 'star',
        tone: 'success',
        tooltip: `Confetti: ${label}`,
        visible: true
      }),
      'statusBar.update'
    )
    flashTimer = setTimer(() => {
      flashTimer = null
      statusIdle()
    }, FLASH_MS)
  }

  function celebrate(triggerId, options = {}) {
    const celebration = resolveCelebration(prefs, triggerId, options)
    if (!celebration) return null
    if (!cooldown.allow(triggerId, { force: options.force })) return null
    orca.log(`celebrate ${triggerId}: ${celebration.style}, ${celebration.size}, ${celebration.amount}`)
    orca.panels.post('confetti.fire', { ...celebration, id: `${now()}-${triggerId}` })
    flashStatus(celebration.label)
    return celebration
  }

  function celebrateFirstEnabled(triggerIds) {
    for (const id of triggerIds) {
      if (prefs.triggers[id]?.enabled) return celebrate(id)
    }
    return null
  }

  return {
    loadPrefs,
    statusIdle,
    celebrate,
    onAgentStatus(payload) {
      const trigger = tracker.observe(payload)
      return trigger ? celebrate(trigger) : null
    },
    onWorkspaceCreated(payload) {
      return payload?.kind === 'worktree' ? celebrate('worktree-created') : null
    },
    onToolAfter(event) {
      return celebrateFirstEnabled(classifyToolCall(event))
    },
    get prefs() {
      return prefs
    }
  }
}

export default async function activate(orca) {
  const celebrator = createCelebrator(orca)
  await celebrator.loadPrefs()
  celebrator.statusIdle()

  orca.storage.onDidChange(async ({ key }) => {
    if (key !== PREFS_KEY) return
    await celebrator.loadPrefs()
    celebrator.statusIdle()
  })

  orca.commands.register('confetti.throw', () => {
    const fired = celebrator.celebrate(MANUAL_TRIGGER.id, { force: true })
    if (!fired) return 'Confetti is off. Turn up the amount in the Confetti panel.'
    return '🎉'
  })

  orca.panels.handle('confetti.fire', (input) => {
    const options = input && typeof input === 'object' ? input : {}
    const trigger = typeof options.trigger === 'string' ? options.trigger : MANUAL_TRIGGER.id
    return celebrator.celebrate(trigger, {
      force: true,
      style: options.style,
      size: options.size,
      reduceMotion: options.reduceMotion
    })
  })

  orca.events.on('agent.status.changed', (payload) => {
    celebrator.onAgentStatus(payload)
  })
  orca.events.on('workspace.created', (payload) => {
    celebrator.onWorkspaceCreated(payload)
  })
  orca.hooks.on('agent.tool.after', (event) => {
    celebrator.onToolAfter(event)
  })
}
