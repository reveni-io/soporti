import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import BlockIcon from './BlockIcon.jsx'

const ICON_SIZE = 16

describe('BlockIcon', () => {
  it('draws the logo of a block that works with another app, and a plain icon otherwise', () => {
    const { container } = render(
      <>
        <BlockIcon definition={{ icon: 'gmail', isBrand: true }} size={ICON_SIZE} />
        <BlockIcon definition={{ icon: 'bot' }} size={ICON_SIZE} />
      </>
    )

    expect(container.querySelector('[data-icon="gmail"]')).toBeInTheDocument()
    expect(container.querySelector('[data-icon="bot"]')).toBeInTheDocument()
  })
})
