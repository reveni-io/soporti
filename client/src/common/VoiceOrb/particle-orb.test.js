import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  buildSpherePoints,
  createOrbScene,
  drawOrb,
  initialOrbMotion,
  projectParticle,
  resizeOrbScene,
  stepOrbMotion,
} from './particle-orb.js'

function createFakeContext() {
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    colorStops: [],
    drawnWith: [],
    clearRect: vi.fn(),
    fillRect: vi.fn(),
  }
  ctx.createRadialGradient = vi.fn(() => ({ addColorStop: (offset, color) => ctx.colorStops.push(color) }))
  ctx.drawImage = vi.fn(() => ctx.drawnWith.push(ctx.globalCompositeOperation))
  return ctx
}

function brandCanvas(width = 200, height = 200) {
  const canvas = document.createElement('canvas')
  canvas.style.setProperty('--green-chart-rgb', '47, 158, 44')
  canvas.style.setProperty('--green-bright-rgb', '108, 232, 105')
  canvas.style.setProperty('--green-mint-rgb', '150, 245, 200')
  canvas.style.setProperty('--green-inverse-rgb', '240, 251, 238')
  Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: width })
  Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: height })
  return canvas
}

function distance(particle) {
  return Math.hypot(particle.x, particle.y)
}

let spriteContext

beforeEach(() => {
  spriteContext = createFakeContext()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spriteContext)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('buildSpherePoints', () => {
  it('spreads the points over a unit sphere from pole to pole', () => {
    const points = buildSpherePoints(400)
    const heights = points.map(([, y]) => y)

    expect(points).toHaveLength(400)
    points.forEach(point => expect(Math.hypot(...point)).toBeCloseTo(1))
    expect(Math.max(...heights)).toBeGreaterThan(0.99)
    expect(Math.min(...heights)).toBeLessThan(-0.99)
  })
})

describe('stepOrbMotion', () => {
  it('rises toward a louder voice faster than it falls back', () => {
    const rising = stepOrbMotion(initialOrbMotion(), { seconds: 0.016, level: 1, isThinking: false })
    const falling = stepOrbMotion({ ...initialOrbMotion(), level: 1 }, { seconds: 0.016, level: 0, isThinking: false })

    expect(rising.level).toBeCloseTo(0.35)
    expect(falling.level).toBeCloseTo(0.88)
  })

  it('eases into thinking and turns faster while it thinks', () => {
    let calm = initialOrbMotion()
    let busy = initialOrbMotion()
    for (let i = 0; i < 60; i++) {
      calm = stepOrbMotion(calm, { seconds: 0.016, level: 0, isThinking: false })
      busy = stepOrbMotion(busy, { seconds: 0.016, level: 0, isThinking: true })
    }

    expect(calm.think).toBe(0)
    expect(busy.think).toBeGreaterThan(0.9)
    expect(busy.spin).toBeGreaterThan(calm.spin * 3)
  })

  it('caps a long pause between frames and ignores a clock that went backwards', () => {
    const resumed = stepOrbMotion(initialOrbMotion(), { seconds: 5, level: 0, isThinking: false })
    const rewound = stepOrbMotion(initialOrbMotion(), { seconds: -1, level: 0, isThinking: false })

    expect(resumed.time).toBeCloseTo(0.05)
    expect(rewound.time).toBe(0)
  })
})

describe('projectParticle', () => {
  it('puts the side facing the viewer in front and the far side behind', () => {
    const front = projectParticle([0, 0, 1], initialOrbMotion())
    const back = projectParticle([0, 0, -1], initialOrbMotion())

    expect(front.depth).toBeGreaterThan(0.9)
    expect(back.depth).toBeLessThan(0.1)
  })

  it('ripples the surface while a voice is heard', () => {
    const point = [0.6, 0.48, 0.64]
    const quiet = projectParticle(point, { ...initialOrbMotion(), flow: 0.4 })
    const loud = projectParticle(point, { ...initialOrbMotion(), flow: 0.4, level: 1 })

    expect(Math.abs(distance(loud) - distance(quiet))).toBeGreaterThan(0.02)
  })

  it('lights bands across the sphere while it thinks', () => {
    const bands = buildSpherePoints(200).map(point => projectParticle(point, { ...initialOrbMotion(), think: 1 }).band)

    expect(Math.min(...bands)).toBe(0)
    expect(Math.max(...bands)).toBeGreaterThan(0.9)
  })
})

describe('createOrbScene', () => {
  it('paints its particles in the brand colours from the CSS tokens', () => {
    const scene = createOrbScene(brandCanvas())

    expect(scene.sprites).toHaveLength(4)
    expect(scene.glow).toBe('108, 232, 105')
    expect(spriteContext.colorStops).toContain('rgba(47, 158, 44, 1)')
    expect(spriteContext.colorStops).toContain('rgba(240, 251, 238, 0)')
  })

  it('sizes the drawing to the element at the screen density, capped at two', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    const canvas = brandCanvas(150, 120)

    const scene = resizeOrbScene(canvas, createOrbScene(canvas))

    expect(canvas.width).toBe(300)
    expect(canvas.height).toBe(240)
    expect(scene).toMatchObject({ width: 300, height: 240, pixelRatio: 2 })
  })
})

describe('drawOrb', () => {
  it('draws every particle additively over a glow that brightens with the voice', () => {
    const scene = createOrbScene(brandCanvas())
    const ctx = createFakeContext()

    drawOrb(ctx, scene, { ...initialOrbMotion(), level: 1 })

    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 200, 200)
    expect(ctx.colorStops[0]).toBe('rgba(108, 232, 105, 0.32)')
    expect(ctx.drawImage).toHaveBeenCalledTimes(scene.points.length)
    expect(new Set(ctx.drawnWith)).toEqual(new Set(['lighter']))
    expect(ctx.globalCompositeOperation).toBe('source-over')
  })
})
