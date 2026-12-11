export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'link'; label: string; url: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strike'; text: string }

const SAFE_URL = /^https?:\/\//i

const TOKEN_RE =
  /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*/g

const trimTrailingPunct = (
  rawUrl: string,
): { url: string; trailing: string } => {
  let url = rawUrl
  let trailing = ''
  while (url.length > 0 && /[.,;:!?]$/.test(url)) {
    trailing = url.slice(-1) + trailing
    url = url.slice(0, -1)
  }
  return { url, trailing }
}

export const parseInlineMarkdown = (input: string): InlineToken[] => {
  const tokens: InlineToken[] = []
  let lastIndex = 0
  TOKEN_RE.lastIndex = 0

  let match: RegExpExecArray | null
  while ((match = TOKEN_RE.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: input.slice(lastIndex, match.index) })
    }

    if (
      match[1] !== undefined &&
      match[2] !== undefined &&
      SAFE_URL.test(match[2])
    ) {
      tokens.push({ type: 'link', label: match[1], url: match[2] })
    } else if (match[3] !== undefined && SAFE_URL.test(match[3])) {
      const { url, trailing } = trimTrailingPunct(match[3])
      tokens.push({ type: 'link', label: url, url })
      if (trailing) tokens.push({ type: 'text', text: trailing })
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'code', text: match[4] })
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'bold', text: match[5] })
    } else if (match[6] !== undefined) {
      tokens.push({ type: 'strike', text: match[6] })
    } else if (match[7] !== undefined) {
      tokens.push({ type: 'italic', text: match[7] })
    } else {
      tokens.push({ type: 'text', text: match[0] })
    }

    lastIndex = TOKEN_RE.lastIndex
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', text: input.slice(lastIndex) })
  }

  return tokens
}
