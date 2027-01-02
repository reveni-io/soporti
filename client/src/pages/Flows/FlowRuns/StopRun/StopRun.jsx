import { useStopRun } from '../hooks/useStopRun/useStopRun.js'
import './StopRun.css'

export default function StopRun({ flowId, run, token, onLogout, onStopped }) {
  const { canStop, isStopping, error, handleStop } = useStopRun({ flowId, run, token, onLogout, onStopped })

  if (!canStop) return null

  return (
    <div className="stop-run">
      <button type="button" className="btn btn--secondary btn--sm" disabled={isStopping} onClick={handleStop}>
        Stop the run
      </button>
      {error && <p className="alert alert--error">{error}</p>}
    </div>
  )
}
