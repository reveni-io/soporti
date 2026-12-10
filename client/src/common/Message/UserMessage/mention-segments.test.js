import { describe, it, expect } from 'vitest'
import { mentionSegments } from './mention-segments.js'

describe('mentionSegments', () => {
  it('keeps the whole text as one segment when nothing is mentioned', () => {
    expect(mentionSegments('Send it to @Legal')).toEqual([{ text: 'Send it to @Legal', isMention: false }])
  })

  it('splits out every mention of a mentioned bot', () => {
    expect(
      mentionSegments('@Legal, ask @Payments and tell @Legal', [
        { botId: 4, name: 'Legal' },
        { botId: 5, name: 'Payments' },
      ])
    ).toEqual([
      { text: '@Legal', isMention: true },
      { text: ', ask ', isMention: false },
      { text: '@Payments', isMention: true },
      { text: ' and tell ', isMention: false },
      { text: '@Legal', isMention: true },
    ])
  })

  it('prefers the longest name when one bot name starts another', () => {
    expect(
      mentionSegments('Ask @Legal team', [
        { botId: 4, name: 'Legal' },
        { botId: 6, name: 'Legal team' },
      ])
    ).toEqual([
      { text: 'Ask ', isMention: false },
      { text: '@Legal team', isMention: true },
    ])
  })

  it('treats the characters of a name literally', () => {
    expect(mentionSegments('Ping @Ops (EU) and @Ops', [{ botId: 7, name: 'Ops (EU)' }])).toEqual([
      { text: 'Ping ', isMention: false },
      { text: '@Ops (EU)', isMention: true },
      { text: ' and @Ops', isMention: false },
    ])
  })
})
