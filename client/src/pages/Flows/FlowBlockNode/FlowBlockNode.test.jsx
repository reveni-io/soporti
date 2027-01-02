import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import FlowBlockNode from './FlowBlockNode.jsx'
import {
  FLOW_CONDITION_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_LABELS,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SPENT_PORT,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
} from '../../../constants.js'

const { updateNodeInternals } = vi.hoisted(() => ({ updateNodeInternals: vi.fn() }))

vi.mock('@xyflow/react', () => {
  return {
    Handle: function Handle({ type, id, children, style }) {
      return (
        <span data-testid={`${type}-${id ?? 'in'}`} data-top={style?.top}>
          {children}
        </span>
      )
    },
    Position: { Left: 'left', Right: 'right' },
    useUpdateNodeInternals: function useUpdateNodeInternals() {
      return updateNodeInternals
    },
  }
})

describe('FlowBlockNode', () => {
  it('shows the block with a dot for each way out, labelled when there are several', () => {
    const block = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'urgent' }
    const ports = [
      { id: FLOW_YES_PORT, label: 'Yes' },
      { id: FLOW_NO_PORT, label: 'No' },
    ]

    render(<FlowBlockNode data={{ block, ports }} selected={false} />)

    expect(screen.getByText('Is it urgent?')).toBeInTheDocument()
    expect(screen.getByText('@urgent')).toBeInTheDocument()
    expect(screen.getByTestId('target-in')).toBeInTheDocument()
    expect(within(screen.getByTestId('source-yes')).getByText('Yes')).toBeInTheDocument()
    expect(screen.getByTestId('source-yes')).toHaveAttribute('data-top', `${100 / 3}%`)
    expect(within(screen.getByTestId('source-no')).getByText('No')).toBeInTheDocument()
  })

  it('has no way in when it starts the flow', () => {
    const block = { id: 'a', type: FLOW_SCHEDULE_BLOCK, title: 'Every Friday', ref: 'run' }

    const { container } = render(<FlowBlockNode data={{ block, ports: [{ id: FLOW_OUT_PORT, label: '' }] }} selected />)

    expect(screen.queryByTestId('target-in')).toBeNull()
    expect(screen.getByTestId('source-out')).toBeEmptyDOMElement()
    expect(container.firstChild).toHaveClass('flow-block-node--selected')
  })

  it('measures its dots again only when one is added or taken away, so the lines meet them and the first fit holds', () => {
    const block = { id: 'g', type: FLOW_GUARD_BLOCK, title: 'Legal guard', ref: 'guard' }
    const ports = [
      { id: FLOW_PASS_PORT, label: 'Passes' },
      { id: FLOW_WARN_PORT, label: 'Warns' },
    ]

    updateNodeInternals.mockClear()

    const { rerender } = render(<FlowBlockNode id="g" data={{ block, ports }} selected={false} />)

    expect(updateNodeInternals).not.toHaveBeenCalled()

    rerender(<FlowBlockNode id="g" data={{ block, ports }} selected />)

    expect(updateNodeInternals).not.toHaveBeenCalled()

    rerender(
      <FlowBlockNode id="g" data={{ block, ports: [...ports, { id: FLOW_SPENT_PORT, label: 'After 2' }] }} selected />
    )

    expect(screen.getByTestId('source-pass')).toHaveAttribute('data-top', '25%')
    expect(within(screen.getByTestId('source-spent')).getByText('After 2')).toBeInTheDocument()
    expect(screen.getByTestId('source-spent')).toHaveAttribute('data-top', '75%')
    expect(updateNodeInternals).toHaveBeenCalledTimes(1)
    expect(updateNodeInternals).toHaveBeenCalledWith('g')
  })

  it('measures its dots again when they change name but not number, as when the same id is another block', () => {
    const block = { id: 'g', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'urgent' }

    updateNodeInternals.mockClear()

    const { rerender } = render(
      <FlowBlockNode
        id="g"
        data={{
          block,
          ports: [
            { id: FLOW_YES_PORT, label: 'Yes' },
            { id: FLOW_NO_PORT, label: 'No' },
          ],
        }}
        selected={false}
      />
    )

    rerender(
      <FlowBlockNode
        id="g"
        data={{
          block: { ...block, type: FLOW_GUARD_BLOCK },
          ports: [
            { id: FLOW_PASS_PORT, label: 'Passes' },
            { id: FLOW_WARN_PORT, label: 'Warns' },
          ],
        }}
        selected={false}
      />
    )

    expect(screen.queryByTestId('source-yes')).toBeNull()
    expect(within(screen.getByTestId('source-warn')).getByText('Warns')).toBeInTheDocument()
    expect(screen.getByTestId('source-warn')).toHaveAttribute('data-top', `${200 / 3}%`)
    expect(updateNodeInternals).toHaveBeenCalledTimes(1)
    expect(updateNodeInternals).toHaveBeenCalledWith('g')
  })

  it('shows how the block did in the last test', () => {
    const block = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'urgent' }

    const { rerender } = render(<FlowBlockNode data={{ block, ports: [], mark: FLOW_RUN_DONE }} selected={false} />)

    expect(screen.getByText(FLOW_RUN_LABELS[FLOW_RUN_DONE])).toBeInTheDocument()

    rerender(<FlowBlockNode data={{ block, ports: [], mark: FLOW_RUN_FAILED }} selected={false} />)

    expect(screen.getByText(FLOW_RUN_LABELS[FLOW_RUN_FAILED])).toBeInTheDocument()

    rerender(<FlowBlockNode data={{ block, ports: [], mark: null }} selected={false} />)

    expect(screen.queryByText(FLOW_RUN_LABELS[FLOW_RUN_FAILED])).toBeNull()
  })
})
