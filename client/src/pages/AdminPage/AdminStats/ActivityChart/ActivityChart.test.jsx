import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ActivityChart from './ActivityChart.jsx'

describe('ActivityChart', () => {
  it('says the chart is unavailable when the series could not be loaded', () => {
    render(<ActivityChart activity={null} />)

    expect(screen.getByText('The activity chart is unavailable right now.')).toBeInTheDocument()
  })

  it('says there is nothing to chart when every bucket is empty', () => {
    render(
      <ActivityChart
        activity={{
          bucket: 'day',
          series: [
            { bucket: '2026-12-03T00:00:00.000Z', conversations: 0 },
            { bucket: '2026-12-04T00:00:00.000Z', conversations: 0 },
          ],
        }}
      />
    )

    expect(screen.getByText('No conversations in this range yet.')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('draws one bar per day, scaled to the busiest one, with its date and count on hover', () => {
    const { container } = render(
      <ActivityChart
        activity={{
          bucket: 'day',
          series: [
            { bucket: '2026-12-03T00:00:00.000Z', conversations: 5 },
            { bucket: '2026-12-04T00:00:00.000Z', conversations: 0 },
            { bucket: '2026-12-05T00:00:00.000Z', conversations: 1200 },
          ],
        }}
      />
    )

    expect(screen.getByRole('img', { name: '1,205 conversations, at most 1,200 in one day' })).toBeInTheDocument()

    const bars = container.querySelectorAll('.activity-chart__bar')
    expect([...bars].map(bar => bar.dataset.tip)).toEqual(['Dec 3 · 5', 'Dec 4 · 0', 'Dec 5 · 1,200'])
    expect(bars[2].firstChild).toHaveStyle({ height: '100%' })
    expect(bars[1].firstChild).toHaveStyle({ height: '0%' })
    expect(screen.getByText('Dec 3')).toBeInTheDocument()
    expect(screen.getByText('Dec 5')).toBeInTheDocument()
  })

  it('labels weekly buckets by the week they start', () => {
    render(
      <ActivityChart
        activity={{
          bucket: 'week',
          series: [
            { bucket: '2026-11-23T00:00:00.000Z', conversations: 3 },
            { bucket: '2026-11-30T00:00:00.000Z', conversations: 6 },
          ],
        }}
      />
    )

    expect(screen.getByRole('img', { name: '9 conversations, at most 6 in one week' })).toBeInTheDocument()
    expect(screen.getByText('Week of Nov 23')).toBeInTheDocument()
    expect(screen.getByText('Week of Nov 30')).toBeInTheDocument()
  })

  it('charts hourly buckets for the short ranges', () => {
    const { container } = render(
      <ActivityChart
        activity={{
          bucket: 'hour',
          series: [
            { bucket: '2026-12-05T08:00:00.000Z', conversations: 2 },
            { bucket: '2026-12-05T09:00:00.000Z', conversations: 4 },
          ],
        }}
      />
    )

    expect(screen.getByRole('img', { name: '6 conversations, at most 4 in one hour' })).toBeInTheDocument()
    expect(container.querySelectorAll('.activity-chart__bar')).toHaveLength(2)
  })
})
