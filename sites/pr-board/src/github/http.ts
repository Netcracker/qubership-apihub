// The GitHub clients run in the browser and in Node tests, so they must not use Node APIs.

export class GitHubError extends Error {
  // The HTTP status, 200 for a GraphQL error, or 0 when GitHub was not reached.
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;
