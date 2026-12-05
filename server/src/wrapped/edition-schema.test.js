import { describe, it, expect } from 'vitest'
import { parseVisibleUntil, parseWrappedEdition } from './edition-schema.js'
import { wrappedEditionFixture } from '../__fixtures__/wrapped-edition.js'

function withChanges(changes) {
  return JSON.stringify({ ...wrappedEditionFixture, ...changes })
}

describe('parseWrappedEdition', () => {
  it('accepts a complete edition and drops the keys it does not know', () => {
    const { value, error } = parseWrappedEdition(withChanges({ notes: 'draft' }))

    expect(error).toBeUndefined()
    expect(value).toEqual(wrappedEditionFixture)
  })

  it('treats an empty text as clearing the edition', () => {
    expect(parseWrappedEdition('   ')).toEqual({ value: null })
  })

  it('rejects something that is not text', () => {
    expect(parseWrappedEdition({ year: 2031 })).toEqual({
      error: '"edition" must be the edition JSON as text (empty to clear it).',
    })
  })

  it('rejects text that is not JSON', () => {
    expect(parseWrappedEdition('{ year: 2031')).toEqual({ error: 'The edition is not valid JSON.' })
  })

  it('names the first field that does not match the format', () => {
    const reviews = { ...wrappedEditionFixture.reviews, prs: 'many' }

    const { error } = parseWrappedEdition(withChanges({ reviews }))

    expect(error).toMatch(/^The edition does not match the format\. reviews\.prs: /)
  })

  it('wants each award winner as a name', () => {
    const awards = [{ award: 'most_runs', winners: [1], value: 640 }]

    const { error } = parseWrappedEdition(withChanges({ awards }))

    expect(error).toMatch(/^The edition does not match the format\. awards\.0\.winners\.0: /)
  })

  it('rejects an unknown time zone and a period that ends before it starts', () => {
    expect(parseWrappedEdition(withChanges({ timeZone: 'Mars/Olympus' })).error).toBe(
      'The edition does not match the format. timeZone: Unknown time zone.'
    )
    expect(parseWrappedEdition(withChanges({ from: '2031-07-01' })).error).toBe(
      'The edition does not match the format. from: Must not start after "to".'
    )
  })
})

describe('parseVisibleUntil', () => {
  it('accepts a day and treats an empty value as no end date', () => {
    expect(parseVisibleUntil(' 2031-08-31 ')).toEqual({ value: '2031-08-31' })
    expect(parseVisibleUntil('')).toEqual({ value: null })
  })

  it('rejects anything that is not a calendar day', () => {
    expect(parseVisibleUntil('2031-02-30')).toEqual({ error: 'The date must look like 2027-01-15.' })
    expect(parseVisibleUntil('next friday')).toEqual({ error: 'The date must look like 2027-01-15.' })
    expect(parseVisibleUntil(20310831)).toEqual({ error: '"visibleUntil" must be a date (empty to clear it).' })
  })
})
