import BlockIcon from '../../BlockIcon/BlockIcon.jsx'
import AnswerForm from '../../AnswerForm/AnswerForm.jsx'
import { askHeadline, BLOCK_KINDS, BLOCK_TYPES } from '../../block-catalog.js'
import BlockField from '../BlockField/BlockField.jsx'
import ChipGroup from '../BlockField/ChipGroup/ChipGroup.jsx'
import { countTimes } from '../../flow-graph.js'
import { useBlockInspectorView } from '../hooks/useBlockInspectorView/useBlockInspectorView.js'
import { FLOW_BLOCK_TITLE_MAX_LENGTH } from '../../../../constants.js'
import './BlockInspector.css'

const TILE_ICON_SIZE = 18
const BLOCK_LABEL = 'Block'
const LAST_TEST = 'Last test'
const WAITING_FOR_YOU = 'Waiting for you'
const GOES_TO = 'Goes to'
const CAN_GO_BACK = 'It can go back'

const TRY_OPTIONS = [1, 2, 3, 5].map(tries => ({ value: tries, name: countTimes(tries) }))

const ABOUT = Object.fromEntries(BLOCK_KINDS.map(group => [group.kind, group.about]))

export default function BlockInspector({
  block,
  graph,
  sources,
  picks,
  token,
  onLogout,
  onChange,
  onRemove,
  onRemoveLine,
  onSetTries,
  onConnectFrom,
  test,
}) {
  const { data, about, lines, basic, advanced } = useBlockInspectorView(block, graph)

  if (test?.ask) return <TestAsk test={test} token={token} onLogout={onLogout} />

  if (!block) {
    return (
      <aside className="block-inspector" aria-label={BLOCK_LABEL}>
        <p className="block-inspector__muted">
          Pick a block to change what it does, or drag from a dot to draw a line.
        </p>
      </aside>
    )
  }

  const definition = BLOCK_TYPES[block.type]

  function handleTitleChange(event) {
    onChange({ ...block, title: event.target.value })
  }

  function handleValuesChange(values) {
    onChange({ ...block, values })
  }

  function renderField(field) {
    return (
      <BlockField
        key={field.key}
        field={field}
        values={block.values}
        data={data}
        about={about}
        sources={sources}
        picks={picks}
        onChange={handleValuesChange}
      />
    )
  }

  return (
    <aside className="block-inspector" aria-label={BLOCK_LABEL}>
      <div className="block-inspector__top">
        <span className={`flows__tile flows__tile--${definition.kind}`}>
          <BlockIcon definition={definition} size={TILE_ICON_SIZE} />
        </span>
        <input
          className="input block-inspector__title"
          aria-label="Block name"
          maxLength={FLOW_BLOCK_TITLE_MAX_LENGTH}
          value={block.title}
          onChange={handleTitleChange}
        />
      </div>
      <p className="block-inspector__muted">{ABOUT[definition.kind]}</p>
      {basic.map(renderField)}
      {advanced.length > 0 && (
        <details>
          <summary className="block-inspector__label block-inspector__summary">Advanced options</summary>
          <div className="block-inspector__advanced">{advanced.map(renderField)}</div>
        </details>
      )}
      <BlockLines
        block={block}
        lines={lines}
        onRemoveLine={onRemoveLine}
        onSetTries={onSetTries}
        onConnect={port => onConnectFrom(block.id, port)}
      />
      {test?.note && (
        <section className="block-inspector__section" aria-label={LAST_TEST}>
          <span className="block-inspector__label">{LAST_TEST}</span>
          <pre className="flows__values">{test.note}</pre>
        </section>
      )}
      <button
        type="button"
        className="btn btn--danger btn--sm block-inspector__remove"
        onClick={() => onRemove(block.id)}
      >
        Delete block
      </button>
    </aside>
  )
}

function TestAsk({ test, token, onLogout }) {
  return (
    <aside className="block-inspector" aria-label={WAITING_FOR_YOU}>
      <div>
        <p className="block-inspector__muted">{WAITING_FOR_YOU}</p>
        <h2 className="block-inspector__heading">{askHeadline(test.ask)}</h2>
      </div>
      <AnswerForm
        key={test.ask.id}
        ask={{ ...test.ask, expiresAt: null }}
        token={token}
        onLogout={onLogout}
        onAnswered={test.onAnswered}
      />
      <p className="block-inspector__help">In a real run, whoever answers gets a Slack message and a notification.</p>
    </aside>
  )
}

function BlockLines({ block, lines, onRemoveLine, onSetTries, onConnect }) {
  const { ports, back, spent } = lines

  function isBackLimit(tries) {
    return tries === back.max
  }

  return (
    <>
      <section className="block-inspector__section" aria-label={GOES_TO}>
        <span className="block-inspector__label">{GOES_TO}</span>
        {ports.map(port => (
          <PortLines key={port.id} port={port} onRemoveLine={onRemoveLine} onConnect={onConnect} />
        ))}
      </section>
      {back && (
        <section className="block-inspector__section" aria-label={CAN_GO_BACK}>
          <span className="block-inspector__label">{CAN_GO_BACK}</span>
          <ChipGroup
            label="Times it can go back"
            options={TRY_OPTIONS}
            isOn={isBackLimit}
            onPick={tries => onSetTries(block.id, tries)}
          />
          <PortLines port={spent} onRemoveLine={onRemoveLine} onConnect={onConnect} />
          <p className="block-inspector__help">
            Drag from “After {back.max}” on the block to choose what happens then: a Slack message, a Zendesk note,
            another agent.
          </p>
        </section>
      )}
    </>
  )
}

function PortLines({ port, onRemoveLine, onConnect }) {
  return (
    <>
      {port.leaving.map(leaving => (
        <LeavingLine key={leaving.line.to} leaving={leaving} onRemoveLine={onRemoveLine} />
      ))}
      <div className="block-inspector__line">
        <span>{port.rest}</span>
        <button
          type="button"
          className="chip chip--pill block-inspector__action"
          aria-label={port.connectLabel}
          onClick={() => onConnect(port.id)}
        >
          Connect
        </button>
      </div>
    </>
  )
}

function LeavingLine({ leaving, onRemoveLine }) {
  return (
    <div className="block-inspector__line">
      <span>{leaving.text}</span>
      <button
        type="button"
        className="chip chip--pill block-inspector__action"
        aria-label={`Remove the line to ${leaving.title}`}
        onClick={() => onRemoveLine(leaving.line)}
      >
        Remove
      </button>
    </div>
  )
}
