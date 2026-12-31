import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({
  tool: vi.fn(options => options),
}))

vi.mock('../db/bot-skills.js', () => ({
  createBotSkill: vi.fn(),
  updateBotSkill: vi.fn(),
  deleteBotSkill: vi.fn(),
  getBotSkill: vi.fn(),
}))

const { createBotSkill, updateBotSkill, deleteBotSkill, getBotSkill } = await import('../db/bot-skills.js')
const { runAsImpersonation } = await import('../auth/impersonation.js')
const { buildBotSkillTools } = await import('./bot-skill-tools.js')

const SCOPE = { botId: 4, userId: 7 }
const SKILLS = [{ id: 3, name: 'disputes-summary', whenToUse: 'Weekly disputes summary.' }]
const CHAT = { botId: 4, memoryBotId: 4, userId: 7, botSkills: SKILLS, turnToolNames: () => ['save_skill'] }
const INPUT = {
  name: 'disputes-summary',
  whenToUse: '  When asked for the\n  weekly disputes summary.  ',
  instructions: '  1. Search the disputes of the week.\n2. Answer with a table.  ',
  replaces: null,
}
const SAVED = {
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  instructions: '1. Search the disputes of the week.\n2. Answer with a table.',
}

function names(context) {
  return buildBotSkillTools(context).map(candidate => candidate.name)
}

async function execute(name, input, context = CHAT) {
  const tool = buildBotSkillTools(context).find(candidate => candidate.name === name)

  return JSON.parse(await tool.execute(input))
}

beforeEach(() => {
  vi.clearAllMocks()
  createBotSkill.mockResolvedValue({ skill: { id: 5, name: 'disputes-summary' } })
})

describe('buildBotSkillTools', () => {
  it('lets the chat with the user load, save and forget the skills of the bot', () => {
    expect(names(CHAT)).toEqual(['load_skill', 'save_skill', 'forget_skill'])
  })

  it('lets the chat of a bot without skills only save one', () => {
    expect(names({ ...CHAT, botSkills: [] })).toEqual(['save_skill'])
  })

  it('lets a routine run or a request from another bot load the skills but not save or forget them', () => {
    expect(names({ ...CHAT, botId: null })).toEqual(['load_skill'])
  })

  it('adds nothing to a routine run or a request when the bot has no skills', () => {
    expect(names({ ...CHAT, botId: null, botSkills: [] })).toEqual([])
  })

  it('builds nothing without a bot', () => {
    expect(names({ botId: null, memoryBotId: null, userId: 7, botSkills: null })).toEqual([])
  })
})

