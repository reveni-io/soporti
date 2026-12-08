import { describe, it, expect } from 'vitest'
import { speechUsage, transcriptionUsage } from './usage.js'

describe('transcriptionUsage', () => {
  it('reports the seconds of audio a per-minute model bills for', () => {
    expect(transcriptionUsage({ type: 'duration', seconds: 4.2 })).toEqual({ details: { input_audio_seconds: 4.2 } })
  })

  it('reports tokens for a model that bills by token, and nothing when OpenAI sends no usage', () => {
    expect(transcriptionUsage({ type: 'tokens', input_tokens: 50, output_tokens: 8, total_tokens: 58 })).toEqual({
      input_tokens: 50,
      output_tokens: 8,
    })
    expect(transcriptionUsage(undefined)).toBeNull()
  })
})

describe('speechUsage', () => {
  it('splits the tokens into the buckets that are priced differently', () => {
    const usage = speechUsage({
      input_tokens: 180,
      output_tokens: 140,
      input_token_details: { text_tokens: 180, cached_tokens: 128 },
      output_token_details: { text_tokens: 30, audio_tokens: 110 },
    })

    expect(usage).toEqual({
      input_tokens: 180,
      output_tokens: 140,
      details: { input: 52, input_cache_read: 128, output: 30, output_audio: 110 },
    })
  })

  it('copes with missing details and no usage at all', () => {
    expect(speechUsage({ output_tokens: 5 })).toEqual({
      input_tokens: undefined,
      output_tokens: 5,
      details: { input: 0, input_cache_read: 0, output: 0, output_audio: 0 },
    })
    expect(speechUsage(null)).toBeNull()
  })
})
