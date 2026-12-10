import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EditorSaveBar from './EditorSaveBar.jsx'

const SCHEDULE = { paused: false, timezone: 'Europe/Madrid', nextRunAt: '2026-12-03T08:00:00Z' }
const CLEAN = { isDirty: false, isSavedNoticeVisible: false, pending: null, problem: null }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('EditorSaveBar', () => {
  it('shows nothing when there is nothing to save and nothing was just saved', () => {
    const { container } = render(<EditorSaveBar editor={CLEAN} schedule={SCHEDULE} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('offers to discard or save unsaved changes', async () => {
    const save = vi.fn()
    const discard = vi.fn()
    render(<EditorSaveBar editor={{ ...CLEAN, isDirty: true, save, discard }} schedule={SCHEDULE} />)

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByText('The next run still uses the saved version.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    await userEvent.click(screen.getByRole('button', { name: /Save changes/ }))

    expect(discard).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('shows the problem and blocks saving', () => {
    render(
      <EditorSaveBar editor={{ ...CLEAN, isDirty: true, problem: 'Give the routine a title.' }} schedule={SCHEDULE} />
    )

    expect(screen.getByText('Give the routine a title.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save changes/ })).toBeDisabled()
  })

  it('shows that it is saving', () => {
    render(<EditorSaveBar editor={{ ...CLEAN, isDirty: true, pending: 'save' }} schedule={SCHEDULE} />)

    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeDisabled()
  })

  it('tells when it was saved and when the next run is', () => {
    render(<EditorSaveBar editor={{ ...CLEAN, isSavedNoticeVisible: true }} schedule={SCHEDULE} />)

    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(screen.getByText('· next run Tomorrow 09:00')).toBeInTheDocument()
  })

  it('tells that a paused one will not run', () => {
    render(<EditorSaveBar editor={{ ...CLEAN, isSavedNoticeVisible: true }} schedule={{ ...SCHEDULE, paused: true }} />)

    expect(screen.getByText('· paused, it will not run')).toBeInTheDocument()
  })
})
