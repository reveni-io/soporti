import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../voice/client.js', () => {
  return { getActiveVoice: vi.fn(), isSpeechReady: vi.fn(), recordSpeech: vi.fn() }
})
vi.mock('../db/video-voice-clips.js', () => {
  return {
    findVoiceClipDurations: vi.fn(),
    listVoiceClipDurations: vi.fn(),
    pruneVoiceClips: vi.fn(),
    readVoiceClip: vi.fn(),
    saveVoiceClip: vi.fn(),
  }
})

const { getActiveVoice, isSpeechReady, recordSpeech } = await import('../voice/client.js')
const { findVoiceClipDurations, listVoiceClipDurations, pruneVoiceClips, readVoiceClip, saveVoiceClip } =
  await import('../db/video-voice-clips.js')
const {
  VoiceoverUnavailableError,
  loadNarrationDurations,
  loadRecordedVoice,
  narrationDurations,
  readSceneVoice,
  recordClipOnce,
} = await import('./voiceover.js')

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

  it('calls the provider once when two listens of the same script overlap, and again once that one is done', async () => {
    let finish

    recordSpeech.mockImplementationOnce(() => new Promise(resolve => (finish = resolve)))

    const first = readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    const second = readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    await vi.waitFor(() => expect(recordSpeech).toHaveBeenCalledTimes(1))
    finish(pcmOf(1))

    expect(await first).toEqual(pcmOf(1))
    expect(await second).toEqual(pcmOf(1))
    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith('Some orders repeat.', { voice: CLARA, language: 'es', userId: 7 })
    expect(saveVoiceClip).toHaveBeenCalledTimes(1)

    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    expect(recordSpeech).toHaveBeenCalledTimes(2)
    expect(recordSpeech).toHaveBeenLastCalledWith('Some orders repeat.', { voice: CLARA, language: 'es', userId: 7 })
    expect(saveVoiceClip).toHaveBeenCalledTimes(2)
  })

  it('records the line itself when the request it joined is cancelled', async () => {
    const aborted = new DOMException('This operation was aborted', 'AbortError')
    const cancelled = recordClipOnce(VIDEO_ID, 'shared', () => Promise.reject(aborted))
    const listening = recordClipOnce(VIDEO_ID, 'shared', () => Promise.resolve(pcmOf(1)))

    await expect(cancelled).rejects.toBe(aborted)
    expect(await listening).toEqual(pcmOf(1))
  })

  it('records the line itself once when the recording it joined fails, and hands back its own failure', async () => {
    const failure = new Error('boom')
    const own = new Error('boom again')
    const record = vi.fn().mockRejectedValue(own)
    const first = recordClipOnce(VIDEO_ID, 'failing', () => Promise.reject(failure))
    const joined = recordClipOnce(VIDEO_ID, 'failing', record)

    await expect(first).rejects.toBe(failure)
    await expect(joined).rejects.toBe(own)
    expect(record).toHaveBeenCalledTimes(1)
    expect(record).toHaveBeenCalledWith()
  })

  it('records the line once for every request that joined a failed recording', async () => {
    const record = vi.fn().mockResolvedValue(pcmOf(1))
    const first = recordClipOnce(VIDEO_ID, 'shared-failing', () => Promise.reject(new Error('boom')))
    const joined = [1, 2].map(() => recordClipOnce(VIDEO_ID, 'shared-failing', record))

    await expect(first).rejects.toThrow('boom')
    expect(await Promise.all(joined)).toEqual([pcmOf(1), pcmOf(1)])
    expect(record).toHaveBeenCalledTimes(1)
    expect(record).toHaveBeenCalledWith()
  })

  it('records again when the text, the language or the voice changes', async () => {
    const changed = video()
    const mateo = { provider: 'cartesia', id: 'voice-mateo' }

    changed.storyboard.scenes[0].narration = 'Some orders repeat every month.'
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    await readSceneVoice(changed, 'aaaa1111', { userId: 7 })
    await readSceneVoice(video({ brief: { language: 'en', voiceover: true } }), 'aaaa1111', { userId: 7 })
    getActiveVoice.mockResolvedValue(mateo)
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    const keys = saveVoiceClip.mock.calls.map(([clip]) => clip.key)

    expect(recordSpeech).toHaveBeenCalledTimes(4)
    expect(recordSpeech.mock.calls).toEqual([
      ['Some orders repeat.', { voice: CLARA, language: 'es', userId: 7 }],
      ['Some orders repeat every month.', { voice: CLARA, language: 'es', userId: 7 }],
      ['Some orders repeat.', { voice: CLARA, language: 'en', userId: 7 }],
      ['Some orders repeat.', { voice: mateo, language: 'es', userId: 7 }],
    ])
    expect(saveVoiceClip).toHaveBeenCalledTimes(4)
    expect(new Set(keys).size).toBe(4)
  })

  it('still plays a recording when dropping the unused clips fails, and logs it', async () => {
    const failure = new Error('connection reset')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    pruneVoiceClips.mockRejectedValueOnce(failure)

    const pcm = await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    expect(pcm).toEqual(pcmOf(2.5))
    expect(saveVoiceClip).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledWith(
      '[videos] Failed to drop the voiceover clips the storyboard no longer says:',
      VIDEO_ID,
      failure
    )
    logged.mockRestore()
  })

  it('needs no new recording for whitespace around the text', async () => {
    const spaced = video()
    const recorded = pcmOf(2.5)

    spaced.storyboard.scenes[0].narration = '\nSome orders repeat.\n'
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    readVoiceClip.mockImplementation(async (_videoId, key) => (key === savedKey() ? recorded : null))

    const pcm = await readSceneVoice(spaced, 'aaaa1111', { userId: 7 })

    expect(pcm).toBe(recorded)
    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(saveVoiceClip).toHaveBeenCalledTimes(1)
    expect(readVoiceClip).toHaveBeenLastCalledWith(VIDEO_ID, savedKey())
  })

  it('then drops the clips of the texts the saved storyboard no longer says, whatever their voice', async () => {
    const edited = video().storyboard

    edited.scenes[2].narration = ' Set it up once, and forget it. '
    edited.scenes.push({ id: 'dddd4444', title: 'Again', start: 12, end: 14, narration: 'Some orders repeat.' })
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })

    const [videoId, keptTexts] = pruneVoiceClips.mock.calls[0]

    expect(pruneVoiceClips).toHaveBeenCalledTimes(1)
    expect(videoId).toBe(VIDEO_ID)
    expect(keptTexts(edited)).toEqual(['Some orders repeat.', 'Set it up once, and forget it.'])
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

