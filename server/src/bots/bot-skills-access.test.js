import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', async importOriginal => ({
  ...(await importOriginal()),
  run: vi.fn(),
  withTrace: vi.fn((_name, runAgent) => runAgent()),
}))
vi.mock('../db/index.js', () => {
  const emptyQuery = new Proxy(() => {}, {
    get: (_target, property) => (property === 'then' ? resolve => resolve([]) : emptyQuery),
    apply: () => emptyQuery,
  })

  return { getDb: () => emptyQuery }
})
vi.mock('../db/bots.js', () => ({ getBot: vi.fn(), incrementBotUnread: vi.fn(), listBots: vi.fn(async () => []) }))
vi.mock('../db/bot-memories.js', () => ({
  listBotMemories: vi.fn(async () => []),
  saveBotMemory: vi.fn(),
  deleteBotMemory: vi.fn(),
}))
vi.mock('../db/bot-skills.js', () => ({
  listBotSkills: vi.fn(),
  getBotSkill: vi.fn(),
  createBotSkill: vi.fn(),
  updateBotSkill: vi.fn(),
  deleteBotSkill: vi.fn(),
}))
vi.mock('../llm/model.js', () => ({
  cacheBreakpoint: vi.fn(async () => ({})),
  resolveModelForAgent: vi.fn(async () => ({ model: 'test-model', modelSettings: {} })),
  withToolSearch: vi.fn(async tools => tools),
}))
vi.mock('../agent/repo-catalog.js', () => ({ buildRepoCatalogPrompt: vi.fn(async () => '') }))
vi.mock('../schedules/input-items.js', async importOriginal => ({
  ...(await importOriginal()),
  collectInputItems: vi.fn(),
  describeInputItem: vi.fn(),
}))
vi.mock('../push/notify.js', async importOriginal => ({ ...(await importOriginal()), notifyUser: vi.fn() }))

const { run, RunContext } = await import('@openai/agents')
const { getBot, listBots } = await import('../db/bots.js')
const { listBotSkills, getBotSkill } = await import('../db/bot-skills.js')
const { collectInputItems, describeInputItem } = await import('../schedules/input-items.js')
const { runBotRoutine } = await import('./routine-runner.js')

const SKILL_TOOL_NAMES = ['load_skill', 'save_skill', 'forget_skill']
const SKILL = { id: 3, name: 'disputes-summary', whenToUse: 'When asked for the weekly disputes summary.' }
const ROUTINE = {
  id: 9,
  userId: 7,
  botId: 4,
  title: 'Disputes',
  question: 'Summarize the disputes of the week.',
  frequency: 'weekly',
  minute: 0,
  timezone: 'UTC',
  lastRunAt: null,
  lastResult: null,
}

function skillToolsOf(agent) {
  return agent.tools.map(tool => tool.name).filter(name => SKILL_TOOL_NAMES.includes(name))
}

function runRoutine(routine) {
  return runBotRoutine(routine, {
    resolveBot: vi.fn().mockResolvedValue({ conversationId: 'bot-conversation', session: {} }),
    saveTurn: vi.fn().mockResolvedValue(undefined),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  getBot.mockImplementation(async id => ({
    id,
    name: `Bot ${id}`,
    description: 'Handle the disputes.',
    profile: 'support',
  }))
  listBotSkills.mockResolvedValue([SKILL])
  collectInputItems.mockResolvedValue({
    items: [{ key: 'item:1', ref: '1', label: 'Dispute', url: 'https://example.com/1' }],
    notices: [],
  })
  describeInputItem.mockResolvedValue('{"subject":"Dispute"}')
  run.mockResolvedValue({ finalOutput: 'Summarized.', newItems: [] })
})

describe('the skills of a bot outside its chat with the user', () => {
  it.each([
    ['without an input', null],
    ['with an input', { source: 'gmail', mode: 'each' }],
  ])('can be loaded but not saved or forgotten by a routine run %s', async (_case, input) => {
    await runRoutine({ ...ROUTINE, input })

    expect(run).toHaveBeenCalledTimes(1)
    const [agent] = run.mock.calls[0]
    expect(skillToolsOf(agent)).toEqual(['load_skill'])
    expect(agent.instructions).toContain('- **disputes-summary**: When asked for the weekly disputes summary.')
    expect(agent.instructions).toContain('In this run you can load your skills but not save, change or forget any.')
  })

  it('can be loaded but not saved or forgotten by the bot a request is sent to', async () => {
    listBots.mockResolvedValue([{ id: 5, name: 'Legal', description: 'Answer the disputes.' }])
    run.mockImplementationOnce(async agent => {
      const askBot = agent.tools.find(tool => tool.name === 'ask_bot')
      await askBot.invoke(new RunContext({}), JSON.stringify({ botId: 5, message: 'Summarize the disputes.' }))

      return { finalOutput: 'Asked Legal.', newItems: [] }
    })

    await runRoutine(ROUTINE)

    expect(run).toHaveBeenCalledTimes(2)
    expect(listBotSkills.mock.calls).toEqual([[{ botId: 4, userId: 7 }], [{ botId: 5, userId: 7 }]])
    expect(skillToolsOf(run.mock.calls[1][0])).toEqual(['load_skill'])
  })

  it('hands a routine run the instructions saved now when it loads a skill', async () => {
    const outputs = []
    getBotSkill.mockResolvedValue({ ...SKILL, instructions: '1. Search the disputes.\n2. Answer with a table.' })
    run.mockImplementationOnce(async agent => {
      const load = agent.tools.find(tool => tool.name === 'load_skill')
      outputs.push(await load.invoke(new RunContext({}), JSON.stringify({ skill: 'disputes-summary' })))

      return { finalOutput: 'Summarized.', newItems: [] }
    })

    await runRoutine(ROUTINE)

    expect(getBotSkill).toHaveBeenCalledTimes(1)
    expect(getBotSkill).toHaveBeenCalledWith('disputes-summary', { botId: 4, userId: 7 })
    expect(outputs.map(output => JSON.parse(output))).toEqual([
      { name: 'disputes-summary', instructions: '1. Search the disputes.\n2. Answer with a table.' },
    ])
  })

  it('adds no skill tool to a routine run of a bot without skills', async () => {
    listBotSkills.mockResolvedValue([])

    await runRoutine(ROUTINE)

    expect(run).toHaveBeenCalledTimes(1)
    const [agent] = run.mock.calls[0]
    expect(skillToolsOf(agent)).toEqual([])
    expect(agent.instructions).not.toContain('skill')
  })
})
