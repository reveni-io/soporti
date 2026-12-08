const POINT_COUNT = 1700
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const MAX_PIXEL_RATIO = 2
const MAX_STEP_SECONDS = 0.05
const COLOR_TOKENS = ['--green-chart-rgb', '--green-bright-rgb', '--green-mint-rgb', '--green-inverse-rgb']
const GLOW_TOKEN = '--green-bright-rgb'
const SPRITE_SIZE = 32
const SPRITE_STOPS = [
  [0, 1],
  [0.35, 0.55],
  [1, 0],
]
const SPRITE_DEPTH_SPREAD = 3.2
const SPRITE_LEVEL_SHIFT = 0.8
const RADIUS_SHARE = 0.3
const LEVEL_GROWTH = 0.08
const TILT = 0.38
const TILT_COS = Math.cos(TILT)
const TILT_SIN = Math.sin(TILT)
const CAMERA_DISTANCE = 3
const TURN_RATE = 0.5
const RIPPLE_AMOUNT = 0.16
const RIPPLE_WAVES = [
  { weight: 0.55, x: 2.1, y: 1.3, z: 0, speed: 2.2 },
  { weight: 0.45, x: 0, y: -1.7, z: 2.4, speed: -1.8 },
]
const BANDS = { amount: 0.06, density: 11, speed: 5 }
const BREATH = { amount: 0.012, rate: 1.6 }
const SPEED = { flow: 0.3, flowThinking: 0.9, flowLevel: 0.9, spin: 0.3, spinThinking: 2.6 }
const EASE = { rise: 0.35, fall: 0.12, think: 0.06 }
const DOT = { base: 1.1, depth: 2.6, level: 0.5, band: 0.3 }
const ALPHA = { base: 0.1, depth: 0.9, curve: 1.6 }
const CORE = { reach: 1.3, base: 0.1, level: 0.22 }

export function buildSpherePoints(count = POINT_COUNT) {
  return Array.from({ length: count }, (_, index) => {
    const y = 1 - (2 * (index + 0.5)) / count
    const ring = Math.sqrt(1 - y * y)
    return [Math.cos(index * GOLDEN_ANGLE) * ring, y, Math.sin(index * GOLDEN_ANGLE) * ring]
  })
}

export function initialOrbMotion() {
  return { time: 0, flow: 0, spin: 0, level: 0, think: 0 }
}

function ease(current, target, rate) {
  return current + (target - current) * rate
}

export function stepOrbMotion(motion, { seconds, level, isThinking }) {
  const dt = Math.min(MAX_STEP_SECONDS, Math.max(0, seconds))
  const nextLevel = ease(motion.level, level, level > motion.level ? EASE.rise : EASE.fall)
  const think = ease(motion.think, isThinking ? 1 : 0, EASE.think)

  return {
    time: motion.time + dt,
    flow: motion.flow + dt * (SPEED.flow + SPEED.flowThinking * think + SPEED.flowLevel * nextLevel),
    spin: motion.spin + dt * (SPEED.spin + SPEED.spinThinking * think),
    level: nextLevel,
    think,
  }
}

function surfaceOffset([x, y, z], motion) {
  const ripple = RIPPLE_WAVES.reduce(
    (sum, wave) => sum + wave.weight * Math.sin(x * wave.x + y * wave.y + z * wave.z + motion.flow * wave.speed),
    0
  )
  const band = Math.sin(y * BANDS.density - motion.flow * BANDS.speed)
  const breath = BREATH.amount * Math.sin(motion.time * BREATH.rate)

  return { scale: 1 + motion.level * RIPPLE_AMOUNT * ripple + motion.think * BANDS.amount * band + breath, band }
}

function turnFor(motion) {
  const angle = motion.spin * TURN_RATE
  return { cos: Math.cos(angle), sin: Math.sin(angle) }
}

export function projectParticle(point, motion, turn = turnFor(motion)) {
  const { scale, band } = surfaceOffset(point, motion)
  const [x, y, z] = point
  const turnedX = (x * turn.cos - z * turn.sin) * scale
  const turnedZ = (x * turn.sin + z * turn.cos) * scale
  const raisedY = y * scale
  const depthZ = raisedY * TILT_SIN + turnedZ * TILT_COS
  const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE - depthZ)

  return {
    x: turnedX * perspective,
    y: (raisedY * TILT_COS - turnedZ * TILT_SIN) * perspective,
    depth: Math.min(1, Math.max(0, (depthZ + 1) / 2)),
    band: Math.max(0, band),
  }
}

function readColor(element, token) {
  return getComputedStyle(element).getPropertyValue(token).trim()
}

function createSprite(rgb) {
  const sprite = document.createElement('canvas')
  sprite.width = SPRITE_SIZE
  sprite.height = SPRITE_SIZE
  const ctx = sprite.getContext('2d')
  const center = SPRITE_SIZE / 2
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center)

  SPRITE_STOPS.forEach(([offset, alpha]) => gradient.addColorStop(offset, `rgba(${rgb}, ${alpha})`))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE)

  return sprite
}

function measure(canvas) {
  const pixelRatio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1)

  return {
    width: Math.round(canvas.clientWidth * pixelRatio),
    height: Math.round(canvas.clientHeight * pixelRatio),
    pixelRatio,
  }
}

export function createOrbScene(canvas) {
  return {
    points: buildSpherePoints(),
    sprites: COLOR_TOKENS.map(token => createSprite(readColor(canvas, token))),
    glow: readColor(canvas, GLOW_TOKEN),
    ...measure(canvas),
  }
}

export function resizeOrbScene(canvas, scene) {
  const size = measure(canvas)
  canvas.width = size.width
  canvas.height = size.height

  return { ...scene, ...size }
}

function drawCore(ctx, scene, frame) {
  const { centerX, centerY, radius, motion } = frame
  const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius * CORE.reach)

  gradient.addColorStop(0, `rgba(${scene.glow}, ${CORE.base + motion.level * CORE.level})`)
  gradient.addColorStop(1, `rgba(${scene.glow}, 0)`)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, scene.width, scene.height)
}

function spriteFor(sprites, depth, level) {
  const index = Math.floor(depth * SPRITE_DEPTH_SPREAD + level * SPRITE_LEVEL_SHIFT)
  return sprites[Math.min(sprites.length - 1, Math.max(0, index))]
}

function drawParticle(ctx, scene, frame, point) {
  const particle = projectParticle(point, frame.motion, frame.turn)
  const { level, think } = frame.motion
  const growth = 1 + DOT.level * level + DOT.band * think * particle.band
  const size = (DOT.base + DOT.depth * particle.depth) * scene.pixelRatio * growth
  const x = frame.centerX + particle.x * frame.radius - size
  const y = frame.centerY - particle.y * frame.radius - size

  ctx.globalAlpha = Math.min(1, ALPHA.base + ALPHA.depth * particle.depth ** ALPHA.curve)
  ctx.drawImage(spriteFor(scene.sprites, particle.depth, level), x, y, size * 2, size * 2)
}

export function drawOrb(ctx, scene, motion) {
  const frame = {
    motion,
    turn: turnFor(motion),
    centerX: scene.width / 2,
    centerY: scene.height / 2,
    radius: Math.min(scene.width, scene.height) * RADIUS_SHARE * (1 + motion.level * LEVEL_GROWTH),
  }

  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, scene.width, scene.height)
  drawCore(ctx, scene, frame)

  ctx.globalCompositeOperation = 'lighter'
  scene.points.forEach(point => drawParticle(ctx, scene, frame, point))
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
