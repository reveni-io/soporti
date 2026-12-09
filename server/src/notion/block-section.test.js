import { describe, it, expect } from 'vitest'
import { findBlockSection } from './block-section.js'

const BLOCK_ID = '2d679c1d-253f-8164-8103-fb9afa2f92d7'
const TAG = '<unknown url="https://www.notion.so/2d679c1d253f81648103fb9afa2f92d7#2d679c1d253f81648103fb9afa2f92d7" />'

describe('findBlockSection', () => {
  it('returns the closest heading above the block, past dividers, sub-pages and plain text', () => {
    const markdown = [
      '<toggle heading="h2">',
      'Logistics',
      '',
      '<page url="https://app.notion.com/p/setup">',
      'Logistics setup: when company goes live',
      '</page>',
      '</toggle>',
      '',
      '---',
      '',
      '<toggle>',
      'Details',
      '</toggle>',
      '<p />',
      TAG,
    ].join('\n')

    expect(findBlockSection(markdown, BLOCK_ID)).toBe('Logistics')
  })

  it('reads markdown headings and heading tags with the title on their line or the next one, without markup', () => {
    expect(findBlockSection(['# Métricas', 'Intro', TAG].join('\n'), BLOCK_ID)).toBe('Métricas')
    expect(findBlockSection(['<h2 color="red">Q4 <b>plan</b></h2>', TAG].join('\n'), BLOCK_ID)).toBe('Q4 plan')
    expect(findBlockSection(['<h3>', 'Atlas ', '</h3>', TAG].join('\n'), BLOCK_ID)).toBe('Atlas')
    expect(findBlockSection(['## [Roadmap](https://notion.so/r)', TAG].join('\n'), BLOCK_ID)).toBe('Roadmap')
  })

  it('finds the block whether the url writes its id with dashes or without', () => {
    const markdown = ['## Intro', `<unknown url="https://www.notion.so/page#${BLOCK_ID}" alt="child_page"/>`].join('\n')

    expect(findBlockSection(markdown, BLOCK_ID.replace(/-/g, ''))).toBe('Intro')
  })

  it('shortens a long heading', () => {
    const markdown = [`## ${'a'.repeat(100)}`, TAG].join('\n')

    expect(findBlockSection(markdown, BLOCK_ID)).toBe(`${'a'.repeat(79)}…`)
  })

  it('returns null when the page does not mark the block or no heading is above it', () => {
    expect(findBlockSection('# Docs', BLOCK_ID)).toBeNull()
    expect(findBlockSection(['Intro', '---', TAG].join('\n'), BLOCK_ID)).toBeNull()
  })
})
