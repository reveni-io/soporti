import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../config.js', () => ({ default: { video: { ffmpegPath: '/usr/bin/ffmpeg' } } }))
vi.mock('./ffmpeg.js', () => ({ runFfmpeg: vi.fn() }))

const { runFfmpeg } = await import('./ffmpeg.js')
const { encodeThumbnail, thumbnailArgs } = await import('./thumbnail.js')

const PNG = Buffer.from('png-frame')

describe('encodeThumbnail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('pipes the frame through ffmpeg and returns the JPEG it writes', async () => {
    runFfmpeg.mockResolvedValue({ stdout: Buffer.from('jpeg'), stderr: '' })

    const jpeg = await encodeThumbnail(PNG)

    expect(jpeg.toString()).toBe('jpeg')
    expect(runFfmpeg).toHaveBeenCalledTimes(1)
    expect(runFfmpeg).toHaveBeenCalledWith({ ffmpegPath: '/usr/bin/ffmpeg', args: thumbnailArgs(), input: PNG })
  })

  it('reads a PNG from stdin, scales it to 640 px and encodes one JPEG frame', () => {
    const args = thumbnailArgs()

    expect(args.slice(args.indexOf('-f'), args.indexOf('-f') + 4)).toEqual(['-f', 'png_pipe', '-i', 'pipe:0'])
    expect(args).toContain('scale=640:-2:out_range=pc,format=yuvj420p')
    expect(args.slice(args.indexOf('-frames:v'), args.indexOf('-frames:v') + 2)).toEqual(['-frames:v', '1'])
    expect(args.slice(args.indexOf('-c:v'), args.indexOf('-c:v') + 2)).toEqual(['-c:v', 'mjpeg'])
  })

  it('fails when ffmpeg writes nothing', async () => {
    runFfmpeg.mockResolvedValue({ stdout: Buffer.alloc(0), stderr: '' })

    await expect(encodeThumbnail(PNG)).rejects.toThrow('ffmpeg wrote no thumbnail.')
  })
})
