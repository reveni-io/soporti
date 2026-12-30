import { describe, it, expect } from 'vitest'
import { describeEta } from './describe-eta.js'

describe('describeEta', () => {
  it('says nothing when the time left is unknown', () => {
    expect(describeEta(null)).toBeNull()
  })

  it('describes the time left of a render', () => {
    expect(describeEta(20)).toBe('Less than a minute left')
    expect(describeEta(150)).toBe('About 3 min left')
  })
})
