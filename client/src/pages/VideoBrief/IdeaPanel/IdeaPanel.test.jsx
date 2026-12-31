import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IdeaPanel from './IdeaPanel.jsx'

const UPLOADS = { attachments: [], isUploading: false, error: null, addFiles: vi.fn(), removeAttachment: vi.fn() }

describe('IdeaPanel', () => {
  it('names the idea box after the question it answers and reports what is typed', async () => {
    const onIdeaChange = vi.fn()
    const user = userEvent.setup()

    render(
      <IdeaPanel
        idea=""
        error={null}
        isCreating={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={onIdeaChange}
        onIdeaPaste={vi.fn()}
      />
    )

    await user.type(screen.getByRole('textbox', { name: 'What do you want to show?' }), 'R')

    expect(screen.getByRole('heading', { name: 'What do you want to show?' })).toBeInTheDocument()
    expect(onIdeaChange).toHaveBeenCalledTimes(1)
    expect(onIdeaChange).toHaveBeenCalledWith('R')
  })

  it('ties the error to the idea box', () => {
    render(
      <IdeaPanel
        idea=""
        error="Say what you want to show."
        isCreating={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    expect(screen.getByRole('textbox', { name: 'What do you want to show?' })).toHaveAccessibleDescription(
      'Say what you want to show.'
    )
  })

  it('locks the submit button while the video is created or a file uploads', () => {
    const { rerender } = render(
      <IdeaPanel idea="Reports" error={null} isCreating={true} uploads={UPLOADS} token="tok" onIdeaChange={vi.fn()} />
    )

    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled()

    rerender(
      <IdeaPanel
        idea="Reports"
        error={null}
        isCreating={false}
        uploads={{ ...UPLOADS, isUploading: true }}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Create storyboard' })).toBeDisabled()
  })

  it('reports the text that is pasted into the idea box', async () => {
    const onIdeaPaste = vi.fn()
    const user = userEvent.setup()

    render(
      <IdeaPanel
        idea=""
        error={null}
        isCreating={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={onIdeaPaste}
      />
    )

    await user.click(screen.getByRole('textbox', { name: 'What do you want to show?' }))
    await user.paste('https://example.com/acme/shop/pull/7')

    expect(onIdeaPaste).toHaveBeenCalledTimes(1)
    expect(onIdeaPaste).toHaveBeenCalledWith('https://example.com/acme/shop/pull/7')
  })
})
