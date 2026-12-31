import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../db/bots.js', () => ({ getBot: vi.fn(), incrementBotUnread: vi.fn() }))
vi.mock('../db/routines.js', () => ({ storeRoutineResult: vi.fn() }))
vi.mock('../schedules/unattended-run.js', async importOriginal => ({
  ...(await importOriginal()),
  loadCustomInstructions: vi.fn(),
  runUnattended: vi.fn(),
}))
vi.mock('../schedules/input-items.js', () => ({ collectInputItems: vi.fn(), hasInputToReport: vi.fn() }))
vi.mock('../schedules/input-run.js', () => ({ runInputItems: vi.fn() }))
vi.mock('../push/notify.js', async importOriginal => ({ ...(await importOriginal()), notifyUser: vi.fn() }))
vi.mock('./bot-requests.js', () => ({ bindBotRequests: vi.fn() }))
vi.mock('./routine-launches.js', () => ({ bindRoutineLaunches: vi.fn() }))
vi.mock('../db/bot-skills.js', () => ({ getBotSkill: vi.fn() }))

const { getBot, incrementBotUnread } = await import('../db/bots.js')
const { storeRoutineResult } = await import('../db/routines.js')
const { loadCustomInstructions, runUnattended } = await import('../schedules/unattended-run.js')
const { notifyUser } = await import('../push/notify.js')
const { bindBotRequests } = await import('./bot-requests.js')
const { bindRoutineLaunches } = await import('./routine-launches.js')
const { collectInputItems, hasInputToReport } = await import('../schedules/input-items.js')
const { runInputItems } = await import('../schedules/input-run.js')
const { getBotSkill } = await import('../db/bot-skills.js')
const { runBotRoutine } = await import('./routine-runner.js')

const NOW = new Date('2026-11-17T16:00:30Z')
const BOT = { id: 4, name: 'Ticket triager', description: 'Triage the new Zendesk tickets.', profile: 'tech' }
const SESSION = { id: 'bot-session' }
const TRIAGE_SKILL = { id: 3, name: 'ticket-triage', instructions: 'Tag as urgent any refund of more than $50.' }
const MISSING_NOTICE =
  '\n\n_The routine names /old-triage, but this bot has no skill with that name: it may have been forgotten or renamed._'

const ROUTINE = {
  id: 9,
  userId: 7,
  botId: 4,
  title: 'Ticket triage',
  question: 'Review the new Zendesk tickets and tag the urgent ones.',
  sources: ['yolo'],
  profile: 'support',
  frequency: 'weekdays',
  minute: 0,
  hour: 17,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
  lastRunAt: new Date('2026-11-16T16:00:00Z'),
  lastResult: 'Two urgent tickets, both tagged.',
}

