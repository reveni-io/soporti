const MISSING_STATUSES = [400, 404]

export async function nullWhenMissing(load) {
  try {
    return await load()
  } catch (err) {
    if (MISSING_STATUSES.includes(err.status)) return null

    throw err
  }
}
