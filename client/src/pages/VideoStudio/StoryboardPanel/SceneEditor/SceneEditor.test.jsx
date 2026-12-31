import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SceneEditor from './SceneEditor.jsx'
import { VIDEO_NARRATION_MAX_LENGTH, VIDEO_SCENE_TEXT_MAX_LENGTH } from '../../../../constants.js'

const SCENES = [
  { id: 'a', title: 'Hook', onScreenText: 'One click', durationSeconds: 4, sources: [] },
  {
    id: 'b',
    title: 'Pick',
    onScreenText: 'Choose',
    durationSeconds: 3,
    sources: [
      { repo: 'acme/shop', path: 'src/Checkout.jsx' },
      { repo: 'acme/ui', path: 'src/Button.jsx' },
    ],
  },
  { id: 'c', title: 'Done', onScreenText: 'Live', durationSeconds: 3, sources: [] },
]

const NARRATED = [
  { ...SCENES[0], narration: 'Share a report in one click.', narrationSeconds: 2.3 },
  { ...SCENES[1], narration: '', narrationSeconds: 0 },
  { ...SCENES[2], narration: 'Your team sees it at once, wherever they are working today.', narrationSeconds: 4.2 },
]
const IDLE_VOICE = { playingId: null, loadingId: null, error: null, errorId: null, toggle: vi.fn() }
const READ_ERROR = 'The voice provider could not read the voiceover. Try again in a moment.'

function Editable({ initialScenes, initialId, mainRepo, isEditable, voice = null }) {
  const [scenes, setScenes] = useState(initialScenes)
  const [selectedId, setSelectedId] = useState(initialId)
  const scene = scenes.find(item => item.id === selectedId)

  return (
    <SceneEditor
      scenes={scenes}
      scene={scene}
      mainRepo={mainRepo}
      isEditable={isEditable}
      voice={voice}
      onEdit={change => setScenes(change)}
      onSelect={setSelectedId}
    />
  )
}

