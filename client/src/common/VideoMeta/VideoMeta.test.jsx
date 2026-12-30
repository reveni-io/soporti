import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import VideoMeta from './VideoMeta.jsx'

describe('VideoMeta', () => {
  it('names the format and the duration', () => {
    render(<VideoMeta format="9:16" durationSeconds={30} />)

    expect(screen.getByText('Tall, 30 s')).toBeInTheDocument()
  })

  it('adds the other formats of its variants', () => {
    render(<VideoMeta format="16:9" durationSeconds={45} alsoFormats={['1:1', '9:16']} />)

    expect(screen.getByText('Wide, 45 s, also square and tall')).toBeInTheDocument()
  })

  it('adds a single other format', () => {
    render(<VideoMeta format="1:1" durationSeconds={20} alsoFormats={['16:9']} />)

    expect(screen.getByText('Square, 20 s, also wide')).toBeInTheDocument()
  })
})
