import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VideoComposer from './VideoComposer.jsx'

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('VideoComposer', () => {
  it('sends the trimmed text and clears the draft once it is accepted', async () => {
    const onSend = vi.fn().mockResolvedValue(true)
    const user = userEvent.setup()
    render(<VideoComposer placeholder="Ask for changes" disabled={false} busy={false} onSend={onSend} />)

    await user.type(screen.getByRole('textbox', { name: 'Message' }), '  Shorter intro  ')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({ text: 'Shorter intro', attachments: [] })
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('')
  })

  it('sends the files attached to a message with no text, then clears them', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ attachment: { name: 'notes.pdf', text: 'Show the export first.' } }),
    })
    const onSend = vi.fn().mockResolvedValue(true)
    const user = userEvent.setup()
    render(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy={false}
        token="tok"
        onLogout={vi.fn()}
        onSend={onSend}
      />
    )

    await user.upload(
      screen.getByLabelText('Attach files'),
      new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })
    )
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/attachments?name=notes.pdf')
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({
      text: '',
      attachments: [{ name: 'notes.pdf', text: 'Show the export first.' }],
    })
    expect(screen.queryByRole('list', { name: 'Attachments' })).not.toBeInTheDocument()
  })

  it('tells whether it can take another file as it gets busy and free again', () => {
    const onAttachableChange = vi.fn()
    const { rerender } = render(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy={false}
        onSend={vi.fn()}
        onAttachableChange={onAttachableChange}
      />
    )

    expect(onAttachableChange).toHaveBeenLastCalledWith(true)

    rerender(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy
        onSend={vi.fn()}
        onAttachableChange={onAttachableChange}
      />
    )

    expect(onAttachableChange).toHaveBeenCalledTimes(2)
    expect(onAttachableChange).toHaveBeenLastCalledWith(false)

    rerender(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy={false}
        onSend={vi.fn()}
        onAttachableChange={onAttachableChange}
      />
    )

    expect(onAttachableChange).toHaveBeenCalledTimes(3)
    expect(onAttachableChange).toHaveBeenLastCalledWith(true)
  })

  it('locks the file picker while a message is being sent', () => {
    render(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy={true}
        token="tok"
        onLogout={vi.fn()}
        onSend={vi.fn()}
      />
    )

    expect(screen.getByLabelText('Attach files')).toBeDisabled()
  })

  it('shows the instants of the message above it, removes one and sends with only instants', async () => {
    const instants = [{ version: 1, second: 22, scene: { id: 'send', title: 'Send' } }]
    const onRemoveInstant = vi.fn()
    const onSend = vi.fn().mockResolvedValue(true)
    const user = userEvent.setup()

    render(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy={false}
        token="tok"
        instants={instants}
        onRemoveInstant={onRemoveInstant}
        onLogout={vi.fn()}
        onSend={onSend}
      />
    )

    expect(screen.getByRole('list', { name: 'Instants in this message' })).toHaveTextContent('0:22Send')

    await user.click(screen.getByRole('button', { name: 'Remove the instant at 0:22 of version 1' }))
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(onRemoveInstant).toHaveBeenCalledTimes(1)
    expect(onRemoveInstant).toHaveBeenCalledWith(instants[0])
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({ text: '', attachments: [] })
  })

  it('keeps the draft when sending fails', async () => {
    const onSend = vi.fn().mockResolvedValue(false)
    const user = userEvent.setup()
    render(<VideoComposer placeholder="Ask for changes" disabled={false} busy={false} onSend={onSend} />)

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Shorter intro')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Shorter intro')
  })

  it('keeps the attached files when sending fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ attachment: { name: 'notes.pdf', text: 'Show the export first.' } }),
    })
    const onSend = vi.fn().mockResolvedValue(false)
    const user = userEvent.setup()
    render(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy={false}
        token="tok"
        onLogout={vi.fn()}
        onSend={onSend}
      />
    )

    await user.upload(
      screen.getByLabelText('Attach files'),
      new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })
    )
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({
      text: '',
      attachments: [{ name: 'notes.pdf', text: 'Show the export first.' }],
    })
    expect(screen.getByRole('list', { name: 'Attachments' })).toHaveTextContent('notes.pdf')
  })

  it('cannot send while a file is still uploading', async () => {
    let finishUpload
    global.fetch = vi.fn(() => new Promise(resolve => (finishUpload = resolve)))
    const user = userEvent.setup()
    render(
      <VideoComposer
        placeholder="Ask for changes"
        disabled={false}
        busy={false}
        token="tok"
        onLogout={vi.fn()}
        onSend={vi.fn()}
      />
    )

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Use this logo')
    await user.upload(screen.getByLabelText('Attach files'), new File(['png'], 'logo.png', { type: 'image/png' }))

    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()

    finishUpload({ ok: true, status: 200, json: async () => ({ attachment: { name: 'logo.png', imageId: 'img-1' } }) })

    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled())
  })

  it('cannot send an empty message or while busy', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <VideoComposer placeholder="Ask for changes" disabled={false} busy={false} onSend={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Hi')
    rerender(<VideoComposer placeholder="Ask for changes" disabled={false} busy={true} onSend={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  })
})
