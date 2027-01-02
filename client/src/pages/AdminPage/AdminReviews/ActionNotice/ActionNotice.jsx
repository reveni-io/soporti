import { useEffect, useRef } from 'react'
import './ActionNotice.css'

function classOf(notice, className) {
  const base = className ? `action-notice ${className}` : 'action-notice'

  return notice?.isError ? `${base} action-notice--error` : base
}

export default function ActionNotice({ notice, className }) {
  const noticeRef = useRef(null)

  useEffect(() => {
    if (notice) noticeRef.current?.focus()
  }, [notice])

  return (
    <p ref={noticeRef} className={classOf(notice, className)} role="status" tabIndex={-1}>
      {notice?.text}
    </p>
  )
}
