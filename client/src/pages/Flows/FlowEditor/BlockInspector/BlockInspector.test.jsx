import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  FLOW_AGENT_BLOCK,
  FLOW_ASK_APPROVAL,
  FLOW_BLOCK_TITLE_MAX_LENGTH,
  FLOW_CONDITION_BLOCK,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_SPENT_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
} from '../../../../constants.js'
import BlockInspector from './BlockInspector.jsx'

const GIVES_BACK_RE = /gives back as reply\./
const ANSWER_URL_RE = /\/api\/flow-asks\/21\/answer$/

describe('BlockInspector', () => {
  it('asks to pick a block when none is picked', () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }

    render(<BlockInspector block={null} graph={graph} />)

    expect(
      screen.getByText('Pick a block to change what it does, or drag from a dot to draw a line.')
    ).toBeInTheDocument()
  })

  it('renames the block and changes its fields with what earlier blocks give', async () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }
    const onChange = vi.fn()

    render(<BlockInspector block={holds} graph={graph} onChange={onChange} />)

    expect(screen.getByRole('textbox', { name: 'Block name' })).toHaveAttribute(
      'maxLength',
      String(FLOW_BLOCK_TITLE_MAX_LENGTH)
    )

    await userEvent.type(screen.getByRole('textbox', { name: 'Block name' }), '!')
    await userEvent.click(screen.getByRole('button', { name: '@draft.reply' }))

    expect(screen.getByText('Chooses which line the flow follows.')).toBeInTheDocument()
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, { ...holds, title: 'Does it hold?!' })
    expect(onChange).toHaveBeenNthCalledWith(2, { ...holds, values: { field: '@draft.reply' } })
  })

  it('keeps what an agent reads and gives back in its advanced options, and says what its prompt uses', async () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const check = {
      id: 'f',
      type: FLOW_AGENT_BLOCK,
      title: 'Check it',
      ref: 'check',
      values: { prompt: '@draft.reply Right?' },
    }
    const graph = { blocks: [triage, check], lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'f', max: null }] }
    const sources = { integrations: [{ id: 'notion', name: 'Notion', selectable: true }], error: null }

    render(<BlockInspector block={check} graph={graph} sources={sources} token="tok" onChange={vi.fn()} />)

    const advanced = screen.getByText('Advanced options').closest('details')

    await userEvent.click(screen.getByText('Advanced options'))

    expect(advanced).toHaveAttribute('open')
    expect(advanced).toHaveTextContent('Can read')
    expect(advanced).toHaveTextContent('Gives back')
    expect(advanced).not.toHaveTextContent('What it has to do')
    expect(screen.getByText(GIVES_BACK_RE)).toHaveTextContent(
      '@draft.reply is what “Write the reply” gives back as reply.'
    )
    expect(within(advanced).getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says where each way out goes and removes a line', async () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }
    const onRemoveLine = vi.fn()

    render(<BlockInspector block={holds} graph={graph} onRemoveLine={onRemoveLine} />)

    await userEvent.click(screen.getByRole('button', { name: 'Remove the line to Leave the reply' }))

    const goesTo = screen.getByRole('region', { name: 'Goes to' })

    expect(goesTo).toHaveTextContent('Yes: Leave the reply')
    expect(goesTo).toHaveTextContent('No: Write the reply (back, up to 2 times)')
    expect(onRemoveLine).toHaveBeenCalledTimes(1)
    expect(onRemoveLine).toHaveBeenCalledWith(yes)
  })

  it('chooses how many times a line goes back and what happens after', async () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }
    const onSetTries = vi.fn()

    const { rerender } = render(<BlockInspector block={holds} graph={graph} onSetTries={onSetTries} />)

    await userEvent.click(screen.getByRole('button', { name: '3 times' }))

    expect(screen.getByRole('button', { name: '2 times' })).toHaveAttribute('aria-pressed', 'true')
    expect(onSetTries).toHaveBeenCalledTimes(1)
    expect(onSetTries).toHaveBeenCalledWith('d', 3)
    expect(screen.getByText('After 2: the run stops and tells you')).toBeInTheDocument()

    const spent = { from: 'd', port: FLOW_SPENT_PORT, to: 'e', max: null }

    rerender(
      <BlockInspector block={holds} graph={{ ...graph, lines: [...graph.lines, spent] }} onSetTries={onSetTries} />
    )

    expect(screen.getByRole('region', { name: 'It can go back' })).toHaveTextContent('After 2: Leave the reply')
  })

  it('says the flow ends when nothing follows, and deletes the block', async () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }
    const onRemove = vi.fn()

    render(<BlockInspector block={note} graph={graph} onRemove={onRemove} />)

    await userEvent.click(screen.getByRole('button', { name: 'Delete block' }))

    expect(screen.getByText('the flow ends here')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'It can go back' })).toBeNull()
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledWith('e')
  })

  it('connects a way out to another block', async () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }
    const onConnectFrom = vi.fn()

    render(<BlockInspector block={holds} graph={graph} onConnectFrom={onConnectFrom} />)

    await userEvent.click(screen.getByRole('button', { name: 'Connect No to another block' }))

    expect(onConnectFrom).toHaveBeenCalledTimes(1)
    expect(onConnectFrom).toHaveBeenCalledWith('d', FLOW_NO_PORT)
  })

  it('shows what the block gave in the last test', () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }

    render(<BlockInspector block={note} graph={graph} test={{ ask: null, note: 'Not sent, this is a test.' }} />)

    expect(screen.getByRole('region', { name: 'Last test' })).toHaveTextContent('Not sent, this is a test.')
  })

  it('answers what the test waits for', async () => {
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Write the reply',
      ref: 'draft',
      values: { outputs: ['reply'] },
    }
    const holds = { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', values: {} }
    const note = { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note', values: {} }
    const yes = { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null }
    const back = { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const graph = {
      blocks: [triage, holds, note],
      lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null }, yes, back],
    }
    const onAnswered = vi.fn()
    const ask = {
      id: 21,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'Sorry about the mug.',
      isEditable: false,
    }

    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ask }) })

    render(<BlockInspector block={note} graph={graph} token="tok" test={{ ask, note: null, onAnswered }} />)

    await userEvent.click(screen.getByRole('button', { name: 'Yes, go on' }))

    expect(screen.getByRole('heading', { name: 'Send this reply?' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Block name' })).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(ANSWER_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: FLOW_YES_PORT })
    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledWith(ask)
    expect(screen.queryByRole('button', { name: 'Stop the test' })).toBeNull()
  })
})
