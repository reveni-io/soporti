import config from '../config.js'
import { runFfmpeg } from './ffmpeg.js'

const THUMBNAIL_WIDTH = 640
const JPEG_QUALITY = 3

export function thumbnailArgs() {
  return [
    '-loglevel',
    'error',
    '-f',
    'png_pipe',
    '-i',
    'pipe:0',
    '-frames:v',
    '1',
    '-vf',
    `scale=${THUMBNAIL_WIDTH}:-2:out_range=pc,format=yuvj420p`,
    '-f',
    'image2pipe',
    '-c:v',
    'mjpeg',
    '-q:v',
    String(JPEG_QUALITY),
    '-',
  ]
}

export async function encodeThumbnail(png) {
  const { stdout } = await runFfmpeg({ ffmpegPath: config.video.ffmpegPath, args: thumbnailArgs(), input: png })

  if (stdout.length === 0) throw new Error('ffmpeg wrote no thumbnail.')

  return stdout
}
