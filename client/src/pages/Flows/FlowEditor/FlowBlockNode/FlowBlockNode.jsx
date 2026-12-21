import { Handle, Position } from '@xyflow/react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { BLOCK_TYPES, START_KIND } from '../../block-catalog.js'
import './FlowBlockNode.css'

const TILE_ICON_SIZE = 16
const PERCENT = 100

function portTop(index, count) {
  return `${((index + 1) * PERCENT) / (count + 1)}%`
}

export default function FlowBlockNode({ data, selected }) {
  const { block, ports } = data
  const definition = BLOCK_TYPES[block.type]

  return (
    <div className={selected ? 'flow-block flow-block--selected' : 'flow-block'}>
      {definition.kind !== START_KIND && <Handle type="target" position={Position.Left} className="flow-block__in" />}
      <span className={`flow-tile flow-tile--${definition.kind}`}>
        <Icon name={definition.icon} size={TILE_ICON_SIZE} />
      </span>
      <span className="flow-block__text">
        <b className="flow-block__title">{block.title}</b>
        <span className="flow-block__ref">@{block.ref}</span>
      </span>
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
