import { useState } from 'react'
import DeleteControl from '../../../../common/DeleteControl/DeleteControl.jsx'
import { startTypeOf } from '../../block-catalog.js'
import BlockInspector from '../BlockInspector/BlockInspector.jsx'
import FlowCanvas from '../FlowCanvas/FlowCanvas.jsx'
import FlowHeader from '../../FlowHeader/FlowHeader.jsx'
import TestBar from '../TestBar/TestBar.jsx'
import { describeTestStep, lastStepOf, markTest } from '../flow-test.js'
import { useFlowActions } from '../hooks/useFlowActions/useFlowActions.js'
import { useFlowDrawing } from '../hooks/useFlowDrawing/useFlowDrawing.js'
import { useFlowSave } from '../hooks/useFlowSave/useFlowSave.js'
import { useFlowTest } from '../hooks/useFlowTest/useFlowTest.js'
import './FlowWorkbench.css'

const NAME_MAX_LENGTH = 80

function describeSave({ isSaving, error }) {
  if (error) return `Not saved: ${error}`

  return isSaving ? 'Saving…' : 'Saved'
}

export default function FlowWorkbench({ flow, token, onLogout }) {
  const [name, setName] = useState(flow.name)
  const drawing = useFlowDrawing(flow.graph)
  const actions = useFlowActions({ flow, token, onLogout })
  const save = useFlowSave({
    token,
    flowId: flow.id,
    draft: { name, graph: drawing.graph },
    onSaved: saved => actions.setEnabled(saved.enabled),
    onLogout,
  })
  const testing = useFlowTest({ token, flowId: flow.id, onLogout })
  const { selected } = drawing
  const lastStep = selected ? lastStepOf(testing.test, selected.id) : null

  return (
    <div className="flow-workbench">
      <FlowHeader flowId={flow.id} current="editor" token={token} onLogout={onLogout}>
        <input
          className="input flow-workbench__name"
          aria-label="Flow name"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          onChange={event => setName(event.target.value)}
        />
        <p className="flow-workbench__status" role="status">
          {describeSave(save)}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={actions.enabled}
          className="chip chip--pill flow-workbench__switch"
          onClick={() => actions.toggle(save.flush)}
        >
          {actions.enabled ? 'On' : 'Off'}
        </button>
        <button type="button" className="btn btn--secondary btn--sm" disabled={!drawing.canUndo} onClick={drawing.undo}>
          Undo
        </button>
        <DeleteControl
          label="Delete flow"
          question="Delete this flow and its runs?"
          busy={actions.isDeleting}
          onDelete={actions.remove}
        />
      </FlowHeader>
      {actions.notice && <p className="alert alert--error flow-workbench__notice">{actions.notice}</p>}
      <div className="flow-workbench__body">
        <FlowCanvas
          nodes={drawing.nodes}
          edges={drawing.edges}
          onNodesChange={drawing.changeNodes}
          onEdgesChange={drawing.changeEdges}
          marks={markTest(testing.test)}
          palette={drawing.palette}
          onConnect={drawing.connect}
          onPalette={drawing.setPalette}
          onAdd={drawing.add}
          onPick={drawing.pick}
        >
          <TestBar
            startType={startTypeOf(drawing.graph)}
            test={testing.test}
            isBusy={testing.isBusy}
            error={testing.error}
            onStart={testing.start}
          />
        </FlowCanvas>
        <BlockInspector
          block={selected}
          graph={drawing.graph}
          token={token}
          onLogout={onLogout}
          onChange={drawing.changeBlock}
          onRemove={drawing.removeBlock}
          onRemoveLine={drawing.removeLine}
          onSetTries={drawing.setTries}
          onConnectFrom={(from, port) => drawing.setPalette({ from, port })}
          test={{
            ask: testing.test?.ask ?? null,
            note: lastStep ? describeTestStep(lastStep, selected) : null,
            onAnswered: testing.markAnswered,
            onStop: testing.stop,
          }}
        />
      </div>
    </div>
  )
}
