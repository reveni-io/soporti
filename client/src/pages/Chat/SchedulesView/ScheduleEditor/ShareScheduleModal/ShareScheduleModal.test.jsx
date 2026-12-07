import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ShareScheduleModal from './ShareScheduleModal.jsx'

const SCHEDULE = { id: 3, title: 'Failed payments digest', shared: false, isOwner: true, ownerName: 'Ada' }

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ schedule: { ...SCHEDULE, shared: true } }),
  })
})

describe('ShareScheduleModal', () => {
  it('explains what sharing a scheduled query lets teammates do', () => {
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={vi.fn()} onLogout={vi.fn()} onClose={vi.fn()} />
    )

    expect(screen.getByRole('dialog', { name: 'Share scheduled query' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Share with the team' })).toHaveAccessibleDescription(
      'Everyone signed in to this Soporti can see this query and read every answer, pause it and run it now. Only you can change or delete it. Each run still uses your own connections.'
    )
    expect(screen.getByText('Only you can see this scheduled query.')).toBeInTheDocument()
  })

  it('shares the scheduled query and reloads the list', async () => {
    const onChanged = vi.fn().mockResolvedValue()
    const user = userEvent.setup()
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={onChanged} onLogout={vi.fn()} onClose={vi.fn()} />
    )

    await user.click(screen.getByRole('switch', { name: 'Share with the team' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/schedules/3/sharing')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ shared: true })
  })

  it('links to the page of the scheduled query once it is shared', () => {
    render(
      <ShareScheduleModal
        token="tok"
        schedule={{ ...SCHEDULE, shared: true }}
        onChanged={vi.fn()}
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveValue(`${window.location.origin}/schedules/3`)
  })
})
