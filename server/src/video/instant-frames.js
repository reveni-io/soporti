import { listInstantVersions } from '../db/video-versions.js'
import { captureFrame } from './contact-sheet.js'
import { bundleVersionHtml } from './version-html.js'

async function drawFrame(job, { instant, versionId, pages, signal }) {
  try {
    if (!pages.has(versionId)) pages.set(versionId, await bundleVersionHtml({ id: versionId, videoId: job.videoId }))

    const png = await captureFrame({ html: pages.get(versionId), t: instant.second, signal })

    return `data:image/png;base64,${png.toString('base64')}`
  } catch (error) {
    if (signal.aborted) throw error

    console.error('[videos] Failed to draw the frame of a commented instant:', job.id, error)

    return null
  }
}

export async function drawInstantFrames(job, instants, { signal }) {
  if (instants.length === 0) return []

  const versions = await listInstantVersions(job.videoId)
  const versionIds = new Map(versions.map(version => [version.version, version.id]))
  const pages = new Map()
  const frames = []

  for (const instant of instants) {
    const versionId = versionIds.get(instant.version)

    frames.push({ ...instant, image: await drawFrame(job, { instant, versionId, pages, signal }) })
  }

  return frames
}
