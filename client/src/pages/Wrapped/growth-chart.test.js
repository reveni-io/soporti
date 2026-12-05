import { describe, it, expect } from 'vitest'
import { buildGrowthChart } from './growth-chart.js'

const WEEKS = [
  { week: '2031-03-03', runs: 100 },
  { week: '2031-03-10', runs: 400 },
  { week: '2031-03-24', runs: 200 },
]

describe('buildGrowthChart', () => {
  it('places each week by its date and scales the runs to the record week', () => {
    const { points } = buildGrowthChart(WEEKS, { width: 220, height: 110, inset: 10 })

    expect(points).toEqual([
      { week: '2031-03-03', runs: 100, isRecord: false, x: 10, y: 77.5, left: 4.5, top: 70.5 },
      { week: '2031-03-10', runs: 400, isRecord: true, x: 76.7, y: 10, left: 34.8, top: 9.1 },
      { week: '2031-03-24', runs: 200, isRecord: false, x: 210, y: 55, left: 95.5, top: 50 },
    ])
  })

  it('draws the line through the points and closes the area on the baseline', () => {
    const { line, area } = buildGrowthChart(WEEKS, { width: 220, height: 110, inset: 10 })

    expect(line).toBe('10,77.5 76.7,10 210,55')
    expect(area).toBe('M10,110 L10,77.5 L76.7,10 L210,55 L210,110 Z')
  })
})
