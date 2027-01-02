import { useState } from 'react'
import {
  FLOW_BODY_FIELD,
  FLOW_CUSTOMER_FIELD,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_SUBJECT_FIELD,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../../constants.js'

const SAMPLE_TICKET = {
  [FLOW_SUBJECT_FIELD]: 'My order arrived damaged',
  [FLOW_CUSTOMER_FIELD]: 'Alex Kim',
  [FLOW_BODY_FIELD]: 'The box was crushed and the mug inside is broken. Can you send me a new one?',
}

const SUBJECT_LABEL = 'Subject'
const MESSAGE_LABEL = 'Message'

const SAMPLES = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: { legend: 'Sample ticket', person: 'Customer' },
  [FLOW_GMAIL_EMAILS_BLOCK]: { legend: 'Sample email', person: 'From' },
}

export function useTestSample(startType) {
  const [sample, setSample] = useState(SAMPLE_TICKET)
  const kind = SAMPLES[startType]
  const fields = [
    { name: FLOW_SUBJECT_FIELD, label: SUBJECT_LABEL },
    { name: FLOW_CUSTOMER_FIELD, label: kind?.person },
    { name: FLOW_BODY_FIELD, label: MESSAGE_LABEL },
  ]

  function handleSampleChange(name, value) {
    setSample(current => ({ ...current, [name]: value }))
  }

  return { kind, fields, sample, handleSampleChange, trigger: kind ? sample : {} }
}
