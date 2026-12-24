// The GitHub clients run in the browser and in Node tests, so they must not use Node APIs.

export class GitHubError extends Error {
  // The HTTP status, 200 for a GraphQL error, or 0 when GitHub was not reached.
  status: number
  // GitHub refused the token itself, so a new or changed token is the fix: it was rejected, or a policy of the
  // organization or enterprise that owns the repositories blocks it (SAML, token lifetime).
  tokenRefused: boolean

  constructor(message: string, status: number, tokenRefused = false) {
    super(message)
    this.name = 'GitHubError'
    this.status = status
    this.tokenRefused = tokenRefused
  }
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>
