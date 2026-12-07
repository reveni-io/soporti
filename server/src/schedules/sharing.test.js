import { describe, it, expect } from 'vitest'
import { MAX_SCHEDULE_SHARES } from '../constants.js'
import { parseShareUserIds } from './sharing.js'

const LIST_ERROR = 'Send the people to share with as a list of user ids.'

describe('parseShareUserIds', () => {
  it('accepts a list of user ids and drops the duplicates', () => {
    expect(parseShareUserIds({ userIds: [4, 7, 4] })).toEqual({ value: [4, 7] })
  })

  it('accepts an empty list to share with nobody', () => {
    expect(parseShareUserIds({ userIds: [] })).toEqual({ value: [] })
  })

  it('rejects a missing value, a value that is not a list, and ids that are not positive integers', () => {
    expect(parseShareUserIds(undefined)).toEqual({ error: LIST_ERROR })
    expect(parseShareUserIds({})).toEqual({ error: LIST_ERROR })
    expect(parseShareUserIds({ userIds: 4 })).toEqual({ error: LIST_ERROR })
    expect(parseShareUserIds({ userIds: ['4'] })).toEqual({ error: LIST_ERROR })
    expect(parseShareUserIds({ userIds: [1.5] })).toEqual({ error: LIST_ERROR })
    expect(parseShareUserIds({ userIds: [0] })).toEqual({ error: LIST_ERROR })
    expect(parseShareUserIds({ userIds: [-3] })).toEqual({ error: LIST_ERROR })
  })

  it('rejects more people than a query can be shared with', () => {
    const userIds = Array.from({ length: MAX_SCHEDULE_SHARES + 1 }, (_, index) => index + 1)

    expect(parseShareUserIds({ userIds })).toEqual({
      error: `A scheduled query can be shared with up to ${MAX_SCHEDULE_SHARES} people.`,
    })
  })

  it('accepts exactly the maximum', () => {
    const userIds = Array.from({ length: MAX_SCHEDULE_SHARES }, (_, index) => index + 1)

    expect(parseShareUserIds({ userIds })).toEqual({ value: userIds })
  })
})
