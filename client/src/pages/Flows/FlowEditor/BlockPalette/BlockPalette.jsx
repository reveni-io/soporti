import BlockIcon from '../../BlockIcon/BlockIcon.jsx'
import { FLOW_MAX_BLOCKS, FLOW_MAX_LINES, FLOW_REFERENCE_PREFIX, FLOW_START_KIND } from '../../../../constants.js'
import { BLOCK_TYPES, blockTypesOfKind, paletteKinds } from '../../block-catalog.js'
import './BlockPalette.css'

const TILE_ICON_SIZE = 16

const IN_FLOW_LABEL = 'Already in this flow'
const NEXT_TITLE = 'What comes next?'
const ADD_TITLE = 'Add block'
const TAKEN_SUFFIX = ': this flow already has one'
const BLOCK_LIMIT = `A flow can have up to ${FLOW_MAX_BLOCKS} blocks. Delete one to add another.`
const LINE_LIMIT = `A flow can have up to ${FLOW_MAX_LINES} lines. Remove one to draw another.`

function limitOf({ isNext, isBlockFull, isLineFull }) {
  if (isNext && isLineFull) return LINE_LIMIT

  return isBlockFull ? BLOCK_LIMIT : null
}

export default function BlockPalette({ isNext, hasStart, isBlockFull, isLineFull, targets, onAdd, onPick, onClose }) {
  const title = isNext ? NEXT_TITLE : ADD_TITLE
  const groups = paletteKinds(isNext)
  const limit = limitOf({ isNext, isBlockFull, isLineFull })

  return (
    <div className="block-palette card card--floating" role="dialog" aria-label={title}>
      <div className="block-palette__top">
        <b>{title}</b>
        <button type="button" className="chip" onClick={() => onClose()}>
          Close
        </button>
      </div>
      {limit && <p className="block-palette__limit">{limit}</p>}
      {!limit &&
        groups.map(group => (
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
              hint={`${FLOW_REFERENCE_PREFIX}${block.ref}`}
              onClick={() => onPick(block.id)}
            />
          ))}
        </section>
      )}
    </div>
  )
}

function PaletteGroup({ group, isTaken, onAdd }) {
  const label = isTaken ? `${group.name}${TAKEN_SUFFIX}` : group.name

  return (
    <section className="block-palette__group" aria-label={group.name}>
      <p className="block-palette__group-name">{label}</p>
      {blockTypesOfKind(group.kind).map(([type, definition]) => (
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