describe('save_skill', () => {
  it('creates a new skill for the bot and its owner, with the text tidied up', async () => {
    const result = await execute('save_skill', INPUT)

    expect(result).toEqual({ name: 'disputes-summary', saved: true, replaced: null })
    expect(createBotSkill).toHaveBeenCalledTimes(1)
    expect(createBotSkill).toHaveBeenCalledWith(SCOPE, SAVED, { keep: 20 })
  })

  it('never overwrites a skill of the same name and says how to update it', async () => {
    createBotSkill.mockResolvedValue({ exists: true })

    const result = await execute('save_skill', INPUT)

    expect(result.error).toContain('You already have a skill named "disputes-summary", and it was not changed.')
    expect(result.error).toContain('call save_skill again with replaces set to "disputes-summary"')
  })

  it('refuses a new skill when the bot keeps 20 and tells the model what to do', async () => {
    createBotSkill.mockResolvedValue({ full: true })

    const result = await execute('save_skill', INPUT)

    expect(result.error).toContain('You already keep 20 skills, the most you can, and this one was not saved.')
    expect(result.error).toContain('tell the user that you cannot keep more skills')
  })

  it('updates the skill named in replaces, even when the bot keeps 20', async () => {
    updateBotSkill.mockResolvedValue({ skill: { id: 3, name: 'disputes-summary' } })

    const result = await execute('save_skill', { ...INPUT, replaces: ' disputes-summary ' })

    expect(result).toEqual({ name: 'disputes-summary', saved: true, replaced: 'disputes-summary' })
    expect(updateBotSkill).toHaveBeenCalledTimes(1)
    expect(updateBotSkill).toHaveBeenCalledWith('disputes-summary', SCOPE, SAVED)
    expect(createBotSkill).not.toHaveBeenCalled()
  })

  it('reports a skill to update that the bot does not have, such as one of another bot', async () => {
    updateBotSkill.mockResolvedValue(null)

    const result = await execute('save_skill', { ...INPUT, replaces: 'refunds-report' })

    expect(result.error).toBe('You have no skill named "refunds-report". The names are in the list of your skills.')
  })

  it('refuses to rename a skill to the name of another one', async () => {
    updateBotSkill.mockResolvedValue({ exists: true })

    const result = await execute('save_skill', { ...INPUT, name: 'refunds-report', replaces: 'disputes-summary' })

    expect(result.error).toBe(
      'You already have another skill named "refunds-report", so "disputes-summary" was not changed. Keep the name "disputes-summary" or pick one that is free.'
    )
  })

  it.each([
    ['uppercase letters', 'Disputes'],
    ['spaces', 'disputes summary'],
    ['more than 50 characters', 'a'.repeat(51)],
    ['nothing', '   '],
  ])('refuses a name with %s, the rule of the skills of the user', async (_case, name) => {
    const result = await execute('save_skill', { ...INPUT, name })

    expect(result.error).toContain('is not a valid skill name: use only lowercase letters, numbers and hyphens')
    expect(createBotSkill).not.toHaveBeenCalled()
  })

  it('refuses when to use longer than 300 characters or empty', async () => {
    expect((await execute('save_skill', { ...INPUT, whenToUse: 'a'.repeat(301) })).error).toBe(
      'When to use is too long (max 300 characters).'
    )
    expect((await execute('save_skill', { ...INPUT, whenToUse: '  ' })).error).toBe('When to use is required.')
    expect(createBotSkill).not.toHaveBeenCalled()
  })

  it('refuses instructions longer than the limit of the skills of the user, or empty', async () => {
    expect((await execute('save_skill', { ...INPUT, instructions: 'a'.repeat(50_001) })).error).toBe(
      'The text of the instructions is too long (max 50000 characters).'
    )
    expect((await execute('save_skill', { ...INPUT, instructions: ' ' })).error).toBe(
      'The text of the instructions is required.'
    )
    expect(createBotSkill).not.toHaveBeenCalled()
  })

  it('refuses to save once a tool that reads outside content ran in this turn, and says how to save it later', async () => {
    const context = { ...CHAT, turnToolNames: () => ['search_gmail_messages', 'save_skill'] }

    const result = await execute('save_skill', INPUT, context)

    expect(result.error).toContain('a skill can only be saved before any other tool runs in this turn')
    expect(result.error).toContain('"save it as a skill"')
    expect(createBotSkill).not.toHaveBeenCalled()
    expect(updateBotSkill).not.toHaveBeenCalled()
  })

  it('refuses to save after a tool call that came without a name', async () => {
    const result = await execute('save_skill', INPUT, { ...CHAT, turnToolNames: () => ['unknown', 'save_skill'] })

    expect(result.error).toContain('a skill can only be saved before any other tool runs in this turn')
    expect(createBotSkill).not.toHaveBeenCalled()
  })

  it('saves after only skill and memory tools ran in this turn', async () => {
    const context = { ...CHAT, turnToolNames: () => ['load_skill', 'save_memory', 'save_skill'] }

    expect(await execute('save_skill', INPUT, context)).toEqual({
      name: 'disputes-summary',
      saved: true,
      replaced: null,
    })
    expect(createBotSkill).toHaveBeenCalledTimes(1)
  })

  it('refuses to save when it cannot tell which tools ran in this turn', async () => {
    const result = await execute('save_skill', INPUT, { ...CHAT, turnToolNames: null })

    expect(result.error).toContain('a skill can only be saved before any other tool runs in this turn')
    expect(createBotSkill).not.toHaveBeenCalled()
  })

  it('refuses to save while an admin is viewing Soporti as the user', async () => {
    const result = await runAsImpersonation({ id: 1 }, () => execute('save_skill', INPUT))

    expect(result.error).toContain('cannot be saved, changed or forgotten while an admin is viewing Soporti')
    expect(createBotSkill).not.toHaveBeenCalled()
  })
})

