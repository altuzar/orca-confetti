;(function () {
  'use strict'

  const celebration = window.OrcaConfettiCelebration || {}
  const stage = window.OrcaConfetti.createConfetti(document.getElementById('stage'))
  const query = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  const mode = celebration.reduceMotion
  const reducedMotion = mode === 'on' || (mode !== 'off' && Boolean(query && query.matches))

  function finishWhenIdle() {
    const timer = setInterval(() => {
      if (stage.active === 0) {
        clearInterval(timer)
        document.title = 'done'
      }
    }, 150)
  }

  window.requestAnimationFrame(() => {
    stage.resize()
    const born = stage.fire({
      style: celebration.style,
      size: celebration.size,
      amount: celebration.amount,
      reducedMotion,
      origin: 'edges'
    })
    document.title = born > 0 ? 'playing' : 'done'
    if (born > 0) finishWhenIdle()
  })
})()
