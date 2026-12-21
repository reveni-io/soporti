import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ReactFlowProvider, useEdgesState, useNodesState } from '@xyflow/react'
import DeleteControl from '../../../common/DeleteControl/DeleteControl.jsx'
import { ROUTES } from '../../../router/constants.js'
import { deleteFlow, isUnauthorized, setFlowEnabled } from '../../../services/services.js'
import { startsFromTicket } from '../block-catalog.js'
import BlockInspector from './BlockInspector/BlockInspector.jsx'
import FlowCanvas from './FlowCanvas/FlowCanvas.jsx'
import FlowHeader from '../FlowHeader/FlowHeader.jsx'
import TestBar from './TestBar/TestBar.jsx'
import { connectLine, createBlock, dropLooseSpent, toEdge, toGraph, toNode, withTries } from './flow-graph.js'
import { describeTestStep, lastStepOf, markTest } from './flow-test.js'
import { useFlow } from '../hooks/useFlow/useFlow.js'
import { useFlowSave } from './hooks/useFlowSave/useFlowSave.js'
import { useGraphHistory } from './hooks/useGraphHistory/useGraphHistory.js'
import { useFlowTest } from './hooks/useFlowTest/useFlowTest.js'
import './FlowEditor.css'

const NAME_MAX_LENGTH = 80

function describeSave({ isSaving, error }) {
  if (error) return `Not saved: ${error}`

  return isSaving ? 'Saving…' : 'Saved'
}

export default function FlowEditor({ flowId, token, onLogout }) {
  const { flow, loading, error } = useFlow(token, flowId, onLogout)

  if (loading) return <p className="flow-editor__muted">Loading...</p>
  if (error) return <p className="alert alert--error flow-editor__muted">{error}</p>

  return (
    <ReactFlowProvider>
      <FlowWorkbench flow={flow} token={token} onLogout={onLogout} />
    </ReactFlowProvider>
  )
}

function FlowWorkbench({ flow, token, onLogout }) {
  const [name, setName] = useState(flow.name)
  const [enabled, setEnabled] = useState(flow.enabled)
  const [notice, setNotice] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [palette, setPalette] = useState(null)
  const navigate = useNavigate()
  const [nodes, setNodes, onNodesChange] = useNodesState(flow.graph.blocks.map(toNode))
  const [edges, setEdges, onEdgesChange] = useEdgesState(flow.graph.lines.map(toEdge))
  const graph = toGraph(nodes, edges)
  const selected = nodes.find(node => node.selected)?.data.block ?? null
  const saveStatus = useFlowSave({
    token,
    flowId: flow.id,
    draft: { name, graph },
    onSaved: saved => setEnabled(saved.enabled),
    onLogout,
  })
  const history = useGraphHistory({ nodes, edges, setNodes, setEdges })
  const testing = useFlowTest({ token, flowId: flow.id, onLogout })
  const lastStep = selected ? lastStepOf(testing.test, selected.id) : null

  async function tryAction(action) {
    try {
      await action()
      setNotice(null)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setNotice(err.message)
    }
  }

  function handleToggle() {
    return tryAction(async () => {
      const { flow: saved } = await setFlowEnabled(token, flow.id, !enabled)

      setEnabled(saved.enabled)
    })
  }

  async function handleDelete() {
    setIsDeleting(true)
    await tryAction(async () => {
      await deleteFlow(token, flow.id)
      navigate(ROUTES.FLOWS)
    })
    setIsDeleting(false)
  }

  function addLine(connection) {
    setEdges(current => [...current, toEdge(connectLine(graph.lines, connection))])
  }

  function handleAdd(type) {
    history.remember()

    const from = palette?.from ? palette : null
    const block = createBlock(type, graph.blocks, from)

    setNodes(current => [...current.map(node => ({ ...node, selected: false })), { ...toNode(block), selected: true }])
    if (from) addLine({ source: from.from, sourceHandle: from.port, target: block.id })
    setPalette(null)
  }

  function handlePick(target) {
    history.remember()
    addLine({ source: palette.from, sourceHandle: palette.port, target })
    setPalette(null)
  }

  function handleChangeBlock(block) {
    history.remember(`change:${block.id}`)
    setNodes(current => current.map(node => (node.id === block.id ? { ...node, data: { ...node.data, block } } : node)))
  }

  function handleRemoveBlock(id) {
    history.remember()
    setNodes(current => current.filter(node => node.id !== id))
    setEdges(current => dropLooseSpent(current.filter(edge => edge.source !== id && edge.target !== id)))
  }

  function handleRemoveLine(line) {
    history.remember()
    setEdges(current => dropLooseSpent(current.filter(edge => edge.data.line !== line)))
  }

  function handleSetTries(blockId, max) {
    history.remember()
    setEdges(current => withTries(current, blockId, max))
  }

  function handleConnect(connection) {
    history.remember()
    addLine(connection)
  }

  function handleNodesChange(changes) {
    const moved = changes.find(change => change.type === 'position' && change.dragging)

    if (moved) history.remember(`move:${moved.id}`)
    if (changes.some(change => change.type === 'remove')) history.remember()

    onNodesChange(changes)
  }

  function handleEdgesChange(changes) {
    if (changes.some(change => change.type === 'remove')) history.remember()

    onEdgesChange(changes)
  }

  return (
    <div className="flow-editor">
      <FlowHeader flowId={flow.id} current="editor" token={token} onLogout={onLogout}>
        <input
          className="input flow-editor__name"
          aria-label="Flow name"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          onChange={event => setName(event.target.value)}
        />
        <p className="flow-editor__status" role="status">
          {describeSave(saveStatus)}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          className="chip chip--pill flow-editor__switch"
          onClick={handleToggle}
        >
          {enabled ? 'On' : 'Off'}
        </button>
        <button type="button" className="btn btn--secondary btn--sm" disabled={!history.canUndo} onClick={history.undo}>
          Undo
        </button>
        <DeleteControl
          label="Delete flow"
          question="Delete this flow and its runs?"
          busy={isDeleting}
          onDelete={handleDelete}
        />
      </FlowHeader>
      {notice && <p className="alert alert--error flow-editor__notice">{notice}</p>}
      <div className="flow-editor__body">
        <FlowCanvas
          nodes={nodes}
          edges={edges}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          marks={markTest(testing.test)}
          palette={palette}
          onConnect={handleConnect}
          onPalette={setPalette}
          onAdd={handleAdd}
          onPick={handlePick}
        >
          <TestBar
            needsTicket={startsFromTicket(graph)}
            test={testing.test}
            isBusy={testing.isBusy}
            error={testing.error}
            onStart={testing.start}
          />
        </FlowCanvas>
        <BlockInspector
          block={selected}
          graph={graph}
          token={token}
          onLogout={onLogout}
          onChange={handleChangeBlock}
          onRemove={handleRemoveBlock}
          onRemoveLine={handleRemoveLine}
          onSetTries={handleSetTries}
          onConnectFrom={(from, port) => setPalette({ from, port })}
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
