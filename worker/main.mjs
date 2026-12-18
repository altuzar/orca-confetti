import { PREFS_KEY, MANUAL_TRIGGER, STAGES, normalizePrefs, resolveCelebration } from '../src/shared.mjs'
import { classifyToolCall, createAgentTracker, createCooldown } from '../src/triggers.mjs'
import { createOverlayLauncher } from './overlay.mjs'

const STATUS_ITEM = 'confetti'
const STATUS_IDLE = { text: '', icon: 'star', tone: 'neutral', tooltip: 'Throw confetti' }
const FLASH_MS = 4000

export function createCelebrator(
  orca,
  { now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout, overlay = createOverlayLauncher() } = {}
) {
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
    const id = `${now()}-${triggerId}`
    const wanted = STAGES.some((option) => option.id === options.stage) ? options.stage : prefs.stage
    const stage = overlay.supported ? wanted : 'panel'
    orca.panels.post('confetti.fire', { ...celebration, id, stage })
    if (stage !== 'panel') playOverlay(stage, celebration, id)
    flashStatus(celebration.label)
    return { ...celebration, stage }
  }

  function playOverlay(stage, celebration, id) {
    return safely(
      overlay.launch(stage, celebration).then((result) => {
        if (result.ok) return
        orca.log(`overlay ${stage} fell back to the panel: ${result.reason}`)
        orca.panels.post('confetti.fire', { ...celebration, id, stage: 'panel', fallback: true })
      }),
      'overlay'
    )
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
    overlay,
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

let activeCelebrator = null

export function deactivate() {
  activeCelebrator?.overlay.stopAll()
}

export default async function activate(orca) {
  const celebrator = createCelebrator(orca)
  activeCelebrator = celebrator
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
      reduceMotion: options.reduceMotion,
      stage: options.stage
    })
  })

  orca.panels.handle('confetti.info', () => ({ overlaySupported: celebrator.overlay.supported }))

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
