import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getJevDocument = vi.fn()
vi.mock('../db/jev-documents.js', () => ({ getJevDocument }))

const countJevCallsSince = vi.fn()
const recordJevCall = vi.fn()
vi.mock('../db/jev-calls.js', () => ({ countJevCallsSince, recordJevCall }))

const isConfigured = vi.fn()
vi.mock('./settings.js', () => ({ isConfigured }))

const askQuestions = vi.fn()
vi.mock('./client.js', async importOriginal => ({ ...(await importOriginal()), askQuestions }))

const getCurrentTrace = vi.fn(() => null)
const withGenerationSpan = vi.fn()
vi.mock('@openai/agents', () => ({ getCurrentTrace, withGenerationSpan }))

const { JevApiError } = await import('./client.js')
const { runJevCheck } = await import('./check.js')

const QUESTION = {
  id: 'q1',
  text: 'Does the reply promise a refund?',
  answers: [
    { label: 'Yes', flag: true },
    { label: 'No', flag: false },
  ],
}
const API_QUESTIONS = {
  q1: {
    type: 'choice',
    instructions: { question: 'Does the reply promise a refund?' },
    criteria: { Yes: null, No: null },
  },
}
const ANSWERS = { q1: { type: 'choice', choice: 'No', confidence: 0.8 } }
const SET = {
  minConfidence: 0.75,
  timeoutSeconds: 45,
  dailyLimit: 0,
  questions: [QUESTION],
}
const STATE = { customerMessage: 'Where is my refund?' }

function mockDocuments({ set = SET } = {}) {
  getJevDocument.mockImplementation(async id => (set ? { id, rev: 3, data: { set }, setVersion: 7 } : null))
}

