import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../voice/client.js', () => {
  return { getActiveVoice: vi.fn(), isSpeechReady: vi.fn(), recordSpeech: vi.fn() }
})
vi.mock('../db/video-voice-clips.js', () => {
  return {
    findVoiceClipDurations: vi.fn(),
    pruneVoiceClips: vi.fn(),
    readVoiceClip: vi.fn(),
    readVoiceClips: vi.fn(),
    saveVoiceClip: vi.fn(),
  }
})
vi.mock('../db/video-versions.js', () => {
  return { findVersionVoiceover: vi.fn(), getVersionVoiceover: vi.fn(), saveVersionVoiceover: vi.fn() }
})

const { getActiveVoice, isSpeechReady, recordSpeech } = await import('../voice/client.js')
const { findVoiceClipDurations, readVoiceClips, saveVoiceClip } = await import('../db/video-voice-clips.js')
const { findVersionVoiceover, getVersionVoiceover, saveVersionVoiceover } = await import('../db/video-versions.js')
const { clipKey } = await import('./voiceover.js')
const { VideoProjectError } = await import('./project-error.js')
const { SpeechProviderError } = await import('../voice/speech-error.js')
const { loadVersionVoiceover, prepareVersionVoiceover } = await import('./version-voiceover.js')
const { MAX_VIDEO_DURATION_SECONDS, MS_PER_SECOND } = await import('../constants.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const CLARA = { provider: 'cartesia', id: 'voice-clara' }
const SAMPLES_PER_SECOND = 24_000
const BYTES_PER_SAMPLE = 2
const HOOK_TEXT = 'Some orders repeat.'
const END_TEXT = 'Set it up once.'
const HOOK_KEY = clipKey(HOOK_TEXT, 'es', CLARA)
const END_KEY = clipKey(END_TEXT, 'es', CLARA)

function pcmOf(seconds) {
  return Buffer.alloc(Math.round(seconds * SAMPLES_PER_SECOND) * BYTES_PER_SAMPLE)
}

function storyboard() {
  return {
    durationSeconds: 12,
    scenes: [
      { id: 'aaaa1111', title: 'Hook', start: 0, end: 4, narration: `  ${HOOK_TEXT}  ` },
      { id: 'bbbb2222', title: 'Screen', start: 4, end: 8, narration: '' },
      { id: 'cccc3333', title: 'End', start: 8, end: 12, narration: END_TEXT },
    ],
  }
}

function job(overrides = {}) {
  return {
    id: 41,
    videoId: VIDEO_ID,
    basedOn: null,
    video: { id: VIDEO_ID, userId: 7, brief: { language: 'es', voiceover: true }, storyboard: storyboard() },
    ...overrides,
  }
}

function prepare(item = job()) {
  return prepareVersionVoiceover(item, { signal: new AbortController().signal })
}

beforeEach(() => {
  vi.clearAllMocks()
  isSpeechReady.mockResolvedValue(true)
  getActiveVoice.mockResolvedValue(CLARA)
  findVoiceClipDurations.mockResolvedValue(new Map())
  findVersionVoiceover.mockResolvedValue(null)
  recordSpeech.mockResolvedValue(pcmOf(2))
})

describe('prepareVersionVoiceover', () => {
  it('reads nothing aloud for a video without a voiceover', async () => {
    const item = job({ video: { ...job().video, brief: { language: 'es' } } })

    expect(await prepare(item)).toEqual({ script: null, storyboard: item.video.storyboard, notes: [] })
    expect(isSpeechReady).not.toHaveBeenCalled()
  })

  it('makes the video without a voice, saying so, when no voice is set up', async () => {
    isSpeechReady.mockResolvedValue(false)

    const item = job()

    expect(await prepare(item)).toEqual({
      script: null,
      storyboard: item.video.storyboard,
      notes: ['It has no voiceover: no voice is set up in /admin → Voice.'],
    })
    expect(recordSpeech).not.toHaveBeenCalled()
    expect(saveVersionVoiceover).not.toHaveBeenCalled()
  })

  it('records only the scripts the video has no audio of yet and stores the script the version plays', async () => {
    findVoiceClipDurations.mockResolvedValue(new Map([[HOOK_KEY, 1500]]))

    const signal = new AbortController().signal
    const item = job()

    const prepared = await prepareVersionVoiceover(item, { signal })

    const script = [
      { sceneId: 'aaaa1111', text: HOOK_TEXT, key: HOOK_KEY, durationMs: 1500 },
      { sceneId: 'cccc3333', text: END_TEXT, key: END_KEY, durationMs: 2 * MS_PER_SECOND },
    ]

    expect(prepared).toEqual({ script, storyboard: item.video.storyboard, notes: [] })
    expect(findVoiceClipDurations).toHaveBeenCalledTimes(1)
    expect(findVoiceClipDurations).toHaveBeenCalledWith(VIDEO_ID, [HOOK_KEY, END_KEY])
    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith(END_TEXT, { voice: CLARA, language: 'es', userId: 7, signal })
    expect(saveVoiceClip).toHaveBeenCalledTimes(1)
    expect(saveVoiceClip).toHaveBeenCalledWith({
      videoId: VIDEO_ID,
      key: END_KEY,
      text: END_TEXT,
      voice: CLARA,
      pcm: pcmOf(2),
      durationMs: 2 * MS_PER_SECOND,
    })
    expect(saveVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(saveVersionVoiceover).toHaveBeenCalledWith(41, script)
  })

  it('keeps the script of the version a change starts from, recording it again with the current voice', async () => {
    findVersionVoiceover.mockResolvedValue([
      { sceneId: 'cccc3333', text: 'An older end.', key: 'old', durationMs: 900 },
    ])

    const prepared = await prepare(job({ basedOn: 3 }))

    expect(findVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(findVersionVoiceover).toHaveBeenCalledWith(VIDEO_ID, 3)
    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith('An older end.', expect.objectContaining({ voice: CLARA }))
    expect(prepared.script).toEqual([
      { sceneId: 'cccc3333', text: 'An older end.', key: clipKey('An older end.', 'es', CLARA), durationMs: 2000 },
    ])
  })

  it('writes the script from the storyboard when the version it starts from has none', async () => {
    await prepare(job({ basedOn: 3 }))

    expect(findVersionVoiceover).toHaveBeenCalledWith(VIDEO_ID, 3)
    expect(recordSpeech).toHaveBeenCalledTimes(2)
    expect(recordSpeech.mock.calls.map(([text]) => text)).toEqual([HOOK_TEXT, END_TEXT])
  })

  it('tries the voice provider once more when it fails', async () => {
    recordSpeech.mockRejectedValueOnce(new Error('socket hang up'))

    const prepared = await prepare()

    expect(recordSpeech).toHaveBeenCalledTimes(3)
    expect(recordSpeech.mock.calls.map(([text]) => text)).toEqual([HOOK_TEXT, HOOK_TEXT, END_TEXT])
    expect(prepared.script).toHaveLength(2)
  })

  it('fails the version, naming the scene and the reason, when the provider fails twice', async () => {
    const quota = 'The voice provider refused the request: the quota is used up.'

    recordSpeech.mockRejectedValue(new SpeechProviderError('429', { userMessage: quota }))

    await expect(prepare()).rejects.toEqual(
      new VideoProjectError(`The voiceover of the scene "Hook" could not be recorded: ${quota}`)
    )
    expect(recordSpeech).toHaveBeenCalledTimes(2)
    expect(saveVoiceClip).not.toHaveBeenCalled()
    expect(saveVersionVoiceover).not.toHaveBeenCalled()
  })

  it('names a generic reason when the provider gives none', async () => {
    recordSpeech.mockRejectedValue(new Error('boom'))

    await expect(prepare()).rejects.toThrow(
      'The voiceover of the scene "Hook" could not be recorded: the voice provider failed'
    )
  })

  it('stops without trying again once the version is cancelled', async () => {
    const controller = new AbortController()
    const aborted = new Error('aborted')

    recordSpeech.mockImplementation(async () => {
      controller.abort()
      throw aborted
    })

    await expect(prepareVersionVoiceover(job(), { signal: controller.signal })).rejects.toBe(aborted)
    expect(recordSpeech).toHaveBeenCalledTimes(1)
  })

  it('gives a scene the time its voice took and says so in the version message', async () => {
    recordSpeech.mockResolvedValueOnce(pcmOf(4.25)).mockResolvedValueOnce(pcmOf(2))

    const prepared = await prepare()

    expect(prepared.storyboard.durationSeconds).toBe(12.3)
    expect(prepared.storyboard.scenes.map(({ start, end }) => [start, end])).toEqual([
      [0, 4.3],
      [4.3, 8.3],
      [8.3, 12.3],
    ])
    expect(prepared.notes).toEqual(['The voice took longer than planned, so "Hook" got more time (now 0:12).'])
  })

  it('fails the version when the voice would make the video longer than allowed', async () => {
    const long = job()

    long.video.storyboard.durationSeconds = MAX_VIDEO_DURATION_SECONDS
    long.video.storyboard.scenes[2].end = MAX_VIDEO_DURATION_SECONDS
    recordSpeech.mockResolvedValueOnce(pcmOf(5)).mockResolvedValueOnce(pcmOf(2))

    await expect(prepare(long)).rejects.toThrow(VideoProjectError)
    await expect(prepare(long)).rejects.toThrow('shorten the voiceover of Hook')
  })
})

describe('loadVersionVoiceover', () => {
  it('has no clips for a version without a script', async () => {
    getVersionVoiceover.mockResolvedValue(null)

    expect(await loadVersionVoiceover(41, VIDEO_ID)).toEqual([])
    expect(getVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(getVersionVoiceover).toHaveBeenCalledWith(41)
    expect(readVoiceClips).not.toHaveBeenCalled()
  })

  it('loads the audio of every line of the script, skipping a clip that is gone', async () => {
    const pcm = pcmOf(1)

    getVersionVoiceover.mockResolvedValue([
      { sceneId: 'aaaa1111', text: HOOK_TEXT, key: HOOK_KEY, durationMs: 1000 },
      { sceneId: 'cccc3333', text: END_TEXT, key: END_KEY, durationMs: 2000 },
    ])
    readVoiceClips.mockResolvedValue(new Map([[HOOK_KEY, pcm]]))

    expect(await loadVersionVoiceover(41, VIDEO_ID)).toEqual([{ sceneId: 'aaaa1111', pcm }])
    expect(readVoiceClips).toHaveBeenCalledTimes(1)
    expect(readVoiceClips).toHaveBeenCalledWith(VIDEO_ID, [HOOK_KEY, END_KEY])
  })
})
