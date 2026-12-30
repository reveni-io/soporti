import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ImportFlow from './ImportFlow.jsx'

const GRAPH = { blocks: [{ id: 'a', type: 'schedule' }], lines: [] }

async function paste(text) {
  await userEvent.clear(screen.getByRole('textbox', { name: 'Flow JSON' }))
  await userEvent.paste(text)
}

describe('ImportFlow', () => {
  it('says what is wrong with the JSON before importing anything', async () => {
    const onImport = vi.fn()

    render(<ImportFlow onImport={onImport} />)

    await userEvent.click(screen.getByRole('button', { name: 'Import JSON' }))
    await paste('{ "name": ')
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(screen.getByText('That is not valid JSON.')).toBeInTheDocument()

    await paste('{ "name": "Legal replies" }')
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(screen.getByText('The JSON needs a graph with "blocks" and "lines".')).toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()
  })

  it('imports a flow with its name, or a bare graph with a name of its own, and closes', async () => {
    const onImport = vi.fn()

    render(<ImportFlow onImport={onImport} />)

    await userEvent.click(screen.getByRole('button', { name: 'Import JSON' }))
    await paste(JSON.stringify({ name: ' Legal replies ', graph: GRAPH }))
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(screen.queryByRole('dialog')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Import JSON' }))
    await paste(JSON.stringify(GRAPH))
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(onImport).toHaveBeenCalledTimes(2)
    expect(onImport).toHaveBeenNthCalledWith(1, { name: 'Legal replies', graph: GRAPH })
    expect(onImport).toHaveBeenNthCalledWith(2, { name: 'Imported flow', graph: GRAPH })
  })
})