beforeEach(() => {
  vi.clearAllMocks()
  mockDocuments()
  isConfigured.mockResolvedValue(true)
  countJevCallsSince.mockResolvedValue(0)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('runJevCheck', () => {
  it('shows the Jev call as a generation of the current trace, with what was sent and answered', async () => {
    const span = { spanData: {} }
    getCurrentTrace.mockReturnValueOnce({ traceId: 'trace_1' })
    withGenerationSpan.mockImplementationOnce(async fn => fn(span))
    askQuestions.mockResolvedValue({ model: 'jev-1.14.0', answers: ANSWERS })

    const result = await runJevCheck({ project: 'legal', state: STATE })

    expect(result.status).toBe('answered')
    const [, options] = withGenerationSpan.mock.calls[0]
    expect(options).toEqual({
      data: {
        model: 'jev-latest',
        input: [
          {
            state: STATE,
            questions: API_QUESTIONS,
          },
        ],
      },
    })
    expect(span.spanData).toEqual({ model: 'jev-1.14.0', output: [{ answers: ANSWERS }] })
  })

  it('calls Jev without a trace span outside a traced run', async () => {
    askQuestions.mockResolvedValue({ model: 'jev-1.14.0', answers: {} })

    await runJevCheck({ project: 'legal', state: STATE })

    expect(withGenerationSpan).not.toHaveBeenCalled()
    expect(askQuestions).toHaveBeenCalledTimes(1)
  })

  it('asks the set questions about the state and records the call', async () => {
    askQuestions.mockResolvedValue({ model: 'jev-1.14.0', answers: ANSWERS })

    const result = await runJevCheck({ project: 'legal', state: STATE })

    expect(result).toEqual({
      status: 'answered',
      setVersion: 7,
      model: 'jev-1.14.0',
      minConfidence: 0.75,
      rows: [
        {
          questionId: 'q1',
          question: 'Does the reply promise a refund?',
          answer: 'No',
          confidence: 0.8,
          flagged: false,
          unsure: false,
        },
      ],
      set: { ...SET, maxCharacters: 100_000 },
    })
    expect(askQuestions).toHaveBeenCalledTimes(1)
    expect(askQuestions).toHaveBeenCalledWith({
      model: 'jev-latest',
      state: STATE,
      questions: API_QUESTIONS,
      timeoutMs: 45_000,
    })
    expect(recordJevCall).toHaveBeenCalledWith({
      project: 'legal',
      setVersion: 7,
      model: 'jev-latest',
      answeredModel: 'jev-1.14.0',
      status: 'answered',
    })
  })

  it('records a failed call and reports why', async () => {
    askQuestions.mockRejectedValue(new JevApiError('Jev error (HTTP 502)', 502))

    const result = await runJevCheck({ project: 'legal', state: STATE })

    expect(result).toEqual({
      status: 'unavailable',
      setVersion: 7,
      model: 'jev-latest',
      reason: 'Jev error (HTTP 502)',
    })
    expect(recordJevCall).toHaveBeenCalledWith({
      project: 'legal',
      setVersion: 7,
      model: 'jev-latest',
      status: 'failed',
      reason: 'Jev error (HTTP 502)',
    })
  })

  it('calls Jev for a set that never warns for low confidence', async () => {
    mockDocuments({ set: { ...SET, minConfidence: null } })
    askQuestions.mockResolvedValue({ model: 'jev-1.14.0', answers: { q1: { ...ANSWERS.q1, confidence: 0.3 } } })

    const result = await runJevCheck({ project: 'legal', state: STATE })

    expect(askQuestions).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ status: 'answered', minConfidence: null })
    expect(result.rows[0]).toMatchObject({ answer: 'No', confidence: 0.3, flagged: false, unsure: false })
  })

  it('asks the questions of a draft set instead of the saved one, recorded under the saved version', async () => {
    const draftSet = { ...SET, minConfidence: 0.9, questions: [{ ...QUESTION, text: 'Is a refund promised?' }] }
    askQuestions.mockResolvedValue({ model: 'jev-1.14.0', answers: ANSWERS })

    const result = await runJevCheck({ project: 'legal', state: STATE, draftSet })

    expect(askQuestions.mock.calls[0][0].questions.q1.instructions).toEqual({ question: 'Is a refund promised?' })
    expect(result).toMatchObject({ status: 'answered', setVersion: 7, minConfidence: 0.9 })
    expect(result.rows[0]).toMatchObject({ question: 'Is a refund promised?', answer: 'No', unsure: true })
    expect(recordJevCall).toHaveBeenCalledWith(expect.objectContaining({ project: 'legal', setVersion: 7 }))
  })

  it('lets unexpected errors through', async () => {
    askQuestions.mockRejectedValue(new Error('boom'))

    await expect(runJevCheck({ project: 'legal', state: STATE })).rejects.toThrow('boom')
    expect(recordJevCall).not.toHaveBeenCalled()
  })

  it.each([
    ['no key is saved', () => isConfigured.mockResolvedValue(false), 'No API key saved'],
    ['the guard was never saved', () => mockDocuments({ set: null }), 'No questions in the set'],
    ['the guard has no questions', () => mockDocuments({ set: { ...SET, questions: [] } }), 'No questions in the set'],
  ])('does not call Jev when %s', async (_case, arrange, reason) => {
    arrange()

    const result = await runJevCheck({ project: 'legal', state: STATE })

    expect(result).toMatchObject({ status: 'unavailable', reason })
    expect(askQuestions).not.toHaveBeenCalled()
    expect(recordJevCall).not.toHaveBeenCalled()
  })

  it('caps a guard saved before it had max characters at the default', async () => {
    const result = await runJevCheck({ project: 'legal', state: { diff: 'x'.repeat(100_000) } })

    expect(result.reason).toBe('Too large for Jev (100,011 characters, max 100,000)')
    expect(askQuestions).not.toHaveBeenCalled()
  })

  it('does not call Jev with a document over the max characters', async () => {
    mockDocuments({ set: { ...SET, maxCharacters: 1_000 } })

    const result = await runJevCheck({ project: 'github', state: { diff: 'x'.repeat(2_000) } })

    expect(result.reason).toBe('Too large for Jev (2,011 characters, max 1,000)')
    expect(askQuestions).not.toHaveBeenCalled()
  })

  it('stops at the daily limit counted since midnight UTC', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-19T15:30:00.000Z'))
    mockDocuments({ set: { ...SET, dailyLimit: 50 } })
    countJevCallsSince.mockResolvedValue(50)

    const result = await runJevCheck({ project: 'legal', state: STATE })

    expect(result.reason).toBe('Daily limit exceeded (50 calls)')
    expect(countJevCallsSince).toHaveBeenCalledWith('legal', new Date('2026-11-19T00:00:00.000Z'))
    expect(askQuestions).not.toHaveBeenCalled()
  })

  it('calls Jev while under the daily limit', async () => {
    mockDocuments({ set: { ...SET, dailyLimit: 50 } })
    countJevCallsSince.mockResolvedValue(49)
    askQuestions.mockResolvedValue({ model: 'jev-1.14.0', answers: {} })

    expect((await runJevCheck({ project: 'legal', state: STATE })).status).toBe('answered')
  })
})
