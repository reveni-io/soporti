import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import FlowBlockNode from './FlowBlockNode.jsx'

vi.mock('@xyflow/react', () => ({
  Handle: ({ type, id, children, style }) => (
    <span data-testid={`${type}-${id ?? 'in'}`} data-top={style?.top}>
      {children}
    </span>
  ),
  Position: { Left: 'left', Right: 'right' },
}))

describe('FlowBlockNode', () => {
  it('shows the block with a dot for each way out, labelled when there are several', () => {
    const block = { id: 'c', type: 'condition', title: 'Is it urgent?', ref: 'urgent' }
    const ports = [
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ]

    render(<FlowBlockNode data={{ block, ports }} selected={false} />)

    expect(screen.getByText('Is it urgent?')).toBeInTheDocument()
    expect(screen.getByText('@urgent')).toBeInTheDocument()
    expect(screen.getByTestId('target-in')).toBeInTheDocument()
    expect(screen.getByTestId('source-yes')).toHaveTextContent('Yes')
    expect(screen.getByTestId('source-yes')).toHaveAttribute('data-top', `${100 / 3}%`)
    expect(screen.getByTestId('source-no')).toHaveTextContent('No')
  })

  it('has no way in when it starts the flow', () => {
    const block = { id: 'a', type: 'schedule', title: 'Every Friday', ref: 'run' }

    const { container } = render(<FlowBlockNode data={{ block, ports: [{ id: 'out', label: '' }] }} selected />)

    expect(screen.queryByTestId('target-in')).toBeNull()
    expect(screen.getByTestId('source-out')).toBeEmptyDOMElement()
    expect(container.firstChild).toHaveClass('flow-block--selected')
  })

  it('shows how the block did in the last test', () => {
    const block = { id: 'c', type: 'condition', title: 'Is it urgent?', ref: 'urgent' }

    const { rerender } = render(<FlowBlockNode data={{ block, ports: [], mark: 'done' }} selected={false} />)
    expect(screen.getByText('Done')).toBeInTheDocument()

    rerender(<FlowBlockNode data={{ block, ports: [], mark: 'failed' }} selected={false} />)
    expect(screen.getByText('Failed')).toBeInTheDocument()

    rerender(<FlowBlockNode data={{ block, ports: [], mark: null }} selected={false} />)
    expect(screen.queryByText('Failed')).toBeNull()
  })
})
