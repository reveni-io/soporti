function toImageParts(image) {
  if (typeof image === 'string') return [{ type: 'input_image', image }]

  return [
    { type: 'input_text', text: image.label },
    { type: 'input_image', image: image.image },
  ]
}

export function buildAgentInput(promptText, images = []) {
  if (!Array.isArray(images) || images.length === 0) return promptText
  return [
    {
      role: 'user',
      content: [{ type: 'input_text', text: promptText }, ...images.flatMap(toImageParts)],
    },
  ]
}
