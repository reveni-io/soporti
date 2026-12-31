import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IdeaPanel from './IdeaPanel.jsx'
import { pullRequestSourceFixture } from '../__fixtures__/pull-request.js'
import { VIDEO_START_KINDS } from '../../../constants.js'

const SENTENCE_PLACEHOLDER_RE = /^e\.g\. How a customer/
const PULL_REQUEST_START = 'A pull request'
const LINK_HINT_RE = /paste the link of a pull request or a Shortcut story\./
const STORY_WORD_RE = /\bstory\b/i
const PULL_REQUEST_REPO = 'acme/shop'
const PULL_REQUEST_NUMBER = 482
const PULL_REQUEST_LINK = `https://example.com/${PULL_REQUEST_REPO}/pull/${PULL_REQUEST_NUMBER}`
const STORY_ID = 1290
const STORY_LINK = `https://app.example.com/acme/story/${STORY_ID}`
const TOOL_NAME = 'Shortcut'
const STORY_TITLE = 'Repeat an order'
const STORY_SOURCE = {
  kind: VIDEO_START_KINDS.STORY,
  tool: 'shortcut',
  id: STORY_ID,
  title: STORY_TITLE,
  toolName: TOOL_NAME,
}
const UPLOADS = { attachments: [], isUploading: false, error: null, addFiles: vi.fn(), removeAttachment: vi.fn() }

describe('IdeaPanel', () => {
  it('names the idea box after the question it answers and reports what is typed', async () => {
    const onIdeaChange = vi.fn()
    const user = userEvent.setup()

    render(
      <IdeaPanel
        idea=""
        storyTools={[]}
        error={null}
        isSaving={false}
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

  it('shows the pull request of the idea with the branch Soporti reads, and marks it as the start', () => {
    render(
      <IdeaPanel
        idea={PULL_REQUEST_LINK}
        storyTools={[]}
        source={pullRequestSourceFixture}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    const card = screen.getByRole('status')

    expect(card).toHaveTextContent(`Add recurring orders ${PULL_REQUEST_REPO} #${PULL_REQUEST_NUMBER}`)
    expect(card).toHaveTextContent(
      'Soporti reads the branch feat/recurring-orders, so the video shows what is not merged yet.'
    )
    expect(screen.getByRole('button', { name: PULL_REQUEST_START })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'A sentence' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('asks for the link of a pull request in the idea box when the person starts from one', async () => {
    const user = userEvent.setup()

    render(
      <IdeaPanel
        idea=""
        storyTools={[]}
        source={null}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    const box = screen.getByRole('textbox', { name: 'What do you want to show?' })

    expect(box.placeholder).toMatch(SENTENCE_PLACEHOLDER_RE)

    await user.click(screen.getByRole('button', { name: PULL_REQUEST_START }))

    expect(box).toHaveFocus()
    expect(box).toHaveAttribute(
      'placeholder',
      'Paste the link of a pull request, and add what to focus on if you like.'
    )
    expect(screen.getByRole('button', { name: PULL_REQUEST_START })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('presses the start the person picks even while a card is shown', async () => {
    const user = userEvent.setup()

    render(
      <IdeaPanel
        idea={PULL_REQUEST_LINK}
        storyTools={[]}
        source={{
          kind: VIDEO_START_KINDS.PULL_REQUEST,
          repo: PULL_REQUEST_REPO,
          number: PULL_REQUEST_NUMBER,
          title: 'Add recurring orders',
          branch: 'main',
        }}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'A sentence' }))

    expect(screen.getByRole('button', { name: 'A sentence' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: PULL_REQUEST_START })).toHaveAttribute('aria-pressed', 'false')
  })

  it('offers a story only when a task tool is connected, and names the tool', async () => {
    const user = userEvent.setup()

    render(
      <IdeaPanel
        idea=""
        storyTools={[TOOL_NAME]}
        source={null}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'A story' }))

    expect(screen.getByText(LINK_HINT_RE)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'What do you want to show?' })).toHaveAttribute(
      'placeholder',
      `Paste the link of a ${TOOL_NAME} story, and add what to focus on if you like.`
    )
  })

  it('never mentions a story when no task tool is connected', () => {
    render(
      <IdeaPanel
        idea=""
        storyTools={[]}
        source={null}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: 'A story' })).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(STORY_WORD_RE)
  })

  it('shows the story of the idea and marks it as the start', () => {
    render(
      <IdeaPanel
        idea={STORY_LINK}
        storyTools={[TOOL_NAME]}
        source={STORY_SOURCE}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    const card = screen.getByRole('status')

    expect(card).toHaveTextContent(STORY_TITLE)
    expect(card).toHaveTextContent(`Soporti uses the title, the description and the tasks of the ${TOOL_NAME} story.`)
    expect(screen.getByRole('button', { name: 'A story' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('asks for the link of a story without a tool name when the tool list did not load, then goes back to a sentence', () => {
    const { rerender } = render(
      <IdeaPanel
        idea={STORY_LINK}
        storyTools={[]}
        source={STORY_SOURCE}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    const box = screen.getByRole('textbox', { name: 'What do you want to show?' })

    expect(box).toHaveAttribute('placeholder', 'Paste the link of a story, and add what to focus on if you like.')

    rerender(
      <IdeaPanel
        idea=""
        storyTools={[]}
        source={null}
        error={null}
        isSaving={false}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    expect(box.placeholder).toMatch(SENTENCE_PLACEHOLDER_RE)
    expect(screen.getByRole('button', { name: 'A sentence' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('ties the error to the idea box', () => {
    render(
      <IdeaPanel
        idea=""
        storyTools={[]}
        error="Say what you want to show."
        isSaving={false}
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
      <IdeaPanel
        idea="Reports"
        storyTools={[]}
        error={null}
        isSaving={true}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled()

    rerender(
      <IdeaPanel
        idea="Reports"
        storyTools={[]}
        error={null}
        isSaving={false}
        uploads={{ ...UPLOADS, isUploading: true }}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Create storyboard' })).toBeDisabled()
  })

  it('saves an edited brief with the label it is given, shows its notice and offers no way to start over', () => {
    const { rerender } = render(
      <IdeaPanel
        idea="Reports"
        storyTools={[]}
        error={null}
        isSaving={false}
        saveLabel="Save and redo storyboard"
        notice={<p className="note">You changed the idea.</p>}
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Save and redo storyboard' })).toBeEnabled()
    expect(screen.getByText('You changed the idea.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create storyboard' })).toBeNull()
    expect(screen.queryByText('Start from')).toBeNull()

    rerender(
      <IdeaPanel
        idea="Reports"
        storyTools={[]}
        error={null}
        isSaving={true}
        saveLabel="Save and redo storyboard"
        uploads={UPLOADS}
        token="tok"
        onIdeaChange={vi.fn()}
        onIdeaPaste={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
  })

  it('reports the text that is pasted into the idea box', async () => {
    const onIdeaPaste = vi.fn()
    const user = userEvent.setup()

    render(
      <IdeaPanel
        idea=""
        storyTools={[]}
        error={null}
        isSaving={false}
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
