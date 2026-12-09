import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({
  Agent: class Agent {
    constructor(options) {
      Object.assign(this, options)
    }
  },
  run: vi.fn(),
}))
vi.mock('../llm/model.js', () => ({ resolveModelForAgent: vi.fn() }))
vi.mock('../agent/routine-tools.js', () => ({ buildCreateRoutineTool: vi.fn() }))
vi.mock('../db/routines.js', () => ({ listRoutines: vi.fn() }))
vi.mock('../agent/run-tracking.js', () => ({ traceAgentRun: vi.fn((_trace, runAgent) => runAgent()) }))

const { run } = await import('@openai/agents')
const { traceAgentRun } = await import('../agent/run-tracking.js')
const { resolveModelForAgent } = await import('../llm/model.js')
const { buildCreateRoutineTool } = await import('../agent/routine-tools.js')
const { listRoutines } = await import('../db/routines.js')
const { generateGreeting } = await import('./greeting.js')

const BOT = { id: 4, name: 'Ticket triager', description: 'Triage the new Zendesk tickets.', profile: 'tech' }
const OWNER = { userId: 7, timezone: 'Europe/Madrid' }
const FALLBACK = "Hi! I'm Ticket triager. Tell me what you need and I'll get on it."
const CREATE_ROUTINE_TOOL = { name: 'create_routine' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  resolveModelForAgent.mockResolvedValue({ model: 'gpt-test', modelSettings: { reasoning: { effort: 'low' } } })
  run.mockResolvedValue({ finalOutput: '  Hi, I am Ticket triager. Shall we look at today’s tickets?  ' })
  buildCreateRoutineTool.mockReturnValue(CREATE_ROUTINE_TOOL)
  listRoutines.mockResolvedValue([])
})

describe('generateGreeting', () => {
  it('lets the greeting agent create routines in the user time zone before it introduces itself', async () => {
    const greeting = await generateGreeting(BOT, OWNER)

    expect(greeting).toBe('Hi, I am Ticket triager. Shall we look at today’s tickets?')
    expect(resolveModelForAgent).toHaveBeenCalledWith({ channel: 'bots' })
    expect(buildCreateRoutineTool).toHaveBeenCalledTimes(1)
    expect(buildCreateRoutineTool).toHaveBeenCalledWith({
      botId: 4,
      userId: 7,
      timezone: 'Europe/Madrid',
      profile: 'tech',
    })
    expect(run).toHaveBeenCalledTimes(1)
    const [agent, input, options] = run.mock.calls[0]
    expect(agent).toMatchObject({
      name: 'Ticket triager',
      model: 'gpt-test',
      modelSettings: { reasoning: { effort: 'low' } },
    })
    expect(agent.tools).toEqual([CREATE_ROUTINE_TOOL])
    expect(agent.instructions).toContain('> Triage the new Zendesk tickets.')
    expect(agent.instructions).toContain('in Europe/Madrid')
    expect(input).toBe('(You were just created. Introduce yourself.)')
    expect(options).toEqual({
      maxTurns: 4,
      toolNotFoundBehavior: 'return_error_to_model',
      tracing: { includeTaskAndTurnSpans: false },
    })
    expect(traceAgentRun).toHaveBeenCalledTimes(1)
    expect(traceAgentRun).toHaveBeenCalledWith(
      { name: 'Ticket triager', channel: 'bot_greeting', userId: 7 },
      expect.any(Function)
    )
  })

  it('falls back to UTC and says so when the time zone of the user is not known', async () => {
    await generateGreeting(BOT, { userId: 7, timezone: null })

    expect(buildCreateRoutineTool).toHaveBeenCalledWith({ botId: 4, userId: 7, timezone: 'UTC', profile: 'tech' })
    const [agent] = run.mock.calls[0]
    expect(agent.instructions).toContain("The user's own time zone is not known")
  })

  it('falls back to a plain greeting when the agent fails and created no routine', async () => {
    run.mockRejectedValue(new Error('model unavailable'))

    expect(await generateGreeting(BOT, OWNER)).toBe(FALLBACK)
    expect(console.error).toHaveBeenCalledWith('[bots] Failed to write the greeting of bot 4:', expect.any(Error))
    expect(listRoutines).toHaveBeenCalledTimes(1)
    expect(listRoutines).toHaveBeenCalledWith({ botId: 4, userId: 7 })
  })

  it('lists the routines already created when the agent fails afterwards', async () => {
    run.mockRejectedValue(new Error('max turns exceeded'))
    listRoutines.mockResolvedValue([
      { title: 'Stock check', frequency: 'hourly', minute: 0, hour: null, timezone: 'Europe/Madrid' },
    ])

    const greeting = await generateGreeting(BOT, OWNER)

    expect(greeting).toContain(FALLBACK)
    expect(greeting).toContain('I set up these routines from your description:')
    expect(greeting).toContain('- **Stock check**: every hour at :00 (Europe/Madrid)')
  })

  it('falls back to a plain greeting when the routines cannot be loaded either', async () => {
    run.mockRejectedValue(new Error('model unavailable'))
    listRoutines.mockRejectedValue(new Error('database down'))

    expect(await generateGreeting(BOT, OWNER)).toBe(FALLBACK)
    expect(console.error).toHaveBeenCalledWith(
      '[bots] Failed to load the routines of bot 4 for its fallback greeting:',
      expect.any(Error)
    )
  })

  it('falls back to a plain greeting when the agent answers with nothing', async () => {
    run.mockResolvedValue({ finalOutput: '   ' })

    expect(await generateGreeting(BOT, OWNER)).toBe(FALLBACK)
    expect(console.error).toHaveBeenCalledWith('[bots] The greeting of bot 4 came back empty.')
  })

  it('falls back when the model cannot be resolved', async () => {
    resolveModelForAgent.mockRejectedValue(new Error('not configured'))

    expect(await generateGreeting(BOT, OWNER)).toBe(FALLBACK)
    expect(run).not.toHaveBeenCalled()
  })

  it('falls back when the answer is not text', async () => {
    run.mockResolvedValue({ finalOutput: { greeting: 'hi' } })

    expect(await generateGreeting(BOT, OWNER)).toBe(FALLBACK)
  })
})
