import { describe, it, expect } from 'vitest'
import { truncateText } from './truncate.js'

const TEXT = 'Repeat an order'
const ROOMY_LIMIT = 20
const CUT_LIMIT = 16

describe('truncateText', () => {
  it('keeps a text that fits', () => {
    expect(truncateText(TEXT, ROOMY_LIMIT)).toBe(TEXT)
  })

  it('cuts a longer text to the limit and marks the cut', () => {
    expect(truncateText(`${TEXT} from the account`, CUT_LIMIT)).toBe(`${TEXT}…`)
  })
})
