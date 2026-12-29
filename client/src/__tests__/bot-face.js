import { vi } from 'vitest'

const INSTANCE_ID_RE = /\bb[a-z0-9]+-(?=[a-z]\b)/g

export function holdAvatarsStill() {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
}

export function faceOf(container) {
  return container.querySelector('svg.bot-avatar').innerHTML.replaceAll(INSTANCE_ID_RE, '')
}
