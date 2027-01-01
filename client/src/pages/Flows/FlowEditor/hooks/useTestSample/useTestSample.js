import { useState } from 'react'
import { FLOW_CUSTOMER_FIELD, FLOW_GMAIL_EMAILS_BLOCK, FLOW_ZENDESK_TICKETS_BLOCK } from '../../../../../constants.js'

const SAMPLE_TICKET = {
  subject: 'My order arrived damaged',
  [FLOW_CUSTOMER_FIELD]: 'Alex Kim',
  body: 'The box was crushed and the mug inside is broken. Can you send me a new one?',
}

const SAMPLES = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: { legend: 'Sample ticket', person: 'Customer' },
  [FLOW_GMAIL_EMAILS_BLOCK]: { legend: 'Sample email', person: 'From' },
}

export function useTestSample(startType) {
  const [sample, setSample] = useState(SAMPLE_TICKET)
  const kind = SAMPLES[startType]
  const fields = [
    { name: 'subject', label: 'Subject' },
    { name: FLOW_CUSTOMER_FIELD, label: kind?.person },
    { name: 'body', label: 'Message' },
  ]

  function updateField(name, value) {
    setSample(current => ({ ...current, [name]: value }))
  }

  return { kind, fields, sample, updateField, trigger: kind ? sample : {} }
}
