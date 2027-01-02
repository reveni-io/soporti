import { useRef, useState } from 'react'
import {
  cancelReview,
  dismissReviewNotice,
  isConflict,
  isUnauthorized,
  moveReviewUp,
  requestReview,
} from '../../../../../services/services.js'
import { pullRequestName } from '../../review-text.js'

async function sendAction(action, doneText) {
  try {
    await action()

    return { text: doneText, isError: false, isDone: true }
  } catch (err) {
    if (isUnauthorized(err)) return null

    return { text: err.message, isError: !isConflict(err), isDone: false }
  }
}

export function useReviewActions({ token, onLogout, reload }) {
  const [isSending, setIsSending] = useState(false)
  const [notice, setNotice] = useState(null)
  const isSendingRef = useRef(false)

  async function perform(action, doneText) {
    if (isSendingRef.current) return

    isSendingRef.current = true
    setIsSending(true)

    const result = await sendAction(action, doneText)

    if (!result) {
      onLogout?.()
      return
    }

    await reload()
    isSendingRef.current = false
    setIsSending(false)
    setNotice(result)
  }

  function cancel(run, doneText = `${pullRequestName(run)} was cancelled. Nothing was posted.`) {
    return perform(() => cancelReview(token, run.reviewId), doneText)
  }

  function moveUp(job) {
    return perform(() => moveReviewUp(token, job.reviewId), `${pullRequestName(job)} will be reviewed next.`)
  }

  function retry(pr) {
    return perform(() => requestReview(token, pr), `${pullRequestName(pr)} will be reviewed again.`)
  }

  function dismiss(pr) {
    return perform(
      () => dismissReviewNotice(token, pr, pr.attention.noticeAt),
      `The notice of ${pullRequestName(pr)} was dismissed.`
    )
  }

  return { isSending, notice, cancel, moveUp, retry, dismiss }
}
