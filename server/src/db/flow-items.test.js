import { describe, it, expect, vi, beforeEach } from 'vitest'

const ITEM_KEY = 'ticket:48213'

let inserted = []
let deleted = []
let returned = []

vi.mock('drizzle-orm', () => {
  return {
    eq: (col, val) => ({ op: 'eq', col: col.name, val }),
    and: (...preds) => ({ op: 'and', preds }),
  }
})

vi.mock('./index.js', () => {
  return {
    getDb: () => {
      return {
        insert: () => {
          return {
            values: values => {
              inserted.push(values)

              return { onConflictDoNothing: () => ({ returning: async () => returned }) }
            },
          }
        },
        delete: () => {
          return {
            where: async condition => {
              deleted.push(condition)
            },
          }
        },
      }
    },
  }
})

const { claimFlowItem, releaseFlowItem } = await import('./flow-items.js')

beforeEach(() => {
  inserted = []
  deleted = []
})

describe('claimFlowItem', () => {
  it('says no when the flow already ran on the item', async () => {
    returned = []

    expect(await claimFlowItem(3, ITEM_KEY)).toBe(false)
    expect(inserted).toEqual([{ flowId: 3, itemKey: ITEM_KEY }])
  })

  it('says yes when the item is new', async () => {
    returned = [{ id: 9 }]

    expect(await claimFlowItem(3, 'ticket:48217')).toBe(true)
    expect(inserted).toEqual([{ flowId: 3, itemKey: 'ticket:48217' }])
  })
})

describe('releaseFlowItem', () => {
  it('deletes the claim of that item', async () => {
    await releaseFlowItem(3, ITEM_KEY)

    expect(deleted).toEqual([
      {
        op: 'and',
        preds: [
          { op: 'eq', col: 'flow_id', val: 3 },
          { op: 'eq', col: 'item_key', val: ITEM_KEY },
        ],
      },
    ])
  })
})
