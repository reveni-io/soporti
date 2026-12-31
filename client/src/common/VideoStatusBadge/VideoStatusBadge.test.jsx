import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import VideoStatusBadge from './VideoStatusBadge.jsx'

describe('VideoStatusBadge', () => {
  it('says how long a video being made has left', () => {
    render(<VideoStatusBadge status="running" etaSeconds={120} />)

    expect(screen.getByText('Making, about 2 min left')).toBeInTheDocument()
  })

  it('says only that the video is being made when the time left is unknown', () => {
    render(<VideoStatusBadge status="running" etaSeconds={null} />)

    expect(screen.getByText('Making')).toBeInTheDocument()
  })

  it.each([
    ['drafting', 'Writing the storyboard'],
    ['queued', 'Waiting to start'],
    ['cancelled', 'Cancelled'],
  ])('describes a %s video in plain words', (status, label) => {
    render(<VideoStatusBadge status={status} etaSeconds={null} />)

    expect(screen.getByText(label)).toHaveClass('badge')
  })

  it('leaves out the time left once the video is no longer being made', () => {
    render(<VideoStatusBadge status="queued" etaSeconds={120} />)

    expect(screen.getByText('Waiting to start')).toBeInTheDocument()
  })

  it.each([
    ['storyboard', 'Storyboard to check'],
    ['failed', "Couldn't finish"],
  ])('marks a %s video as waiting for an answer', (status, label) => {
    render(<VideoStatusBadge status={status} etaSeconds={null} />)

    expect(screen.getByText(label)).toHaveClass('badge--warning')
  })

  it('marks a ready video as a success', () => {
    render(<VideoStatusBadge status="ready" etaSeconds={null} />)

    expect(screen.getByText('Ready')).toHaveClass('badge--success')
  })

  it('falls back to the raw status when it is unknown', () => {
    render(<VideoStatusBadge status="paused" etaSeconds={null} />)

    expect(screen.getByText('paused')).toBeInTheDocument()
  })
})
