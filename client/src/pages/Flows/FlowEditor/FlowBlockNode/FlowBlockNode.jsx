import { Handle, Position } from '@xyflow/react'
import BlockIcon from '../BlockIcon/BlockIcon.jsx'
import { FLOW_START_KIND } from '../../../../constants.js'
import { BLOCK_TYPES } from '../../block-catalog.js'
import './FlowBlockNode.css'

const TILE_ICON_SIZE = 16
const PERCENT = 100
const MARKS = {
  done: { label: 'Done', className: 'badge badge--success' },
  waiting: { label: 'Waiting', className: 'badge' },
  failed: { label: 'Failed', className: 'badge badge--warning' },
  stopped: { label: 'Stopped', className: 'badge badge--warning' },
}

function portTop(index, count) {
  return `${((index + 1) * PERCENT) / (count + 1)}%`
}

export default function FlowBlockNode({ data, selected }) {
  const { block, ports, mark } = data
  const definition = BLOCK_TYPES[block.type]

  return (
    <div className={selected ? 'flow-block flow-block--selected' : 'flow-block'}>
      {definition.kind !== FLOW_START_KIND && (
        <Handle type="target" position={Position.Left} className="flow-block__in" />
      )}
      <span className={`flow-tile flow-tile--${definition.kind}`}>
        <BlockIcon definition={definition} size={TILE_ICON_SIZE} />
      </span>
      <span className="flow-block__text">
        <b className="flow-block__title">{block.title}</b>
        <span className="flow-block__ref">@{block.ref}</span>
      </span>
      {mark && <span className={`${MARKS[mark].className} flow-block__mark`}>{MARKS[mark].label}</span>}
      {ports.map((port, index) => (
        <Handle
          key={port.id}
          id={port.id}
          type="source"
          position={Position.Right}
          className="flow-block__port"
          style={{ top: portTop(index, ports.length) }}
        >
          {port.label && <span className="flow-block__port-label">{port.label}</span>}
        </Handle>
      ))}
    </div>
  )
}
