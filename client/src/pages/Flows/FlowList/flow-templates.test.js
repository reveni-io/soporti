import { describe, it, expect } from 'vitest'
import { FLOW_TEMPLATES } from './flow-templates.js'

describe('FLOW_TEMPLATES', () => {
  it('draws each template with lines between its own blocks and a block that starts it', () => {
    for (const template of FLOW_TEMPLATES) {
      const { blocks, lines } = template.build()
      const ids = new Set(blocks.map(block => block.id))

      expect(blocks.filter(block => ['zendesk_tickets', 'gmail_emails', 'schedule'].includes(block.type))).toHaveLength(
        1
      )
      expect(new Set(blocks.map(block => block.ref)).size).toBe(blocks.length)
      expect(lines.every(line => ids.has(line.from) && ids.has(line.to))).toBe(true)
      expect(template.uses).toMatch(new RegExp(`^${blocks.length} blocks`))
    }
  })

  it('starts the scheduled template in the time zone of whoever uses it', () => {
    const schedule = FLOW_TEMPLATES.map(template => template.build().blocks[0]).find(block => block.type === 'schedule')

    expect(schedule.values).toEqual({
      repeats: 'weekdays',
      at: '09:00',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
  })
})
