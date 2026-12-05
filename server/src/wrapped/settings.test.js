import { describe, it, expect, vi, beforeEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const {
  getAvailableWrappedEdition,
  getWrappedEdition,
  setWrappedEdition,
  setWrappedVisibleUntil,
  _resetWrappedSettingsCacheForTests,
} = await import('./settings.js')

const EDITION = { year: 2031, from: '2031-03-03', to: '2031-06-27', timeZone: 'Europe/Lisbon' }

function storeConfig({ edition = EDITION, visibleUntil = '' } = {}) {
  getConfigValue.mockImplementation(async key => (key === 'wrapped_edition' ? edition : visibleUntil))
}

beforeEach(() => {
  getConfigValue.mockReset()
  setConfigValue.mockReset()
  _resetWrappedSettingsCacheForTests()
})

describe('wrapped settings', () => {
  it('offers the stored edition while there is no end date', async () => {
    storeConfig()

    expect(await getAvailableWrappedEdition(new Date('2040-01-01T00:00:00Z'))).toEqual(EDITION)
  })

  it('keeps the edition up until the end of its last day in the edition time zone', async () => {
    storeConfig({ visibleUntil: '2031-08-31' })

    expect(await getAvailableWrappedEdition(new Date('2031-08-31T22:59:00Z'))).toEqual(EDITION)
    expect(await getAvailableWrappedEdition(new Date('2031-08-31T23:00:00Z'))).toBeNull()
  })

  it('offers nothing when no edition was stored or it was cleared', async () => {
    storeConfig({ edition: '' })

    expect(await getAvailableWrappedEdition()).toBeNull()
  })

  it('caches the edition and forgets it when a new one is saved', async () => {
    storeConfig()
    await getWrappedEdition()
    await getWrappedEdition()
    expect(getConfigValue).toHaveBeenCalledTimes(1)

    await setWrappedEdition({ ...EDITION, year: 2032 })
    await getWrappedEdition()

    expect(setConfigValue).toHaveBeenCalledWith('wrapped_edition', { ...EDITION, year: 2032 })
    expect(getConfigValue).toHaveBeenCalledTimes(2)
  })

  it('stores an empty value to clear the edition and the end date', async () => {
    await setWrappedEdition(null)
    await setWrappedVisibleUntil(null)

    expect(setConfigValue).toHaveBeenCalledTimes(2)
    expect(setConfigValue).toHaveBeenNthCalledWith(1, 'wrapped_edition', '')
    expect(setConfigValue).toHaveBeenNthCalledWith(2, 'wrapped_visible_until', '')
  })
})
