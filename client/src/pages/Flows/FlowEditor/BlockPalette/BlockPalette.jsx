import BlockIcon from '../../BlockIcon/BlockIcon.jsx'
import { FLOW_START_KIND } from '../../../../constants.js'
import { BLOCK_KINDS, BLOCK_TYPES } from '../../block-catalog.js'
import './BlockPalette.css'

const TILE_ICON_SIZE = 16

const TYPES = Object.entries(BLOCK_TYPES)

const IN_FLOW_LABEL = 'Already in this flow'
const NEXT_TITLE = 'What comes next?'
const ADD_TITLE = 'Add block'

export default function BlockPalette({ isNext, hasStart, targets, onAdd, onPick, onClose }) {
  const title = isNext ? NEXT_TITLE : ADD_TITLE
  const groups = isNext ? BLOCK_KINDS.filter(group => group.kind !== FLOW_START_KIND) : BLOCK_KINDS

  return (
    <div className="block-palette card card--floating" role="dialog" aria-label={title}>
      <div className="block-palette__top">
        <b>{title}</b>
        <button type="button" className="chip" onClick={() => onClose()}>
          Close
        </button>
      </div>
      {groups.map(group => (
        <PaletteGroup
          key={group.kind}
          group={group}
          isTaken={group.kind === FLOW_START_KIND && hasStart}
          onAdd={onAdd}
        />
      ))}
      {isNext && targets.length > 0 && (
        <section className="block-palette__group" aria-label={IN_FLOW_LABEL}>
          <p className="block-palette__group-name">{IN_FLOW_LABEL}</p>
          {targets.map(block => (
            <PaletteItem
              key={block.id}
              definition={BLOCK_TYPES[block.type]}
              name={block.title}
              hint={`@${block.ref}`}
              onClick={() => onPick(block.id)}
            />
          ))}
        </section>
      )}
    </div>
  )
}

function PaletteGroup({ group, isTaken, onAdd }) {
  return (
    <section className="block-palette__group" aria-label={group.name}>
      <p className="block-palette__group-name">{isTaken ? `${group.name}: this flow already has one` : group.name}</p>
      {TYPES.filter(([, definition]) => definition.kind === group.kind).map(([type, definition]) => (
        <PaletteItem
          key={type}
          definition={definition}
          name={definition.name}
          hint={definition.hint}
          isDisabled={isTaken}
          onClick={() => onAdd(type)}
        />
      ))}
    </section>
  )
}

function PaletteItem({ definition, name, hint, isDisabled, onClick }) {
  return (
    <button type="button" className="block-palette__item" disabled={isDisabled} onClick={onClick}>
      <span className={`flows__tile flows__tile--${definition.kind}`}>
        <BlockIcon definition={definition} size={TILE_ICON_SIZE} />
      </span>
      <span className="block-palette__text">
        <b>{name}</b>
        <span className="block-palette__hint">{hint}</span>
      </span>
    </button>
  )
}
