import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import MissingNotice from './MissingNotice.jsx'

describe('MissingNotice', () => {
  it('says what is missing and leads back to the list of pull requests', () => {
    render(
      <MemoryRouter>
        <MissingNotice title="There is no such pull request" text="The link may be wrong." />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: 'There is no such pull request' })).toBeInTheDocument()
    expect(screen.getByText('The link may be wrong.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to PR reviews' })).toHaveAttribute('href', ROUTES.ADMIN_REVIEWS)
  })
})
