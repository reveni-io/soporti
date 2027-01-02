import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import {
  FLOW_BODY_FIELD,
  FLOW_CUSTOMER_FIELD,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SUBJECT_FIELD,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../../constants.js'
import { useTestSample } from './useTestSample.js'

describe('useTestSample', () => {
  it('starts a Zendesk test on the sample ticket, with each change kept', async () => {
    const { result } = renderHook(() => useTestSample(FLOW_ZENDESK_TICKETS_BLOCK))

    expect(result.current.kind).toEqual({ legend: 'Sample ticket', person: 'Customer' })
    expect(result.current.fields.map(field => field.label)).toEqual(['Subject', 'Customer', 'Message'])

    await act(() => result.current.handleSampleChange(FLOW_SUBJECT_FIELD, 'Wrong size'))

    expect(result.current.trigger).toEqual({
      [FLOW_SUBJECT_FIELD]: 'Wrong size',
      [FLOW_CUSTOMER_FIELD]: 'Alex Kim',
      [FLOW_BODY_FIELD]: 'The box was crushed and the mug inside is broken. Can you send me a new one?',
    })
  })

  it('names the sender for a Gmail test', () => {
    const { result } = renderHook(() => useTestSample(FLOW_GMAIL_EMAILS_BLOCK))

    expect(result.current.kind.legend).toBe('Sample email')
    expect(result.current.fields[1]).toEqual({ name: FLOW_CUSTOMER_FIELD, label: 'From' })
  })

  it('starts a test with no sample when the flow does not start from a ticket or an email', () => {
    const { result } = renderHook(() => useTestSample(FLOW_SCHEDULE_BLOCK))

    expect(result.current.kind).toBeUndefined()
    expect(result.current.trigger).toEqual({})
  })
})
