import { describe, expect, it } from 'vitest'
import { parseInputSettings } from './input-settings.js'

const ZENDESK_INPUT = {
  source: 'zendesk',
  mode: 'each',
  views: [{ id: '360001', title: '[Legal] Tickets sin resolver' }],
  statuses: ['open', 'new'],
  includeOtherTickets: true,
}

describe('parseInputSettings', () => {
  it('treats a missing input as no input', () => {
    expect(parseInputSettings(undefined)).toEqual({ value: null })
    expect(parseInputSettings(null)).toEqual({ value: null })
  })

  it('keeps a zendesk input with its views, its statuses in zendesk order and the other tickets switch', () => {
    expect(parseInputSettings(ZENDESK_INPUT)).toEqual({
      value: {
        source: 'zendesk',
        mode: 'each',
        views: [{ id: '360001', title: '[Legal] Tickets sin resolver' }],
        statuses: ['new', 'open'],
        includeOtherTickets: true,
      },
    })
  })

  it('accepts numeric view ids, trims their titles and drops repeated views', () => {
    const { value } = parseInputSettings({
      ...ZENDESK_INPUT,
      views: [{ id: 360001, title: '  Legal  ' }, { id: '360001', title: 'Legal again' }, { id: '360002' }],
    })

    expect(value.views).toEqual([
      { id: '360001', title: 'Legal again' },
      { id: '360002', title: '' },
    ])
  })

  it('drops fields that do not belong to the source', () => {
    const { value } = parseInputSettings({ ...ZENDESK_INPUT, query: 'label:legal', extra: true })

    expect(value).not.toHaveProperty('query')
    expect(value).not.toHaveProperty('extra')
  })

  it.each([
    [{ ...ZENDESK_INPUT, views: [] }, 'Pick at least one Zendesk view.'],
    [{ ...ZENDESK_INPUT, views: 'all' }, 'Pick at least one Zendesk view.'],
    [{ ...ZENDESK_INPUT, views: [{ id: 'abc' }] }, 'Every Zendesk view needs its numeric id.'],
    [{ ...ZENDESK_INPUT, views: Array.from({ length: 11 }, (_, id) => ({ id })) }, 'Pick up to 10 Zendesk views.'],
    [{ ...ZENDESK_INPUT, statuses: [] }, 'Pick at least one ticket status.'],
    [
      { ...ZENDESK_INPUT, statuses: ['open', 'archived'] },
      'Ticket statuses must be among: new, open, pending, hold, solved, closed.',
    ],
    [{ ...ZENDESK_INPUT, includeOtherTickets: 'yes' }, '"includeOtherTickets" must be a boolean.'],
  ])('refuses an invalid zendesk input', (input, error) => {
    expect(parseInputSettings(input)).toEqual({ error })
  })

  it('keeps a gmail input with its trimmed search', () => {
    expect(parseInputSettings({ source: 'gmail', mode: 'all', query: '  label:legal  ' })).toEqual({
      value: { source: 'gmail', query: 'label:legal', mode: 'all' },
    })
  })

  it.each([
    [{ source: 'gmail', mode: 'each', query: '   ' }, 'Write the Gmail search that finds the emails.'],
    [{ source: 'gmail', mode: 'each' }, 'Write the Gmail search that finds the emails.'],
    [{ source: 'gmail', mode: 'each', query: 'a'.repeat(501) }, 'The Gmail search is too long (max 500 characters).'],
  ])('refuses an invalid gmail input', (input, error) => {
    expect(parseInputSettings(input)).toEqual({ error })
  })

  it.each([
    ['a list', [], 'The input must be an object.'],
    ['text', 'zendesk', 'The input must be an object.'],
    ['an unknown source', { source: 'slack', mode: 'each' }, 'The input source must be one of: zendesk, gmail.'],
    ['an inherited source', { source: 'toString', mode: 'each' }, 'The input source must be one of: zendesk, gmail.'],
    ['an unknown mode', { ...ZENDESK_INPUT, mode: 'some' }, 'The input mode must be one of: each, all.'],
  ])('refuses %s', (_, input, error) => {
    expect(parseInputSettings(input)).toEqual({ error })
  })
})
