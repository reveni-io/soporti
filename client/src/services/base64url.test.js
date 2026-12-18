import { describe, expect, it } from 'vitest'
import { base64UrlToBytes, bytesToBase64Url } from './base64url.js'

describe('base64url', () => {
  it.each([
    [[0], 'AA'],
    [[251, 255], '-_8'],
    [[1, 2, 3], 'AQID'],
    [[0, 255, 0, 255], 'AP8A_w'],
  ])('converts %j to and from unpadded URL-safe text', (values, encoded) => {
    const bytes = Uint8Array.from(values)
    expect(bytesToBase64Url(bytes.buffer)).toBe(encoded)
    expect(base64UrlToBytes(encoded)).toEqual(bytes)
  })
})
