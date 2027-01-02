import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@openai/agents', () => ({
  run: vi.fn(),
  withTrace: vi.fn((_name, runAgent) => runAgent()),
}))
vi.mock('../config.js', () => ({ default: { schedules: { maxTurns: 30 } } }))
vi.mock('../llm/model.js', () => ({ resolveModelForAgent: vi.fn() }))
vi.mock('../agent/assistant.js', () => ({ createAgent: vi.fn() }))
vi.mock('../db/users.js', () => ({ getCustomInstructions: vi.fn() }))
vi.mock('../db/agent-runs.js', () => ({ recordAgentRun: vi.fn() }))

const { run, withTrace } = await import('@openai/agents')
const { createAgent } = await import('../agent/assistant.js')
const { getCustomInstructions } = await import('../db/users.js')
const { loadCustomInstructions, runUnattended } = await import('./unattended-run.js')

const TASK = {
  sources: ['yolo'],
  profile: 'tech',
  userId: 7,
  timezone: 'Europe/Madrid',
  bot: { name: 'Ticket triager', description: 'Triage tickets.' },
  customInstructions: null,
  input: 'Review the new tickets.',
  question: 'Review the new tickets.',
}

beforeEach(() => {
  vi.clearAllMocks()
  createAgent.mockResolvedValue({ name: 'agent', clone: vi.fn() })
  run.mockResolvedValue({
    finalOutput: 'Closed 3 tickets.',
    newItems: [{ type: 'tool_call_item', rawItem: { name: 'zendesk_search_tickets', arguments: '{}' } }],
  })
})

