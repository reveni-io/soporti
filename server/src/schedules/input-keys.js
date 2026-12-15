const KEY_SEPARATOR = ':'

export function buildItemKey(source, ref, messageId) {
  return [source, ref, messageId].join(KEY_SEPARATOR)
}

export function messageIdOf(itemKey) {
  return itemKey.split(KEY_SEPARATOR).at(-1)
}
