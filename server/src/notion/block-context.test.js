import { describe, it, expect } from 'vitest'
import { findBlockContext } from './block-context.js'

const BLOCK_ID = '2d679c1d-253f-8164-8103-fb9afa2f92d7'
const TAG = '<unknown url="https://www.notion.so/2d679c1d253f81648103fb9afa2f92d7#2d679c1d253f81648103fb9afa2f92d7" />'

describe('findBlockContext', () => {
  it('returns the closest text above the tag of the block, without markup', () => {
    const markdown = ['## Projects and <b>tasks</b>', '', '- [Q4 plan](https://notion.so/q4)', '', TAG].join('\n')

    expect(findBlockContext(markdown, BLOCK_ID)).toBe('Q4 plan')
  })

  it('skips empty lines and other unknown blocks above it', () => {
    const other = '<unknown url="https://www.notion.so/page#aaaaaaaa000040008000000000000001" />'
    const markdown = ['# Métricas', '', other, '<p />', TAG].join('\n')

    expect(findBlockContext(markdown, BLOCK_ID)).toBe('Métricas')
  })

  it('finds the block whether the url writes its id with dashes or without', () => {
    const markdown = ['Intro', `<unknown url="https://www.notion.so/page#${BLOCK_ID}" alt="child_page"/>`].join('\n')

    expect(findBlockContext(markdown, BLOCK_ID.replace(/-/g, ''))).toBe('Intro')
  })

  it('shortens a long line', () => {
    const markdown = [`${'a'.repeat(100)}`, TAG].join('\n')

    expect(findBlockContext(markdown, BLOCK_ID)).toBe(`${'a'.repeat(79)}…`)
  })

  it('returns null when the page does not mark the block or nothing is above it', () => {
    expect(findBlockContext('# Docs', BLOCK_ID)).toBeNull()
    expect(findBlockContext(TAG, BLOCK_ID)).toBeNull()
  })
})
