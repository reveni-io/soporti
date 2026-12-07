import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RunAnswerModal from './RunAnswerModal.jsx'

const RUN = { id: 'run-2', excerpt: '12 merchants', createdAt: '2026-12-02T08:00:00Z' }
const MESSAGES = [
  { role: 'user', content: 'Which payments failed in the last 24 hours?' },
  { role: 'assistant', parts: [{ type: 'text', content: '12 merchants had failed payments.' }] },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('RunAnswerModal', () => {
  it('loads and shows the scheduled question and its answer', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ messages: MESSAGES }))
    render(
      <RunAnswerModal
        token="tok"
        scheduleId={4}
        run={RUN}
        timezone="Europe/Madrid"
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByRole('dialog', { name: 'Answer · Today 09:00' })).toBeInTheDocument()
    expect(screen.getByText('Loading the answer…')).toBeInTheDocument()
    expect(await screen.findByText('12 merchants had failed payments.')).toBeInTheDocument()
    expect(screen.getByText('Which payments failed in the last 24 hours?')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/schedules/4/runs/run-2')
  })

  it('says why the answer could not be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Run not found.' }, 404))
    render(
      <RunAnswerModal
        token="tok"
        scheduleId={4}
        run={RUN}
        timezone="Europe/Madrid"
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )

    expect(await screen.findByText('Run not found.')).toBeInTheDocument()
    expect(screen.queryByText('Loading the answer…')).toBeNull()
  })

  it('closes from the Done button', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ messages: MESSAGES }))
    const onClose = vi.fn()
    render(
      <RunAnswerModal
        token="tok"
        scheduleId={4}
        run={RUN}
        timezone="Europe/Madrid"
        onLogout={vi.fn()}
        onClose={onClose}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Done' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
