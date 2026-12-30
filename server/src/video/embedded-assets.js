const MIN_RUN_LENGTH = 40
const STRING_JOIN_RE = /['"`]\s*[+,]\s*['"`]/g
const DATA_URI_RE = /data:([\w.+-]{1,100}\/[\w.+-]{1,100})(?:;[\w.+=-]{0,100}){0,10};base64,[A-Za-z0-9+/=]*/gi
const ASSET_MIME_RE =
  /^(?:image\/|font\/|application\/(?:x-)?font-|application\/vnd\.ms-fontobject$|application\/octet-stream$)/i
const FILE_RUN_RE =
  /(?<![A-Za-z0-9+/])(?:iVBORw0KGgo|\/9j\/|R0lGOD[dl]h|UklGR[A-Za-z0-9+/]{6}XRUJQ|d09GRg|d09GMg|AAEAAA|T1RUTw|PHN2Zy|PD94bWw|Qk[0-3]|AAABAA|SUkqAA|TU0AKg|AAAA[A-Za-z0-9+/]{2}Z0eXBhdmlm)[A-Za-z0-9+/]*={0,2}/g

function findDataUris(text) {
  return [...text.matchAll(DATA_URI_RE)].filter(match => ASSET_MIME_RE.test(match[1])).map(match => match[0])
}

function findFileRuns(text) {
  return [...text.matchAll(FILE_RUN_RE)].map(match => match[0]).filter(run => run.length >= MIN_RUN_LENGTH)
}

export function findEmbeddedAssets(text) {
  const joined = text.replace(STRING_JOIN_RE, '')

  return [...findDataUris(joined), ...findFileRuns(joined)]
}
