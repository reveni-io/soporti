import { useState } from 'react'
import { goOnFlowRun, isUnauthorized } from '../../../../services/services.js'
import './GoOn.css'

export default function GoOn({ flow, run, token, onLogout, onStarted }) {
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const failed = run.status === 'failed' ? run.steps?.at(-1) : null
  const block = flow.graph.blocks.find(other => other.id === failed?.blockId)

  if (!failed?.error || !block) return null

  async function handleGoOn() {
    setIsStarting(true)

    try {
      const { run: started } = await goOnFlowRun(token, flow.id, run.id)

      onStarted(started)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
      setIsStarting(false)
    }
  }

  return (
    <div className="go-on" role="group" aria-label="It failed here">
      <p className="go-on__text">
        <b>“{block.title}” failed.</b> {failed.error} Fix it and go on from there: the blocks before it don’t run again.
      </p>
      <button type="button" className="btn btn--secondary btn--sm" disabled={isStarting} onClick={handleGoOn}>
        Go on from this block
      </button>
      {error && <p className="alert alert--error">{error}</p>}
    </div>
  )
}
