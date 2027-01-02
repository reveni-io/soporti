import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { REVIEW_FINDING_PARAM } from '../../../../../constants.js'

function openedIn(findings, searchParams) {
  const id = Number(searchParams.get(REVIEW_FINDING_PARAM))
  const index = findings.findIndex(finding => finding.id === id)

  if (index === -1) return null

  return { finding: findings[index], position: index + 1 }
}

export function useOpenedFinding(findings) {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const opened = openedIn(findings, searchParams)
  const openedId = opened ? opened.finding.id : null
  const [shownId, setShownId] = useState(openedId)
  const [returnId, setReturnId] = useState(null)

  if (openedId !== shownId) {
    setShownId(openedId)
    setReturnId(openedId === null ? shownId : null)
  }

  function openFinding(id) {
    setSearchParams({ [REVIEW_FINDING_PARAM]: String(id) }, { state: { fromPullRequest: true } })
  }

  function closeFinding() {
    if (location.state?.fromPullRequest) {
      navigate(-1)
      return
    }

    setSearchParams({}, { replace: true })
  }

  return { opened, returnId, openFinding, closeFinding, forgetReturn: () => setReturnId(null) }
}
