import { FLOW_VIEW_RUNS } from '../../../constants.js'
import FlowHeader from '../FlowHeader/FlowHeader.jsx'
import { useFlow } from '../hooks/useFlow/useFlow.js'
import { useSourceNames } from '../hooks/useSourceNames/useSourceNames.js'
import { useFlowRuns } from './hooks/useFlowRuns/useFlowRuns.js'
import { useRunSelection } from './hooks/useRunSelection/useRunSelection.js'
import GoOn from './GoOn/GoOn.jsx'
import RunNow from './RunNow/RunNow.jsx'
import StopRun from './StopRun/StopRun.jsx'
import RunBody from './RunBody/RunBody.jsx'
import { describeRunning } from '../run-summary.js'
import './FlowRuns.css'

const MISSING_RUN =
  'The run that link opens is not in this list: tests and older runs are left out. This is the newest one.'

export default function FlowRuns({ flowId, token, onLogout }) {
  const { flow, loading, error } = useFlow(token, flowId, onLogout)
  const {
    runs,
    graph: flowGraph,
    loading: runsLoading,
    error: runsError,
    reload,
  } = useFlowRuns(token, flowId, onLogout)
  const { describeSources } = useSourceNames(token, onLogout)
  const selection = useRunSelection({ runs, reload })
  const { run } = selection
  const graph = run?.graph ?? flowGraph

  if (loading || runsLoading) return <p className="flow-runs__wait">Loading...</p>
  if (error) return <p className="alert alert--error flow-runs__notice">{error}</p>

  const runningText = describeRunning(flow)

  return (
    <div className="flow-runs">
      <FlowHeader flowId={flow.id} current={FLOW_VIEW_RUNS} token={token} onLogout={onLogout}>
        <h1 className="flow-runs__name">{flow.name}</h1>
        <span className="flow-runs__muted">{runningText}</span>
        <RunNow flow={flow} token={token} onLogout={onLogout} onStarted={selection.handleStarted} />
      </FlowHeader>
      {runsError && <p className="alert alert--error flow-runs__notice">{runsError}</p>}
      {selection.isPickedMissing && <p className="note flow-runs__notice">{MISSING_RUN}</p>}
      <RunBody
        runs={runs}
        run={run}
        step={selection.step}
        graph={graph}
        hasRunsError={Boolean(runsError)}
        describeSources={describeSources}
        onPickRun={selection.handleRunPick}
        onPickStep={selection.handleStepPick}
        onPickBlock={selection.handleBlockPick}
      >
        {run && (
          <StopRun key={run.id} flowId={flow.id} run={run} token={token} onLogout={onLogout} onStopped={reload} />
        )}
        {run && (
          <GoOn
            key={run.id}
            flowId={flow.id}
            run={run}
            graph={flowGraph}
            token={token}
            onLogout={onLogout}
            onStarted={selection.handleStarted}
            onStale={reload}
          />
        )}
      </RunBody>
    </div>
  )
}
