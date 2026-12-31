import { findPullRequestLink, resolvePullRequest } from './pull-request.js'
import { findStoryLink } from './task-tools.js'
import { resolveStory } from './story.js'
import { VIDEO_SOURCE_PULL_REQUEST, VIDEO_SOURCE_STORY } from '../constants.js'

export async function findIdeaSource(idea) {
  const pullRequest = findPullRequestLink(idea)

  if (pullRequest) return { kind: VIDEO_SOURCE_PULL_REQUEST, link: pullRequest }

  const story = await findStoryLink(idea)

  return story ? { kind: VIDEO_SOURCE_STORY, link: story } : null
}

export function resolveIdeaSource(found, availableRepos, { signal } = {}) {
  if (found.kind === VIDEO_SOURCE_PULL_REQUEST) return resolvePullRequest(found.link, availableRepos, { signal })

  return resolveStory(found.link, { signal })
}
