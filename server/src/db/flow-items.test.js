import { describe, it, expect, vi } from 'vitest'

const inserted = []
let returned = []

vi.mock('./index.js', () => ({
  getDb: () => ({
    insert: () => ({
      values: values => {
        inserted.push(values)
        return {
          onConflictDoNothing: () => ({ returning: async () => returned }),
        }
      },
    }),
  }),
}))

const { claimFlowItem } = await import('./flow-items.js')

describe('claimFlowItem', () => {
  it('says no when the flow already ran on the item', async () => {
    returned = []

    expect(await claimFlowItem(3, 'ticket:48213')).toBe(false)
    expect(inserted).toEqual([{ flowId: 3, itemKey: 'ticket:48213' }])
  })
})
