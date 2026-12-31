import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../github/client.js', () => ({ listRepos: vi.fn(), getPullRequest: vi.fn() }))
vi.mock('../db/attachment-images.js', () => ({ findOwnedAttachmentImageIds: vi.fn(), getAttachmentImages: vi.fn() }))
vi.mock('../shortcut/client.js', () => ({ isConfigured: vi.fn(), getStory: vi.fn() }))

const { listRepos, getPullRequest } = await import('../github/client.js')
const { findOwnedAttachmentImageIds, getAttachmentImages } = await import('../db/attachment-images.js')
const shortcut = await import('../shortcut/client.js')
const { parseBrief, briefTitle, loadAttachmentImages } = await import('./brief.js')
const { VIDEO_SOURCE_PULL_REQUEST, VIDEO_SOURCE_STORY } = await import('../constants.js')

const STORY_ID = 1290
const STORY_SOURCE = { kind: VIDEO_SOURCE_STORY, tool: 'shortcut', id: STORY_ID }
const IMAGE_ID = '11111111-1111-4111-8111-111111111111'
const NEW_IMAGE_ID = '22222222-2222-4222-8222-222222222222'
const REPO = 'acme/shop'
const PULL_REQUEST_NUMBER = 482
const FIVE_REPOS = ['a/1', 'a/2', 'a/3', 'a/4', 'a/5']
const SIX_REPOS = [...FIVE_REPOS, 'a/6']
const PULL_REQUEST_LINK = `https://github.com/${REPO}/pull/${PULL_REQUEST_NUMBER}`
const MIXED_CASE_LINK = `https://github.com/ACME/shop/pull/${PULL_REQUEST_NUMBER}`
const PULL_REQUEST_SOURCE = { kind: VIDEO_SOURCE_PULL_REQUEST, repo: REPO, number: PULL_REQUEST_NUMBER }
const PULL_REQUEST_TITLE = 'Add recurring orders'
const BRANCH = 'feat/recurring-orders'
const MISSING_PULL_REQUEST_NUMBER = 999999
const KEPT_REPO = 'acme/legacy'
const KEPT_REPO_PULL_REQUEST_NUMBER = 7
const NO_SIGNAL = { signal: undefined }
const PULL_REQUEST_UNAVAILABLE =
  'Soporti cannot open that pull request. Check the link, and that its repo is one Soporti can read.'
const STORY_LINK = `https://app.shortcut.com/acme/story/${STORY_ID}/repeat-an-order`
const STORY_TITLE = 'Repeat an order'

function validBrief(overrides = {}) {
  return {
    idea: 'How a customer shares a report in one click',
    repos: ['acme/shop'],
    path: null,
    audience: 'customers',
    language: 'es',
    format: '16:9',
    durationSeconds: 30,
    pace: 'relaxed',
    attachments: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  listRepos.mockResolvedValue([{ fullName: 'acme/shop' }, { fullName: 'acme/api' }])
  findOwnedAttachmentImageIds.mockResolvedValue(new Set())
  shortcut.isConfigured.mockResolvedValue(false)
})