describe('runUnattended', () => {
  it('builds an unattended agent with the role of the bot and runs it without a session', async () => {
    await runUnattended(TASK, { conversationId: 'bot-conversation' })

    expect(createAgent).toHaveBeenCalledWith(['yolo'], 'tech', {
      customInstructions: '',
      userId: 7,
      onNestedToolCall: expect.any(Function),
      onNestedUsage: expect.any(Function),
      guardCases: null,
      unattended: true,
      timezone: 'Europe/Madrid',
      bot: { name: 'Ticket triager', description: 'Triage tickets.' },
      channel: 'bots',
      askBot: null,
      handlingRequest: null,
      botRoutines: null,
      gmailWrites: [],
      onBotSkill: expect.any(Function),
      hasNoTools: false,
      keepsEveryRepo: false,
    })
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ name: 'agent' }), 'Review the new tickets.', {
      maxTurns: 30,
      session: undefined,
      toolNotFoundBehavior: 'return_error_to_model',
      tracing: { includeTaskAndTurnSpans: false },
      errorHandlers: { maxTurns: expect.any(Function) },
    })
    expect(withTrace).toHaveBeenCalledWith('Agent workflow', expect.any(Function), {
      metadata: { sessionId: 'bot-conversation', userId: '7', question: 'Review the new tickets.' },
    })
  })

  it('returns what the gmail write tools of this run recorded, subagents included', async () => {
    createAgent.mockImplementation(async (_sources, _profile, options) => {
      options.gmailWrites.push({ action: 'send', threadId: 't1', ok: false })
      return { name: 'agent', clone: vi.fn() }
    })

    const outcome = await runUnattended(TASK, { conversationId: 'bot-conversation' })
    const next = await runUnattended(TASK, { conversationId: 'bot-conversation' })

    expect(outcome.gmailWrites).toEqual([{ action: 'send', threadId: 't1', ok: false }])
    expect(next.gmailWrites).toEqual([{ action: 'send', threadId: 't1', ok: false }])
    expect(next.gmailWrites).not.toBe(outcome.gmailWrites)
  })

  it('returns each skill the run used, saved, changed or forgot once, as parts in the order they happened', async () => {
    createAgent.mockImplementation(async (_sources, _profile, { onBotSkill }) => {
      onBotSkill({ name: 'ticket-triage', action: 'used' })
      onBotSkill({ name: 'refund-reply', action: 'used' })
      onBotSkill({ name: 'ticket-triage', action: 'used' })
      return { name: 'agent', clone: vi.fn() }
    })

    const outcome = await runUnattended(TASK, { conversationId: 'bot-conversation' })

    expect(outcome.botSkills).toEqual([
      { type: 'bot_skill', name: 'ticket-triage', action: 'used' },
      { type: 'bot_skill', name: 'refund-reply', action: 'used' },
    ])
  })

  it('returns no skill when the run used none', async () => {
    const outcome = await runUnattended(TASK, { conversationId: 'bot-conversation' })

    expect(outcome.botSkills).toEqual([])
  })

  it('hands the agent the way to ask other bots, to run their routines and the request it handles', async () => {
    const askBot = vi.fn()
    const botRoutines = { list: vi.fn(), launch: vi.fn() }
    const handlingRequest = { onRoutineChanged: vi.fn() }

    await runUnattended({ ...TASK, askBot, botRoutines, handlingRequest }, { conversationId: 'bot-conversation' })

    expect(createAgent).toHaveBeenCalledTimes(1)
    expect(createAgent).toHaveBeenCalledWith(
      ['yolo'],
      'tech',
      expect.objectContaining({ askBot, botRoutines, handlingRequest })
    )
  })

  it('runs a copy of the agent without write tools or subagents when a structured output is asked for', async () => {
    const readOnly = { name: 'read-only agent' }
    const clone = vi.fn().mockReturnValue(readOnly)
    createAgent.mockResolvedValue({
      name: 'agent',
      tools: [
        { name: 'zendesk_get_ticket' },
        { name: 'zendesk_post_internal_note' },
        { name: 'post_slack_message' },
        { name: 'ask_billing_expert' },
      ],
      clone,
    })
    const schema = { parse: vi.fn() }
    run.mockResolvedValue({ finalOutput: { tickets: [] }, newItems: [] })

    const { result } = await runUnattended({ ...TASK, readOnlyOutputType: schema })

    expect(clone).toHaveBeenCalledWith({ tools: [{ name: 'zendesk_get_ticket' }], outputType: schema })
    expect(run.mock.calls[0][0]).toBe(readOnly)
    expect(result.finalOutput).toEqual({ tickets: [] })
  })

  it('builds the agent with no tools at all when the task asks for none, so its prompt names none either', async () => {
    const bare = { name: 'bare agent' }
    const clone = vi.fn().mockReturnValue(bare)
    createAgent.mockResolvedValue({ name: 'agent', tools: [], clone })
    const schema = { parse: vi.fn() }
    run.mockResolvedValue({ finalOutput: { reply: 'Shorter.' }, newItems: [] })

    await runUnattended({ ...TASK, readOnlyOutputType: schema, hasNoTools: true })

    expect(createAgent).toHaveBeenCalledTimes(1)
    expect(createAgent).toHaveBeenCalledWith(['yolo'], 'tech', expect.objectContaining({ hasNoTools: true }))
    expect(clone).toHaveBeenCalledTimes(1)
    expect(clone).toHaveBeenCalledWith({ tools: [], outputType: schema })
    expect(run.mock.calls[0][0]).toBe(bare)
  })

  it('tells the agent to keep every repository when the task asks for it', async () => {
    await runUnattended({ ...TASK, sources: ['integration:notion'], keepsEveryRepo: true })

    expect(createAgent).toHaveBeenCalledTimes(1)
    expect(createAgent).toHaveBeenCalledWith(
      ['integration:notion'],
      'tech',
      expect.objectContaining({ keepsEveryRepo: true })
    )
  })

  it('returns the bare answer apart from the text with the consulted sources', async () => {
    const outcome = await runUnattended(TASK)

    expect(outcome.answer).toBe('Closed 3 tickets.')
    expect(outcome.text).toBe('Closed 3 tickets.\n\n---\n_Sources consulted: Zendesk_')
    expect(outcome.wrappedUp).toBe(false)
  })

  it('credits what a specialist consulted and spent to the run', async () => {
    const { recordAgentRun } = await import('../db/agent-runs.js')
    run.mockImplementation(async () => {
      const [, , options] = createAgent.mock.calls[0]
      options.onNestedToolCall({ name: 'search_notion_pages', arguments: '{}' })
      options.onNestedUsage({ requests: 1, inputTokens: 100, outputTokens: 10 })
      return { finalOutput: 'Found it.', newItems: [] }
    })

    const outcome = await runUnattended(TASK)

    expect(outcome.text).toBe('Found it.\n\n---\n_Sources consulted: Notion_')
    expect(recordAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({ tools: ['search_notion_pages'], usage: expect.objectContaining({ inputTokens: 100 }) })
    )
  })

  it('throws when the answer is empty', async () => {
    run.mockResolvedValue({ finalOutput: '' })

    await expect(runUnattended(TASK)).rejects.toThrow('The assistant returned an empty answer.')
  })
})

describe('loadCustomInstructions', () => {
  it('returns the instructions of the user', async () => {
    getCustomInstructions.mockResolvedValue('Be brief.')

    expect(await loadCustomInstructions(7)).toBe('Be brief.')
    expect(getCustomInstructions).toHaveBeenCalledWith(7)
  })

  it('logs and returns null when they cannot be loaded', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    getCustomInstructions.mockRejectedValue(new Error('db down'))

    expect(await loadCustomInstructions(7)).toBeNull()
    expect(consoleError).toHaveBeenCalledWith('[schedules] Failed to load custom instructions:', 'db down')
    consoleError.mockRestore()
  })
})
