import { useEffect, useRef } from 'react'
import { Handle, Position, useUpdateNodeInternals } from '@xyflow/react'
import BlockIcon from '../BlockIcon/BlockIcon.jsx'
import {
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_START_KIND,
} from '../../../constants.js'
import { BLOCK_TYPES } from '../block-catalog.js'
import './FlowBlockNode.css'

const TILE_ICON_SIZE = 16
const PERCENT = 100
const MARKS = {
  [FLOW_RUN_DONE]: { label: 'Done', className: 'badge badge--success' },
  [FLOW_RUN_WAITING]: { label: 'Waiting', className: 'badge' },
  [FLOW_RUN_FAILED]: { label: 'Failed', className: 'badge badge--warning' },
  [FLOW_RUN_STOPPED]: { label: 'Stopped', className: 'badge badge--warning' },
}

function portTop(index, count) {
  return `${((index + 1) * PERCENT) / (count + 1)}%`
}

export default function FlowBlockNode({ id, data, selected }) {
  const { block, ports, mark } = data
  const definition = BLOCK_TYPES[block.type]
  const updateNodeInternals = useUpdateNodeInternals()
  const portIds = ports.map(port => port.id).join()
  const measuredPorts = useRef(portIds)

  useEffect(() => {
    if (measuredPorts.current === portIds) return

    measuredPorts.current = portIds
    updateNodeInternals(id)
  }, [id, portIds, updateNodeInternals])

  return (
    <div className={selected ? 'flow-block-node flow-block-node--selected' : 'flow-block-node'}>
      {definition.kind !== FLOW_START_KIND && (
        <Handle type="target" position={Position.Left} className="flow-block-node__in" />
      )}
      <span className={`flow-tile flow-tile--${definition.kind}`}>
        <BlockIcon definition={definition} size={TILE_ICON_SIZE} />
      </span>
      <span className="flow-block-node__text">
        <b className="flow-block-node__title">{block.title}</b>
        <span className="flow-block-node__ref">@{block.ref}</span>
      </span>
      {mark && <span className={`${MARKS[mark].className} flow-block-node__mark`}>{MARKS[mark].label}</span>}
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
