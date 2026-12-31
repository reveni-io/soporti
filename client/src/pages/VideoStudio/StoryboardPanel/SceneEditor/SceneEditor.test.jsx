import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SceneEditor from './SceneEditor.jsx'
import { VIDEO_SCENE_TEXT_MAX_LENGTH } from '../../../../constants.js'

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

function Editable({ initialScenes, initialId, mainRepo, isEditable }) {
  const [scenes, setScenes] = useState(initialScenes)
  const [selectedId, setSelectedId] = useState(initialId)
  const scene = scenes.find(item => item.id === selectedId)

  return (
    <SceneEditor
      scenes={scenes}
      scene={scene}
      mainRepo={mainRepo}
      isEditable={isEditable}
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