function makeStore() {
  return {
    resolveBot: vi.fn().mockResolvedValue({ conversationId: 'bot-conversation', session: SESSION }),
    saveTurn: vi.fn().mockResolvedValue(undefined),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  getBot.mockResolvedValue(BOT)
  incrementBotUnread.mockResolvedValue(undefined)
  storeRoutineResult.mockResolvedValue(undefined)
  loadCustomInstructions.mockResolvedValue('Be brief.')
  notifyUser.mockResolvedValue(1)
  runUnattended.mockResolvedValue({
    answer: 'Three new tickets, one urgent.',
    text: 'Three new tickets, one urgent.\n\n---\n_Sources consulted: Zendesk_',
    wrappedUp: false,
    botSkills: [],
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('runBotRoutine', () => {
  it('runs the routine unattended as the bot, in yolo mode with the bot profile and without a session', async () => {
    await runBotRoutine(ROUTINE, makeStore())

    expect(getBot).toHaveBeenCalledWith(4, 7)
    expect(runUnattended).toHaveBeenCalledTimes(1)
    const [task, options] = runUnattended.mock.calls[0]
    expect(task).toMatchObject({
      sources: ['yolo'],
      profile: 'tech',
      userId: 7,
      timezone: 'Europe/Madrid',
      bot: { id: 4, name: 'Ticket triager', description: 'Triage the new Zendesk tickets.' },
      customInstructions: 'Be brief.',
      question: 'Review the new Zendesk tickets and tag the urgent ones.',
    })
    expect(options).toEqual({ conversationId: 'bot-conversation' })
  })

  it('lets the run send requests to the other bots as its bot', async () => {
    const askBot = vi.fn()
    bindBotRequests.mockReturnValue(askBot)
    const store = makeStore()

    await runBotRoutine(ROUTINE, store)

    expect(bindBotRequests).toHaveBeenCalledTimes(1)
    expect(bindBotRequests).toHaveBeenCalledWith(store, {
      userId: 7,
      timezone: 'Europe/Madrid',
      from: BOT,
      canWriteMemory: true,
    })
    expect(runUnattended.mock.calls[0][0].askBot).toBe(askBot)
  })

  it('lets the run start the routines of the other bots as its bot', async () => {
    const botRoutines = { list: vi.fn(), launch: vi.fn() }
    const launchRoutine = vi.fn()
    bindRoutineLaunches.mockReturnValue(botRoutines)
    const store = makeStore()

    await runBotRoutine(ROUTINE, store, { launchRoutine })

    expect(bindRoutineLaunches).toHaveBeenCalledTimes(1)
    expect(bindRoutineLaunches).toHaveBeenCalledWith(launchRoutine, { conversationStore: store, userId: 7, from: BOT })
    expect(runUnattended.mock.calls[0][0].botRoutines).toBe(botRoutines)
  })

  it('does not let a routine started by another bot start more routines, but it still sends requests', async () => {
    const askBot = vi.fn()
    bindBotRequests.mockReturnValue(askBot)

    await runBotRoutine(ROUTINE, makeStore(), { launchedBy: 'Legal', launchRoutine: vi.fn() })

    expect(bindRoutineLaunches).not.toHaveBeenCalled()
    expect(runUnattended.mock.calls[0][0]).toMatchObject({ askBot, botRoutines: null })
  })

  it('says in the chat which bot started the routine and tells the bot in its session', async () => {
    const store = makeStore()

    await runBotRoutine(ROUTINE, store, { launchedBy: 'Legal', launchRoutine: vi.fn() })

    const [, { unpersistedItems, uiMessages }] = store.saveTurn.mock.calls[0]
    expect(uiMessages[0].parts[0]).toEqual({
      type: 'routine',
      routineId: 9,
      title: 'Ticket triage',
      launchedBy: 'Legal',
    })
    expect(unpersistedItems[0].content).toBe(
      '[Routine "Ticket triage" ran at Tuesday 2026-11-17 at 17:00 (Europe/Madrid), started by Legal. Its instruction: Review the new Zendesk tickets and tag the urgent ones.]'
    )
  })

  it('hands the run its instruction, schedule and previous report', async () => {
    await runBotRoutine(ROUTINE, makeStore())

    const [{ input }] = runUnattended.mock.calls[0]
    expect(input).toContain('## Routine: Ticket triage')
    expect(input).toContain('It runs every weekday at 17:00 (Europe/Madrid).')
    expect(input).toContain('Review the new Zendesk tickets and tag the urgent ones.')
    expect(input).toContain(
      'The previous run was on Monday 2026-11-16 at 17:00 (Europe/Madrid) (Unix seconds 1794844800).'
    )
    expect(input).toContain('after:1794844800')
    expect(input).toContain('> Two urgent tickets, both tagged.')
    expect(input).toContain('NOTHING_TO_REPORT')
  })

  it('tells the first run that it is the first one', async () => {
    await runBotRoutine({ ...ROUTINE, lastRunAt: null, lastResult: null }, makeStore())

    expect(runUnattended.mock.calls[0][0].input).toContain('This is the first run of this routine.')
  })

  it('posts the report into the bot chat and keeps it in the session for follow-ups', async () => {
    const store = makeStore()

    expect(await runBotRoutine(ROUTINE, store)).toEqual({ posted: true })

    expect(store.resolveBot).toHaveBeenCalledWith(4, 7)
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn).toHaveBeenCalledWith('bot-conversation', {
      lastResponseId: null,
      channel: 'bots',
      session: SESSION,
      unpersistedItems: [
        {
          type: 'message',
          role: 'user',
          content:
            '[Routine "Ticket triage" ran at Tuesday 2026-11-17 at 17:00 (Europe/Madrid). Its instruction: Review the new Zendesk tickets and tag the urgent ones.]',
        },
        {
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: 'Three new tickets, one urgent.' }],
        },
      ],
      uiMessages: [
        {
          role: 'assistant',
          parts: [
            { type: 'routine', routineId: 9, title: 'Ticket triage' },
            { type: 'text', content: 'Three new tickets, one urgent.\n\n---\n_Sources consulted: Zendesk_' },
          ],
        },
      ],
    })
    expect(incrementBotUnread).toHaveBeenCalledWith(4)
    expect(storeRoutineResult).toHaveBeenCalledWith(9, 'Three new tickets, one urgent.')
  })

  it('labels the report with the skills the run used, saved or changed, between the routine and its text', async () => {
    const botSkills = [
      { type: 'bot_skill', name: 'ticket-triage', action: 'used' },
      { type: 'bot_skill', name: 'urgent-tag', action: 'saved' },
      { type: 'bot_skill', name: 'refund-reply', action: 'updated' },
    ]
    runUnattended.mockResolvedValue({ answer: 'Two urgent.', text: 'Two urgent.', wrappedUp: false, botSkills })
    const store = makeStore()

    await runBotRoutine(ROUTINE, store)

    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts).toEqual([
      { type: 'routine', routineId: 9, title: 'Ticket triage' },
      ...botSkills,
      { type: 'text', content: 'Two urgent.' },
    ])
  })

  describe('naming a skill of the bot with /', () => {
    const SKILL_ROUTINE = {
      ...ROUTINE,
      question: 'Triage the new tickets with /ticket-triage and tag the urgent ones.',
    }

    beforeEach(() => {
      getBotSkill.mockImplementation(async name => (name === 'ticket-triage' ? TRIAGE_SKILL : null))
    })

    it('loads the latest version of the skill from the bot of the routine and hands it to the run', async () => {
      await runBotRoutine(SKILL_ROUTINE, makeStore())

      expect(getBotSkill).toHaveBeenCalledTimes(1)
      expect(getBotSkill).toHaveBeenCalledWith('ticket-triage', { botId: 4, userId: 7 })
      expect(runUnattended).toHaveBeenCalledTimes(1)
      const [{ input }] = runUnattended.mock.calls[0]
      expect(input).toContain('The instruction names "/ticket-triage". Soporti loaded them for this run')
      expect(input).toContain('#### ticket-triage\n\nTag as urgent any refund of more than $50.')
    })

    it('labels the report with the skill as used, once, even when the run loads it too', async () => {
      const used = { type: 'bot_skill', name: 'ticket-triage', action: 'used' }
      const saved = { type: 'bot_skill', name: 'urgent-tag', action: 'saved' }
      runUnattended.mockResolvedValue({
        answer: 'Two urgent.',
        text: 'Two urgent.',
        wrappedUp: false,
        botSkills: [used, saved],
      })
      const store = makeStore()

      await runBotRoutine(SKILL_ROUTINE, store)

      expect(store.saveTurn).toHaveBeenCalledTimes(1)
      expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts).toEqual([
        { type: 'routine', routineId: 9, title: 'Ticket triage' },
        used,
        saved,
        { type: 'text', content: 'Two urgent.' },
      ])
    })

    it('runs anyway and says in the report, never in what the next run reads, that the bot has no such skill', async () => {
      const store = makeStore()

      await runBotRoutine({ ...ROUTINE, question: 'Triage the new tickets with /old-triage.' }, store)

      expect(runUnattended).toHaveBeenCalledTimes(1)
      expect(runUnattended.mock.calls[0][0].input).not.toContain('### Your skills that the instruction names')
      expect(store.saveTurn).toHaveBeenCalledTimes(1)
      expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts).toEqual([
        { type: 'routine', routineId: 9, title: 'Ticket triage' },
        {
          type: 'text',
          content: `Three new tickets, one urgent.\n\n---\n_Sources consulted: Zendesk_${MISSING_NOTICE}`,
        },
      ])
      expect(storeRoutineResult).toHaveBeenCalledTimes(1)
      expect(storeRoutineResult).toHaveBeenCalledWith(9, 'Three new tickets, one urgent.')
      expect(notifyUser).toHaveBeenCalledTimes(1)
      expect(notifyUser).toHaveBeenCalledWith(7, expect.objectContaining({ body: 'Three new tickets, one urgent.' }))
    })

    it('posts nothing only to say that a skill is missing when the run had nothing to report', async () => {
      runUnattended.mockResolvedValue({ answer: 'NOTHING_TO_REPORT', text: 'NOTHING_TO_REPORT', botSkills: [] })
      const store = makeStore()

      expect(await runBotRoutine({ ...ROUTINE, question: 'Tell me with /old-triage.' }, store)).toEqual({
        posted: false,
      })
      expect(store.saveTurn).not.toHaveBeenCalled()
    })

    it('loads no skill, labels none and warns of none when the instruction names none', async () => {
      const store = makeStore()

      await runBotRoutine({ ...ROUTINE, question: 'Check /api/orders and https://example.com/status.' }, store)

      expect(getBotSkill).not.toHaveBeenCalled()
      expect(runUnattended).toHaveBeenCalledTimes(1)
      expect(runUnattended.mock.calls[0][0].input).not.toContain('### Your skills that the instruction names')
      expect(store.saveTurn).toHaveBeenCalledTimes(1)
      expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts).toEqual([
        { type: 'routine', routineId: 9, title: 'Ticket triage' },
        { type: 'text', content: 'Three new tickets, one urgent.\n\n---\n_Sources consulted: Zendesk_' },
      ])
    })
  })

  it('notifies the owner with the bot name, the report without its footer and a link to the bot chat', async () => {
    await runBotRoutine(ROUTINE, makeStore())

    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Ticket triager',
      body: 'Three new tickets, one urgent.',
      url: '/bots/4',
      tag: 'bot-4',
    })
  })

  it('keeps at most 4000 characters of the report for the next run and the session, and all of it in the chat', async () => {
    const store = makeStore()
    runUnattended.mockResolvedValue({
      answer: 'x'.repeat(5000),
      text: 'x'.repeat(5000),
      wrappedUp: false,
      botSkills: [],
    })

    await runBotRoutine(ROUTINE, store)

    const [, { unpersistedItems, uiMessages }] = store.saveTurn.mock.calls[0]
    expect(storeRoutineResult.mock.calls[0][1]).toHaveLength(4000)
    expect(unpersistedItems[1].content[0].text).toHaveLength(4000)
    expect(uiMessages[0].parts[1].content).toHaveLength(5000)
  })

  it.each([['NOTHING_TO_REPORT'], ['  `NOTHING_TO_REPORT`.  '], ['**NOTHING_TO_REPORT**']])(
    'stays silent when the run answers %s',
    async answer => {
      const store = makeStore()
      runUnattended.mockResolvedValue({ answer, text: answer, wrappedUp: false, botSkills: [] })

      expect(await runBotRoutine(ROUTINE, store)).toEqual({ posted: false })

      expect(store.saveTurn).not.toHaveBeenCalled()
      expect(incrementBotUnread).not.toHaveBeenCalled()
      expect(storeRoutineResult).not.toHaveBeenCalled()
      expect(notifyUser).not.toHaveBeenCalled()
    }
  )

  it('says in the chat that the routine failed, without the raw error, and rethrows', async () => {
    const store = makeStore()
    runUnattended.mockRejectedValue(new Error('Zendesk 503: upstream secret leaked'))

    await expect(runBotRoutine(ROUTINE, store)).rejects.toThrow('Zendesk 503')

    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn).toHaveBeenCalledWith('bot-conversation', {
      lastResponseId: null,
      channel: 'bots',
      session: SESSION,
      unpersistedItems: [],
      uiMessages: [
        {
          role: 'assistant',
          parts: [
            { type: 'routine', routineId: 9, title: 'Ticket triage' },
            {
              type: 'error',
              content: 'I could not run this routine. I will try again at its next scheduled time.',
            },
          ],
        },
      ],
    })
    expect(incrementBotUnread).toHaveBeenCalledWith(4)
    expect(storeRoutineResult).not.toHaveBeenCalled()
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Ticket triager',
      body: 'The routine "Ticket triage" could not run.',
      url: '/bots/4',
      tag: 'bot-4',
    })
  })

  it('does not promise another try for a one-off routine', async () => {
    const store = makeStore()
    runUnattended.mockRejectedValue(new Error('model unavailable'))

    await expect(runBotRoutine({ ...ROUTINE, frequency: 'once', runDate: '2026-11-17' }, store)).rejects.toThrow()

    const [, { uiMessages }] = store.saveTurn.mock.calls[0]
    expect(uiMessages[0].parts[1]).toEqual({ type: 'error', content: 'I could not run this routine.' })
  })

  it('does not promise another try for a paused routine and says who started it', async () => {
    const store = makeStore()
    runUnattended.mockRejectedValue(new Error('model unavailable'))

    await expect(runBotRoutine({ ...ROUTINE, paused: true }, store, { launchedBy: 'Soporti' })).rejects.toThrow()

    const [, { uiMessages }] = store.saveTurn.mock.calls[0]
    expect(uiMessages[0].parts).toEqual([
      { type: 'routine', routineId: 9, title: 'Ticket triage', launchedBy: 'Soporti' },
      { type: 'error', content: 'I could not run this routine.' },
    ])
  })

  it('still notifies the owner and rethrows the run failure when the chat cannot be told', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = makeStore()
    store.saveTurn.mockRejectedValue(new Error('db down'))
    runUnattended.mockRejectedValue(new Error('model unavailable'))

    await expect(runBotRoutine(ROUTINE, store)).rejects.toThrow('model unavailable')

    expect(consoleError).toHaveBeenCalledWith(
      '[bots] Failed to report a failed routine run in the chat:',
      expect.objectContaining({ message: 'db down' })
    )
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser.mock.calls[0][1].body).toBe('The routine "Ticket triage" could not run.')
    consoleError.mockRestore()
  })

  it('fails without running anything when the bot no longer exists', async () => {
    const store = makeStore()
    getBot.mockResolvedValue(null)

    await expect(runBotRoutine(ROUTINE, store)).rejects.toThrow('Bot 4 was not found.')

    expect(runUnattended).not.toHaveBeenCalled()
    expect(store.saveTurn).not.toHaveBeenCalled()
    expect(notifyUser).not.toHaveBeenCalled()
  })
})

