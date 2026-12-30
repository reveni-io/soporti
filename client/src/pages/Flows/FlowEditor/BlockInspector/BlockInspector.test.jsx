import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlockInspector from './BlockInspector.jsx'

const INTEGRATIONS_URL_RE = /\/api\/integrations$/
const ANSWER_URL_RE = /\/api\/flow-asks\/21\/answer$/
const TRIAGE = { id: 'b', type: 'agent', title: 'Write the reply', ref: 'draft', values: { outputs: ['reply'] } }
const HOLDS = { id: 'd', type: 'condition', title: 'Does it hold?', ref: 'holds', values: {} }
const NOTE = { id: 'e', type: 'zendesk_note', title: 'Leave the reply', ref: 'note', values: {} }
const YES = { from: 'd', port: 'yes', to: 'e', max: null }
const BACK = { from: 'd', port: 'no', to: 'b', max: 2 }
const GRAPH = {
  blocks: [TRIAGE, HOLDS, NOTE],
  lines: [{ from: 'b', port: 'out', to: 'd', max: null }, YES, BACK],
}

describe('BlockInspector', () => {
  it('asks to pick a block when none is picked', () => {
    render(<BlockInspector block={null} graph={GRAPH} />)

    expect(
      screen.getByText('Pick a block to change what it does, or drag from a dot to draw a line.')
    ).toBeInTheDocument()
  })

  it('renames the block and changes its fields with what earlier blocks give', async () => {
    const onChange = vi.fn()

    render(<BlockInspector block={HOLDS} graph={GRAPH} onChange={onChange} />)

    await userEvent.type(screen.getByRole('textbox', { name: 'Block name' }), '!')
    await userEvent.click(screen.getByRole('button', { name: '@draft.reply' }))

    expect(screen.getByText('Chooses which line the flow follows.')).toBeInTheDocument()
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, { ...HOLDS, title: 'Does it hold?!' })
    expect(onChange).toHaveBeenNthCalledWith(2, { ...HOLDS, values: { field: '@draft.reply' } })
  })

  it('keeps what an agent reads and gives back in its advanced options, and says what its prompt uses', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ integrations: [] }) })
    const check = { id: 'f', type: 'agent', title: 'Check it', ref: 'check', values: { prompt: '@draft.reply Right?' } }
    const graph = { blocks: [TRIAGE, check], lines: [{ from: 'b', port: 'out', to: 'f', max: null }] }

    render(<BlockInspector block={check} graph={graph} token="tok" onChange={vi.fn()} />)
    const advanced = screen.getByText('Advanced options').closest('details')
    await userEvent.click(screen.getByText('Advanced options'))

    expect(advanced).toHaveAttribute('open')
    expect(advanced).toHaveTextContent('Can read')
    expect(advanced).toHaveTextContent('Gives back')
    expect(advanced).not.toHaveTextContent('What it has to do')
    expect(screen.getByText(/gives back as reply\./)).toHaveTextContent(
      '@draft.reply is what “Write the reply” gives back as reply.'
    )
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(INTEGRATIONS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })

  it('says where each way out goes and removes a line', async () => {
    const onRemoveLine = vi.fn()

    render(<BlockInspector block={HOLDS} graph={GRAPH} onRemoveLine={onRemoveLine} />)

    await userEvent.click(screen.getByRole('button', { name: 'Remove the line to Leave the reply' }))

    const goesTo = screen.getByRole('region', { name: 'Goes to' })

    expect(goesTo).toHaveTextContent('Yes: Leave the reply')
    expect(goesTo).toHaveTextContent('No: Write the reply (back, up to 2 times)')
    expect(onRemoveLine).toHaveBeenCalledTimes(1)
    expect(onRemoveLine).toHaveBeenCalledWith(YES)
  })

  it('chooses how many times a line goes back and what happens after', async () => {
    const onSetTries = vi.fn()

    const { rerender } = render(<BlockInspector block={HOLDS} graph={GRAPH} onSetTries={onSetTries} />)

    await userEvent.click(screen.getByRole('button', { name: '3 times' }))

    expect(screen.getByRole('button', { name: '2 times' })).toHaveAttribute('aria-pressed', 'true')
    expect(onSetTries).toHaveBeenCalledTimes(1)
    expect(onSetTries).toHaveBeenCalledWith('d', 3)
    expect(screen.getByText('After 2: the run stops and tells you')).toBeInTheDocument()

    const spent = { from: 'd', port: 'spent', to: 'e', max: null }
    rerender(
      <BlockInspector block={HOLDS} graph={{ ...GRAPH, lines: [...GRAPH.lines, spent] }} onSetTries={onSetTries} />
    )

    expect(screen.getByRole('region', { name: 'It can go back' })).toHaveTextContent('After 2: Leave the reply')
  })

  it('says the flow ends when nothing follows, and deletes the block', async () => {
    const onRemove = vi.fn()

    render(<BlockInspector block={NOTE} graph={GRAPH} onRemove={onRemove} />)

    await userEvent.click(screen.getByRole('button', { name: 'Delete block' }))

    expect(screen.getByText('the flow ends here')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'It can go back' })).toBeNull()
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledWith('e')
  })

  it('connects a way out to another block', async () => {
    const onConnectFrom = vi.fn()

    render(<BlockInspector block={HOLDS} graph={GRAPH} onConnectFrom={onConnectFrom} />)

    await userEvent.click(screen.getByRole('button', { name: 'Connect No to another block' }))

    expect(onConnectFrom).toHaveBeenCalledTimes(1)
    expect(onConnectFrom).toHaveBeenCalledWith('d', 'no')
  })

  it('shows what the block gave in the last test', () => {
    render(<BlockInspector block={NOTE} graph={GRAPH} test={{ ask: null, note: 'Not sent, this is a test.' }} />)

    expect(screen.getByRole('region', { name: 'Last test' })).toHaveTextContent('Not sent, this is a test.')
  })

  it('answers what the test waits for, or stops the test', async () => {
    const onAnswered = vi.fn()
    const onStop = vi.fn()
    const ask = { id: 21, kind: 'approval', title: 'Send this reply?', text: 'Sorry about the mug.', isEditable: false }
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ask }) })

    render(<BlockInspector block={NOTE} graph={GRAPH} token="tok" test={{ ask, note: null, onAnswered, onStop }} />)

    await userEvent.click(screen.getByRole('button', { name: 'Yes, go on' }))
    await userEvent.click(screen.getByRole('button', { name: 'Stop the test' }))

    expect(screen.getByRole('heading', { name: 'Send this reply?' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Block name' })).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(ANSWER_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: 'yes' })
    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledWith(ask)
    expect(onStop).toHaveBeenCalledTimes(1)
    expect(onStop).toHaveBeenCalledWith()
  })
})
