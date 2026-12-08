import { describe, it, expect, vi, beforeEach } from 'vitest'

const renderers = []
const cameras = []

class Vector3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x
    this.y = y
    this.z = z
  }

  set(x, y, z) {
    Object.assign(this, { x, y, z })
    return this
  }

  setY(y) {
    this.y = y
    return this
  }

  clone() {
    return new Vector3(this.x, this.y, this.z)
  }

  copy(other) {
    return this.set(other.x, other.y, other.z)
  }

  add(other) {
    return this.set(this.x + other.x, this.y + other.y, this.z + other.z)
  }
}

vi.mock('three', () => ({
  SRGBColorSpace: 'srgb',
  Vector3,
  Box3: class {
    setFromObject() {
      return this
    }
    getCenter(target) {
      return target.set(0, 1.6, 0.05)
    }
    getSize(target) {
      return target.set(0.18, 0.24, 0.2)
    }
  },
  WebGLRenderer: class {
    constructor(options) {
      this.options = options
      this.setPixelRatio = vi.fn()
      this.setSize = vi.fn()
      this.render = vi.fn()
      this.dispose = vi.fn()
      renderers.push(this)
    }
  },
  Scene: class {
    constructor() {
      this.add = vi.fn()
    }
  },
  PerspectiveCamera: class {
    constructor(fov) {
      this.fov = fov
      this.aspect = 1
      this.position = new Vector3()
      this.lookAt = vi.fn()
      this.updateProjectionMatrix = vi.fn()
      cameras.push(this)
    }
  },
  HemisphereLight: class {},
  DirectionalLight: class {
    constructor() {
      this.position = new Vector3()
      this.target = { position: new Vector3() }
    }
  },
}))

const parseAsync = vi.fn()
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    parseAsync(...args) {
      return parseAsync(...args)
    }
  },
}))

const { createAvatarScene } = await import('./avatar-scene.js')

function morphMesh(name, keys) {
  return {
    name,
    isMesh: true,
    morphTargetDictionary: Object.fromEntries(keys.map((key, index) => [key, index])),
    morphTargetInfluences: keys.map(() => 0),
    geometry: { dispose: vi.fn() },
    material: { dispose: vi.fn() },
  }
}

function avatarRoot(rest = { x: 0, y: 0, z: 0 }) {
  const head = morphMesh('Head', ['jawOpen', 'eyeBlinkLeft'])
  const teeth = morphMesh('TeethLower', ['jawOpen'])
  const pivot = { name: 'HeadPivot', rotation: { ...rest, set: vi.fn(), clone: () => ({ ...rest }) } }
  const hair = { name: 'Hair', isMesh: true, geometry: { dispose: vi.fn() }, material: [{ dispose: vi.fn() }] }
  const nodes = [pivot, head, teeth, hair]

  return {
    nodes: { head, teeth, pivot, hair },
    scene: {
      traverse: visit => nodes.forEach(visit),
      getObjectByName: name => nodes.find(node => node.name === name),
    },
  }
}

beforeEach(() => {
  renderers.length = 0
  cameras.length = 0
  parseAsync.mockReset()
})

describe('createAvatarScene', () => {
  it('frames the face with a transparent renderer on the canvas', async () => {
    const root = avatarRoot()
    parseAsync.mockResolvedValue({ scene: root.scene })
    const canvas = document.createElement('canvas')
    const glb = new ArrayBuffer(8)

    await createAvatarScene(canvas, glb)

    expect(parseAsync).toHaveBeenCalledWith(glb, '')
    expect(renderers[0].options).toEqual({ canvas, antialias: true, alpha: true })
    expect(renderers[0].outputColorSpace).toBe('srgb')
    expect(cameras[0].position.z).toBeGreaterThan(0.05)
    expect(cameras[0].lookAt).toHaveBeenCalledTimes(1)
  })

  it('drives the shape keys of every mesh that has them and turns the head', async () => {
    const root = avatarRoot()
    parseAsync.mockResolvedValue({ scene: root.scene })
    const avatar = await createAvatarScene(document.createElement('canvas'), new ArrayBuffer(8))

    avatar.update({
      weights: { jawOpen: 0.4, eyeBlinkLeft: 1, mouthPucker: 0.9 },
      pose: { pitch: 0.1, yaw: -0.2, roll: 0 },
    })

    expect(root.nodes.head.morphTargetInfluences).toEqual([0.4, 1])
    expect(root.nodes.teeth.morphTargetInfluences).toEqual([0.4])
    expect(root.nodes.pivot.rotation.set).toHaveBeenCalledWith(0.1, -0.2, 0)
  })

  it('turns the head from the rest rotation the model was exported with', async () => {
    const root = avatarRoot({ x: 0.5, y: 0, z: -0.25 })
    parseAsync.mockResolvedValue({ scene: root.scene })
    const avatar = await createAvatarScene(document.createElement('canvas'), new ArrayBuffer(8))

    avatar.update({ weights: {}, pose: { pitch: 0.1, yaw: -0.2, roll: 0.05 } })

    expect(root.nodes.pivot.rotation.set).toHaveBeenCalledTimes(1)
    expect(root.nodes.pivot.rotation.set).toHaveBeenCalledWith(0.6, -0.2, -0.2)
  })

  it('renders, resizes and releases the GPU resources', async () => {
    const root = avatarRoot()
    parseAsync.mockResolvedValue({ scene: root.scene })
    const avatar = await createAvatarScene(document.createElement('canvas'), new ArrayBuffer(8))

    avatar.resize(400, 300)
    avatar.render()
    avatar.dispose()

    expect(renderers[0].setSize).toHaveBeenCalledWith(400, 300, false)
    expect(cameras[0].aspect).toBeCloseTo(4 / 3)
    expect(cameras[0].updateProjectionMatrix).toHaveBeenCalledTimes(1)
    expect(renderers[0].render).toHaveBeenCalledTimes(1)
    expect(renderers[0].dispose).toHaveBeenCalledTimes(1)
    expect(root.nodes.head.geometry.dispose).toHaveBeenCalledTimes(1)
    expect(root.nodes.hair.material[0].dispose).toHaveBeenCalledTimes(1)
  })

  it('still works with a model that has no head pivot or face mesh', async () => {
    const scene = { traverse: () => {}, getObjectByName: () => undefined }
    parseAsync.mockResolvedValue({ scene })
    const avatar = await createAvatarScene(document.createElement('canvas'), new ArrayBuffer(8))

    expect(() => avatar.update({ weights: { jawOpen: 1 }, pose: { pitch: 0, yaw: 0, roll: 0 } })).not.toThrow()
  })
})
