import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../db/bot-skills.js', () => ({ getBotSkill: vi.fn() }))

const { getBotSkill } = await import('../db/bot-skills.js')
const { describeMissingSkills, findSkillCommands, loadRoutineSkills, usedSkillEvents } =
  await import('./routine-skills.js')

const REFUND = { id: 3, name: 'refund-reply', instructions: 'Refund orders of more than $50.' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('findSkillCommands', () => {
  it.each([
    ['/refund-reply on the new emails', 'at the start'],
    ['Answer the new emails with /refund-reply', 'after a space, at the end'],
    ['Answer the new emails\n/refund-reply', 'at the start of a line'],
    ['Answer them (/refund-reply) today', 'between parentheses'],
    ['Answer them with "/refund-reply".', 'between quotes, before a full stop'],
    ['Answer them with `/refund-reply`, then stop', 'between backticks, before a comma'],
    ['Use /refund-reply: then report', 'before a colon'],
  ])('finds a skill name written as /name %#, %s', instruction => {
    expect(findSkillCommands(instruction)).toEqual(['refund-reply'])
  })

  it.each([
    ['Call /api/orders and report', 'a path'],
    ['Read https://example.com/refund-reply first', 'a link'],
    ['Refund y/o exchange', 'a slash between words'],
    ['Use /Refund-reply', 'a name with capitals'],
    [`Use /${'a'.repeat(51)}`, 'a name over 50 characters'],
    ['Use /refund_reply', 'a name with an underscore'],
    ['Use /', 'a slash alone'],
  ])('does not take %s for a skill (%s)', instruction => {
    expect(findSkillCommands(instruction)).toEqual([])
  })

  it('keeps each name once, in the order the instruction names them', () => {
    expect(findSkillCommands('Use /triage, then /refund-reply and /triage again.')).toEqual(['triage', 'refund-reply'])
  })

  it('keeps at most ten names', () => {
    const instruction = Array.from({ length: 12 }, (_, index) => `/skill-${index}`).join(' ')

    expect(findSkillCommands(instruction)).toEqual(Array.from({ length: 10 }, (_, index) => `skill-${index}`))
  })
})

describe('loadRoutineSkills', () => {
  it('reads each named skill from the bot of the routine and lists the ones it does not have', async () => {
    getBotSkill.mockImplementation(async name => (name === 'refund-reply' ? REFUND : null))

    const named = await loadRoutineSkills({ question: 'Use /refund-reply and /old-triage.', botId: 4, userId: 7 })

    expect(named).toEqual({ skills: [REFUND], missing: ['old-triage'] })
    expect(getBotSkill).toHaveBeenCalledTimes(2)
    expect(getBotSkill).toHaveBeenNthCalledWith(1, 'refund-reply', { botId: 4, userId: 7 })
    expect(getBotSkill).toHaveBeenNthCalledWith(2, 'old-triage', { botId: 4, userId: 7 })
  })

  it('reads nothing when the instruction names no skill', async () => {
    expect(await loadRoutineSkills({ question: 'Check /api/orders.', botId: 4, userId: 7 })).toEqual({
      skills: [],
      missing: [],
    })
    expect(getBotSkill).not.toHaveBeenCalled()
  })
})

describe('describeMissingSkills', () => {
  it('adds one line per skill the routine names and the bot does not have', () => {
    expect(describeMissingSkills(['old-triage', 'refunds'])).toBe(
      '\n\n_The routine names /old-triage, but this bot has no skill with that name: it may have been forgotten or renamed._\n\n_The routine names /refunds, but this bot has no skill with that name: it may have been forgotten or renamed._'
    )
  })

  it('adds nothing when every skill was found', () => {
    expect(describeMissingSkills([])).toBe('')
  })
})

describe('usedSkillEvents', () => {
  it('reports each loaded skill as used, as if the bot had loaded it itself', () => {
    expect(usedSkillEvents([REFUND])).toEqual([{ name: 'refund-reply', action: 'used' }])
  })
})
