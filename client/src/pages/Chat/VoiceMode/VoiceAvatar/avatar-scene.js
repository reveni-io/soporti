import {
  Box3,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const HEAD_NODE = 'HeadPivot'
const FACE_MESH = 'Head'
const CAMERA_FOV = 20
const CAMERA_NEAR = 0.01
const CAMERA_FAR = 20
const FRAME_HEIGHT_FACTOR = 1.45
const LOOK_DROP_FACTOR = 0.11
const MAX_PIXEL_RATIO = 2
const DEGREES_TO_RADIANS = Math.PI / 180

const SKY_COLOR = 0xf0fbee
const GROUND_COLOR = 0x556654
const RIM_COLOR = 0x6ce869
const HEMISPHERE_INTENSITY = 2.2
const KEY_INTENSITY = 2.2
const RIM_INTENSITY = 0.7
const KEY_DIRECTION = [0.6, 0.9, 2.4]
const RIM_DIRECTION = [-1.2, 0.8, -1.4]

function createLights(target) {
  const key = new DirectionalLight(SKY_COLOR, KEY_INTENSITY)
  key.position.set(...KEY_DIRECTION).add(target)
  key.target.position.copy(target)

  const rim = new DirectionalLight(RIM_COLOR, RIM_INTENSITY)
  rim.position.set(...RIM_DIRECTION).add(target)
  rim.target.position.copy(target)

  return [new HemisphereLight(SKY_COLOR, GROUND_COLOR, HEMISPHERE_INTENSITY), key, key.target, rim, rim.target]
}

function frameCamera(face) {
  const box = new Box3().setFromObject(face)
  const center = box.getCenter(new Vector3())
  const height = box.getSize(new Vector3()).y
  const distance = (height * FRAME_HEIGHT_FACTOR) / 2 / Math.tan((CAMERA_FOV * DEGREES_TO_RADIANS) / 2)

  const camera = new PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR)
  const target = center.clone().setY(center.y - height * LOOK_DROP_FACTOR)
  camera.position.set(center.x, center.y, center.z + distance)
  camera.lookAt(target)

  return { camera, target }
}

function collectMorphMeshes(root) {
  const meshes = []
  root.traverse(node => {
    if (node.isMesh && node.morphTargetDictionary) meshes.push(node)
  })

  return meshes
}

function applyWeights(meshes, weights) {
  for (const mesh of meshes) {
    for (const [name, value] of Object.entries(weights)) {
      const index = mesh.morphTargetDictionary[name]
      if (index !== undefined) mesh.morphTargetInfluences[index] = value
    }
  }
}

function disposeTree(root) {
  root.traverse(node => {
    node.geometry?.dispose()
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    materials.forEach(material => material?.dispose())
  })
}

export async function createAvatarScene(canvas, glb) {
  const gltf = await new GLTFLoader().parseAsync(glb, '')
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO))
  renderer.outputColorSpace = SRGBColorSpace

  const { camera, target } = frameCamera(gltf.scene.getObjectByName(FACE_MESH) ?? gltf.scene)
  const scene = new Scene()
  scene.add(gltf.scene, ...createLights(target))

  const morphMeshes = collectMorphMeshes(gltf.scene)
  const head = gltf.scene.getObjectByName(HEAD_NODE)
  const restRotation = head?.rotation.clone()

  return {
    update({ weights, pose }) {
      applyWeights(morphMeshes, weights)
      head?.rotation.set(restRotation.x + pose.pitch, restRotation.y + pose.yaw, restRotation.z + pose.roll)
    },
    render() {
      renderer.render(scene, camera)
    },
    resize(width, height) {
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    },
    dispose() {
      disposeTree(gltf.scene)
      renderer.dispose()
    },
  }
}
