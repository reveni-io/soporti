import { getVersionVoiceover } from '../db/video-versions.js'
import { loadVideoAssets, readProjectFiles } from '../db/video-files.js'
import { bundleProject } from './bundle.js'
import { loadKit } from './kit.js'
import { subtitleCues } from './subtitles.js'
import { loadVersionVoiceover } from './version-voiceover.js'

async function loadSubtitles({ id, subtitles }) {
  if (!subtitles) return []

  return subtitleCues((await getVersionVoiceover(id)) ?? [])
}

export async function bundleVersionHtml(version) {
  const [files, assets, voiceover, subtitles] = await Promise.all([
    readProjectFiles(version.id),
    loadVideoAssets(version.videoId),
    loadVersionVoiceover(version.id, version.videoId),
    loadSubtitles(version),
  ])

  return bundleProject({ files, assets, kit: loadKit(), mode: 'render', voiceover, subtitles }).html
}
