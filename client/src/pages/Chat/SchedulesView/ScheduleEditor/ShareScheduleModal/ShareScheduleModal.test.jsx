import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ShareScheduleModal from './ShareScheduleModal.jsx'

const SCHEDULE = { id: 3, title: 'Failed payments digest', sharedCount: 0, isOwner: true, ownerName: 'Ada' }
const PEOPLE = [
  { id: 4, name: 'Ana', email: 'ana@x.io' },
  { id: 7, name: 'Bruno', email: 'bruno@x.io' },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function serve({ people = PEOPLE, sharedWith = [], saveStatus = 200, saveBody = {} } = {}) {
  global.fetch = vi.fn(async (url, options) => {
    if (options.method === 'PUT') return respond(saveBody, saveStatus)
    return respond({ people, sharedWith })
  })
}

function puts() {
  return global.fetch.mock.calls.filter(([, options]) => options.method === 'PUT')
}

beforeEach(() => {
  serve()
})

describe('ShareScheduleModal', () => {
  it('explains sharing and loads the people', async () => {
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={vi.fn()} onLogout={vi.fn()} onClose={vi.fn()} />
    )

    expect(screen.getByRole('dialog', { name: 'Share scheduled query' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Pick who can see this query. They read every answer and can pause it and run it now. Only you can change or delete it, and each run still uses your own connections.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Loading people…')).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: /Ana/ })).toBeInTheDocument()
    expect(global.fetch.mock.calls[0][0]).toBe('/api/schedules/3/sharing')
  })

  it('says why the people could not be loaded and only offers to close', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Scheduled query not found.' }, 404))
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={vi.fn()} onLogout={vi.fn()} onClose={vi.fn()} />
    )

    expect(await screen.findByText('Scheduled query not found.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(2)
  })

  it('says when nobody else has an account', async () => {
    serve({ people: [] })
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={vi.fn()} onLogout={vi.fn()} onClose={vi.fn()} />
    )

    expect(await screen.findByText('Nobody else has signed in to this Soporti yet.')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('sums up with how many people the ticks share the query', async () => {
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={vi.fn()} onLogout={vi.fn()} onClose={vi.fn()} />
    )

    expect(await screen.findByText('Only you can see this scheduled query.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: /Ana/ }))
    expect(screen.getByText('Shared with 1 person.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: /Bruno/ }))
    expect(screen.getByText('Shared with 2 people.')).toBeInTheDocument()
  })

  it('saves the ticked people, reloads the list and closes', async () => {
    const onChanged = vi.fn().mockResolvedValue()
    const onClose = vi.fn()
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={onChanged} onLogout={vi.fn()} onClose={onClose} />
    )
    const save = await screen.findByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()

    await userEvent.click(screen.getByRole('checkbox', { name: /Ana/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Bruno/ }))
    expect(save).toBeEnabled()
    await userEvent.click(save)

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(puts()).toHaveLength(1)
    expect(puts()[0][0]).toBe('/api/schedules/3/sharing')
    expect(JSON.parse(puts()[0][1].body)).toEqual({ userIds: [4, 7] })
  })

  it('keeps the modal open and says why when saving fails', async () => {
    serve({ saveStatus: 400, saveBody: { error: 'You can only share with people who have a Soporti account.' } })
    const onChanged = vi.fn()
    const onClose = vi.fn()
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={onChanged} onLogout={vi.fn()} onClose={onClose} />
    )

    await userEvent.click(await screen.findByRole('checkbox', { name: /Ana/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can only share with people who have a Soporti account.'
    )
    expect(onChanged).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes from Cancel without saving', async () => {
    const onClose = vi.fn()
    render(
      <ShareScheduleModal token="tok" schedule={SCHEDULE} onChanged={vi.fn()} onLogout={vi.fn()} onClose={onClose} />
    )

    await userEvent.click(await screen.findByRole('checkbox', { name: /Ana/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(puts()).toHaveLength(0)
  })
})
