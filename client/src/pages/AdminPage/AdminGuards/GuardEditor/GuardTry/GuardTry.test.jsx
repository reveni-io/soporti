import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import GuardTry from './GuardTry.jsx'

const URL = '/api/admin/config/jev/documents/legal/try'
const SET = {
  minConfidence: 0.7,
  timeoutSeconds: 30,
  dailyLimit: 0,
  questions: [
    {
      id: 'q1',
      text: 'Does the reply promise a refund?',
      answers: [
        { label: 'Yes', flag: true },
        { label: 'No', flag: false },
      ],
    },
  ],
}
const ROWS = [
  {
    questionId: 'q1',
    question: 'Does the reply promise a refund?',
    answer: 'No',
    confidence: 0.94,
    flagged: false,
    unsure: false,
  },
  { questionId: 'q2', question: 'What tone?', answer: 'Neutral', confidence: 0.55, flagged: false, unsure: true },
]

function okResponse(data) {
  return { ok: true, status: 200, json: async () => data }
}

function errorResponse(status, error) {
  return { ok: false, status, json: async () => ({ error }) }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('GuardTry', () => {
  it('checks a text with the set in the editor and shows what each question answered', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse({ minConfidence: 0.7, rows: ROWS }))
    const user = userEvent.setup()

    render(<GuardTry token="tok" guardId="legal" set={SET} onLogout={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Check it' })).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: 'Text to check' }), 'Your order is on its way.')
    await user.click(screen.getByRole('button', { name: 'Check it' }))

    expect(await screen.findByText('1 warning.')).toBeInTheDocument()
    const [refund, tone] = screen.getAllByRole('listitem')
    expect(refund).toHaveTextContent('Answer: No · Jev is 94% sure.')
    expect(within(refund).getByText('All good')).toBeInTheDocument()
    expect(tone).toHaveTextContent('Jev is only 55% sure, below the 70% you asked for.')
    expect(within(tone).getByText('Not sure')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe(URL)
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ set: SET, text: 'Your order is on its way.' })
  })

  it('says when nothing needs a second look', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse({ minConfidence: null, rows: [ROWS[0]] }))
    const user = userEvent.setup()

    render(<GuardTry token="tok" guardId="legal" set={SET} onLogout={vi.fn()} />)
    await user.type(screen.getByRole('textbox', { name: 'Text to check' }), 'Hi')
    await user.click(screen.getByRole('button', { name: 'Check it' }))

    expect(await screen.findByText('No warnings. Nothing here needs a second look.')).toBeInTheDocument()
  })

  it('shows why the text could not be checked', async () => {
    global.fetch = vi.fn().mockResolvedValue(errorResponse(422, 'Could not check it: No API key saved.'))
    const user = userEvent.setup()

    render(<GuardTry token="tok" guardId="legal" set={SET} onLogout={vi.fn()} />)
    await user.type(screen.getByRole('textbox', { name: 'Text to check' }), 'Hi')
    await user.click(screen.getByRole('button', { name: 'Check it' }))

    expect(await screen.findByText('Could not check it: No API key saved.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('logs out on an expired session', async () => {
    global.fetch = vi.fn().mockResolvedValue(errorResponse(401, 'Unauthorized'))
    const onLogout = vi.fn()
    const user = userEvent.setup()

    render(<GuardTry token="tok" guardId="legal" set={SET} onLogout={onLogout} />)
    await user.type(screen.getByRole('textbox', { name: 'Text to check' }), 'Hi')
    await user.click(screen.getByRole('button', { name: 'Check it' }))

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Unauthorized')).not.toBeInTheDocument()
  })
})
