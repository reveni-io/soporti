import { useGoOn } from '../hooks/useGoOn/useGoOn.js'
import './GoOn.css'

export default function GoOn({ flowId, run, graph, token, onLogout, onStarted, onStale }) {
  const { block, isStarting, error, handleGoOn } = useGoOn({
    flowId,
    run,
    graph,
    token,
    onLogout,
    onStarted,
    onStale,
  })

  if (!block && error) return <p className="alert alert--error">{error}</p>
  if (!block) return null

  return (
    <div className="alert alert--warning go-on" role="group" aria-label="It failed here">
      <p className="go-on__text">
        <b>“{block.title}” failed.</b> Fix it and go on from there: the blocks before it don’t run again.
      </p>
      <button type="button" className="btn btn--secondary btn--sm" disabled={isStarting} onClick={handleGoOn}>
        Go on from this block
      </button>
      {error && <p className="alert alert--error">{error}</p>}
    </div>
  )
}
