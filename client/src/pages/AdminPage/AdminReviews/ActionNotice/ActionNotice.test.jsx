import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ActionNotice from './ActionNotice.jsx'

describe('ActionNotice', () => {
  it('stays in the page empty so a later result is announced', () => {
    render(<ActionNotice notice={null} />)

    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('announces a result and takes the focus', () => {
    render(
      <ActionNotice
        notice={{ text: 'acme/shop#12 will be reviewed again.', isError: false }}
        className="page__notice"
      />
    )

    const status = screen.getByRole('status')

    expect(status).toHaveTextContent('acme/shop#12 will be reviewed again.')
    expect(status).toHaveFocus()
    expect(status).toHaveClass('action-notice', 'page__notice')
    expect(status).not.toHaveClass('action-notice--error')
  })

  it('marks a failure', () => {
    render(<ActionNotice notice={{ text: 'Failed to ask for a review.', isError: true }} />)

    expect(screen.getByRole('status')).toHaveClass('action-notice--error')
  })
})