describe('forget_skill', () => {
  it('forgets the skill of that name owned by the bot', async () => {
    deleteBotSkill.mockResolvedValue(true)

    expect(await execute('forget_skill', { skill: 'disputes-summary' })).toEqual({
      name: 'disputes-summary',
      forgotten: true,
    })
    expect(deleteBotSkill).toHaveBeenCalledTimes(1)
    expect(deleteBotSkill).toHaveBeenCalledWith('disputes-summary', SCOPE)
  })

  it('reports a skill the bot does not have', async () => {
    deleteBotSkill.mockResolvedValue(false)

    expect((await execute('forget_skill', { skill: 'refunds-report' })).error).toBe(
      'You have no skill named "refunds-report". The names are in the list of your skills.'
    )
  })

  it('refuses to forget while an admin is viewing Soporti as the user', async () => {
    const result = await runAsImpersonation({ id: 1 }, () => execute('forget_skill', { skill: 'disputes-summary' }))

    expect(result.error).toContain('while an admin is viewing Soporti as this user')
    expect(deleteBotSkill).not.toHaveBeenCalled()
  })
})

describe('load_skill', () => {
  it('returns the instructions saved now, read for the bot and its owner', async () => {
    getBotSkill.mockResolvedValue({ id: 3, ...SAVED })

    const result = await execute('load_skill', { skill: ' disputes-summary ' }, { ...CHAT, botId: null })

    expect(result).toEqual({ name: 'disputes-summary', instructions: SAVED.instructions })
    expect(getBotSkill).toHaveBeenCalledTimes(1)
    expect(getBotSkill).toHaveBeenCalledWith('disputes-summary', SCOPE)
  })

  it('reads the database on every call, so a changed skill is loaded in its new version', async () => {
    getBotSkill
      .mockResolvedValueOnce({ id: 3, ...SAVED })
      .mockResolvedValueOnce({ id: 3, ...SAVED, instructions: 'Answer with a list.' })
    const [load] = buildBotSkillTools(CHAT)

    await load.execute({ skill: 'disputes-summary' })
    const second = JSON.parse(await load.execute({ skill: 'disputes-summary' }))

    expect(second.instructions).toBe('Answer with a list.')
    expect(getBotSkill).toHaveBeenCalledTimes(2)
  })

  it('returns a clear error for a skill the bot does not have', async () => {
    getBotSkill.mockResolvedValue(null)

    expect((await execute('load_skill', { skill: 'refunds-report' })).error).toBe(
      'You have no skill named "refunds-report". The names are in the list of your skills.'
    )
  })

  it('still loads while an admin is viewing Soporti as the user', async () => {
    getBotSkill.mockResolvedValue({ id: 3, ...SAVED })

    const result = await runAsImpersonation({ id: 1 }, () => execute('load_skill', { skill: 'disputes-summary' }))

    expect(result.instructions).toBe(SAVED.instructions)
  })
})

describe('what the skill tools report to show the user', () => {
  it('reports each skill loaded, saved, changed or forgotten, by the name it has now', async () => {
    const onBotSkill = vi.fn()
    const context = { ...CHAT, onBotSkill }
    getBotSkill.mockResolvedValue({ id: 3, name: 'disputes-summary', instructions: 'Answer with a table.' })
    updateBotSkill.mockResolvedValue({ skill: { id: 3, name: 'weekly-disputes' } })
    deleteBotSkill.mockResolvedValue(true)

    await execute('load_skill', { skill: ' disputes-summary ' }, context)
    await execute('save_skill', INPUT, context)
    await execute('save_skill', { ...INPUT, name: 'weekly-disputes', replaces: 'disputes-summary' }, context)
    await execute('forget_skill', { skill: 'weekly-disputes' }, context)

    expect(onBotSkill.mock.calls).toEqual([
      [{ name: 'disputes-summary', action: 'used' }],
      [{ name: 'disputes-summary', action: 'saved' }],
      [{ name: 'weekly-disputes', action: 'updated' }],
      [{ name: 'weekly-disputes', action: 'forgotten' }],
    ])
  })

  it('reports nothing when the skill was missing, taken or refused', async () => {
    const onBotSkill = vi.fn()
    const context = { ...CHAT, onBotSkill }
    getBotSkill.mockResolvedValue(null)
    createBotSkill.mockResolvedValue({ exists: true })
    updateBotSkill.mockResolvedValue(null)
    deleteBotSkill.mockResolvedValue(false)

    await execute('load_skill', { skill: 'missing' }, context)
    await execute('save_skill', INPUT, context)
    await execute('save_skill', { ...INPUT, replaces: 'missing' }, context)
    await execute('forget_skill', { skill: 'missing' }, context)
    await runAsImpersonation({ id: 1 }, () => execute('forget_skill', { skill: 'disputes-summary' }, context))

    expect(onBotSkill).not.toHaveBeenCalled()
  })
})
