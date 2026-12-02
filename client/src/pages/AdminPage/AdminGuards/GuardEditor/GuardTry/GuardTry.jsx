import { useState } from 'react'
import { useGuardTry } from '../../../hooks/useGuardTry/useGuardTry.js'
import { describeRow, isWarning, TONE_OK } from './guard-try.js'
import './GuardTry.css'

export default function GuardTry({ token, guardId, set, onLogout }) {
  const [text, setText] = useState('')
  const { result, running, error, run } = useGuardTry(token, guardId, onLogout)

  function handleTextChange(event) {
    setText(event.target.value)
  }

  function handleSubmit(event) {
    event.preventDefault()
    run({ set, text })
  }

  return (
    <form className="guard-try" onSubmit={handleSubmit}>
      <p className="admin__muted">
        Paste a text and see what Jev answers to each question, with the questions as they are above, saved or not. Each
        try counts as a call of this guard.
      </p>
      <label className="guard-try__label">
        Text to check
        <textarea className="textarea" rows={4} value={text} onChange={handleTextChange} />
      </label>
      <div>
        <button className="btn btn--primary" type="submit" disabled={running || !text.trim()}>
          {running ? 'Checking...' : 'Check it'}
        </button>
      </div>
      {error && <p className="alert alert--error">{error}</p>}
      {result && <TryResult result={result} />}
    </form>
  )
}

function TryVerdict({ warnings }) {
  if (warnings === 0) return <p className="note">No warnings. Nothing here needs a second look.</p>

  return (
    <p className="alert alert--warning">
      <strong>
        {warnings} warning{warnings === 1 ? '' : 's'}.
      </strong>{' '}
      Someone should read this before it goes out.
    </p>
  )
}

function TryResult({ result }) {
  return (
    <div className="guard-try__result" aria-live="polite">
      <TryVerdict warnings={result.rows.filter(isWarning).length} />
      <ul className="guard-try__rows">
        {result.rows.map(row => (
          <TryRow key={row.questionId} row={row} minConfidence={result.minConfidence} />
        ))}
      </ul>
    </div>
  )
}

function TryRow({ row, minConfidence }) {
  const { tone, status, text } = describeRow(row, minConfidence)

  return (
    <li className="guard-try__row">
      <span className="guard-try__question">
        <strong>{row.question}</strong>
        <span className="admin__muted">
          {row.answer !== null && (
            <>
              Answer: <strong className="guard-try__answer">{row.answer}</strong> ·{' '}
            </>
          )}
          {text}
        </span>
      </span>
      <span className={`badge ${tone === TONE_OK ? 'badge--success' : 'badge--warning'}`}>{status}</span>
    </li>
  )
}
