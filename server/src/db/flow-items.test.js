import { describe, it, expect, vi, beforeEach } from 'vitest'

const ITEM_KEY = 'ticket:48213'

let inserted = []
let selected = []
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
        select: columns => {
          return {
            from: () => {
              return {
                where: condition => {
                  return {
                    limit: async count => {
                      selected.push({ columns, condition, count })

                      return returned
                    },
                  }
                },
              }
            },
          }
        },
      }
    },
  }
})

const { claimFlowItem, isFlowItemClaimed } = await import('./flow-items.js')

beforeEach(() => {
  inserted = []
  selected = []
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

describe('isFlowItemClaimed', () => {
  it('says yes when the flow already took the item, without claiming it', async () => {
    returned = [{ id: 9 }]

    expect(await isFlowItemClaimed(3, ITEM_KEY)).toBe(true)
    expect(inserted).toEqual([])
    expect(selected).toHaveLength(1)
    expect(selected[0].condition).toEqual({
      op: 'and',
      preds: [
        { op: 'eq', col: 'flow_id', val: 3 },
        { op: 'eq', col: 'item_key', val: ITEM_KEY },
      ],
    })
    expect(selected[0].count).toBe(1)
  })

  it('says no when the flow never took the item', async () => {
    returned = []

    expect(await isFlowItemClaimed(3, 'ticket:48217')).toBe(false)
    expect(inserted).toEqual([])
  })
})