describe('runBotRoutine with an input', () => {
  const INPUT_ROUTINE = { ...ROUTINE, input: { source: 'gmail', mode: 'each', query: 'label:legal' } }
  const COLLECTED = { items: [{ key: 'gmail:t1:m1' }], notices: [] }
  const AGENT_INPUT = [{ role: 'user', content: [{ type: 'input_text', text: 'The email thread' }] }]

  beforeEach(() => {
    collectInputItems.mockResolvedValue(COLLECTED)
    hasInputToReport.mockReturnValue(true)
    runInputItems.mockImplementation(async (_routine, _collected, runAgent) => {
      await runAgent(AGENT_INPUT)
      return {
        report: '**1 email thread · 1 done**\n\nDrafted a reply.',
        summary: '1 email thread · 1 done',
        isNothingToDo: false,
      }
    })
  })

  it('stays silent without loading anything when the input has no new items', async () => {
    const empty = { items: [], notices: [], failedReads: 0 }
    collectInputItems.mockResolvedValue(empty)
    hasInputToReport.mockReturnValue(false)
    const store = makeStore()

    expect(await runBotRoutine(INPUT_ROUTINE, store)).toEqual({ posted: false })

    expect(collectInputItems).toHaveBeenCalledWith(INPUT_ROUTINE)
    expect(hasInputToReport).toHaveBeenCalledTimes(1)
    expect(hasInputToReport).toHaveBeenCalledWith(empty)
    expect(loadCustomInstructions).not.toHaveBeenCalled()
    expect(runUnattended).not.toHaveBeenCalled()
    expect(store.saveTurn).not.toHaveBeenCalled()
    expect(notifyUser).not.toHaveBeenCalled()
  })

  it('posts in the bot chat what could not be read, without the model, when no email could be read', async () => {
    const unread = {
      items: [],
      notices: ['Given up after 3 tries or 24 hours of failures, and not tried again: x.'],
      failedReads: 1,
    }
    collectInputItems.mockResolvedValue(unread)
    runInputItems.mockResolvedValue({
      report: '**1 email thread · could not be read**',
      summary: '1 email thread · could not be read',
      isNothingToDo: false,
    })
    const store = makeStore()

    expect(await runBotRoutine(INPUT_ROUTINE, store)).toEqual({ posted: true })

    expect(runInputItems).toHaveBeenCalledTimes(1)
    expect(runInputItems).toHaveBeenCalledWith(INPUT_ROUTINE, unread, expect.any(Function), { skills: [] })
    expect(runUnattended).not.toHaveBeenCalled()
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts[1]).toEqual({
      type: 'text',
      content: '**1 email thread · could not be read**',
    })
    expect(notifyUser).toHaveBeenCalledTimes(1)
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Ticket triager',
      body: '1 email thread · could not be read',
      url: '/bots/4',
      tag: 'bot-4',
    })
  })

  it('works through the items as the bot and posts the report with the counts in the notification', async () => {
    const store = makeStore()

    expect(await runBotRoutine(INPUT_ROUTINE, store)).toEqual({ posted: true })

    expect(runInputItems).toHaveBeenCalledWith(INPUT_ROUTINE, COLLECTED, expect.any(Function), { skills: [] })
    const [task, options] = runUnattended.mock.calls[0]
    expect(task).toMatchObject({
      sources: ['yolo'],
      profile: 'tech',
      input: AGENT_INPUT,
      customInstructions: 'Be brief.',
    })
    expect(options).toEqual({ conversationId: 'bot-conversation' })
    expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts[1]).toEqual({
      type: 'text',
      content: '**1 email thread · 1 done**\n\nDrafted a reply.',
    })
    expect(storeRoutineResult).toHaveBeenCalledWith(9, '**1 email thread · 1 done**\n\nDrafted a reply.')
    expect(notifyUser).toHaveBeenCalledWith(7, {
      title: 'Ticket triager',
      body: '1 email thread · 1 done',
      url: '/bots/4',
      tag: 'bot-4',
    })
  })

  it('labels the report once with each skill the runs over its items used', async () => {
    const triage = { type: 'bot_skill', name: 'ticket-triage', action: 'used' }
    const reply = { type: 'bot_skill', name: 'refund-reply', action: 'used' }
    runUnattended
      .mockResolvedValueOnce({ answer: 'a', text: 'a', wrappedUp: false, botSkills: [triage] })
      .mockResolvedValueOnce({ answer: 'b', text: 'b', wrappedUp: false, botSkills: [triage, reply] })
    runInputItems.mockImplementation(async (_routine, _collected, runAgent) => {
      await runAgent(AGENT_INPUT)
      await runAgent(AGENT_INPUT)
      return { report: '**2 email threads · 2 done**', summary: '2 email threads · 2 done', isNothingToDo: false }
    })
    const store = makeStore()

    await runBotRoutine(INPUT_ROUTINE, store)

    expect(runUnattended).toHaveBeenCalledTimes(2)
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts).toEqual([
      { type: 'routine', routineId: 9, title: 'Ticket triage' },
      triage,
      reply,
      { type: 'text', content: '**2 email threads · 2 done**' },
    ])
  })

  it('loads the named skill once for all its runs and labels and warns once in the report', async () => {
    getBotSkill.mockImplementation(async name => (name === 'ticket-triage' ? TRIAGE_SKILL : null))
    const used = { type: 'bot_skill', name: 'ticket-triage', action: 'used' }
    runUnattended
      .mockResolvedValueOnce({ answer: 'a', text: 'a', wrappedUp: false, botSkills: [used] })
      .mockResolvedValueOnce({ answer: 'b', text: 'b', wrappedUp: false, botSkills: [] })
    runInputItems.mockImplementation(async (_routine, _collected, runAgent) => {
      await runAgent(AGENT_INPUT)
      await runAgent(AGENT_INPUT)
      return { report: '**2 email threads · 2 done**', summary: '2 email threads · 2 done', isNothingToDo: false }
    })
    const routine = { ...INPUT_ROUTINE, question: 'Answer each email with /ticket-triage, then /old-triage.' }
    const store = makeStore()

    await runBotRoutine(routine, store)

    expect(getBotSkill).toHaveBeenCalledTimes(2)
    expect(runInputItems).toHaveBeenCalledTimes(1)
    expect(runInputItems).toHaveBeenCalledWith(routine, COLLECTED, expect.any(Function), { skills: [TRIAGE_SKILL] })
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts).toEqual([
      { type: 'routine', routineId: 9, title: 'Ticket triage' },
      used,
      { type: 'text', content: `**2 email threads · 2 done**${MISSING_NOTICE}` },
    ])
    expect(storeRoutineResult).toHaveBeenCalledTimes(1)
    expect(storeRoutineResult).toHaveBeenCalledWith(9, '**2 email threads · 2 done**')
  })

  it('labels no skill as used when nothing could be read and no run took place', async () => {
    getBotSkill.mockImplementation(async name => (name === 'ticket-triage' ? TRIAGE_SKILL : null))
    collectInputItems.mockResolvedValue({ items: [], notices: ['Could not read x.'], failedReads: 1 })
    runInputItems.mockResolvedValue({
      report: '**1 email thread · could not be read**',
      summary: '1 email thread · could not be read',
      isNothingToDo: false,
    })
    const store = makeStore()

    await runBotRoutine({ ...INPUT_ROUTINE, question: 'Answer with /ticket-triage, then /old-triage.' }, store)

    expect(runUnattended).not.toHaveBeenCalled()
    expect(store.saveTurn).toHaveBeenCalledTimes(1)
    expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts).toEqual([
      { type: 'routine', routineId: 9, title: 'Ticket triage' },
      { type: 'text', content: `**1 email thread · could not be read**${MISSING_NOTICE}` },
    ])
  })

  it('never lets a run that works through items start routines, while it still sends requests', async () => {
    const askBot = vi.fn()
    bindBotRequests.mockReturnValue(askBot)

    await runBotRoutine(INPUT_ROUTINE, makeStore(), { launchRoutine: vi.fn() })

    expect(bindRoutineLaunches).not.toHaveBeenCalled()
    expect(runUnattended.mock.calls[0][0]).toMatchObject({ askBot, botRoutines: null })
  })

  it('stays silent when no item needed anything', async () => {
    runInputItems.mockResolvedValue({ report: '**1 email thread**', summary: '1 email thread', isNothingToDo: true })
    const store = makeStore()

    expect(await runBotRoutine(INPUT_ROUTINE, store)).toEqual({ posted: false })
    expect(store.saveTurn).not.toHaveBeenCalled()
  })

  it('says in the chat that the routine failed when the input cannot be read', async () => {
    collectInputItems.mockRejectedValue(new Error('Gmail is not connected.'))
    const store = makeStore()

    await expect(runBotRoutine(INPUT_ROUTINE, store)).rejects.toThrow('Gmail is not connected.')
    expect(store.saveTurn.mock.calls[0][1].uiMessages[0].parts[1].type).toBe('error')
  })
})
