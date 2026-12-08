import { describe, it, expect } from 'vitest'
import { assistantText, spokenPart, takeSpeechChunks, toSpeakableText } from './speech-text.js'

describe('toSpeakableText', () => {
  it('drops code blocks, URLs and markdown symbols that would be read aloud', () => {
    const markdown = [
      '## Checkout status',
      '',
      'The **payments** service is _fine_.',
      '- First, the retries in `retry.js`.',
      '1. Then the [dashboard](https://grafana.example.com/d/1).',
      '```js',
      'const answer = 42',
      '```',
      'See https://status.example.com for more.',
    ].join('\n')

    expect(toSpeakableText(markdown)).toBe(
      'Checkout status\nThe payments service is _fine_.\nFirst, the retries in retry.js.\nThen the dashboard.\nSee for more.'
    )
  })

  it('reads a table row as a list of values', () => {
    expect(toSpeakableText('| Store | Orders |\n| --- | --- |\n| Acme | 12 |')).toBe('Store, Orders\nAcme, 12')
  })

  it('keeps the words of an image description', () => {
    expect(toSpeakableText('Look: ![the checkout frame](https://figma.example/x.png)')).toBe('Look: the checkout frame')
  })
})

describe('takeSpeechChunks', () => {
  it('waits for a complete sentence while the answer is streaming', () => {
    expect(takeSpeechChunks('The checkout is', 0)).toEqual({ chunks: [], consumed: 0 })
  })

  it('speaks the first sentence alone so the voice starts early', () => {
    const text = 'Yes, checkout is up. The last deploy went out at ten. Errors are back to normal. And'

    const { chunks, consumed } = takeSpeechChunks(text, 0, { isFirstChunk: true })

    expect(chunks).toEqual(['Yes, checkout is up.', 'The last deploy went out at ten. Errors are back to normal.'])
    expect(text.slice(consumed)).toBe(' And')
  })

  it('continues from what was already spoken and flushes the rest when the answer ends', () => {
    const text = 'Yes, checkout is up. The rollback finished'
    const first = takeSpeechChunks(text, 0, { isFirstChunk: true })

    const last = takeSpeechChunks(text, first.consumed, { final: true })

    expect(first.chunks).toEqual(['Yes, checkout is up.'])
    expect(last).toEqual({ chunks: ['The rollback finished'], consumed: text.length })
  })

  it('does not speak into a code block that is still open', () => {
    const text = 'Here is the fix.\n```js\nconst retries = 3. More code'

    const { chunks, consumed } = takeSpeechChunks(text, 0)

    expect(chunks).toEqual(['Here is the fix.'])
    expect(consumed).toBe('Here is the fix.\n'.length)
  })

  it('never stops inside a code block that has just been closed', () => {
    const text = 'Run this:\n```bash\nnpm install\n```'

    const first = takeSpeechChunks(text, 0)
    const next = takeSpeechChunks(`${text}\nThat fixes it. `, first.consumed)

    expect(first).toEqual({ chunks: ['Run this:'], consumed: 'Run this:\n'.length })
    expect(next.chunks).toEqual(['That fixes it.'])
  })

  it('splits a very long sentence at its clauses', () => {
    const clause = 'the worker retried the webhook and logged the failure'
    const sentence = `${Array.from({ length: 16 }, () => clause).join(', ')}.`

    const { chunks } = takeSpeechChunks(sentence, 0, { final: true })

    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every(chunk => chunk.length <= 600)).toBe(true)
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toBe(sentence)
  })

  it('cuts a long run of text without clauses at a space', () => {
    const sentence = Array.from({ length: 150 }, () => 'word').join(' ')

    const { chunks } = takeSpeechChunks(sentence, 0, { final: true })

    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.join(' ')).toBe(sentence)
  })

  it('returns nothing when only markup is left', () => {
    expect(takeSpeechChunks('```js\nx()\n```', 0, { final: true }).chunks).toEqual([])
  })
})

describe('spokenPart', () => {
  it('keeps everything when there is nothing meant only for the screen', () => {
    expect(spokenPart('No, it is up.')).toEqual({ text: 'No, it is up.', isComplete: false })
  })

  it('stops at the line that opens the on-screen details and knows the spoken part is over', () => {
    const text = 'No, it is up. The details are on screen.\n\n---\n\n| Carrier | Orders |\n|---|---|\n| SEUR | 712 |'

    expect(spokenPart(text)).toEqual({ text: 'No, it is up. The details are on screen.\n\n', isComplete: true })
  })

  it('waits for the separator line to be complete, so a longer line is not taken for it', () => {
    expect(spokenPart('Done.\n---')).toEqual({ text: 'Done.\n---', isComplete: false })
    expect(spokenPart('Done.\n--- not a separator\nMore.')).toEqual({
      text: 'Done.\n--- not a separator\nMore.',
      isComplete: false,
    })
  })

  it('does not mistake a table rule for the separator', () => {
    expect(spokenPart('Here:\n| a | b |\n|---|---|\n').isComplete).toBe(false)
  })
})

describe('assistantText', () => {
  it('joins the text parts of an assistant message', () => {
    const message = {
      role: 'assistant',
      parts: [
        { type: 'text', content: 'Let me check. ' },
        { type: 'tool_call', tool: 'search_code' },
        { type: 'text', content: 'Found it.' },
      ],
    }

    expect(assistantText(message)).toBe('Let me check. \nFound it.')
  })

  it('ends the text written before a tool call so it is spoken while the tool runs', () => {
    const message = {
      role: 'assistant',
      parts: [
        { type: 'text', content: 'Let me check the logs.' },
        { type: 'tool_call', tool: 'search_logs' },
      ],
    }

    expect(takeSpeechChunks(assistantText(message), 0).chunks).toEqual(['Let me check the logs.'])
  })

  it('returns nothing for a user message or no message', () => {
    expect(assistantText({ role: 'user', content: 'hi' })).toBe('')
    expect(assistantText(undefined)).toBe('')
  })
})
