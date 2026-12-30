import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import BlockIcon from './BlockIcon.jsx'

describe('BlockIcon', () => {
  it('draws the logo of a block that works with another app, and a plain icon otherwise', () => {
    const { container } = render(
      <>
        <BlockIcon definition={{ icon: 'gmail', brand: true }} size={16} />
        <BlockIcon definition={{ icon: 'bot' }} size={16} />
      </>
    )

    expect(container.querySelector('[data-icon="gmail"]')).toBeInTheDocument()
    expect(container.querySelector('[data-icon="bot"]')).toBeInTheDocument()
  })
})
