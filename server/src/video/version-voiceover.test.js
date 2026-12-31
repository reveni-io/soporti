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
const { clipKey, recordClipOnce } = await import('./voiceover.js')
const { VideoProjectError } = await import('./project-error.js')
const { SpeechProviderError } = await import('../voice/speech-error.js')
const { changeVoiceoverLine, loadVersionVoiceover, prepareVersionVoiceover, saveVoicePlacements } =
  await import('./version-voiceover.js')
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

  it('makes the video without a voice, saying so and dropping a script an earlier attempt stored, when no voice is set up', async () => {
    isSpeechReady.mockResolvedValue(false)

    const item = job()

    expect(await prepare(item)).toEqual({
      script: null,
      storyboard: item.video.storyboard,
      notes: ['It has no voiceover: no voice is set up in /admin → Voice.'],
    })
    expect(recordSpeech).not.toHaveBeenCalled()
    expect(saveVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(saveVersionVoiceover).toHaveBeenCalledWith(41, null)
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
    expect(findVoiceClipDurations).toHaveBeenCalledTimes(2)
    expect(findVoiceClipDurations).toHaveBeenNthCalledWith(1, VIDEO_ID, [HOOK_KEY, END_KEY])
    expect(findVoiceClipDurations).toHaveBeenNthCalledWith(2, VIDEO_ID, [END_KEY])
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

  it('keeps the length of the audio stored first when another recording of the same line won', async () => {
    findVoiceClipDurations.mockResolvedValueOnce(new Map()).mockResolvedValue(new Map([[HOOK_KEY, 1800]]))

    const prepared = await prepare()

    expect(recordSpeech).toHaveBeenCalledTimes(2)
    expect(recordSpeech.mock.calls).toEqual([
      [HOOK_TEXT, expect.objectContaining({ voice: CLARA, language: 'es' })],
      [END_TEXT, expect.objectContaining({ voice: CLARA, language: 'es' })],
    ])
    expect(prepared.script.map(line => line.durationMs)).toEqual([1800, 2 * MS_PER_SECOND])
  })

  it('joins a recording of the same line already in flight instead of calling the provider again', async () => {
    let finish
    const listening = recordClipOnce(VIDEO_ID, HOOK_KEY, () => new Promise(resolve => (finish = resolve)))
    const preparing = prepare()

    await vi.waitFor(() => expect(findVoiceClipDurations).toHaveBeenCalledTimes(1))
    await new Promise(resolve => setTimeout(resolve, 0))
    finish(pcmOf(3))

    const [, prepared] = await Promise.all([listening, preparing])

    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith(END_TEXT, expect.objectContaining({ voice: CLARA }))
    expect(saveVoiceClip).toHaveBeenCalledTimes(1)
    expect(saveVoiceClip).toHaveBeenCalledWith(expect.objectContaining({ key: END_KEY }))
    expect(prepared.script.map(line => line.durationMs)).toEqual([3 * MS_PER_SECOND, 2 * MS_PER_SECOND])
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

  it('leaves out the lines of scenes the storyboard no longer has', async () => {
    findVersionVoiceover.mockResolvedValue([
      { sceneId: 'gone0000', text: 'A scene that is gone.', key: 'gone', durationMs: 900 },
      { sceneId: 'cccc3333', text: END_TEXT, key: 'old', durationMs: 900 },
    ])

    const prepared = await prepare(job({ basedOn: 3 }))

    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith(END_TEXT, expect.objectContaining({ voice: CLARA }))
    expect(prepared.script.map(line => line.sceneId)).toEqual(['cccc3333'])
  })

  it('keeps the lines changed by chat when the version resumes', async () => {
    const changedText = 'A line changed by chat.'
    const changedKey = clipKey(changedText, 'es', CLARA)

    getVersionVoiceover.mockResolvedValueOnce([
      { sceneId: 'aaaa1111', text: changedText, key: changedKey, durationMs: 1500, from: 0.3, to: 1.8 },
      { sceneId: 'cccc3333', text: END_TEXT, key: END_KEY, durationMs: 2000 },
    ])
    findVoiceClipDurations.mockResolvedValue(
      new Map([
        [changedKey, 1500],
        [END_KEY, 2000],
      ])
    )

    const prepared = await prepare(job({ resume: true, basedOn: 3 }))

    expect(getVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(getVersionVoiceover).toHaveBeenCalledWith(41)
    expect(findVersionVoiceover).not.toHaveBeenCalled()
    expect(recordSpeech).not.toHaveBeenCalled()
    expect(prepared.script.map(line => [line.text, line.key])).toEqual([
      [changedText, changedKey],
      [END_TEXT, END_KEY],
    ])
    expect(saveVersionVoiceover).toHaveBeenLastCalledWith(41, prepared.script)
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
    expect(recordSpeech.mock.calls).toEqual([
      [HOOK_TEXT, expect.objectContaining({ voice: CLARA, language: 'es' })],
      [HOOK_TEXT, expect.objectContaining({ voice: CLARA, language: 'es' })],
    ])
    expect(saveVoiceClip).not.toHaveBeenCalled()
    expect(saveVersionVoiceover).not.toHaveBeenCalled()
  })

  it('names a generic reason when the provider gives none', async () => {
    recordSpeech.mockRejectedValue(new SpeechProviderError('boom'))

    await expect(prepare()).rejects.toThrow(
      'The voiceover of the scene "Hook" could not be recorded: the voice provider failed'
    )
  })

  it('fails with the storage error itself, not as a provider failure, when the audio cannot be saved', async () => {
    const failure = new Error('connection reset')

    saveVoiceClip.mockRejectedValueOnce(failure)

    await expect(prepare()).rejects.toBe(failure)
    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith(HOOK_TEXT, expect.objectContaining({ voice: CLARA, language: 'es' }))
    expect(saveVersionVoiceover).not.toHaveBeenCalled()
  })

  it('stops at once when cancelled while it waits for a recording of the same line already in flight', async () => {
    const controller = new AbortController()
    let finish
    const listening = recordClipOnce(VIDEO_ID, HOOK_KEY, () => new Promise(resolve => (finish = resolve)))
    const preparing = prepareVersionVoiceover(job(), { signal: controller.signal })

    await vi.waitFor(() => expect(findVoiceClipDurations).toHaveBeenCalledTimes(1))
    await new Promise(resolve => setTimeout(resolve, 0))
    controller.abort()

    await expect(preparing).rejects.toBe(controller.signal.reason)
    expect(recordSpeech).not.toHaveBeenCalled()
    expect(saveVersionVoiceover).not.toHaveBeenCalled()

    finish(pcmOf(1))
    await listening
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
    expect(recordSpeech).toHaveBeenCalledWith(HOOK_TEXT, {
      voice: CLARA,
      language: 'es',
      userId: 7,
      signal: controller.signal,
    })
  })

  it('records a line itself, with its retry, when the Listen recording it joined fails', async () => {
    let fail
    const listening = recordClipOnce(VIDEO_ID, HOOK_KEY, () => new Promise((_resolve, reject) => (fail = reject)))
    const preparing = prepare()

    await vi.waitFor(() => expect(findVoiceClipDurations).toHaveBeenCalledTimes(1))
    await new Promise(resolve => setTimeout(resolve, 0))
    fail(new SpeechProviderError('boom'))

    await expect(listening).rejects.toThrow('boom')
    expect((await preparing).script.map(line => line.sceneId)).toEqual(['aaaa1111', 'cccc3333'])
    expect(recordSpeech).toHaveBeenCalledTimes(2)
    expect(recordSpeech.mock.calls.map(([text]) => text)).toEqual([HOOK_TEXT, END_TEXT])
  })

  it('gives a scene the time its voice took and proposes asking for a shorter voiceover in the version message', async () => {
    recordSpeech.mockResolvedValueOnce(pcmOf(4.25)).mockResolvedValueOnce(pcmOf(2))

    const prepared = await prepare()

    expect(prepared.storyboard.durationSeconds).toBe(12.6)
    expect(prepared.storyboard.scenes.map(({ start, end }) => [start, end])).toEqual([
      [0, 4.6],
      [4.6, 8.6],
      [8.6, 12.6],
    ])
    expect(prepared.notes).toEqual([
      'The voice took longer than planned, so "Hook" got more time: the video lasts 12.6 s instead of 12 s. Ask in the conversation for a shorter voiceover to bring it back to 12 s.',
    ])
  })

  it('fails the version when the voice would make the video longer than allowed', async () => {
    const long = job()

    long.video.storyboard.durationSeconds = MAX_VIDEO_DURATION_SECONDS
    long.video.storyboard.scenes[2].end = MAX_VIDEO_DURATION_SECONDS
    recordSpeech.mockResolvedValueOnce(pcmOf(5)).mockResolvedValueOnce(pcmOf(2))

    await expect(prepare(long)).rejects.toEqual(
      new VideoProjectError(
        'The voiceover needs 1:31 but a video lasts at most 1:30: the voice of Hook took longer than planned.'
      )
    )
  })
})

describe('saveVoicePlacements', () => {
  const script = [
    { sceneId: 'aaaa1111', text: HOOK_TEXT, key: HOOK_KEY, durationMs: 1000 },
    { sceneId: 'cccc3333', text: END_TEXT, key: END_KEY, durationMs: 2000 },
  ]

  it('stores the second each line of the script starts and ends in the video', async () => {
    const voices = [
      { sceneId: 'cccc3333', from: 8.4, to: 10.4 },
      { sceneId: 'aaaa1111', from: 0.3, to: 1.3 },
    ]

    getVersionVoiceover.mockResolvedValue(script)

    await saveVoicePlacements(41, { voices })

    expect(getVersionVoiceover).toHaveBeenCalledWith(41)
    expect(saveVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(saveVersionVoiceover).toHaveBeenCalledWith(41, [
      { ...script[0], from: 0.3, to: 1.3 },
      { ...script[1], from: 8.4, to: 10.4 },
    ])
  })

  it('keeps a line the video never placed as it was', async () => {
    getVersionVoiceover.mockResolvedValue(script)

    await saveVoicePlacements(41, { voices: [{ sceneId: 'aaaa1111', from: 0.3, to: 1.3 }] })

    expect(saveVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(saveVersionVoiceover).toHaveBeenCalledWith(41, [{ ...script[0], from: 0.3, to: 1.3 }, script[1]])
  })

  it('stores nothing for a version without a voiceover', async () => {
    getVersionVoiceover.mockResolvedValue(null)

    await saveVoicePlacements(41, { voices: [] })

    expect(saveVersionVoiceover).not.toHaveBeenCalled()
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

describe('changeVoiceoverLine', () => {
  const NEW_TEXT = 'Most orders come back.'
  const NEW_KEY = clipKey(NEW_TEXT, 'es', CLARA)
  const script = [
    { sceneId: 'aaaa1111', text: HOOK_TEXT, key: HOOK_KEY, durationMs: 1000, from: 0.3, to: 1.3 },
    { sceneId: 'cccc3333', text: END_TEXT, key: END_KEY, durationMs: 2000, from: 8.4, to: 10.4 },
  ]
  const signal = new AbortController().signal

  beforeEach(() => {
    getActiveVoice.mockResolvedValue(CLARA)
    getVersionVoiceover.mockResolvedValue(script)
    findVoiceClipDurations.mockResolvedValue(new Map())
    recordSpeech.mockResolvedValue(pcmOf(2.5))
  })

  it('records the new line of one scene alone and keeps the other lines', async () => {
    const changed = await changeVoiceoverLine(job(), { sceneId: 'aaaa1111', text: NEW_TEXT, signal })

    expect(changed).toEqual({ sceneId: 'aaaa1111', seconds: 2.5, sceneSeconds: 4 })
    expect(recordSpeech).toHaveBeenCalledTimes(1)
    expect(recordSpeech).toHaveBeenCalledWith(NEW_TEXT, { voice: CLARA, language: 'es', userId: 7, signal })
    expect(saveVoiceClip).toHaveBeenCalledTimes(1)
    expect(saveVoiceClip.mock.calls[0][0]).toMatchObject({ videoId: VIDEO_ID, key: NEW_KEY, text: NEW_TEXT })
    expect(saveVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(saveVersionVoiceover).toHaveBeenCalledWith(41, [
      { sceneId: 'aaaa1111', text: NEW_TEXT, key: NEW_KEY, durationMs: 2500 },
      script[1],
    ])
  })

  it('keeps every line when two scenes change at once', async () => {
    let stored = script

    async function store(_versionId, next) {
      stored = next
    }

    getVersionVoiceover.mockImplementation(async () => stored)
    saveVersionVoiceover.mockImplementationOnce(store).mockImplementationOnce(store)

    await Promise.all([
      changeVoiceoverLine(job(), { sceneId: 'aaaa1111', text: NEW_TEXT, signal }),
      changeVoiceoverLine(job(), { sceneId: 'cccc3333', text: 'Done in a minute.', signal }),
    ])

    expect(saveVersionVoiceover).toHaveBeenCalledTimes(2)
    expect(stored.map(line => line.text)).toEqual([NEW_TEXT, 'Done in a minute.'])
  })

  it('tells the composer to report a new line that outgrew its scene', async () => {
    recordSpeech.mockResolvedValue(pcmOf(4.5))

    const changed = await changeVoiceoverLine(job(), { sceneId: 'aaaa1111', text: NEW_TEXT, signal })

    expect(changed).toEqual({
      sceneId: 'aaaa1111',
      seconds: 4.5,
      sceneSeconds: 4,
      note: 'The new line lasts longer than its scene: give the scene that time, and say in your final message that the video got longer than asked and that a shorter line would bring it back.',
    })
  })

  it('adds a line to a scene that had none, in the order of the scenes', async () => {
    await changeVoiceoverLine(job(), { sceneId: 'bbbb2222', text: NEW_TEXT, signal })

    expect(saveVersionVoiceover).toHaveBeenCalledWith(41, [
      script[0],
      { sceneId: 'bbbb2222', text: NEW_TEXT, key: NEW_KEY, durationMs: 2500 },
      script[1],
    ])
  })

  it('reuses a clip already recorded with the same text and voice', async () => {
    findVoiceClipDurations.mockResolvedValue(new Map([[NEW_KEY, 1800]]))

    const changed = await changeVoiceoverLine(job(), { sceneId: 'aaaa1111', text: NEW_TEXT, signal })

    expect(changed.seconds).toBe(1.8)
    expect(findVoiceClipDurations).toHaveBeenCalledWith(VIDEO_ID, [NEW_KEY])
    expect(recordSpeech).not.toHaveBeenCalled()
  })

  it('leaves a scene without a voice when the new text is empty', async () => {
    const changed = await changeVoiceoverLine(job(), { sceneId: 'cccc3333', text: '', signal })

    expect(changed).toEqual({ sceneId: 'cccc3333', seconds: 0, sceneSeconds: 4 })
    expect(saveVersionVoiceover).toHaveBeenCalledWith(41, [script[0]])
    expect(recordSpeech).not.toHaveBeenCalled()
  })

  it('refuses a scene the video does not have', async () => {
    const changing = changeVoiceoverLine(job(), { sceneId: 'ffff9999', text: NEW_TEXT, signal })

    await expect(changing).rejects.toThrow(new VideoProjectError('This video has no scene ffff9999.'))
    expect(saveVersionVoiceover).not.toHaveBeenCalled()
  })

  it('refuses to mix voices when the voice in /admin changed since the version started', async () => {
    getActiveVoice.mockResolvedValue({ provider: 'openai', id: 'marin' })

    const changing = changeVoiceoverLine(job(), { sceneId: 'aaaa1111', text: NEW_TEXT, signal })

    await expect(changing).rejects.toThrow(VideoProjectError)
    await expect(changing).rejects.toThrow('The voice set up in /admin changed since this version started')
    expect(recordSpeech).not.toHaveBeenCalled()
    expect(saveVersionVoiceover).not.toHaveBeenCalled()
  })

  it('names the scene when the provider fails twice', async () => {
    recordSpeech.mockRejectedValue(new SpeechProviderError('quota', { userMessage: 'The voice ran out of credit.' }))

    const changing = changeVoiceoverLine(job(), { sceneId: 'aaaa1111', text: NEW_TEXT, signal })

    await expect(changing).rejects.toThrow(
      'The voiceover of the scene "Hook" could not be recorded: The voice ran out of credit.'
    )
    expect(recordSpeech).toHaveBeenCalledTimes(2)
    expect(saveVersionVoiceover).not.toHaveBeenCalled()
  })
})
