import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')

export function sharedModelScript(source = read('src/shared.mjs')) {
  const names = [...source.matchAll(/^export (?:const|function) (\w+)/gm)].map((match) => match[1])
  const body = source.replace(/^export /gm, '')
  return `window.OrcaConfettiModel = (() => {\n${body}\nreturn { ${names.join(', ')} }\n})()`
}

export function buildPanel() {
  return read('src/panel.html')
    .replace('/* PANEL_STYLES */', () => read('src/panel.css'))
    .replace('/* SHARED_MODEL */', () => sharedModelScript())
    .replace('/* CONFETTI_ENGINE */', () => read('src/confetti.js'))
    .replace('/* PANEL_CONTROLLER */', () => read('src/panel.js'))
}

export function buildOverlayStage() {
  return read('src/overlay.html')
    .replace('/* CONFETTI_ENGINE */', () => read('src/confetti.js'))
    .replace('/* OVERLAY_BOOT */', () => read('src/overlay.js'))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(new URL('panel/index.html', root), buildPanel())
  writeFileSync(new URL('overlay/stage.html', root), buildOverlayStage())
  console.log('Built panel/index.html and overlay/stage.html')
}
