import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const OSASCRIPT = '/usr/bin/osascript'
export const OVERLAY_SCRIPT = fileURLToPath(new URL('../overlay/overlay.jxa.js', import.meta.url))
export const OVERLAY_STAGE = fileURLToPath(new URL('../overlay/stage.html', import.meta.url))
const CELEBRATION_FIELDS = ['style', 'size', 'amount', 'reduceMotion']

export function overlaySupported({ platform = process.platform, exists = existsSync } = {}) {
  return platform === 'darwin' && [OSASCRIPT, OVERLAY_SCRIPT, OVERLAY_STAGE].every((path) => exists(path))
}

function parseResult(stdout) {
  try {
    const result = JSON.parse(stdout.trim().split('\n').pop() || '')
    return result && typeof result === 'object' ? result : { ok: false, reason: 'bad-output' }
  } catch {
    return { ok: false, reason: 'bad-output' }
  }
}

export function createOverlayLauncher({
  supported = overlaySupported(),
  spawnProcess = spawn,
  ownerPid = process.ppid,
  maxRunning = 2,
  timeoutMs = 15000,
  setTimer = setTimeout,
  clearTimer = clearTimeout
} = {}) {
  const running = new Set()

  function launch(target, celebration) {
    if (!supported) return Promise.resolve({ ok: false, reason: 'unsupported' })
    if (running.size >= maxRunning) return Promise.resolve({ ok: true, reason: 'busy' })
    const payload = {
      target,
      ownerPid,
      ownerName: 'Orca',
      celebration: Object.fromEntries(CELEBRATION_FIELDS.map((key) => [key, celebration[key]]))
    }
    return new Promise((resolve) => {
      let stdout = ''
      let settled = false
      const child = spawnProcess(OSASCRIPT, ['-l', 'JavaScript', OVERLAY_SCRIPT, OVERLAY_STAGE, JSON.stringify(payload)], {
        stdio: ['ignore', 'pipe', 'pipe']
      })
      running.add(child)
      const finish = (result) => {
        if (settled) return
        settled = true
        clearTimer(timer)
        running.delete(child)
        resolve(result)
      }
      const timer = setTimer(() => {
        finish({ ok: true, reason: 'timeout' })
        child.kill()
      }, timeoutMs)
      child.stdout?.on('data', (chunk) => (stdout += chunk))
      child.on('error', (error) => finish({ ok: false, reason: error.code || 'spawn-failed' }))
      child.on('close', (code) => finish(code === 0 ? parseResult(stdout) : { ok: false, reason: `exit-${code}` }))
    })
  }

  return {
    supported,
    launch,
    get running() {
      return running.size
    },
    stopAll() {
      for (const child of running) child.kill()
    }
  }
}
