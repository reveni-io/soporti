import { Handle, Position } from '@xyflow/react'
import BlockIcon from '../BlockIcon/BlockIcon.jsx'
import {
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_LABELS,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_START_KIND,
  PERCENT,
} from '../../../constants.js'
import { BLOCK_TYPES } from '../block-catalog.js'
import { useRefreshedPorts } from '../hooks/useRefreshedPorts/useRefreshedPorts.js'
import './FlowBlockNode.css'

const TILE_ICON_SIZE = 16

const MARK_CLASSES = {
  [FLOW_RUN_DONE]: 'badge badge--success',
  [FLOW_RUN_WAITING]: 'badge',
  [FLOW_RUN_FAILED]: 'badge badge--warning',
  [FLOW_RUN_STOPPED]: 'badge badge--warning',
}

function portTop(index, count) {
  return `${((index + 1) * PERCENT) / (count + 1)}%`
}

export default function FlowBlockNode({ id, data, selected }) {
  const { block, ports, mark } = data
  const definition = BLOCK_TYPES[block.type]

  useRefreshedPorts(id, ports)

  return (
    <div className={selected ? 'flow-block-node flow-block-node--selected' : 'flow-block-node'}>
      {definition.kind !== FLOW_START_KIND && (
        <Handle type="target" position={Position.Left} className="flow-block-node__in" />
      )}
      <span className={`flows__tile flows__tile--${definition.kind}`}>
        <BlockIcon definition={definition} size={TILE_ICON_SIZE} />
      </span>
      <span className="flow-block-node__text">
        <b className="flow-block-node__title">{block.title}</b>
        <span className="flow-block-node__ref">@{block.ref}</span>
      </span>
      {mark && <span className={`${MARK_CLASSES[mark]} flow-block-node__mark`}>{FLOW_RUN_LABELS[mark]}</span>}
      {ports.map((port, index) => (
        <Handle
          key={port.id}
          id={port.id}
          type="source"
          position={Position.Right}
          className="flow-block-node__port"
          style={{ top: portTop(index, ports.length) }}
        >
          {port.label && <span className="flow-block-node__port-label">{port.label}</span>}
        </Handle>
      ))}
    </div>
  )
}
