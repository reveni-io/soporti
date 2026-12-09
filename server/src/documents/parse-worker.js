import { fileURLToPath } from 'node:url'
import { parseCsv, parseDocx, parsePdf, parseXlsx } from './parsers.js'

const PARSERS = { pdf: parsePdf, docx: parseDocx, xlsx: parseXlsx, csv: parseCsv }

async function parseRequest({ parser, buffer, maxChars }) {
  const text = await PARSERS[parser](buffer, maxChars)

  return text.slice(0, maxChars)
}

export function startWorker(channel) {
  channel.on('disconnect', () => channel.exit(0))
  channel.once('message', async request => {
    try {
      channel.send({ text: await parseRequest(request) })
    } catch {
      channel.send({ failed: true })
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) startWorker(process)
