import { describe, it, expect } from 'vitest'
import * as compositionPrompt from './prompt.js'
import * as storyboardPrompt from './storyboard-prompt.js'
import * as briefSuggestionPrompt from './brief-suggestion-prompt.js'
import { buildVideoTools } from './tools.js'
import { VIDEO_AUDIENCE_LABELS, VIDEO_SOURCE_PULL_REQUEST, VIDEO_SOURCE_STORY } from '../constants.js'

const SECTOR_TERM_RE =
  /\b(merchants?|shoppers?|retail(ers?)?|e-?commerce|refund(s|ed|ing)?|the returns|storefronts?|parcels?|reveni|shopify|sendcloud)\b/gi

const STORY_ID = 1290
const BRIEF = {
  idea: 'Share a report with the team in one click',
  repos: ['acme/shop', 'acme/ui'],
  path: 'apps/web',
  language: 'en',
  durationSeconds: 30,
  attachments: [
    { name: 'spec.pdf', text: 'Reports can be shared with a link.' },
    { name: 'shot.png', imageId: 'image-1' },
    { name: 'gone.png', imageId: 'image-2' },
  ],
}
const STORYBOARD = { title: 'Share a report', summary: 'One click to share.', scenes: [] }
const MESSAGES = [
  { role: 'user', content: 'Make it shorter.' },
  { role: 'assistant', content: 'Done.' },
]
const AVAILABLE_IMAGE_IDS = new Set(['image-1'])
const PULL_REQUEST = { kind: VIDEO_SOURCE_PULL_REQUEST, repo: 'acme/shop', number: 482 }
const PULL_REQUEST_BRIEF = { ...BRIEF, audience: 'customers', format: '16:9', pace: 'relaxed', source: PULL_REQUEST }
const TOOL_ID = 'shortcut'
const STORY = { kind: VIDEO_SOURCE_STORY, tool: TOOL_ID, id: STORY_ID }
const SOURCES = {
  pending: [
    { repo: 'acme/shop', path: 'apps/web/reports/share' },
    { repo: 'acme/ui', path: 'dialog/dialog' },
  ],
  missing: [{ repo: 'acme/shop', path: 'apps/web/reports/old' }],
}
const PACES = ['relaxed', 'normal', 'fast']
const VOICEOVERS = [false, true]
const STORYBOARD_PROMPTS_PER_BRIEF = 4
const COMPOSITION_PROMPTS_PER_BRIEF = 6
const COMPOSITION_VERSIONS = [
  { basedOn: null, request: null, resume: false },
  { basedOn: 1, request: 'Make the intro faster.', resume: false },
  { basedOn: 1, request: null, resume: true },
]

function collectStrings(value) {
  if (typeof value === 'string') return [value]
  if (value && typeof value === 'object') return Object.values(value).flatMap(collectStrings)

  return []
}

function exportedTexts(module, prefix) {
  return Object.entries(module).flatMap(([name, value]) => {
    return collectStrings(value).map(text => [`${prefix} ${name}`, text])
  })
}

function briefs() {
  return Object.keys(VIDEO_AUDIENCE_LABELS).flatMap(audience => {
    return Object.keys(storyboardPrompt.FORMAT_DESCRIPTIONS).flatMap(format => {
      return PACES.flatMap(pace => VOICEOVERS.map(voiceover => ({ ...BRIEF, audience, format, pace, voiceover })))
    })
  })
}

function storyboardPrompts() {
  return briefs().flatMap(brief => {
    return [null, STORYBOARD].flatMap(storyboard => {
      return [[], MESSAGES].map(messages => {
        return storyboardPrompt.buildStoryboardPrompt({ brief, storyboard, messages }, AVAILABLE_IMAGE_IDS)
      })
    })
  })
}

function compositionPrompts() {
  return briefs().flatMap(brief => {
    return COMPOSITION_VERSIONS.flatMap(version => {
      return [false, true].map(hasFiles => {
        return compositionPrompt.buildCompositionPrompt({
          video: { brief, storyboard: STORYBOARD },
          version,
          previousSummary: 'A tour of the reports page.',
          attachments: { current: [], earlier: [] },
          availableImageIds: AVAILABLE_IMAGE_IDS,
          hasFiles,
          sources: SOURCES,
        })
      })
    })
  })
}

