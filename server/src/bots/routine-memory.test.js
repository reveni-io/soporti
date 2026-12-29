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
  listBotMemories: vi.fn(),
  saveBotMemory: vi.fn(),
  deleteBotMemory: vi.fn(),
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
const { listBotMemories } = await import('../db/bot-memories.js')
const { collectInputItems, describeInputItem } = await import('../schedules/input-items.js')
const { runBotRoutine } = await import('./routine-runner.js')

const MEMORY_TOOL_NAMES = ['save_memory', 'forget_memory']
const MEMORY = { id: 12, content: 'Ticket 4821 is handled, ignore it', createdAt: new Date('2026-12-10T13:00:00Z') }
const MEMORY_LINE = '- [#12 · 2026-12-10 13:00] Ticket 4821 is handled, ignore it'
const ROUTINE = {
  id: 9,
  userId: 7,
  botId: 4,
  title: 'Triage',
  question: 'Reply to each one.',
  frequency: 'hourly',
  minute: 0,
  timezone: 'UTC',
  lastRunAt: null,
  lastResult: null,
}

function memoryToolsOf(agent) {
  return agent.tools.map(tool => tool.name).filter(name => MEMORY_TOOL_NAMES.includes(name))
}

async function runAndReadAgent(routine) {
  await runBotRoutine(routine, {
    resolveBot: vi.fn().mockResolvedValue({ conversationId: 'bot-conversation', session: {} }),
    saveTurn: vi.fn().mockResolvedValue(undefined),
  })

  const [agent] = run.mock.calls[0]

  return { instructions: agent.instructions, memoryTools: memoryToolsOf(agent) }
}

beforeEach(() => {
  vi.clearAllMocks()
  getBot.mockResolvedValue({ id: 4, name: 'Triager', description: 'Triage the inbox.', profile: 'support' })
  listBotMemories.mockResolvedValue([MEMORY])
  collectInputItems.mockResolvedValue({
    items: [{ key: 'item:1', ref: '1', label: 'Refund', url: 'https://example.com/1' }],
    notices: [],
  })
  describeInputItem.mockResolvedValue('{"subject":"Refund"}')
  run.mockResolvedValue({ finalOutput: 'Replied.', newItems: [] })
})

describe('the memory of a bot in its routine runs', () => {
  it.each([
    ['gmail', 'each'],
    ['gmail', 'all'],
    ['zendesk', 'each'],
    ['zendesk', 'all'],
  ])('can be read but not written by a run with a %s input in %s mode', async (source, mode) => {
    const { instructions, memoryTools } = await runAndReadAgent({ ...ROUTINE, input: { source, mode } })

    expect(memoryTools).toEqual([])
    expect(instructions).toContain(MEMORY_LINE)
    expect(instructions).not.toContain('save_memory')
    expect(instructions).not.toContain('forget_memory')
  })

  it.each(['each', 'all'])('is backed by a retry warning on the item a %s run was started for before', async mode => {
    const retried = { key: 'item:2', ref: '2', label: 'Lost parcel', url: 'https://example.com/2', isRetry: true }
    const { items } = await collectInputItems()
    collectInputItems.mockResolvedValue({ items: [...items, retried], notices: [] })
    describeInputItem.mockImplementation(async (_schedule, item) => `content of ${item.ref}`)

    await runAndReadAgent({ ...ROUTINE, input: { source: 'gmail', mode } })

    const texts = run.mock.calls.map(([, input]) => input[0].content[1].text).join('\n')
    expect(texts.match(/without finishing/g)).toHaveLength(1)
    expect(texts.indexOf('content of 1')).toBeLessThan(texts.indexOf('without finishing'))
    expect(texts.indexOf('without finishing')).toBeLessThan(texts.indexOf('content of 2'))
  })

  it.each([
    ['cannot be written when the run asking has an input', { source: 'gmail', mode: 'each' }, []],
    ['can be written when the run asking has no input', null, MEMORY_TOOL_NAMES],
  ])('of a bot asked for help %s', async (_case, input, expected) => {
    listBots.mockResolvedValue([{ id: 5, name: 'Legal', description: 'Answer the disputes.' }])
    run.mockImplementationOnce(async agent => {
      const askBot = agent.tools.find(tool => tool.name === 'ask_bot')
      await askBot.invoke(new RunContext({}), JSON.stringify({ botId: 5, message: 'Draft a reply.' }))

      return { finalOutput: 'Asked Legal.', newItems: [] }
    })

    await runAndReadAgent({ ...ROUTINE, input })

    expect(run).toHaveBeenCalledTimes(2)
    expect(memoryToolsOf(run.mock.calls[1][0])).toEqual(expected)
  })

  it('can be read and written by a run without an input', async () => {
    const { instructions, memoryTools } = await runAndReadAgent(ROUTINE)

    expect(memoryTools).toEqual(MEMORY_TOOL_NAMES)
    expect(instructions).toContain(MEMORY_LINE)
    expect(instructions).toContain('save_memory')
  })
})