describe('parseBrief', () => {
  it('returns the parsed brief', async () => {
    const result = await parseBrief(validBrief({ repos: [' acme/shop ', 'acme/api'] }), 7)

    expect(result).toEqual({
      value: { ...validBrief({ repos: ['acme/shop', 'acme/api'], voiceover: false }), source: null },
      sourceTitle: null,
    })
    expect(getPullRequest).not.toHaveBeenCalled()
  })

  it('keeps the voiceover asked for and leaves it off when the brief does not say', async () => {
    expect((await parseBrief(validBrief({ voiceover: true }), 7)).value.voiceover).toBe(true)
    expect((await parseBrief(validBrief({ voiceover: false }), 7)).value.voiceover).toBe(false)
    expect((await parseBrief(validBrief(), 7)).value.voiceover).toBe(false)
  })

  it('rejects a voiceover that is not true or false', async () => {
    expect(await parseBrief(validBrief({ voiceover: 'yes' }), 7)).toEqual({
      error: '"voiceover" must be true or false.',
    })
  })

  it('keeps the pull request the idea links to, reads its repo and names the video after it', async () => {
    getPullRequest.mockResolvedValue({ title: PULL_REQUEST_TITLE, head: { ref: BRANCH } })

    const result = await parseBrief(
      validBrief({ idea: `${MIXED_CASE_LINK} focus on the account page`, repos: ['acme/api'] }),
      7
    )

    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith(REPO, PULL_REQUEST_NUMBER, NO_SIGNAL)
    expect(result.value).toMatchObject({
      idea: `${MIXED_CASE_LINK} focus on the account page`,
      repos: [REPO, 'acme/api'],
      source: PULL_REQUEST_SOURCE,
    })
    expect(result.sourceTitle).toBe(PULL_REQUEST_TITLE)
  })

  describe('from a story link', () => {
    beforeEach(() => {
      shortcut.isConfigured.mockResolvedValue(true)
      shortcut.getStory.mockResolvedValue({ name: STORY_TITLE, description: '', tasks: [] })
    })

    it('keeps only the reference to the story and names the video after it', async () => {
      const result = await parseBrief(validBrief({ idea: STORY_LINK }), 7)

      expect(result.value.source).toEqual(STORY_SOURCE)
      expect(result.value.repos).toEqual([REPO])
      expect(result.sourceTitle).toBe(STORY_TITLE)
      expect(shortcut.getStory).toHaveBeenCalledTimes(1)
      expect(shortcut.getStory).toHaveBeenCalledWith(STORY_ID, NO_SIGNAL)
    })

    it('still asks for a repo, since a story names none', async () => {
      const result = await parseBrief(validBrief({ idea: STORY_LINK, repos: [] }), 7)

      expect(result).toEqual({ error: 'Pick at least one repo.' })
    })

    it('says it cannot open a story that does not exist', async () => {
      shortcut.getStory.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }))

      const result = await parseBrief(validBrief({ idea: STORY_LINK }), 7)

      expect(result).toEqual({ error: 'Soporti cannot open that story. Check the link.' })
    })
  })

  it('reads the repo of the pull request when no repo is picked', async () => {
    getPullRequest.mockResolvedValue({ title: PULL_REQUEST_TITLE, head: { ref: BRANCH } })

    const result = await parseBrief(validBrief({ idea: PULL_REQUEST_LINK, repos: [] }), 7)

    expect(result.value.repos).toEqual([REPO])
    expect(result.value.source).toEqual(PULL_REQUEST_SOURCE)
  })

  it('reads the repo of the pull request when the brief leaves the repos out', async () => {
    const brief = validBrief({ idea: PULL_REQUEST_LINK })

    delete brief.repos

    getPullRequest.mockResolvedValue({ title: PULL_REQUEST_TITLE, head: { ref: BRANCH } })

    const result = await parseBrief(brief, 7)

    expect(result.value.repos).toEqual([REPO])
    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith(REPO, PULL_REQUEST_NUMBER, NO_SIGNAL)
  })

  it('gives the same answer whether the repo of the pull request cannot be read or the pull request does not exist', async () => {
    getPullRequest.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }))

    const hidden = await parseBrief(validBrief({ idea: 'https://github.com/acme/secret/pull/1' }), 7)
    const missing = await parseBrief(
      validBrief({ idea: `https://github.com/${REPO}/pull/${MISSING_PULL_REQUEST_NUMBER}` }),
      7
    )

    expect(hidden).toEqual({ error: PULL_REQUEST_UNAVAILABLE })
    expect(missing).toEqual({ error: PULL_REQUEST_UNAVAILABLE })
    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith(REPO, MISSING_PULL_REQUEST_NUMBER, NO_SIGNAL)
  })

  it('lets any other failure to read the pull request reach the caller', async () => {
    getPullRequest.mockRejectedValue(Object.assign(new Error('Bad gateway'), { status: 502 }))

    await expect(parseBrief(validBrief({ idea: `https://github.com/${REPO}/pull/2` }), 7)).rejects.toThrow(
      'Bad gateway'
    )
  })

  it('counts the repo of the pull request towards the five repos', async () => {
    listRepos.mockResolvedValue([...FIVE_REPOS, REPO].map(fullName => ({ fullName })))
    getPullRequest.mockResolvedValue({ title: PULL_REQUEST_TITLE, head: { ref: BRANCH } })

    const result = await parseBrief(validBrief({ idea: PULL_REQUEST_LINK, repos: FIVE_REPOS }), 7)

    expect(result).toEqual({ error: "Pick at most 5 repos, counting the pull request's." })
  })

  it('requires a brief object', async () => {
    expect(await parseBrief(null, 7)).toEqual({ error: 'A "brief" object is required.' })
    expect(await parseBrief(['idea'], 7)).toEqual({ error: 'A "brief" object is required.' })
  })

  it('requires an idea of at most 4000 characters', async () => {
    expect((await parseBrief(validBrief({ idea: '   ' }), 7)).error).toBe('Describe the idea of the video.')
    expect((await parseBrief(validBrief({ idea: 'a'.repeat(4001) }), 7)).error).toMatch(/too long/)
  })

  it('requires between one and five repos', async () => {
    expect((await parseBrief(validBrief({ repos: [] }), 7)).error).toBe('Pick at least one repo.')
    expect((await parseBrief(validBrief({ repos: 'acme/api' }), 7)).error).toBe('Pick at least one repo.')
    expect((await parseBrief(validBrief({ repos: SIX_REPOS }), 7)).error).toBe('Pick at most 5 repos.')
  })

  it('rejects a repo that is not in the catalog', async () => {
    const result = await parseBrief(validBrief({ repos: ['acme/shop', 'acme/secret'] }), 7)

    expect(result).toEqual({ error: 'The repo acme/secret is not available.' })
  })

  it('keeps the story of a saved video while its idea is unchanged, even once the task tool is disconnected', async () => {
    const savedBrief = { ...validBrief({ idea: STORY_LINK }), source: STORY_SOURCE }

    const result = await parseBrief(validBrief({ idea: STORY_LINK, durationSeconds: 60 }), 7, { savedBrief })

    expect(result.value.source).toEqual(STORY_SOURCE)
    expect(result.value.durationSeconds).toBe(60)
    expect(shortcut.getStory).not.toHaveBeenCalled()
  })

  it('keeps the pull request of a saved video while its idea is unchanged, without opening it again', async () => {
    const savedBrief = { ...validBrief({ idea: PULL_REQUEST_LINK, repos: [REPO] }), source: PULL_REQUEST_SOURCE }

    const result = await parseBrief(validBrief({ idea: PULL_REQUEST_LINK, repos: ['acme/api'] }), 7, { savedBrief })

    expect(result.value.source).toEqual(PULL_REQUEST_SOURCE)
    expect(result.value.repos).toEqual([REPO, 'acme/api'])
    expect(getPullRequest).not.toHaveBeenCalled()
  })

  it('reads the source again once the idea of a saved video changes', async () => {
    const savedBrief = { ...validBrief({ idea: PULL_REQUEST_LINK, repos: [REPO] }), source: PULL_REQUEST_SOURCE }

    const result = await parseBrief(validBrief({ idea: 'Show the cart' }), 7, { savedBrief })

    expect(result.value.source).toBeNull()
    expect(getPullRequest).not.toHaveBeenCalled()
  })

  it('opens a new link of a repo the video keeps, even when the catalog no longer lists it', async () => {
    const keptRepos = new Set([KEPT_REPO])

    getPullRequest.mockResolvedValue({ title: PULL_REQUEST_TITLE, head: { ref: BRANCH } })

    const result = await parseBrief(
      validBrief({ idea: `https://github.com/${KEPT_REPO}/pull/${KEPT_REPO_PULL_REQUEST_NUMBER}`, repos: [KEPT_REPO] }),
      7,
      { keptRepos }
    )

    expect(result.value.source).toEqual({
      kind: VIDEO_SOURCE_PULL_REQUEST,
      repo: KEPT_REPO,
      number: KEPT_REPO_PULL_REQUEST_NUMBER,
    })
    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith(KEPT_REPO, KEPT_REPO_PULL_REQUEST_NUMBER, NO_SIGNAL)
  })

  it('keeps a repo the video already has when the catalog no longer lists it, and refuses a new one', async () => {
    const keptRepos = new Set([KEPT_REPO])

    const kept = await parseBrief(validBrief({ repos: ['acme/shop', KEPT_REPO] }), 7, { keptRepos })
    const added = await parseBrief(validBrief({ repos: [KEPT_REPO, 'acme/secret'] }), 7, { keptRepos })

    expect(kept.value.repos).toEqual(['acme/shop', KEPT_REPO])
    expect(added).toEqual({ error: 'The repo acme/secret is not available.' })
  })

  it('rejects a repo entry that is not a string', async () => {
    expect((await parseBrief(validBrief({ repos: [42] }), 7)).error).toBe('The repo (empty) is not available.')
  })

  it('trims the slashes around the folder and treats an empty one as none', async () => {
    expect((await parseBrief(validBrief({ path: '/apps/dashboard/src/' }), 7)).value.path).toBe('apps/dashboard/src')
    expect((await parseBrief(validBrief({ path: '  ' }), 7)).value.path).toBeNull()
    expect((await parseBrief(validBrief({ path: undefined }), 7)).value.path).toBeNull()
  })

  it('trims long runs of edge slashes', async () => {
    const path = `${'/'.repeat(100)}apps/dashboard${'/'.repeat(100)}`

    expect((await parseBrief(validBrief({ path }), 7)).value.path).toBe('apps/dashboard')
    expect((await parseBrief(validBrief({ path: '/'.repeat(300) }), 7)).value.path).toBeNull()
  })

  it('rejects a folder longer than 300 characters before parsing it', async () => {
    const result = await parseBrief(validBrief({ path: `${'/'.repeat(500_000)}a` }), 7)

    expect(result).toEqual({ error: 'The folder must be a path inside the repo, like "apps/dashboard/src".' })
  })

  it('rejects a folder that leaves the repo or is not a path', async () => {
    const error = 'The folder must be a path inside the repo, like "apps/dashboard/src".'

    expect((await parseBrief(validBrief({ path: 'apps/../../etc' }), 7)).error).toBe(error)
    expect((await parseBrief(validBrief({ path: 'apps dashboard' }), 7)).error).toBe(error)
    expect((await parseBrief(validBrief({ path: 42 }), 7)).error).toBe('The folder must be a path inside the repo.')
  })

  it.each([
    ['audience', 'investors', '"audience" must be one of: customers, internal, sales, developers.'],
    ['language', 'fr', '"language" must be one of: en, es.'],
    ['format', '4:3', '"format" must be one of: 16:9, 1:1, 9:16.'],
    ['pace', undefined, '"pace" must be one of: relaxed, normal, fast.'],
  ])('rejects an unknown %s', async (field, value, error) => {
    expect(await parseBrief(validBrief({ [field]: value }), 7)).toEqual({ error })
  })

  it.each([5, 72, 90])('takes a length of %i seconds', async durationSeconds => {
    const result = await parseBrief(validBrief({ durationSeconds }), 7)

    expect(result.value.durationSeconds).toBe(durationSeconds)
  })

  it.each([4, 91, 30.5, '30', undefined])('rejects a length of %s', async durationSeconds => {
    expect(await parseBrief(validBrief({ durationSeconds }), 7)).toEqual({
      error: '"durationSeconds" must be a whole number of seconds from 5 to 90.',
    })
  })

  it('keeps document attachments truncated to 20000 characters', async () => {
    const result = await parseBrief(validBrief({ attachments: [{ name: 'spec.pdf', text: 'x'.repeat(25_000) }] }), 7)

    expect(result.value.attachments).toEqual([{ name: 'spec.pdf', text: 'x'.repeat(20_000) }])
  })

  it('keeps image attachments the user owns', async () => {
    findOwnedAttachmentImageIds.mockResolvedValue(new Set([IMAGE_ID]))

    const result = await parseBrief(validBrief({ attachments: [{ name: 'screen.png', imageId: IMAGE_ID }] }), 7)

    expect(result.value.attachments).toEqual([{ name: 'screen.png', imageId: IMAGE_ID }])
    expect(findOwnedAttachmentImageIds).toHaveBeenCalledTimes(1)
    expect(findOwnedAttachmentImageIds).toHaveBeenCalledWith([IMAGE_ID], 7)
  })

  it('rejects an image the user does not own or that expired', async () => {
    const result = await parseBrief(validBrief({ attachments: [{ name: 'screen.png', imageId: IMAGE_ID }] }), 7)

    expect(result).toEqual({ error: 'The image "screen.png" is no longer available. Attach it again.' })
  })

  it('keeps an image the brief already had without checking it again, and checks the new ones', async () => {
    const attachments = [
      { name: 'logo.png', imageId: IMAGE_ID },
      { name: 'screen.png', imageId: NEW_IMAGE_ID },
    ]
    findOwnedAttachmentImageIds.mockResolvedValue(new Set([NEW_IMAGE_ID]))

    const result = await parseBrief(validBrief({ attachments }), 7, { keptImageIds: new Set([IMAGE_ID]) })

    expect(result.value.attachments).toEqual(attachments)
    expect(findOwnedAttachmentImageIds).toHaveBeenCalledTimes(1)
    expect(findOwnedAttachmentImageIds).toHaveBeenCalledWith([NEW_IMAGE_ID], 7)
  })

  it('rejects malformed attachments', async () => {
    expect((await parseBrief(validBrief({ attachments: 'spec.pdf' }), 7)).error).toBe('Attachments must be a list.')
    expect((await parseBrief(validBrief({ attachments: [{ text: 'hi' }] }), 7)).error).toBe(
      'Each attachment needs a valid file name.'
    )
    expect((await parseBrief(validBrief({ attachments: [{ name: 'a.png', imageId: 'nope' }] }), 7)).error).toBe(
      '"a.png" has an invalid image ID.'
    )
    expect((await parseBrief(validBrief({ attachments: [{ name: 'a.pdf' }] }), 7)).error).toBe(
      '"a.pdf" needs its extracted text or an image ID.'
    )
  })

  it('accepts at most five attachments and defaults to none', async () => {
    const attachments = Array.from({ length: 6 }, (_, index) => ({ name: `doc${index}.txt`, text: 'hi' }))

    expect((await parseBrief(validBrief({ attachments }), 7)).error).toBe('Attach at most 5 files.')
    expect((await parseBrief(validBrief({ attachments: undefined }), 7)).value.attachments).toEqual([])
  })

  it('does not call GitHub when a field is already invalid', async () => {
    await parseBrief(validBrief({ format: '4:3' }), 7)

    expect(listRepos).not.toHaveBeenCalled()
  })

  it('does not call GitHub when the repo list is empty, missing or too long', async () => {
    listRepos.mockRejectedValue(new Error('GitHub is not configured'))

    const tooMany = SIX_REPOS

    expect((await parseBrief(validBrief({ repos: [] }), 7)).error).toBe('Pick at least one repo.')
    expect((await parseBrief(validBrief({ repos: undefined }), 7)).error).toBe('Pick at least one repo.')
    expect((await parseBrief(validBrief({ repos: tooMany }), 7)).error).toBe('Pick at most 5 repos.')
    expect(listRepos).not.toHaveBeenCalled()
  })
})

