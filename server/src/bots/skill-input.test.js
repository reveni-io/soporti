import { describe, it, expect } from 'vitest'
import { parseBotSkill } from './skill-input.js'

const SKILL = {
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  instructions: '1. Search the disputes.\n2. Answer with a table.',
}

describe('parseBotSkill', () => {
  it('returns the skill with its text tidied up', () => {
    const parsed = parseBotSkill({
      name: '  disputes-summary ',
      whenToUse: ' When asked\n for the weekly   disputes summary. ',
      instructions: '\n1. Search the disputes.\n2. Answer with a table.\n',
    })

    expect(parsed).toEqual({ value: SKILL })
  })

  it('refuses a name outside lowercase letters, numbers and hyphens, or longer than 50 characters', () => {
    expect(parseBotSkill({ ...SKILL, name: 'Disputes Summary' })).toEqual({
      error:
        '"Disputes Summary" is not a valid skill name: use only lowercase letters, numbers and hyphens, at most 50 characters.',
    })
    expect(parseBotSkill({ ...SKILL, name: 'a'.repeat(51) }).error).toContain('is not a valid skill name')
  })

  it('refuses when to use longer than 300 characters or empty', () => {
    expect(parseBotSkill({ ...SKILL, whenToUse: 'a'.repeat(301) })).toEqual({
      error: 'When to use is too long (max 300 characters).',
    })
    expect(parseBotSkill({ ...SKILL, whenToUse: '   ' })).toEqual({ error: 'When to use is required.' })
  })

  it('refuses instructions longer than the limit of the skills of the user, or empty', () => {
    expect(parseBotSkill({ ...SKILL, instructions: 'a'.repeat(50_001) })).toEqual({
      error: 'The text of the instructions is too long (max 50000 characters).',
    })
    expect(parseBotSkill({ ...SKILL, instructions: '' })).toEqual({
      error: 'The text of the instructions is required.',
    })
  })

  it('refuses fields that are missing or not text, as a request body can send them', () => {
    expect(parseBotSkill(undefined).error).toContain('is not a valid skill name')
    expect(parseBotSkill({ ...SKILL, name: 42 }).error).toContain('is not a valid skill name')
    expect(parseBotSkill({ ...SKILL, whenToUse: ['Weekly.'] })).toEqual({ error: 'When to use is required.' })
    expect(parseBotSkill({ ...SKILL, instructions: null })).toEqual({
      error: 'The text of the instructions is required.',
    })
  })
})
