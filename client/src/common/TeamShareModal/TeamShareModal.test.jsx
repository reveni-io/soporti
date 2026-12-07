import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TeamShareModal from './TeamShareModal.jsx'
import { ApiError } from '../../services/services.js'

const URL = 'https://soporti.test/things/7'
const DESCRIPTION = 'Everyone can see this thing.'
const PRIVATE_NOTE = 'Only you can see this thing.'
const TEAMMATE_NOTE = 'Shared with the team by Ana.'

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('TeamShareModal', () => {
  it('offers the owner of a private item to share it, with the private note and no link', () => {
    render(
      <TeamShareModal
        title="Share thing"
        description={DESCRIPTION}
        privateNote={PRIVATE_NOTE}
        teammateNote={TEAMMATE_NOTE}
        url={URL}
        isOwner
        shared={false}
        onShare={vi.fn()}
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )
    const toggle = screen.getByRole('switch', { name: 'Share with the team' })

    expect(screen.getByRole('dialog', { name: 'Share thing' })).toBeInTheDocument()
    expect(toggle).not.toBeChecked()
    expect(toggle).toHaveAccessibleDescription(DESCRIPTION)
    expect(screen.getByText(PRIVATE_NOTE)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Link' })).toBeNull()
    expect(screen.queryByText(TEAMMATE_NOTE)).toBeNull()
  })

  it('gives the owner of a shared item its link to copy', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    render(
      <TeamShareModal
        title="Share thing"
        description={DESCRIPTION}
        privateNote={PRIVATE_NOTE}
        teammateNote={TEAMMATE_NOTE}
        url={URL}
        isOwner
        shared
        onShare={vi.fn()}
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Copy link' }))

    expect(screen.getByRole('switch', { name: 'Share with the team' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveValue(URL)
    expect(screen.queryByText(PRIVATE_NOTE)).toBeNull()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(URL)
  })

  it('asks to share the item with the next value when the switch is toggled', async () => {
    const onShare = vi.fn().mockResolvedValue()
    const user = userEvent.setup()
    render(
      <TeamShareModal
        title="Share thing"
        description={DESCRIPTION}
        privateNote={PRIVATE_NOTE}
        teammateNote={TEAMMATE_NOTE}
        url={URL}
        isOwner
        shared={false}
        onShare={onShare}
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )

    await user.click(screen.getByRole('switch', { name: 'Share with the team' }))

    expect(onShare).toHaveBeenCalledTimes(1)
    expect(onShare).toHaveBeenCalledWith(true)
  })

  it('puts the switch back and says why when sharing fails', async () => {
    const onShare = vi.fn().mockRejectedValue(new Error('Failed to share the thing'))
    const user = userEvent.setup()
    render(
      <TeamShareModal
        title="Share thing"
        description={DESCRIPTION}
        privateNote={PRIVATE_NOTE}
        teammateNote={TEAMMATE_NOTE}
        url={URL}
        isOwner
        shared={false}
        onShare={onShare}
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )

    await user.click(screen.getByRole('switch', { name: 'Share with the team' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to share the thing')
    expect(screen.getByRole('switch', { name: 'Share with the team' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Share with the team' })).toBeEnabled()
  })

  it('logs out instead of showing an error when the session expired', async () => {
    const onShare = vi.fn().mockRejectedValue(new ApiError('Unauthorized', 401))
    const onLogout = vi.fn()
    const user = userEvent.setup()
    render(
      <TeamShareModal
        title="Share thing"
        description={DESCRIPTION}
        privateNote={PRIVATE_NOTE}
        teammateNote={TEAMMATE_NOTE}
        url={URL}
        isOwner
        shared={false}
        onShare={onShare}
        onLogout={onLogout}
        onClose={vi.fn()}
      />
    )

    await user.click(screen.getByRole('switch', { name: 'Share with the team' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('tells a teammate who shared the item and gives them the link, without the switch', () => {
    render(
      <TeamShareModal
        title="Share thing"
        description={DESCRIPTION}
        privateNote={PRIVATE_NOTE}
        teammateNote={TEAMMATE_NOTE}
        url={URL}
        isOwner={false}
        shared
        onShare={vi.fn()}
        onLogout={vi.fn()}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText(TEAMMATE_NOTE)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveValue(URL)
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('closes from the Done button', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(
      <TeamShareModal
        title="Share thing"
        description={DESCRIPTION}
        privateNote={PRIVATE_NOTE}
        teammateNote={TEAMMATE_NOTE}
        url={URL}
        isOwner
        shared
        onShare={vi.fn()}
        onLogout={vi.fn()}
        onClose={onClose}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Done' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
