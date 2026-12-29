import { describe, it, expect, vi } from 'vitest'

const inserted = []
const deleted = []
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
    delete: () => ({
      where: async condition => {
        deleted.push(condition)
      },
    }),
  }),
}))

const { claimFlowItem, releaseFlowItem } = await import('./flow-items.js')

describe('claimFlowItem', () => {
  it('says no when the flow already ran on the item', async () => {
    returned = []

    expect(await claimFlowItem(3, 'ticket:48213')).toBe(false)
    expect(inserted).toEqual([{ flowId: 3, itemKey: 'ticket:48213' }])
  })

  it('says yes when the item is new', async () => {
    returned = [{ id: 9 }]

    expect(await claimFlowItem(3, 'ticket:48217')).toBe(true)
  })
})

describe('releaseFlowItem', () => {
  it('deletes the claim of that item', async () => {
    await releaseFlowItem(3, 'ticket:48213')

    expect(deleted).toHaveLength(1)
  })
})
