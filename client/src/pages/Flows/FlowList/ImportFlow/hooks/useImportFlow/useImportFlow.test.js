import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useImportFlow } from './useImportFlow.js'

const FLOW_NAME = 'Legal replies'

describe('useImportFlow', () => {
  it('says what is wrong with the text and imports nothing', async () => {
    const onImport = vi.fn()

    const { result } = renderHook(() => useImportFlow({ onImport }))

    await act(() => result.current.handleOpen())
    await act(() => result.current.setText('{ "name": '))
    await act(() => result.current.handleImport())

    expect(result.current.error).toBe('That is not valid JSON.')
    expect(result.current.isOpen).toBe(true)

    await act(() => result.current.setText(JSON.stringify({ name: FLOW_NAME, graph: { blocks: [] } })))
    await act(() => result.current.handleImport())

    expect(result.current.error).toBe('The JSON needs a graph with "blocks" and "lines".')
    expect(onImport).not.toHaveBeenCalled()
  })

  it('imports a flow with its trimmed name and closes', async () => {
    const onImport = vi.fn()

    const { result } = renderHook(() => useImportFlow({ onImport }))

    await act(() => result.current.handleOpen())
    await act(() => {
      result.current.setText(JSON.stringify({ name: `  ${FLOW_NAME} `, graph: { blocks: [], lines: [] } }))
    })
    await act(() => result.current.handleImport())

    expect(onImport).toHaveBeenCalledTimes(1)
    expect(onImport).toHaveBeenCalledWith({ name: FLOW_NAME, graph: { blocks: [], lines: [] } })
    expect(result.current.isOpen).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('names a bare graph with a name of its own', async () => {
    const onImport = vi.fn()

    const { result } = renderHook(() => useImportFlow({ onImport }))

    await act(() => result.current.setText('{ "blocks": [], "lines": [] }'))
    await act(() => result.current.handleImport())

    expect(onImport).toHaveBeenCalledTimes(1)
    expect(onImport).toHaveBeenCalledWith({ name: 'Imported flow', graph: { blocks: [], lines: [] } })
  })

  it('closes without importing', async () => {
    const onImport = vi.fn()

    const { result } = renderHook(() => useImportFlow({ onImport }))

    await act(() => result.current.handleOpen())
    await act(() => result.current.handleClose())

    expect(result.current.isOpen).toBe(false)
    expect(onImport).not.toHaveBeenCalled()
  })
})
