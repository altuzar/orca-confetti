;(function (root) {
  'use strict'

  const TAU = Math.PI * 2
  const MAX_PARTICLES = 1400

  const PALETTES = {
    classic: ['#ff6b6b', '#ffd166', '#06d6a0', '#4cc9f0', '#7b61ff', '#ff9f1c', '#f15bb5'],
    streamers: ['#ff9f1c', '#4cc9f0', '#f15bb5', '#06d6a0', '#ffd166', '#7b61ff'],
    stars: ['#ffd166', '#ffe29a', '#2ec4b6', '#7ee8d8', '#fff8e1'],
    hearts: ['#ff4d6d', '#ff758f', '#ff8fab', '#e63970', '#ffb3c1'],
    emoji: ['#ffd166'],
    fireworks: ['#ff6b6b', '#ffd166', '#4cc9f0', '#06d6a0', '#f15bb5', '#b388ff'],
    sparkle: ['#ffffff', '#fff3b0', '#9be7ff', '#c3f0ca', '#ffd6a5']
  }
  const EMOJI = ['🎉', '🥳', '✨', '🎊', '🚀', '⭐', '🙌', '💫']
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'

  const AMOUNTS = {
    subtle: { count: 0.45, scale: 0.85, life: 0.75 },
    lively: { count: 1, scale: 1, life: 1 },
    party: { count: 1.9, scale: 1.2, life: 1.35 }
  }
  const SIZES = {
    small: { count: 40, sources: ['center'] },
    medium: { count: 90, sources: ['left', 'right'] },
    big: { count: 170, sources: ['left', 'right', 'top'] }
  }
  const STYLE_COUNT = {
    classic: 1,
    streamers: 0.45,
    stars: 0.6,
    hearts: 0.3,
    emoji: 0.32,
    fireworks: 1,
    sparkle: 0.55
  }
  const ROCKETS = { small: 1, medium: 3, big: 6 }
  const EDGE_SOURCES = {
    small: ['left', 'right'],
    medium: ['left', 'right', 'corner-left', 'corner-right'],
    big: ['left', 'right', 'corner-left', 'corner-right', 'top']
  }

  function starPath(ctx, radius, points, innerRatio) {
    ctx.beginPath()
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? radius : radius * innerRatio
      const a = (i * Math.PI) / points - Math.PI / 2
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    ctx.closePath()
  }

  function heartPath(ctx, size) {
    const s = size / 2
    ctx.beginPath()
    ctx.moveTo(0, s * 0.9)
    ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.75, -s * 1.15, 0, -s * 0.45)
    ctx.bezierCurveTo(s * 0.75, -s * 1.15, s * 1.4, -s * 0.1, 0, s * 0.9)
    ctx.closePath()
  }

  function glintPath(ctx, radius) {
    const k = radius * 0.18
    ctx.beginPath()
    ctx.moveTo(0, -radius)
    ctx.quadraticCurveTo(k, -k, radius, 0)
    ctx.quadraticCurveTo(k, k, 0, radius)
    ctx.quadraticCurveTo(-k, k, -radius, 0)
    ctx.quadraticCurveTo(-k, -k, 0, -radius)
    ctx.closePath()
  }

  function ribbonPath(ctx, length, amplitude, phase) {
    const segments = 10
    ctx.beginPath()
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const x = Math.sin(phase + t * TAU * 1.25) * amplitude
      const y = (t - 0.5) * length
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
  }

  function createConfetti(canvas, options) {
    const opts = options || {}
    const random = opts.random || Math.random
    const requestFrame = opts.requestFrame || ((cb) => root.requestAnimationFrame(cb))
    const cancelFrame = opts.cancelFrame || ((id) => root.cancelAnimationFrame(id))
    const ctx = canvas.getContext('2d')
    let particles = []
    let width = 0
    let height = 0
    let dpr = 1
    let frame = null
    let lastTime = null
    let edges = false

    const between = (min, max) => min + random() * (max - min)
    const choose = (list) => list[Math.floor(random() * list.length) % list.length]

    function resize() {
      dpr = Math.max(1, Math.min(3, root.devicePixelRatio || 1))
      width = Math.max(1, canvas.clientWidth || canvas.width || 300)
      height = Math.max(1, canvas.clientHeight || canvas.height || 150)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }

    function gravity() {
      return Math.max(700, height * 1.4)
    }

    function edgePoint(source) {
      const y = between(height * 0.4, height * 0.95)
      if (source === 'left') return { x: -6, y, angle: [-58, -18] }
      if (source === 'right') return { x: width + 6, y, angle: [-162, -122] }
      if (source === 'corner-left') return { x: width * 0.02, y: height + 8, angle: [-74, -48] }
      return { x: width * 0.98, y: height + 8, angle: [-132, -106] }
    }

    function sourcePoint(source) {
      if (edges) return edgePoint(source)
      if (source === 'left') return { x: width * 0.04, y: height + 8, angle: [-78, -48] }
      if (source === 'right') return { x: width * 0.96, y: height + 8, angle: [-132, -102] }
      return { x: width * 0.5, y: height + 8, angle: [-118, -62] }
    }

    function launchVelocity(source, reach) {
      const point = sourcePoint(source)
      const angle = (between(point.angle[0], point.angle[1]) * Math.PI) / 180
      const span = edges ? Math.min(height * 1.15, Math.max(height * 0.7, width * 0.42)) : height
      const stretch = edges && reach[1] > 1 ? [1.2, 3.6] : reach
      const speed = span * between(stretch[0], stretch[1])
      return { x: point.x, y: point.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed }
    }

    function base(kind, style, extra) {
      return Object.assign(
        {
          kind,
          style,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          gravity: 1,
          drag: 0,
          rot: between(0, TAU),
          vr: between(-6, 6),
          flip: between(0, TAU),
          flipSpeed: between(5, 11),
          wobble: between(0, TAU),
          wobbleSpeed: between(3, 7),
          wobbleAmp: 0,
          size: 8,
          color: '#fff',
          age: 0,
          life: 3,
          fadeIn: 0,
          glow: 0
        },
        extra
      )
    }

    function spawnFlying(style, size, amount, scale) {
      const spec = SIZES[size]
      const sources = edges ? EDGE_SOURCES[size] : spec.sources
      const count = Math.round(spec.count * amount.count * (STYLE_COUNT[style] || 1) * areaFactor())
      const palette = PALETTES[style]
      const out = []
      for (let i = 0; i < count; i++) {
        const source = sources[i % sources.length]
        const delay = source === 'top' ? between(0, 0.9) : between(0, 0.12)
        const start =
          source === 'top'
            ? { x: between(0, width), y: between(-60, -10), vx: between(-30, 30), vy: between(20, 90) }
            : launchVelocity(source, style === 'hearts' ? [0.25, 0.55] : [1.55, 2.5])
        const color = choose(palette)
        const lifeScale = amount.life
        if (style === 'classic') {
          out.push(
            base('paper', style, Object.assign({}, start, {
              shape: choose(['ribbon', 'ribbon', 'square', 'dot']),
              size: between(6, 11) * scale,
              color,
              gravity: 0.42,
              drag: 2.6,
              wobbleAmp: between(18, 40),
              life: between(2.8, 4.2) * lifeScale,
              age: -delay
            }))
          )
        } else if (style === 'streamers') {
          out.push(
            base('streamer', style, Object.assign({}, start, {
              size: between(26, 44) * scale,
              color,
              gravity: 0.3,
              drag: 3.1,
              vr: between(-1.2, 1.2),
              wobbleAmp: between(14, 28),
              life: between(3.6, 5.2) * lifeScale,
              age: -delay
            }))
          )
        } else if (style === 'stars') {
          out.push(
            base('star', style, Object.assign({}, start, {
              size: between(7, 14) * scale,
              color,
              gravity: 0.5,
              drag: 2.4,
              vr: between(-3, 3),
              wobbleAmp: between(8, 18),
              glow: 8,
              life: between(2.6, 3.8) * lifeScale,
              age: -delay
            }))
          )
        } else if (style === 'hearts') {
          const x = between(width * 0.08, width * 0.92)
          out.push(
            base('heart', style, {
              x,
              y: height + between(10, 50),
              vx: between(-12, 12),
              vy: -height * between(0.16, 0.3),
              gravity: -0.012,
              drag: 0.05,
              rot: between(-0.35, 0.35),
              vr: 0,
              size: between(16, 28) * scale,
              color,
              wobbleAmp: between(18, 34),
              wobbleSpeed: between(1.2, 2.2),
              fadeIn: 0.25,
              life: between(3.4, 5) * lifeScale,
              age: -between(0, size === 'small' ? 0.4 : 1.1)
            })
          )
        } else if (style === 'emoji') {
          out.push(
            base('emoji', style, Object.assign({}, start, {
              glyph: choose(EMOJI),
              size: between(18, 28) * scale,
              gravity: 0.62,
              drag: 1.9,
              vr: between(-2.5, 2.5),
              rot: between(-0.5, 0.5),
              wobbleAmp: between(4, 10),
              life: between(2.6, 3.6) * lifeScale,
              age: -delay
            }))
          )
        } else if (style === 'sparkle') {
          const spot = edges ? borderPoint(0.14) : { x: between(width * 0.06, width * 0.94), y: between(height * 0.08, height * 0.92) }
          out.push(
            base('glint', style, {
              x: spot.x,
              y: spot.y,
              vx: between(-6, 6),
              vy: between(-18, -4),
              gravity: 0,
              rot: between(-0.3, 0.3),
              vr: between(-0.6, 0.6),
              size: between(6, 15) * scale,
              color,
              glow: 10,
              life: between(0.7, 1.3) * lifeScale,
              age: -between(0, 1.4 * Math.max(0.6, lifeScale))
            })
          )
        }
      }
      return out
    }

    function areaFactor() {
      if (!edges) return 1
      return Math.min(3.2, Math.max(1, (width * height) / (520 * 820)))
    }

    function borderPoint(band) {
      const depth = Math.min(width, height) * band * Math.sqrt(random())
      const side = Math.floor(random() * 4)
      if (side === 0) return { x: depth, y: between(0, height) }
      if (side === 1) return { x: width - depth, y: between(0, height) }
      if (side === 2) return { x: between(0, width), y: depth }
      return { x: between(0, width), y: height - depth }
    }

    function spawnFireworks(size, amount, scale) {
      const rockets = Math.max(1, Math.round(ROCKETS[size] * amount.count * Math.min(2, areaFactor())))
      const g = gravity()
      const out = []
      for (let i = 0; i < rockets; i++) {
        const peak = between(height * 0.12, height * 0.45)
        const vy = -Math.sqrt(2 * g * (height - peak))
        out.push(
          base('rocket', 'fireworks', {
            x: between(width * 0.18, width * 0.82),
            y: height + 4,
            vx: between(-25, 25),
            vy,
            vr: 0,
            size: 2.4 * scale,
            color: choose(PALETTES.fireworks),
            burst: Math.round(between(56, 84) * Math.sqrt(amount.count) * scale),
            life: 6,
            age: -i * between(0.22, 0.42),
            trail: []
          })
        )
      }
      return out
    }

    function burst(rocket) {
      const out = []
      const reach = Math.min(width, height) * between(0.5, 0.75)
      for (let i = 0; i < rocket.burst; i++) {
        const angle = (i / rocket.burst) * TAU + between(-0.08, 0.08)
        const speed = reach * between(0.55, 1)
        out.push(
          base('spark', 'fireworks', {
            x: rocket.x,
            y: rocket.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            gravity: 0.28,
            drag: 1.9,
            vr: 0,
            size: between(1.6, 2.6) * (rocket.size / 2.4),
            color: random() < 0.18 ? '#ffffff' : rocket.color,
            life: between(1, 1.6),
            trail: [rocket.x, rocket.y]
          })
        )
      }
      return out
    }

    function spawnGlow(style, size, amount, scale) {
      const counts = { small: 12, medium: 22, big: 36 }
      const count = Math.max(4, Math.round(counts[size] * Math.min(1.4, amount.count)))
      const palette = style === 'emoji' ? PALETTES.classic : PALETTES[style]
      const centers =
        size === 'small'
          ? [{ x: width * 0.5, y: height * 0.62 }]
          : size === 'medium'
            ? [{ x: width * 0.3, y: height * 0.55 }, { x: width * 0.7, y: height * 0.55 }]
            : null
      const spread = Math.min(width, height) * (size === 'small' ? 0.22 : 0.26)
      if (edges) return spawnEdgeGlow(style, size, count, palette, scale)
      const out = []
      const halo = centers || [{ x: width * 0.5, y: height * 0.5 }]
      for (const center of halo) {
        out.push(
          base('halo', style, {
            x: center.x,
            y: center.y,
            vr: 0,
            size: spread * (centers ? 1.6 : 3),
            color: palette[0],
            life: 1.6
          })
        )
      }
      for (let i = 0; i < count; i++) {
        const center = centers ? centers[i % centers.length] : null
        const angle = between(0, TAU)
        const distance = Math.sqrt(random()) * spread
        out.push(
          base('still', style, {
            x: center ? center.x + Math.cos(angle) * distance : between(width * 0.06, width * 0.94),
            y: center ? center.y + Math.sin(angle) * distance : between(height * 0.08, height * 0.92),
            vr: 0,
            rot: between(-0.6, 0.6),
            shape: choose(['ribbon', 'square', 'dot']),
            glyph: choose(EMOJI),
            size: (style === 'hearts' || style === 'emoji' ? between(14, 22) : between(6, 12)) * scale,
            color: choose(palette),
            glow: 12,
            life: between(1.3, 1.8),
            age: -between(0, 0.25)
          })
        )
      }
      return out
    }

    function spawnEdgeGlow(style, size, count, palette, scale) {
      const reach = Math.min(width, height)
      const corners = [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: 0, y: height },
        { x: width, y: height }
      ]
      const middles = [
        { x: width / 2, y: 0 },
        { x: width / 2, y: height },
        { x: 0, y: height / 2 },
        { x: width, y: height / 2 }
      ]
      const halos = size === 'small' ? corners.slice(2) : size === 'medium' ? corners : corners.concat(middles)
      const out = halos.map((center, i) =>
        base('halo', style, {
          x: center.x,
          y: center.y,
          vr: 0,
          size: reach * (size === 'big' ? 0.42 : 0.36),
          color: palette[i % palette.length],
          life: 1.8
        })
      )
      const total = Math.round(count * areaFactor())
      for (let i = 0; i < total; i++) {
        const spot = borderPoint(0.1)
        out.push(
          base('still', style, {
            x: spot.x,
            y: spot.y,
            vr: 0,
            rot: between(-0.6, 0.6),
            shape: choose(['ribbon', 'square', 'dot']),
            glyph: choose(EMOJI),
            size: (style === 'hearts' || style === 'emoji' ? between(14, 22) : between(6, 12)) * scale,
            color: choose(palette),
            glow: 12,
            life: between(1.4, 1.9),
            age: -between(0, 0.3)
          })
        )
      }
      return out
    }

    function fire(request) {
      const req = request || {}
      const amount = AMOUNTS[req.amount] || AMOUNTS.lively
      const style = PALETTES[req.style] ? req.style : 'classic'
      const size = SIZES[req.size] ? req.size : 'medium'
      if (req.amount === 'off') return 0
      if (!width) resize()
      edges = req.origin === 'edges'
      const scale = amount.scale * (edges ? 1.5 : 1)
      let born
      if (req.reducedMotion) born = spawnGlow(style, size, amount, scale)
      else if (style === 'fireworks') born = spawnFireworks(size, amount, scale)
      else born = spawnFlying(style, size, amount, scale)
      const room = Math.max(0, MAX_PARTICLES - particles.length)
      if (born.length > room) born = born.slice(0, room)
      particles = particles.concat(born)
      start()
      return born.length
    }

    function updateParticle(p, dt, g, spawned) {
      p.age += dt
      if (p.age < 0) return true
      if (p.age >= p.life) return false
      if (p.kind === 'still' || p.kind === 'halo') return true
      p.vy += g * p.gravity * dt
      if (p.drag) {
        const decay = Math.exp(-p.drag * dt)
        p.vx *= decay
        p.vy *= decay
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.wobbleAmp) p.x += Math.cos(p.age * p.wobbleSpeed + p.wobble) * p.wobbleAmp * dt
      p.rot += p.vr * dt
      p.flip += p.flipSpeed * dt
      if (p.kind === 'spark') {
        p.trail.push(p.x, p.y)
        if (p.trail.length > 14) p.trail.splice(0, 2)
      }
      if (p.kind === 'rocket') {
        p.trail.push(p.x, p.y)
        if (p.trail.length > 16) p.trail.splice(0, 2)
        if (p.vy >= -30) {
          spawned.push.apply(spawned, burst(p))
          return false
        }
      }
      if (p.y > height + 80 && p.vy > 0) return false
      if (p.kind === 'heart' && p.y < -60) return false
      return true
    }

    function alphaOf(p) {
      if (p.kind === 'still' || p.kind === 'halo' || p.kind === 'glint') {
        return Math.sin(Math.PI * Math.min(1, Math.max(0, p.age / p.life)))
      }
      const remaining = p.life - p.age
      let alpha = remaining < 0.7 ? Math.max(0, remaining / 0.7) : 1
      if (p.fadeIn && p.age < p.fadeIn) alpha *= p.age / p.fadeIn
      return alpha
    }

    function drawShape(p) {
      if (p.style === 'classic' || (p.kind === 'still' && p.style === 'streamers')) {
        if (p.shape === 'dot') {
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 0.42, 0, TAU)
          ctx.fill()
        } else if (p.shape === 'square') {
          ctx.fillRect(-p.size * 0.4, -p.size * 0.4, p.size * 0.8, p.size * 0.8)
        } else {
          ctx.fillRect(-p.size * 0.6, -p.size * 0.22, p.size * 1.2, p.size * 0.44)
        }
      } else if (p.style === 'streamers') {
        ctx.lineWidth = Math.max(2, p.size * 0.09)
        ctx.lineCap = 'round'
        ribbonPath(ctx, p.size, p.size * 0.16, p.flip * 0.6)
        ctx.stroke()
      } else if (p.style === 'stars') {
        starPath(ctx, p.size * 0.6, 5, 0.46)
        ctx.fill()
      } else if (p.style === 'hearts') {
        heartPath(ctx, p.size)
        ctx.fill()
      } else if (p.style === 'emoji') {
        ctx.font = `${Math.round(p.size)}px ${EMOJI_FONT}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(p.glyph, 0, 0)
      } else if (p.style === 'sparkle') {
        glintPath(ctx, p.size * 0.7)
        ctx.fill()
      } else {
        ctx.beginPath()
        ctx.arc(0, 0, Math.max(1.5, p.size * 0.3), 0, TAU)
        ctx.fill()
      }
    }

    function drawParticle(p) {
      const alpha = alphaOf(p)
      if (alpha <= 0.01) return
      ctx.save()
      ctx.globalAlpha = alpha
      if (p.kind === 'halo') {
        const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size)
        gradient.addColorStop(0, p.color)
        gradient.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.globalAlpha = alpha * 0.28
        ctx.fillStyle = gradient
        ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2)
        ctx.restore()
        return
      }
      if (p.kind === 'spark') {
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = p.color
        ctx.lineWidth = p.size
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(p.trail[0], p.trail[1])
        for (let i = 2; i < p.trail.length; i += 2) ctx.lineTo(p.trail[i], p.trail[i + 1])
        ctx.lineTo(p.x, p.y)
        ctx.stroke()
        ctx.restore()
        return
      }
      if (p.kind === 'rocket') {
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = p.color
        ctx.lineWidth = p.size * 0.8
        ctx.lineCap = 'round'
        ctx.beginPath()
        for (let i = 0; i < p.trail.length; i += 2) {
          if (i === 0) ctx.moveTo(p.trail[i], p.trail[i + 1])
          else ctx.lineTo(p.trail[i], p.trail[i + 1])
        }
        ctx.stroke()
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, TAU)
        ctx.fill()
        ctx.restore()
        return
      }
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      if (p.kind === 'paper' && p.shape !== 'dot') ctx.scale(1, Math.cos(p.flip))
      if (p.kind === 'star') {
        const twinkle = 0.82 + 0.18 * Math.sin(p.flip)
        ctx.scale(twinkle, twinkle)
      }
      if (p.kind === 'glint') {
        const pulse = 0.4 + 0.6 * alpha
        ctx.scale(pulse, pulse)
      }
      if (p.glow) {
        ctx.shadowColor = p.color
        ctx.shadowBlur = p.glow
      }
      ctx.fillStyle = p.color
      ctx.strokeStyle = p.color
      drawShape(p)
      ctx.restore()
    }

    function step(dt) {
      const g = gravity()
      const spawned = []
      particles = particles.filter((p) => updateParticle(p, dt, g, spawned))
      if (spawned.length) particles = particles.concat(spawned.slice(0, Math.max(0, MAX_PARTICLES - particles.length)))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)
      for (const p of particles) if (p.age >= 0) drawParticle(p)
      return particles.length
    }

    function tick(time) {
      frame = null
      const dt = lastTime == null ? 1 / 60 : Math.min(1 / 30, Math.max(0, (time - lastTime) / 1000))
      lastTime = time
      if (step(dt) > 0) frame = requestFrame(tick)
      else lastTime = null
    }

    function start() {
      if (frame == null) frame = requestFrame(tick)
    }

    function clear() {
      particles = []
      if (frame != null) cancelFrame(frame)
      frame = null
      lastTime = null
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }

    resize()
    return {
      fire,
      clear,
      resize,
      step,
      get active() {
        return particles.length
      },
      get running() {
        return frame != null
      },
      get particles() {
        return particles
      }
    }
  }

  function drawStyleIcon(ctx, style, size) {
    const s = size
    const c = PALETTES
    ctx.save()
    ctx.clearRect(0, 0, s, s)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const at = (x, y, rot, draw) => {
      ctx.save()
      ctx.translate(x * s, y * s)
      ctx.rotate(rot)
      draw()
      ctx.restore()
    }
    if (style === 'classic') {
      ctx.fillStyle = c.classic[3]
      at(0.3, 0.3, -0.6, () => ctx.fillRect(-0.13 * s, -0.045 * s, 0.26 * s, 0.09 * s))
      ctx.fillStyle = c.classic[1]
      at(0.68, 0.24, -0.35, () => ctx.fillRect(-0.12 * s, -0.045 * s, 0.24 * s, 0.09 * s))
      ctx.fillStyle = c.classic[4]
      at(0.46, 0.6, 0.95, () => ctx.fillRect(-0.12 * s, -0.045 * s, 0.24 * s, 0.09 * s))
      ctx.fillStyle = c.classic[0]
      at(0.74, 0.62, 0, () => {
        ctx.beginPath()
        ctx.arc(0, 0, 0.07 * s, 0, TAU)
        ctx.fill()
      })
      ctx.fillStyle = c.classic[2]
      at(0.22, 0.72, 0.4, () => ctx.fillRect(-0.05 * s, -0.05 * s, 0.1 * s, 0.1 * s))
    } else if (style === 'streamers') {
      ctx.lineWidth = 0.075 * s
      const wave = (y, color) => {
        ctx.strokeStyle = color
        ctx.beginPath()
        for (let i = 0; i <= 24; i++) {
          const t = i / 24
          const x = 0.14 + t * 0.72
          const yy = y + Math.sin(t * TAU * 1.5) * 0.07
          if (i === 0) ctx.moveTo(x * s, yy * s)
          else ctx.lineTo(x * s, yy * s)
        }
        ctx.stroke()
      }
      wave(0.38, c.streamers[0])
      wave(0.62, c.streamers[1])
    } else if (style === 'stars') {
      ctx.fillStyle = c.stars[0]
      at(0.4, 0.58, -0.15, () => {
        starPath(ctx, 0.25 * s, 5, 0.46)
        ctx.fill()
      })
      ctx.fillStyle = c.stars[2]
      at(0.76, 0.26, 0.3, () => {
        starPath(ctx, 0.13 * s, 5, 0.46)
        ctx.fill()
      })
    } else if (style === 'hearts') {
      ctx.fillStyle = c.hearts[0]
      at(0.42, 0.6, -0.12, () => {
        heartPath(ctx, 0.5 * s)
        ctx.fill()
      })
      ctx.fillStyle = c.hearts[4]
      at(0.74, 0.3, 0.25, () => {
        heartPath(ctx, 0.28 * s)
        ctx.fill()
      })
    } else if (style === 'emoji') {
      ctx.font = `${Math.round(s * 0.56)}px ${EMOJI_FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('🎉', s * 0.5, s * 0.54)
    } else if (style === 'fireworks') {
      ctx.lineWidth = 0.06 * s
      const rays = 12
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * TAU
        ctx.strokeStyle = c.fireworks[i % c.fireworks.length]
        ctx.beginPath()
        ctx.moveTo(s / 2 + Math.cos(a) * 0.15 * s, s / 2 + Math.sin(a) * 0.15 * s)
        ctx.lineTo(s / 2 + Math.cos(a) * 0.36 * s, s / 2 + Math.sin(a) * 0.36 * s)
        ctx.stroke()
      }
    } else if (style === 'sparkle') {
      ctx.fillStyle = '#5ed3a8'
      at(0.46, 0.56, 0, () => {
        glintPath(ctx, 0.3 * s)
        ctx.fill()
      })
      ctx.fillStyle = c.sparkle[2]
      at(0.8, 0.22, 0, () => {
        glintPath(ctx, 0.1 * s)
        ctx.fill()
      })
      ctx.fillStyle = '#ffb454'
      at(0.18, 0.8, 0, () => {
        glintPath(ctx, 0.08 * s)
        ctx.fill()
      })
    }
    ctx.restore()
  }

  root.OrcaConfetti = { createConfetti, drawStyleIcon, PALETTES }
})(typeof window !== 'undefined' ? window : globalThis)
