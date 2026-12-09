import { desc, gt, inArray, lt, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { notionPages } from './schema.js'

const TEXT_SEARCH_CONFIG = 'simple'

function weighted(text, weight) {
  return sql`setweight(to_tsvector(${TEXT_SEARCH_CONFIG}::regconfig, ${text}), ${weight})`
}

function searchVector({ searchTitle, searchContent, searchDatabase }) {
  return sql`${weighted(searchTitle, 'A')} || ${weighted(searchContent, 'B')} || ${weighted(searchDatabase, 'C')}`
}

export async function upsertNotionPage(page) {
  const changes = {
    title: page.title,
    url: page.url,
    content: page.content,
    lastEditedAt: page.lastEditedAt,
    unreadBlocks: page.unreadBlocks,
    unreadBlockList: page.unreadBlockList,
    seenAt: page.seenAt,
    dataSourceId: page.dataSourceId,
    databaseTitle: page.databaseTitle,
    search: searchVector(page),
  }

  await getDb()
    .insert(notionPages)
    .values({ id: page.id, ...changes })
    .onConflictDoUpdate({ target: notionPages.id, set: changes })
}

export async function getIndexedPages(ids) {
  if (ids.length === 0) return new Map()

  const rows = await getDb()
    .select({
      id: notionPages.id,
      lastEditedAt: notionPages.lastEditedAt,
      unreadBlocks: notionPages.unreadBlocks,
      databaseTitle: notionPages.databaseTitle,
    })
    .from(notionPages)
    .where(inArray(notionPages.id, ids))

  return new Map(
    rows.map(row => [
      row.id,
      { editedAt: row.lastEditedAt.getTime(), unreadBlocks: row.unreadBlocks, databaseTitle: row.databaseTitle },
    ])
  )
}

export async function markNotionPagesSeen(ids, seenAt) {
  if (ids.length === 0) return

  await getDb().update(notionPages).set({ seenAt }).where(inArray(notionPages.id, ids))
}

export async function deleteNotionPagesNotSeenSince(seenAt) {
  const deleted = await getDb()
    .delete(notionPages)
    .where(lt(notionPages.seenAt, seenAt))
    .returning({ id: notionPages.id })

  return deleted.length
}

export async function deleteAllNotionPages() {
  await getDb().delete(notionPages)
}

export async function searchIndexedNotionPages(prefixQuery, { offset, limit }) {
  const query = sql`to_tsquery(${TEXT_SEARCH_CONFIG}::regconfig, ${prefixQuery})`

  return getDb()
    .select({
      id: notionPages.id,
      title: notionPages.title,
      url: notionPages.url,
      content: notionPages.content,
      lastEditedAt: notionPages.lastEditedAt,
      dataSourceId: notionPages.dataSourceId,
      databaseTitle: notionPages.databaseTitle,
    })
    .from(notionPages)
    .where(sql`${notionPages.search} @@ ${query}`)
    .orderBy(desc(sql`ts_rank(${notionPages.search}, ${query})`), desc(notionPages.lastEditedAt), notionPages.id)
    .limit(limit)
    .offset(offset)
}

export async function countNotionPages() {
  const [counts] = await getDb()
    .select({
      pages: sql`(count(*) filter (where ${notionPages.dataSourceId} is null))::int`,
      rows: sql`(count(*) filter (where ${notionPages.dataSourceId} is not null))::int`,
    })
    .from(notionPages)

  return counts
}

export async function listNotionPagesWithUnreadBlocks(limit) {
  return getDb()
    .select({
      id: notionPages.id,
      title: notionPages.title,
      url: notionPages.url,
      unreadBlocks: notionPages.unreadBlocks,
      blocks: notionPages.unreadBlockList,
    })
    .from(notionPages)
    .where(gt(notionPages.unreadBlocks, 0))
    .orderBy(desc(notionPages.unreadBlocks))
    .limit(limit)
}
