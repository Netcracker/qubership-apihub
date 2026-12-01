// Splits a GitHub error message into text and links, so a URL that GitHub puts in a message, such as the page to
// change a token's lifetime, can be clicked. Only github.com pages become links: the message comes from the API, and
// a link to another site would send the reader somewhere the board cannot vouch for.

export type MessagePart = { text: string; url?: string }

const URL_PATTERN = /https:\/\/[^\s<>"']+/g
// A sentence can end right after the URL, so its full stop or closing bracket is not part of it.
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/

function isGitHubPage(url: string): boolean {
  try {
    const { hostname } = new URL(url)
    return hostname === 'github.com' || hostname.endsWith('.github.com')
  } catch {
    return false
  }
}

export function splitMessageLinks(message: string): MessagePart[] {
  const parts: MessagePart[] = []
  let text = ''
  let last = 0
  for (const match of message.matchAll(URL_PATTERN)) {
    const url = match[0].replace(TRAILING_PUNCTUATION, '')
    const start = match.index
    text += message.slice(last, start)
    last = start + url.length
    if (!isGitHubPage(url)) {
      text += url
      continue
    }
    if (text) {
      parts.push({ text: text })
      text = ''
    }
    parts.push({ text: url, url: url })
  }
  text += message.slice(last)
  if (text) {
    parts.push({ text: text })
  }
  return parts
}