function videoTools() {
  return buildVideoTools({ job: { id: 1, videoId: 'video-1', video: { brief: BRIEF } }, attachmentImageIds: new Set() })
}

function constantTexts() {
  return [
    ...exportedTexts(storyboardPrompt, 'storyboard-prompt.js'),
    ...exportedTexts(compositionPrompt, 'prompt.js'),
    ...exportedTexts(briefSuggestionPrompt, 'brief-suggestion-prompt.js'),
    ['buildStoryboardTurnLimitMessage', storyboardPrompt.buildStoryboardTurnLimitMessage(80)],
    ['storyboardInstructions', storyboardPrompt.storyboardInstructions({ voiceover: true })],
    ['buildCompositionTurnLimitMessage', compositionPrompt.buildCompositionTurnLimitMessage(80)],
    ['buildBriefSuggestionPrompt', briefSuggestionPrompt.buildBriefSuggestionPrompt(BRIEF.idea, [])],
    [
      'buildStoryboardPrompt from a story',
      storyboardPrompt.buildStoryboardPrompt(
        { brief: { ...BRIEF, audience: 'customers', format: '16:9', pace: 'relaxed', source: STORY }, messages: [] },
        AVAILABLE_IMAGE_IDS,
        { source: { story: null } }
      ),
    ],
    [
      'buildStoryboardPrompt from a pull request',
      storyboardPrompt.buildStoryboardPrompt(
        {
          brief: PULL_REQUEST_BRIEF,
          messages: [],
        },
        AVAILABLE_IMAGE_IDS,
        { source: { pullRequest: null, isBranchRead: false } }
      ),
    ],
    [
      'buildCompositionPrompt from a pull request',
      compositionPrompt.buildCompositionPrompt({
        video: {
          brief: PULL_REQUEST_BRIEF,
          storyboard: STORYBOARD,
        },
        version: COMPOSITION_VERSIONS[0],
        previousSummary: null,
        attachments: { current: [], earlier: [] },
        availableImageIds: AVAILABLE_IMAGE_IDS,
        hasFiles: false,
        sources: SOURCES,
        isBranchRead: false,
      }),
    ],
  ]
}

function builtPromptTexts() {
  return [
    ...storyboardPrompts().map(text => ['buildStoryboardPrompt', text]),
    ...compositionPrompts().map(text => ['buildCompositionPrompt', text]),
  ]
}

function toolTexts() {
  return videoTools().map(tool => [tool.name, JSON.stringify([tool.description, tool.parameters])])
}

function findSectorTerms(text) {
  return [...new Set(text.match(SECTOR_TERM_RE) ?? [])]
}

function findOffenders(texts) {
  const offenders = texts.flatMap(([source, text]) => findSectorTerms(text).map(term => `${source}: ${term}`))

  return [...new Set(offenders)]
}

describe('video prompts and tools', () => {
  it('name no company or sector in their instructions and constants', () => {
    expect(findOffenders(constantTexts())).toEqual([])
  })

  it('name no company or sector in any prompt built from a brief', () => {
    expect(builtPromptTexts()).toHaveLength(
      briefs().length * (STORYBOARD_PROMPTS_PER_BRIEF + COMPOSITION_PROMPTS_PER_BRIEF)
    )
    expect(findOffenders(builtPromptTexts())).toEqual([])
  })

  it('name no company or sector in the descriptions and parameters of the video tools', () => {
    const texts = toolTexts()

    expect(texts.map(([name]) => name)).toEqual(
      expect.arrayContaining(['get_file_contents', 'search_code', 'copy_repo_asset', 'check_video', 'report_progress'])
    )
    expect(findOffenders(texts)).toEqual([])
  })

  it('tells the terms of a company or a sector from the verb "returns"', () => {
    expect(
      findSectorTerms('A version for one merchant on Shopify: the returns table, refunds and e-commerce shoppers.')
    ).toEqual(['merchant', 'Shopify', 'the returns', 'refunds', 'e-commerce', 'shoppers'])
    expect(findSectorTerms('It returns the frames and shares a report.')).toEqual([])
  })
})
