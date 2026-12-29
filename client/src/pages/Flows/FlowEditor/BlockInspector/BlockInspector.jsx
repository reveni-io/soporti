import BlockIcon from '../BlockIcon/BlockIcon.jsx'
import AnswerForm from '../../AnswerForm/AnswerForm.jsx'
import { askHeadline, BLOCK_TYPES, SPENT_PORT } from '../../block-catalog.js'
import BlockField from '../BlockField/BlockField.jsx'
import { dataFor, describeData, fieldsOf } from '../block-fields.js'
import { countTimes, portsOf } from '../flow-graph.js'
import './BlockInspector.css'

const TILE_ICON_SIZE = 18
const TITLE_MAX_LENGTH = 80
const TRIES = [1, 2, 3, 5]
const ABOUT = {
  start: 'Starts the flow. A flow has one of these.',
  think: 'Only reads. Writing anywhere is the job of the blocks that do things.',
  decide: 'Chooses which line the flow follows.',
  pause: 'The flow stops here and goes on later, even days later.',
  do: 'Writes outside Soporti, with exactly this text.',
}

export default function BlockInspector({
  block,
  graph,
  token,
  onLogout,
  onChange,
  onRemove,
  onRemoveLine,
  onSetTries,
  onConnectFrom,
  test,
}) {
  if (test?.ask) return <TestAsk test={test} token={token} onLogout={onLogout} />

  if (!block) {
    return (
      <aside className="block-inspector" aria-label="Block">
        <p className="block-inspector__muted">
          Pick a block to change what it does, or drag from a dot to draw a line.
        </p>
      </aside>
    )
  }

  const definition = BLOCK_TYPES[block.type]
  const data = dataFor(block, graph)
  const about = Object.fromEntries(data.map(reference => [reference, describeData(reference, graph.blocks)]))
  const fields = fieldsOf(block.type)
  const advanced = fields.filter(field => field.isAdvanced)

  function renderField(field) {
    return (
      <BlockField
        key={field.key}
        field={field}
        values={block.values}
        data={data}
        about={about}
        token={token}
        onLogout={onLogout}
        onChange={values => onChange({ ...block, values })}
      />
    )
  }

  return (
    <aside className="block-inspector" aria-label="Block">
      <div className="block-inspector__top">
        <span className={`flow-tile flow-tile--${definition.kind}`}>
          <BlockIcon definition={definition} size={TILE_ICON_SIZE} />
        </span>
        <input
          className="input block-inspector__title"
          aria-label="Block name"
          maxLength={TITLE_MAX_LENGTH}
          value={block.title}
          onChange={event => onChange({ ...block, title: event.target.value })}
        />
      </div>
      <p className="block-inspector__muted">{ABOUT[definition.kind]}</p>
      {fields.filter(field => !field.isAdvanced).map(renderField)}
      {advanced.length > 0 && (
        <details>
          <summary className="block-field__label block-inspector__summary">Advanced options</summary>
          <div className="block-inspector__advanced">{advanced.map(renderField)}</div>
        </details>
      )}
      <BlockLines
        block={block}
        graph={graph}
        onRemoveLine={onRemoveLine}
        onSetTries={onSetTries}
        onConnect={port => onConnectFrom(block.id, port)}
      />
      {test?.note && (
        <section className="block-inspector__section" aria-label="Last test">
          <span className="block-field__label">Last test</span>
          <pre className="flow-values">{test.note}</pre>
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
    <aside className="block-inspector" aria-label="Waiting for you">
      <div>
        <p className="block-inspector__muted">Waiting for you</p>
        <h2 className="block-inspector__heading">{askHeadline(test.ask)}</h2>
      </div>
      <AnswerForm
        key={test.ask.id}
        ask={{ ...test.ask, expiresAt: null }}
        token={token}
        onLogout={onLogout}
        onAnswered={test.onAnswered}
      />
      <p className="block-field__help">In a real run, whoever answers gets a Slack message and a notification.</p>
      <button type="button" className="btn btn--secondary btn--sm" onClick={test.onStop}>
        Stop the test
      </button>
    </aside>
  )
}

function BlockLines({ block, graph, onRemoveLine, onSetTries, onConnect }) {
  const lines = graph.lines.filter(line => line.from === block.id)
  const back = lines.find(line => line.max)
  const ports = portsOf(block, { lines: graph.lines, isSelected: true })

  function titleOf(id) {
    return graph.blocks.find(other => other.id === id)?.title ?? id
  }

  return (
    <>
      <section className="block-inspector__section" aria-label="Goes to">
        <span className="block-field__label">Goes to</span>
        {ports
          .filter(port => port.id !== SPENT_PORT)
          .map(port => (
            <PortLines
              key={port.id}
              port={port}
              lines={lines}
              titleOf={titleOf}
              onRemoveLine={onRemoveLine}
              onConnect={onConnect}
            />
          ))}
      </section>
      {back && (
        <section className="block-inspector__section" aria-label="It can go back">
          <span className="block-field__label">It can go back</span>
          <div className="block-field__row">
            {TRIES.map(tries => (
              <button
                key={tries}
                type="button"
                className="chip chip--pill block-field__chip"
                aria-pressed={back.max === tries}
                onClick={() => onSetTries(block.id, tries)}
              >
                {countTimes(tries)}
              </button>
            ))}
          </div>
          <PortLines
            port={ports.find(port => port.id === SPENT_PORT)}
            lines={lines}
            titleOf={titleOf}
            onRemoveLine={onRemoveLine}
            onConnect={onConnect}
          />
          <p className="block-field__help">
            Drag from “After {back.max}” on the block to choose what happens then: a Slack message, a Zendesk note,
            another agent.
          </p>
        </section>
      )}
    </>
  )
}

function PortLines({ port, lines, titleOf, onRemoveLine, onConnect }) {
  const prefix = port.label ? `${port.label}: ` : ''
  const leaving = lines.filter(line => line.port === port.id)
  const ending = port.id === SPENT_PORT ? 'the run stops and tells you' : 'the flow ends here'

  return (
    <>
      {leaving.map(line => (
        <LeavingLine key={line.to} line={line} prefix={prefix} titleOf={titleOf} onRemoveLine={onRemoveLine} />
      ))}
      <div className="block-inspector__line">
        <span>{`${prefix}${leaving.length > 0 ? 'another at the same time' : ending}`}</span>
        <button
          type="button"
          className="chip chip--pill block-field__chip"
          aria-label={port.label ? `Connect ${port.label} to another block` : 'Connect to another block'}
          onClick={() => onConnect(port.id)}
        >
          Connect
        </button>
      </div>
    </>
  )
}

function LeavingLine({ line, prefix, titleOf, onRemoveLine }) {
  return (
    <div className="block-inspector__line">
      <span>{`${prefix}${titleOf(line.to)}${line.max ? ` (back, up to ${countTimes(line.max)})` : ''}`}</span>
      <button
        type="button"
        className="chip chip--pill block-field__chip"
        aria-label={`Remove the line to ${titleOf(line.to)}`}
        onClick={() => onRemoveLine(line)}
      >
        Remove
      </button>
    </div>
  )
}
