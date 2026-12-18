;(function () {
  'use strict'

  const model = window.OrcaConfettiModel
  const engine = window.OrcaConfetti
  const host = typeof window.orca === 'object' && window.orca ? window.orca : null
  const $ = (id) => document.getElementById(id)
  const PLAY_ICON = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1.2v7.6L8.6 5z"/></svg>'

  const store = createStore()
  const stage = engine.createConfetti($('stage'))
  const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  let prefs = model.defaultPrefs()
  let saveTimer = null
  let toastTimer = null

  function createStore() {
    const fallbackKey = 'orca-confetti:' + model.PREFS_KEY
    if (host && host.storage) {
      return {
        load: () => host.storage.get(model.PREFS_KEY),
        save: (value) => host.storage.set(model.PREFS_KEY, value),
        onChange: (listener) => host.storage.onDidChange(({ key }) => key === model.PREFS_KEY && listener())
      }
    }
    return {
      load: async () => {
        try {
          return JSON.parse(window.localStorage.getItem(fallbackKey) || 'null')
        } catch {
          return null
        }
      },
      save: async (value) => {
        try {
          window.localStorage.setItem(fallbackKey, JSON.stringify(value))
        } catch {}
      },
      onChange: () => ({ dispose() {} })
    }
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag)
    for (const [key, value] of Object.entries(attrs || {})) {
      if (key === 'text') node.textContent = value
      else if (key === 'html') node.innerHTML = value
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
      else if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value)
    }
    for (const child of children || []) node.append(child)
    return node
  }

  function reducedMotion(mode) {
    if (mode === 'on') return true
    if (mode === 'off') return false
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches)
  }

  function play(celebration) {
    if (!celebration) return 0
    stage.resize()
    return stage.fire(Object.assign({}, celebration, { reducedMotion: reducedMotion(celebration.reduceMotion) }))
  }

  function showToast(text) {
    const toast = $('toast')
    toast.textContent = text
    toast.classList.add('show')
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200)
  }

  function previewFor(triggerId, overrides) {
    return model.resolveCelebration(prefs, triggerId, Object.assign({ force: true }, overrides))
  }

  function persist() {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      store.save(prefs).catch((error) => console.warn('Saving confetti settings failed', error))
    }, 150)
  }

  function update(mutator) {
    mutator(prefs)
    prefs = model.normalizePrefs(prefs)
    render()
    persist()
  }

  function amountIndex() {
    return model.AMOUNTS.findIndex((amount) => amount.id === prefs.amount)
  }

  function renderAmount() {
    const index = amountIndex()
    const amount = model.AMOUNTS[index]
    $('amount').value = String(index)
    $('amount').setAttribute('aria-valuetext', amount.label)
    $('amount-value').textContent = amount.label
    $('preview').disabled = amount.id === 'off'
    const ticks = $('amount-ticks')
    if (!ticks.childElementCount) {
      for (const item of model.AMOUNTS) ticks.append(el('span', { text: item.label }))
    }
    Array.from(ticks.children).forEach((tick, i) => tick.classList.toggle('on', i === index))
  }

  function renderStyles() {
    const container = $('styles')
    if (!container.childElementCount) {
      for (const style of model.STYLES) {
        const canvas = el('canvas', { width: 68, height: 68, 'aria-hidden': 'true' })
        const ctx = canvas.getContext('2d')
        ctx.scale(2, 2)
        engine.drawStyleIcon(ctx, style.id, 34)
        container.append(
          el(
            'button',
            {
              type: 'button',
              class: 'tile',
              role: 'radio',
              'data-style': style.id,
              title: style.description,
              onclick: () => {
                update((p) => (p.style = style.id))
                play(previewFor(model.MANUAL_TRIGGER.id, { size: 'small' }))
              },
              onkeydown: (event) => moveRadio(event, container)
            },
            [canvas, el('span', { text: style.label })]
          )
        )
      }
    }
    for (const tile of container.children) {
      const selected = tile.dataset.style === prefs.style
      tile.setAttribute('aria-checked', String(selected))
      tile.tabIndex = selected ? 0 : -1
    }
    const style = model.STYLES.find((item) => item.id === prefs.style)
    $('style-description').textContent = style ? style.description : ''
  }

  function moveRadio(event, container) {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
    if (!(event.key in keys)) return
    event.preventDefault()
    const items = Array.from(container.children)
    const index = items.indexOf(event.currentTarget)
    const next = items[(index + keys[event.key] + items.length) % items.length]
    next.focus()
    next.click()
  }

  function renderMotion() {
    const container = $('motion')
    if (!container.childElementCount) {
      for (const mode of model.REDUCE_MOTION_MODES) {
        container.append(
          el('button', {
            type: 'button',
            role: 'radio',
            'data-mode': mode.id,
            text: mode.label,
            onclick: () => update((p) => (p.reduceMotion = mode.id)),
            onkeydown: (event) => moveRadio(event, container)
          })
        )
      }
    }
    for (const button of container.children) {
      const selected = button.dataset.mode === prefs.reduceMotion
      button.setAttribute('aria-checked', String(selected))
      button.tabIndex = selected ? 0 : -1
    }
    const systemNote =
      prefs.reduceMotion === 'system' && reducedMotionQuery
        ? reducedMotionQuery.matches
          ? ' Your system asks for reduced motion, so it is on.'
          : ' Your system does not ask for reduced motion right now.'
        : ''
    $('motion-hint').textContent =
      'With Reduce Motion on, every style glows in place for a moment instead of flying.' + systemNote
  }

  function select(className, label, options, value, onChange) {
    const node = el('select', { 'aria-label': label, onchange: (event) => onChange(event.target.value) })
    for (const option of options) {
      node.append(el('option', { value: option.id, text: option.label, selected: option.id === value }))
    }
    return el('span', { class: 'select ' + className }, [node])
  }

  function renderTriggers() {
    const list = $('triggers')
    if (!list.childElementCount) buildTriggers(list)
    for (const row of list.children) {
      const settings = prefs.triggers[row.dataset.trigger]
      row.querySelector('input[type=checkbox]').checked = settings.enabled
      row.querySelector('.select.style select').value = settings.style
      row.querySelector('.select.size select').value = settings.size
      row.querySelector('.trigger-controls').classList.toggle('off', !settings.enabled)
    }
  }

  function buildTriggers(list) {
    const styleOptions = [{ id: 'usual', label: 'Usual style' }].concat(model.STYLES)
    for (const trigger of model.TRIGGERS) {
      const checkbox = el('input', {
        type: 'checkbox',
        onchange: (event) => update((p) => (p.triggers[trigger.id].enabled = event.target.checked))
      })
      list.append(
        el('li', { 'data-trigger': trigger.id }, [
          el('label', { class: 'check' }, [
            checkbox,
            el('span', { class: 'box', 'aria-hidden': 'true' }),
            el('span', { text: trigger.label })
          ]),
          el('div', { class: 'trigger-controls' }, [
            select('style', trigger.label + ' style', styleOptions, 'usual', (value) =>
              update((p) => (p.triggers[trigger.id].style = value))
            ),
            select('size', trigger.label + ' size', model.SIZES, trigger.size, (value) =>
              update((p) => (p.triggers[trigger.id].size = value))
            ),
            el('button', {
              type: 'button',
              class: 'play',
              'aria-label': 'Preview ' + trigger.label,
              title: 'Preview',
              html: PLAY_ICON,
              onclick: () => play(previewFor(trigger.id))
            })
          ])
        ])
      )
    }
  }

  function render() {
    renderAmount()
    renderStyles()
    renderMotion()
    renderTriggers()
    $('status-bar').checked = prefs.statusBar
  }

  function applyTheme(colorScheme) {
    document.documentElement.classList.toggle('light', colorScheme === 'light')
    document.documentElement.classList.toggle('dark', colorScheme !== 'light')
  }

  $('amount').addEventListener('input', (event) => {
    const amount = model.AMOUNTS[Number(event.target.value)]
    if (amount) update((p) => (p.amount = amount.id))
  })
  $('preview').addEventListener('click', () => play(previewFor(model.MANUAL_TRIGGER.id)))
  $('status-bar').addEventListener('change', (event) => update((p) => (p.statusBar = event.target.checked)))
  if (reducedMotionQuery && reducedMotionQuery.addEventListener) {
    reducedMotionQuery.addEventListener('change', renderMotion)
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => stage.resize()).observe(document.documentElement)
  window.addEventListener('resize', () => stage.resize())

  if (host) {
    host.on('theme', ({ colorScheme }) => applyTheme(colorScheme))
    host.plugin.on('confetti.fire', (celebration) => {
      if (!celebration || typeof celebration !== 'object') return
      play(celebration)
      if (celebration.trigger !== model.MANUAL_TRIGGER.id) showToast('🎉 ' + celebration.label)
    })
    store.onChange(async () => {
      if (saveTimer) return
      prefs = model.normalizePrefs(await store.load())
      render()
    })
  } else if (window.matchMedia) {
    applyTheme(window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
  }

  render()
  store
    .load()
    .then((saved) => {
      prefs = model.normalizePrefs(saved)
      render()
    })
    .catch((error) => console.warn('Loading confetti settings failed', error))

  window.OrcaConfettiPanel = { play, previewFor, get prefs() { return prefs } }
})()
