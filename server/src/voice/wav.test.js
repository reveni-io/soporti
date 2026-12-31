import { describe, it, expect } from 'vitest'
import { pcmToWav } from './wav.js'

const SAMPLE_RATE = 24_000
const BYTES_PER_SAMPLE = 2

describe('pcmToWav', () => {
  it('wraps 16-bit mono PCM in a WAV header a browser can play', () => {
    const pcm = Buffer.from([1, 0, 2, 0, 3, 0])

    const wav = pcmToWav(pcm, SAMPLE_RATE)

    expect(wav.length).toBe(44 + pcm.length)
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
    expect(wav.readUInt32LE(4)).toBe(36 + pcm.length)
    expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ')
    expect(wav.readUInt32LE(16)).toBe(16)
    expect(wav.readUInt16LE(20)).toBe(1)
    expect(wav.readUInt16LE(22)).toBe(1)
    expect(wav.readUInt32LE(24)).toBe(SAMPLE_RATE)
    expect(wav.readUInt32LE(28)).toBe(SAMPLE_RATE * BYTES_PER_SAMPLE)
    expect(wav.readUInt16LE(32)).toBe(BYTES_PER_SAMPLE)
    expect(wav.readUInt16LE(34)).toBe(16)
    expect(wav.toString('ascii', 36, 40)).toBe('data')
    expect(wav.readUInt32LE(40)).toBe(pcm.length)
    expect([...wav.subarray(44)]).toEqual([...pcm])
  })

  it('produces a valid empty file when there is no audio', () => {
    const wav = pcmToWav(Buffer.alloc(0), SAMPLE_RATE)

    expect(wav.length).toBe(44)
    expect(wav.readUInt32LE(40)).toBe(0)
  })
})
