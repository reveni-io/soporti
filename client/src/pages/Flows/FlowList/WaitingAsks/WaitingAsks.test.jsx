import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import WaitingAsks from './WaitingAsks.jsx'

const CREATED_AT = '2026-12-18T17:20:00.000Z'
const APPROVAL = {
  id: 5,
  kind: 'approval',
  title: 'Send this reply?',
  text: 'We will delete your data.',
  isEditable: true,
  flowName: 'Legal',
  createdAt: CREATED_AT,
}
const QUESTION = {
  id: 6,
  kind: 'question',
  title: 'Ask',
  text: 'Do we refund?',
  flowName: 'Refunds',
  createdAt: CREATED_AT,
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('WaitingAsks', () => {
  it('answers a yes or no right from the list and sends what the flow wrote', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ ask: { ...APPROVAL, answer: { port: 'yes' } } }))

    render(
      <MemoryRouter>
        <WaitingAsks asks={[APPROVAL, QUESTION]} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Yes' }))

    expect(await screen.findByRole('status')).toHaveTextContent('You said yes. The flow goes on through Yes.')
    expect(screen.queryByRole('button', { name: 'No' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Answer' })).toHaveAttribute('href', '/flows/asks/6')
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/flow-asks\/5\/answer$/)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: 'yes', text: 'We will delete your data.' })
  })

  it('sends only the no when the text cannot change, and says when it fails', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'This question already has an answer.' }, 409))

    render(
      <MemoryRouter>
        <WaitingAsks asks={[{ ...APPROVAL, isEditable: false }]} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'No' }))

    expect(await screen.findByText('This question already has an answer.')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: 'no' })
    expect(screen.getByRole('button', { name: 'Yes' })).toBeEnabled()
  })
})
