import { describe, it, expect } from 'vitest'

const { ballotOf, hasMajority } = await import('./ballots.js')

describe('ballotOf', () => {
  it.each([
    [{ verdict: 'refuted', checked: true }, 'drop'],
    [{ verdict: 'pre_existing', checked: false }, 'drop'],
    [{ verdict: 'duplicate', checked: true }, 'duplicate'],
    [{ verdict: 'confirmed', checked: true }, 'keep'],
    [{ verdict: 'confirmed', checked: false }, 'unchecked'],
  ])('reads %o as a %s ballot', (verdict, ballot) => {
    expect(ballotOf(verdict)).toBe(ballot)
  })
})

describe('hasMajority', () => {
  it.each([
    [2, 3, true],
    [1, 2, false],
    [1, 1, true],
    [0, 0, false],
  ])('says %i of %i votes is a majority: %s', (votes, voters, expected) => {
    expect(hasMajority(votes, voters)).toBe(expected)
  })
})
