import { describe, it, expect } from 'vitest'
import { toggleSourceSelection } from './source-selection.js'

describe('toggleSourceSelection', () => {
  it('adds and removes a specific source', () => {
    expect(toggleSourceSelection(['acme/api'], 'integration:notion')).toEqual(['acme/api', 'integration:notion'])
    expect(toggleSourceSelection(['acme/api', 'integration:notion'], 'acme/api')).toEqual(['integration:notion'])
  })

  it('makes yolo the only source when it is picked and clears it when it is picked again', () => {
    expect(toggleSourceSelection(['acme/api', 'integration:notion'], 'yolo')).toEqual(['yolo'])
    expect(toggleSourceSelection(['yolo'], 'yolo')).toEqual([])
  })

  it('drops yolo when a specific source is picked', () => {
    expect(toggleSourceSelection(['yolo'], 'acme/api')).toEqual(['acme/api'])
  })
})
