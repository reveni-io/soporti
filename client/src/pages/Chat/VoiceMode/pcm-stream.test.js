import { describe, it, expect } from 'vitest'
import { createPcmCollector, decodePcm, readSampleRate } from './pcm-stream.js'

function int16Bytes(values) {
  return new Uint8Array(Int16Array.from(values).buffer)
}

describe('readSampleRate', () => {
  it('reads the sample rate from the content type', () => {
    expect(readSampleRate('audio/pcm;rate=24000')).toBe(24_000)
    expect(readSampleRate('audio/pcm')).toBe(0)
    expect(readSampleRate(null)).toBe(0)
  })
})

describe('decodePcm', () => {
  it('turns little-endian 16-bit samples into floats between -1 and 1', () => {
    const samples = decodePcm(int16Bytes([0, 16_384, -32_768, 32_767]))

    expect([...samples]).toEqual([0, 0.5, -1, 32_767 / 32_768])
  })
})

describe('createPcmCollector', () => {
  it('holds samples back until there are enough to play', () => {
    const collector = createPcmCollector(3)

    expect(collector.push(int16Bytes([1, 2]))).toBeNull()
    expect(collector.push(int16Bytes([3])).length).toBe(3)
  })

  it('keeps half a sample for the next piece and hands over the rest at the end', () => {
    const collector = createPcmCollector(1)
    const bytes = int16Bytes([100, 200])

    expect(collector.push(bytes.subarray(0, 3)).length).toBe(1)
    expect(collector.flush()).toBeNull()
    expect([...collector.push(bytes.subarray(3))]).toEqual([200 / 32_768])
    expect(collector.flush()).toBeNull()
  })

  it('plays whatever is left when the stream ends', () => {
    const collector = createPcmCollector(10)
    collector.push(int16Bytes([7]))

    expect([...collector.flush()]).toEqual([7 / 32_768])
  })
})
