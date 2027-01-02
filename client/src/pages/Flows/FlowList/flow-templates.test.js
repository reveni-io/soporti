import { describe, it, expect } from 'vitest'
import {
  BROWSER_TIMEZONE,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_REFERENCE_PATTERN,
  FLOW_SCHEDULE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_WEEKDAYS,
} from '../../../constants.js'
import { FLOW_TEMPLATES } from './flow-templates.js'
import { dataFor } from '../block-fields.js'

const REFERENCE_RE = new RegExp(`(?<![\\w.])${FLOW_REFERENCE_PATTERN}`, 'g')

function referencesIn(text) {
  return [...text.matchAll(REFERENCE_RE)].map(([reference]) => reference)
}

function textsIn(value) {
  if (typeof value === 'string') return [value]
  if (!value || typeof value !== 'object') return []

  return Object.values(value).flatMap(textsIn)
}

describe('FLOW_TEMPLATES', () => {
  it('draws each template with lines between its own blocks and a block that starts it', () => {
    const starts = [FLOW_ZENDESK_TICKETS_BLOCK, FLOW_GMAIL_EMAILS_BLOCK, FLOW_SCHEDULE_BLOCK]

    for (const template of FLOW_TEMPLATES) {
      const { blocks, lines } = template.build()
      const ids = new Set(blocks.map(block => block.id))

      expect(blocks.filter(block => starts.includes(block.type))).toHaveLength(1)
      expect(new Set(blocks.map(block => block.ref)).size).toBe(blocks.length)
      expect(lines.every(line => ids.has(line.from) && ids.has(line.to))).toBe(true)
    }
  })

  it('only refers to what an earlier block of the same template gives', () => {
    const references = FLOW_TEMPLATES.flatMap(template => {
      const graph = template.build()

      return graph.blocks.flatMap(block => {
        const available = dataFor(block, graph)
        const used = textsIn(block.values).flatMap(referencesIn)

        return used.map(reference => ({ reference, isAvailable: available.includes(reference) }))
      })
    })

    expect(references.length).toBeGreaterThan(0)
    expect(references.filter(({ isAvailable }) => !isAvailable)).toEqual([])
  })

  it('starts the scheduled template in the time zone of whoever uses it', () => {
    const schedule = FLOW_TEMPLATES.map(template => template.build().blocks[0]).find(
      block => block.type === FLOW_SCHEDULE_BLOCK
    )

    expect(schedule.values).toEqual({
      repeats: SCHEDULE_WEEKDAYS,
      at: '09:00',
      timezone: BROWSER_TIMEZONE,
    })
  })
})