describe('loadRecordedVoice and narrationDurations', () => {
  it('reads the active voice and every clip of the video, then matches the scenes to them without reading again', async () => {
    getActiveVoice.mockResolvedValueOnce({ provider: 'cartesia', id: 'voice-mateo' })
    await readSceneVoice(video(), 'cccc3333', { userId: 7 })
    await readSceneVoice(video(), 'aaaa1111', { userId: 7 })
    const [mateo, clara] = [savedKey(0), savedKey(1)]

    getActiveVoice.mockClear()

    listVoiceClipDurations.mockResolvedValue(
      new Map([
        [clara, 2100],
        [mateo, 900],
      ])
    )

    const recorded = await loadRecordedVoice(VIDEO_ID)

    expect(recorded).toEqual({
      voice: CLARA,
      stored: new Map([
        [clara, 2100],
        [mateo, 900],
      ]),
    })
    expect(listVoiceClipDurations).toHaveBeenCalledTimes(1)
    expect(listVoiceClipDurations).toHaveBeenCalledWith(VIDEO_ID)
    expect(narrationDurations(video(), recorded)).toEqual(new Map([['aaaa1111', 2100]]))
    expect(narrationDurations(video({ brief: { language: 'es' } }), recorded)).toEqual(new Map())
    expect(getActiveVoice).toHaveBeenCalledTimes(1)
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
