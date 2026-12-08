import { describe, it, expect } from 'vitest'
import { buildTranscript, SPEAKERS } from './transcript.js'

const QUESTION = { role: 'user', content: '  Is checkout down?  ' }

function answer(text) {
  return {
    role: 'assistant',
    parts: [
      { type: 'tool_call', name: 'search_logs' },
      { type: 'text', content: text },
    ],
  }
}

describe('buildTranscript', () => {
  it('turns the conversation into what each side said, as plain spoken text', () => {
    const entries = buildTranscript([QUESTION, answer('**No**, see [the dashboard](https://x.io).')], {
      phase: 'listening',
    })

    expect(entries).toEqual([
      { speaker: SPEAKERS.USER, text: 'Is checkout down?' },
      { speaker: SPEAKERS.ASSISTANT, text: 'No, see the dashboard.' },
    ])
  })

  it('leaves out messages with nothing to read', () => {
    const entries = buildTranscript([QUESTION, { role: 'assistant', parts: [{ type: 'error', content: 'Boom' }] }], {
      phase: 'listening',
    })

    expect(entries).toEqual([{ speaker: SPEAKERS.USER, text: 'Is checkout down?' }])
  })

  it('marks the answer that is still being given', () => {
    const entries = buildTranscript([QUESTION, answer('No, it is up.')], { phase: 'speaking' })

    expect(entries.at(-1)).toEqual({ speaker: SPEAKERS.ASSISTANT, text: 'No, it is up.', isLive: true })
  })

  it('shows what it is doing before the answer starts', () => {
    const entries = buildTranscript([QUESTION, answer('')], { phase: 'thinking', activity: 'Searching logs' })

    expect(entries.at(-1)).toEqual({ speaker: SPEAKERS.ASSISTANT, text: 'Searching logs', isPending: true })
  })

  it('shows the person is being heard and then transcribed', () => {
    const hearing = buildTranscript([], { phase: 'listening', isHearingSpeech: true })
    const transcribing = buildTranscript([], { phase: 'transcribing' })

    expect(hearing).toEqual([{ speaker: SPEAKERS.USER, text: 'Listening', isPending: true }])
    expect(transcribing).toEqual([{ speaker: SPEAKERS.USER, text: 'Transcribing', isPending: true }])
  })
})
