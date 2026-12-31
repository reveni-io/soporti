import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../voice/client.js', () => {
  return { getActiveVoice: vi.fn(), isSpeechReady: vi.fn(), recordSpeech: vi.fn() }
})
vi.mock('../db/videos.js', () => ({ getVideo: vi.fn() }))
vi.mock('../db/video-voice-clips.js', () => {
  return { findVoiceClipDurations: vi.fn(), pruneVoiceClips: vi.fn(), readVoiceClip: vi.fn(), saveVoiceClip: vi.fn() }
})

const { getActiveVoice, isSpeechReady, recordSpeech } = await import('../voice/client.js')
const { getVideo } = await import('../db/videos.js')
const { findVoiceClipDurations, pruneVoiceClips, readVoiceClip, saveVoiceClip } =
  await import('../db/video-voice-clips.js')
const { VoiceoverUnavailableError, loadNarrationDurations, readSceneVoice } = await import('./voiceover.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const KEY_RE = /^[0-9a-f]{64}$/
const CLARA = { provider: 'cartesia', id: 'voice-clara' }
const SAMPLES_PER_SECOND = 24_000
const BYTES_PER_SAMPLE = 2

function pcmOf(seconds) {
  return Buffer.alloc(Math.round(seconds * SAMPLES_PER_SECOND) * BYTES_PER_SAMPLE)
}

function video(overrides = {}) {
  return {
    id: VIDEO_ID,
    brief: { language: 'es', voiceover: true },
    storyboard: {
      scenes: [
        { id: 'aaaa1111', title: 'Hook', start: 0, end: 4, narration: '  Some orders repeat.  ' },
        { id: 'bbbb2222', title: 'Screen', start: 4, end: 8, narration: '' },
        { id: 'cccc3333', title: 'End', start: 8, end: 12, narration: 'Set it up once.' },
      ],
    },
    ...overrides,
  }
}

function savedKey(index = 0) {
  return saveVoiceClip.mock.calls[index][0].key
}

beforeEach(() => {
  vi.clearAllMocks()
  isSpeechReady.mockResolvedValue(true)
  getActiveVoice.mockResolvedValue(CLARA)
  readVoiceClip.mockResolvedValue(null)
  recordSpeech.mockResolvedValue(pcmOf(2.5))
  findVoiceClipDurations.mockResolvedValue(new Map())
  getVideo.mockImplementation(async () => video())
})

describe('readSceneVoice', () => {
  it('records the stored script of the scene with the active voice in the language of the brief and keeps it', async () => {
    const pcm = await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    expect(pcm).toEqual(pcmOf(2.5))
    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith('Some orders repeat.', { voice: CLARA, language: 'es', userId: 7 })
    expect(saveVoiceClip).toHaveBeenCalledTimes(1)
    expect(saveVoiceClip).toHaveBeenCalledWith({
      videoId: VIDEO_ID,
      key: expect.stringMatching(KEY_RE),
      text: 'Some orders repeat.',
      voice: CLARA,
      pcm: pcmOf(2.5),
      durationMs: 2500,
    })
  })

  it('plays the stored audio of the same text and voice without calling the provider', async () => {
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    const stored = pcmOf(1)
    readVoiceClip.mockResolvedValue(stored)

    const pcm = await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    expect(pcm).toBe(stored)
    expect(readVoiceClip).toHaveBeenLastCalledWith(VIDEO_ID, savedKey())
    expect(recordSpeech).toHaveBeenCalledTimes(1)
  })

  it('records again when the text, the language or the voice changes', async () => {
    const changed = video()
    changed.storyboard.scenes[0].narration = 'Some orders repeat every month.'

    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    await readSceneVoice(changed, 'aaaa1111', { userId: 7 })
    await readSceneVoice(video({ brief: { language: 'en', voiceover: true } }), 'aaaa1111', { userId: 7 })
    getActiveVoice.mockResolvedValue({ provider: 'cartesia', id: 'voice-mateo' })
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    expect(saveVoiceClip).toHaveBeenCalledTimes(4)
    const keys = saveVoiceClip.mock.calls.map(([clip]) => clip.key)
    expect(new Set(keys).size).toBe(4)
  })

  it('needs no new recording for whitespace around the text', async () => {
    const spaced = video()
    spaced.storyboard.scenes[0].narration = '\nSome orders repeat.\n'

    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    await readSceneVoice(spaced, 'aaaa1111', { userId: 7 })

    expect(saveVoiceClip).toHaveBeenCalledTimes(2)
    expect(savedKey(1)).toBe(savedKey(0))
  })

  it('drops the clips no scene of the storyboard says any more, reading the storyboard once recorded', async () => {
    const edited = video()
    edited.storyboard.scenes[2].narration = 'Set it up once, and forget it.'
    getVideo.mockResolvedValueOnce(edited)

    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    await readSceneVoice(video(), 'cccc3333', { userId: 7 })

    expect(getVideo).toHaveBeenCalledTimes(2)
    expect(getVideo).toHaveBeenCalledWith(VIDEO_ID, 7)
    expect(pruneVoiceClips).toHaveBeenCalledTimes(2)
    const [[videoId, keptAfterEdit], [, keptNow]] = pruneVoiceClips.mock.calls
    expect(videoId).toBe(VIDEO_ID)
    expect(keptAfterEdit).toHaveLength(2)
    expect(keptAfterEdit).toContain(savedKey(0))
    expect(keptAfterEdit).not.toContain(savedKey(1))
    expect(keptNow).toEqual([savedKey(0), savedKey(1)])
  })

  it('prunes nothing when the video is gone by the time the clip is recorded', async () => {
    getVideo.mockResolvedValue(null)

    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    expect(saveVoiceClip).toHaveBeenCalledTimes(1)
    expect(pruneVoiceClips).not.toHaveBeenCalled()
  })

  it('has nothing to read for a scene without a script, a missing scene or a video without a voiceover', async () => {
    expect(await readSceneVoice(video(), 'bbbb2222', { userId: 7 })).toBeNull()
    expect(await readSceneVoice(video(), 'dddd4444', { userId: 7 })).toBeNull()
    expect(await readSceneVoice(video({ brief: { language: 'es' } }), 'aaaa1111', { userId: 7 })).toBeNull()
    expect(await readSceneVoice(video({ storyboard: null }), 'aaaa1111', { userId: 7 })).toBeNull()
    expect(recordSpeech).not.toHaveBeenCalled()
  })

  it('fails with a clear reason when no voice can speak, recording nothing', async () => {
    isSpeechReady.mockResolvedValue(false)

    const error = await readSceneVoice(video(), 'aaaa1111', { userId: 7 }).catch(err => err)

    expect(error).toBeInstanceOf(VoiceoverUnavailableError)
    expect(error.message).toBe(
      'No voice is set up to read the voiceover. Ask an admin to set up a voice provider in /admin → Voice.'
    )
    expect(recordSpeech).not.toHaveBeenCalled()
    expect(saveVoiceClip).not.toHaveBeenCalled()
  })

  it('keeps nothing when the provider fails', async () => {
    recordSpeech.mockRejectedValue(new Error('Cartesia is down'))

    await expect(readSceneVoice(video(), 'aaaa1111', { userId: 7 })).rejects.toThrow('Cartesia is down')
    expect(saveVoiceClip).not.toHaveBeenCalled()
    expect(pruneVoiceClips).not.toHaveBeenCalled()
  })
})

describe('loadNarrationDurations', () => {
  it('maps each scene whose script has audio under the active voice to its real duration', async () => {
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    findVoiceClipDurations.mockImplementation(async (_videoId, keys) => new Map([[keys[0], 2500]]))

    const durations = await loadNarrationDurations(video())

    expect(durations).toEqual(new Map([['aaaa1111', 2500]]))
    expect(findVoiceClipDurations).toHaveBeenCalledWith(VIDEO_ID, [savedKey(), expect.stringMatching(KEY_RE)])
  })

  it('asks once for a text two scenes share', async () => {
    const shared = video()
    shared.storyboard.scenes[2].narration = 'Some orders repeat.'
    findVoiceClipDurations.mockImplementation(async (_videoId, keys) => new Map([[keys[0], 1800]]))

    const durations = await loadNarrationDurations(shared)

    expect(findVoiceClipDurations).toHaveBeenCalledTimes(1)
    expect(findVoiceClipDurations.mock.calls[0][1]).toHaveLength(1)
    expect(durations).toEqual(
      new Map([
        ['aaaa1111', 1800],
        ['cccc3333', 1800],
      ])
    )
  })

  it('reads nothing for a video without a voiceover or a storyboard', async () => {
    expect(await loadNarrationDurations(video({ brief: { language: 'es' } }))).toEqual(new Map())
    expect(await loadNarrationDurations(video({ storyboard: null }))).toEqual(new Map())
    expect(getActiveVoice).not.toHaveBeenCalled()
    expect(findVoiceClipDurations).not.toHaveBeenCalled()
  })
})
