import Icon from '../../../../common/Icon/Icon.jsx'
import { BLOCK_KINDS, BLOCK_TYPES, START_KIND } from '../../block-catalog.js'
import './BlockPalette.css'

const TILE_ICON_SIZE = 16
const TYPES = Object.entries(BLOCK_TYPES)

export default function BlockPalette({ hasStart, onAdd, onClose }) {
  return (
    <div className="block-palette card" role="dialog" aria-label="Add block">
      <div className="block-palette__top">
        <b>Add block</b>
        <button type="button" className="chip" onClick={onClose}>
          Close
        </button>
      </div>
      {BLOCK_KINDS.map(group => (
        <PaletteGroup key={group.kind} group={group} isTaken={group.kind === START_KIND && hasStart} onAdd={onAdd} />
      ))}
    </div>
  )
}

function PaletteGroup({ group, isTaken, onAdd }) {
  return (
    <section className="block-palette__group" aria-label={group.name}>
      <p className="block-palette__group-name">{isTaken ? `${group.name}: this flow already has one` : group.name}</p>
      {TYPES.filter(([, definition]) => definition.kind === group.kind).map(([type, definition]) => (
        <button key={type} type="button" className="block-palette__item" disabled={isTaken} onClick={() => onAdd(type)}>
          <span className={`flow-tile flow-tile--${definition.kind}`}>
            <Icon name={definition.icon} size={TILE_ICON_SIZE} />
          </span>
          <span className="block-palette__text">
            <b>{definition.name}</b>
            <span className="block-palette__hint">{definition.hint}</span>
          </span>
        </button>
      ))}
    </section>
  )
}