describe('SceneEditor', () => {
  it('shows where a scene is drawn from, naming another repo in full', () => {
    render(
      <SceneEditor
        scenes={SCENES}
        scene={SCENES[1]}
        mainRepo="acme/shop"
        isEditable
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByText('src/Checkout.jsx')).toBeInTheDocument()
    expect(screen.getByText('acme/ui/src/Button.jsx')).toBeInTheDocument()
  })

  it('says when a scene shows no product screen', () => {
    render(
      <SceneEditor
        scenes={SCENES}
        scene={SCENES[0]}
        mainRepo="acme/shop"
        isEditable
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByText('No product screen')).toBeInTheDocument()
  })

  it('changes the text on screen as it is typed', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={SCENES} initialId="a" mainRepo="acme/shop" isEditable />)

    const text = screen.getByRole('textbox', { name: 'Text on screen' })

    await user.clear(text)
    await user.type(text, 'Two clicks ')

    expect(text).toHaveValue('Two clicks ')
  })

  it('stops the text on screen at the longest text a scene can save', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={SCENES} initialId="a" mainRepo="acme/shop" isEditable />)

    const text = screen.getByRole('textbox', { name: 'Text on screen' })

    await user.clear(text)
    await user.click(text)
    await user.paste('x'.repeat(VIDEO_SCENE_TEXT_MAX_LENGTH + 100))

    expect(text).toHaveValue('x'.repeat(VIDEO_SCENE_TEXT_MAX_LENGTH))
  })

  it('makes the scene a second longer or shorter', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={SCENES} initialId="a" mainRepo="acme/shop" isEditable />)

    await user.click(screen.getByRole('button', { name: 'One second more' }))
    expect(screen.getByText('5 s')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'One second less' }))
    await user.click(screen.getByRole('button', { name: 'One second less' }))
    expect(screen.getByText('3 s')).toBeInTheDocument()
  })

  it('moves the scene and keeps the focus on a button that still works', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={SCENES} initialId="b" mainRepo="acme/shop" isEditable />)

    await user.click(screen.getByRole('button', { name: 'Move the scene earlier' }))

    expect(screen.getByRole('heading', { name: '1. Pick' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move the scene earlier' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move the scene later' })).toHaveFocus()

    await user.keyboard('{Enter}')
    await user.keyboard('{Enter}')

    expect(screen.getByRole('heading', { name: '3. Pick' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move the scene earlier' })).toHaveFocus()
  })

  it('deletes the scene, opens the next one and moves the focus to it', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={SCENES} initialId="a" mainRepo="acme/shop" isEditable />)

    await user.click(screen.getByRole('button', { name: 'Delete the scene' }))

    expect(screen.getByRole('heading', { name: '1. Pick' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Delete the scene' })).toBeDisabled()
  })

  it('opens the previous scene after deleting the last one', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={SCENES} initialId="c" mainRepo="acme/shop" isEditable />)

    await user.click(screen.getByRole('button', { name: 'Delete the scene' }))

    expect(screen.getByRole('heading', { name: '2. Pick' })).toHaveFocus()
  })

  it('locks every control while the studio saves and runs an action', () => {
    render(
      <SceneEditor
        scenes={SCENES}
        scene={SCENES[1]}
        mainRepo="acme/shop"
        isEditable
        isBusy
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByRole('textbox', { name: 'Text on screen' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move the scene earlier' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move the scene later' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete the scene' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'One second more' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'One second less' })).toBeDisabled()
  })

  it('never deletes the only scene', () => {
    const only = [{ ...SCENES[0], durationSeconds: 10 }]

    render(
      <SceneEditor scenes={only} scene={only[0]} mainRepo="acme/shop" isEditable onEdit={vi.fn()} onSelect={vi.fn()} />
    )

    expect(screen.getByRole('button', { name: 'Delete the scene' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move the scene earlier' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move the scene later' })).toBeDisabled()
  })

  it('shows no voiceover for a video without one', () => {
    render(<Editable initialScenes={SCENES} initialId="a" mainRepo="acme/shop" isEditable />)

    expect(screen.queryByText('Voiceover')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Listen' })).toBeNull()
  })

  it('changes the voiceover as it is typed, up to its longest length', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={NARRATED} initialId="a" mainRepo="acme/shop" isEditable voice={IDLE_VOICE} />)

    const script = screen.getByRole('textbox', { name: 'Voiceover' })

    await user.clear(script)
    await user.type(script, 'Send it to the team ')

    expect(script).toHaveValue('Send it to the team ')
    expect(script).toHaveAttribute('maxLength', String(VIDEO_NARRATION_MAX_LENGTH))
  })

  it('says how long a voiceover takes to say against the length of its scene', () => {
    render(
      <SceneEditor
        scenes={NARRATED}
        scene={NARRATED[0]}
        mainRepo="acme/shop"
        isEditable
        voice={IDLE_VOICE}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByText('It takes about 2.3 s to say, and the scene lasts 4 s.')).toBeInTheDocument()
  })

  it('works out the length again while a changed voiceover is saved instead of showing the old one', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={NARRATED} initialId="c" mainRepo="acme/shop" isEditable voice={IDLE_VOICE} />)

    await user.clear(screen.getByRole('textbox', { name: 'Voiceover' }))
    await user.type(screen.getByRole('textbox', { name: 'Voiceover' }), 'Live at once.')

    expect(screen.getByText('Working out how long it takes to say...')).not.toHaveClass('scene-editor__fit--long')
    expect(screen.queryByText(/It takes about 4.2 s/)).toBeNull()
  })

  it('warns when a voiceover takes longer to say than its scene lasts', () => {
    render(
      <SceneEditor
        scenes={NARRATED}
        scene={NARRATED[2]}
        mainRepo="acme/shop"
        isEditable
        voice={IDLE_VOICE}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByText('It takes about 4.2 s to say. Shorten it or give the scene more time.')).toHaveClass(
      'scene-editor__fit--long'
    )
  })

  it('says when a scene has no voice and offers nothing to listen to', async () => {
    const user = userEvent.setup()

    render(<Editable initialScenes={NARRATED} initialId="a" mainRepo="acme/shop" isEditable voice={IDLE_VOICE} />)

    await user.clear(screen.getByRole('textbox', { name: 'Voiceover' }))

    expect(screen.getByText('No voice in this scene.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Listen' })).toBeDisabled()
  })

  it('reads the voiceover of the scene aloud and stops it', async () => {
    const toggle = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(
      <SceneEditor
        scenes={NARRATED}
        scene={NARRATED[0]}
        mainRepo="acme/shop"
        isEditable
        voice={{ ...IDLE_VOICE, toggle }}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Listen' }))
    rerender(
      <SceneEditor
        scenes={NARRATED}
        scene={NARRATED[0]}
        mainRepo="acme/shop"
        isEditable
        voice={{ ...IDLE_VOICE, playingId: 'a', toggle }}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Stop' }))

    expect(toggle).toHaveBeenCalledTimes(2)
    expect(toggle.mock.calls).toEqual([['a'], ['a']])
  })

  it('shows why the voiceover could not be read aloud only under the scene it was asked for', () => {
    const voice = { ...IDLE_VOICE, error: READ_ERROR, errorId: 'a' }
    const { rerender } = render(
      <SceneEditor
        scenes={NARRATED}
        scene={NARRATED[0]}
        mainRepo="acme/shop"
        isEditable
        voice={voice}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByText(READ_ERROR)).toBeInTheDocument()

    rerender(
      <SceneEditor
        scenes={NARRATED}
        scene={NARRATED[2]}
        mainRepo="acme/shop"
        isEditable
        voice={voice}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.queryByText(READ_ERROR)).toBeNull()
  })

  it('shows the voiceover as text and still reads it aloud once the video is in production', async () => {
    const toggle = vi.fn()
    const user = userEvent.setup()

    render(
      <SceneEditor
        scenes={NARRATED}
        scene={NARRATED[0]}
        mainRepo="acme/shop"
        isEditable={false}
        voice={{ ...IDLE_VOICE, toggle }}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Listen' }))

    expect(screen.getByText('Share a report in one click.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(toggle).toHaveBeenCalledTimes(1)
    expect(toggle).toHaveBeenCalledWith('a')
  })

  it('shows the scene without controls when it cannot be edited', () => {
    render(
      <SceneEditor
        scenes={SCENES}
        scene={SCENES[0]}
        mainRepo="acme/shop"
        isEditable={false}
        onEdit={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByText('One click')).toBeInTheDocument()
    expect(screen.getByText('4 s')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
