import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ImportFlow from './ImportFlow.jsx'
import { FLOW_SCHEDULE_BLOCK } from '../../../../constants.js'

const IMPORT_JSON = 'Import JSON'
const IMPORT = 'Import'
const FLOW_NAME = 'Legal replies'

async function paste(text) {
  await userEvent.clear(screen.getByRole('textbox', { name: 'Flow JSON' }))
  await userEvent.paste(text)
}

describe('ImportFlow', () => {
  it('says what is wrong with the JSON before importing anything', async () => {
    const onImport = vi.fn()

    render(<ImportFlow onImport={onImport} />)

    await userEvent.click(screen.getByRole('button', { name: IMPORT_JSON }))
    await paste('{ "name": ')
    await userEvent.click(screen.getByRole('button', { name: IMPORT }))

    expect(screen.getByText('That is not valid JSON.')).toBeInTheDocument()

    await paste(JSON.stringify({ name: FLOW_NAME }))
    await userEvent.click(screen.getByRole('button', { name: IMPORT }))

    expect(screen.getByText('The JSON needs a graph with "blocks" and "lines".')).toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()
  })

  it('closes without importing when the window is dismissed', async () => {
    const onImport = vi.fn()

    render(<ImportFlow onImport={onImport} />)

    await userEvent.click(screen.getByRole('button', { name: IMPORT_JSON }))
    await paste(JSON.stringify({ name: FLOW_NAME, graph: { blocks: [], lines: [] } }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()
  })

  it('imports a flow with its name, or a bare graph with a name of its own, and closes', async () => {
    const graph = { blocks: [{ id: 'a', type: FLOW_SCHEDULE_BLOCK }], lines: [] }
    const onImport = vi.fn()

    render(<ImportFlow onImport={onImport} />)

    await userEvent.click(screen.getByRole('button', { name: IMPORT_JSON }))
    await paste(JSON.stringify({ name: ` ${FLOW_NAME} `, graph }))
    await userEvent.click(screen.getByRole('button', { name: IMPORT }))

    expect(screen.queryByRole('dialog')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: IMPORT_JSON }))
    await paste(JSON.stringify(graph))
    await userEvent.click(screen.getByRole('button', { name: IMPORT }))

    expect(onImport).toHaveBeenCalledTimes(2)
    expect(onImport).toHaveBeenNthCalledWith(1, { name: FLOW_NAME, graph })
    expect(onImport).toHaveBeenNthCalledWith(2, { name: 'Imported flow', graph })
  })
})
