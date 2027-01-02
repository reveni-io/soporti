import { useState } from 'react'
import DeleteControl from '../../../../common/DeleteControl/DeleteControl.jsx'
import { FLOW_NAME_MAX_LENGTH, FLOW_VIEW_EDITOR } from '../../../../constants.js'
import BlockInspector from '../BlockInspector/BlockInspector.jsx'
import FlowCanvas from '../FlowCanvas/FlowCanvas.jsx'
import FlowHeader from '../../FlowHeader/FlowHeader.jsx'
import { useSourceNames } from '../../hooks/useSourceNames/useSourceNames.js'
import TestBar from '../TestBar/TestBar.jsx'
import { useFlowActions } from '../hooks/useFlowActions/useFlowActions.js'
import { useFlowDrawing } from '../hooks/useFlowDrawing/useFlowDrawing.js'
import { useFlowSave } from '../hooks/useFlowSave/useFlowSave.js'
import { useFlowStart } from '../hooks/useFlowStart/useFlowStart.js'
import { useFlowTest } from '../hooks/useFlowTest/useFlowTest.js'
import { usePickLists } from '../hooks/usePickLists/usePickLists.js'
import './FlowWorkbench.css'

const NOT_SAVED_PREFIX = 'Not saved: '
const SAVING_STATUS = 'Saving…'
const SAVED_STATUS = 'Saved'
const ON_LABEL = 'On'
const OFF_LABEL = 'Off'
const DROPPED_NOTICE =
  'Your last change here may not have been saved, and the flow was saved since. It opens as it is stored now: check it and make that change again if it is missing.'

function describeSave({ isSaving, error }) {
  if (error) return `${NOT_SAVED_PREFIX}${error}`

  return isSaving ? SAVING_STATUS : SAVED_STATUS
}

export default function FlowWorkbench({ flow, token, onLogout }) {
  const start = useFlowStart(flow)
  const [name, setName] = useState(start.name)
  const drawing = useFlowDrawing(start.graph)
  const sources = useSourceNames(token, onLogout)
  const picks = usePickLists(token, onLogout)
  const actions = useFlowActions({ flow, token, onLogout })
  const save = useFlowSave({
    token,
    flowId: flow.id,
    draft: { name, graph: drawing.graph },
    savedAt: flow.savedAt,
    isUnsaved: start.isUnsaved,
    onSaved: actions.handleSaved,
    onLogout,
  })
  const testing = useFlowTest({ token, flowId: flow.id, flush: save.flush, onLogout })
  const { selected } = drawing

  function handleConnectFrom(from, port) {
    drawing.setPalette({ from, port })
  }

  function handleNameChange(event) {
    setName(event.target.value)
  }

  const saveStatus = describeSave(save)
  const switchLabel = actions.isEnabled ? ON_LABEL : OFF_LABEL

  return (
    <div className="flow-workbench">
      <FlowHeader flowId={flow.id} current={FLOW_VIEW_EDITOR} token={token} onLogout={onLogout}>
        <input
          className="input flow-workbench__name"
          aria-label="Flow name"
          value={name}
          maxLength={FLOW_NAME_MAX_LENGTH}
          onChange={handleNameChange}
        />
        <p className="flow-workbench__status" role="status">
          {saveStatus}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={actions.isEnabled}
          className="chip chip--pill flow-workbench__switch"
          disabled={actions.isToggling}
          onClick={() => actions.handleToggle(save.flush)}
        >
          {switchLabel}
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          disabled={!drawing.canUndo}
          onClick={drawing.handleUndo}
        >
          Undo
        </button>
        <DeleteControl
          label="Delete flow"
          question="Delete this flow and its runs?"
          busy={actions.isDeleting}
          onDelete={actions.handleRemove}
        />
      </FlowHeader>
      {start.isDropped && <p className="alert alert--warning flow-workbench__notice">{DROPPED_NOTICE}</p>}
      {actions.notice && <p className="alert alert--error flow-workbench__notice">{actions.notice}</p>}
      <div className="flow-workbench__body">
        <FlowCanvas
          nodes={drawing.nodes}
          edges={drawing.edges}
          onNodesChange={drawing.handleNodesChange}
          onEdgesChange={drawing.handleEdgesChange}
          marks={testing.marks}
          palette={drawing.palette}
          onConnect={drawing.handleConnect}
          onPalette={drawing.setPalette}
          onAdd={drawing.handleAdd}
          onPick={drawing.handlePick}
        >
          <TestBar
            startType={drawing.startType}
            test={testing.test}
            isBusy={testing.isBusy}
            error={testing.error}
            onStart={testing.handleStart}
            onStop={testing.handleStop}
          />
        </FlowCanvas>
        <BlockInspector
          key={testing.test?.ask?.id ?? selected?.id}
          block={selected}
          graph={drawing.graph}
          sources={sources}
          picks={picks}
          token={token}
          onLogout={onLogout}
          onChange={drawing.handleBlockChange}
          onRemove={drawing.handleBlockRemove}
          onRemoveLine={drawing.handleLineRemove}
          onSetTries={drawing.handleTriesChange}
          onConnectFrom={handleConnectFrom}
          test={testing.forBlock(selected)}
        />
      </div>
    </div>
  )
}
