export function base64UrlToBytes(value) {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')

  return Uint8Array.from(atob(padded), char => char.charCodeAt(0))
}

export function bytesToBase64Url(value) {
  const binary = String.fromCharCode(...new Uint8Array(value))

  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
