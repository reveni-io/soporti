import { describe, it, expect } from 'vitest'
import { botSkillLabels } from './bot-skill-labels.js'

describe('botSkillLabels', () => {
  it('names each skill once, in the order it first appeared, with the strongest thing done to it', () => {
    const parts = [
      { type: 'bot_skill', name: 'disputes-summary', action: 'updated' },
      { type: 'text', content: 'disputes-summary' },
      { type: 'bot_skill', name: 'refund-reply', action: 'used' },
      { type: 'bot_skill', name: 'disputes-summary', action: 'used' },
      { type: 'bot_skill', name: 'refund-reply', action: 'saved' },
    ]

    expect(botSkillLabels(parts)).toEqual([
      { name: 'disputes-summary', text: 'Changed skill' },
      { name: 'refund-reply', text: 'Saved skill' },
    ])
  })

  it('says a skill was forgotten even when it was used before in the same answer', () => {
    const parts = [
      { type: 'bot_skill', name: 'old-format', action: 'used' },
      { type: 'bot_skill', name: 'old-format', action: 'forgotten' },
    ]

    expect(botSkillLabels(parts)).toEqual([{ name: 'old-format', text: 'Forgot skill' }])
  })

  it('ignores a skill part with an action it does not know and the user skills launched with /', () => {
    const parts = [
      { type: 'bot_skill', name: 'disputes-summary', action: 'renamed' },
      { type: 'skill', skillId: 5, name: 'report' },
    ]

    expect(botSkillLabels(parts)).toEqual([])
  })
})