describe('briefTitle', () => {
  it('uses the first line of the idea', () => {
    expect(briefTitle({ idea: 'Share a report in one click\nFor the whole team' })).toBe('Share a report in one click')
  })

  it('uses the title of the source when the idea links to one', () => {
    expect(briefTitle({ idea: PULL_REQUEST_LINK }, 'Add  recurring orders')).toBe(PULL_REQUEST_TITLE)
  })

  it('cuts a long first line with an ellipsis', () => {
    const title = briefTitle({ idea: `${'word '.repeat(30)}end` })

    expect(title).toHaveLength(80)
    expect(title.endsWith('…')).toBe(true)
  })
})

describe('loadAttachmentImages', () => {
  it('loads the attached images that are still stored, in order', async () => {
    const other = '22222222-2222-4222-8222-222222222222'
    getAttachmentImages.mockResolvedValue(new Map([[IMAGE_ID, 'data:image/png;base64,AAAA']]))

    const images = await loadAttachmentImages(
      [
        { name: 'a.png', imageId: IMAGE_ID },
        { name: 'notes.pdf', text: 'x' },
        { name: 'b.png', imageId: other },
      ],
      7
    )

    expect(getAttachmentImages).toHaveBeenCalledWith([IMAGE_ID, other], 7)
    expect(images).toEqual([{ id: IMAGE_ID, image: 'data:image/png;base64,AAAA' }])
  })

  it('loads an image attached more than once only once, where it first appears', async () => {
    getAttachmentImages.mockResolvedValue(
      new Map([
        [IMAGE_ID, 'data:image/png;base64,AAAA'],
        [NEW_IMAGE_ID, 'data:image/png;base64,BBBB'],
      ])
    )

    const images = await loadAttachmentImages(
      [
        { name: 'logo.png', imageId: IMAGE_ID },
        { name: 'shot.png', imageId: NEW_IMAGE_ID },
        { name: 'logo-again.png', imageId: IMAGE_ID },
      ],
      7
    )

    expect(getAttachmentImages).toHaveBeenCalledTimes(1)
    expect(getAttachmentImages).toHaveBeenCalledWith([IMAGE_ID, NEW_IMAGE_ID], 7)
    expect(images).toEqual([
      { id: IMAGE_ID, image: 'data:image/png;base64,AAAA' },
      { id: NEW_IMAGE_ID, image: 'data:image/png;base64,BBBB' },
    ])
  })
})
