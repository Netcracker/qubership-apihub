import { useContext, useEffect, useState } from 'react'
import { ApiContext } from '../context.ts'
import { fetchAllComments } from '../github/rest.ts'
import type { AllComments } from '../github/rest.ts'
import { pullRequestKey } from '../model/report.ts'
import { isRepositoryName, parseRepository } from '../repository.ts'
import type { Comment, DerivedPullRequest } from '../types.ts'

type AllCommentsState =
  | { status: 'loading' }
  | { status: 'ready'; comments: Comment[]; complete: boolean }
  | { status: 'error'; error: string }

// One request per PR version: a newer updatedAt means new activity, so the list is loaded again.
const allCommentsCache = new Map<string, Promise<AllComments>>()

export function useAllComments(pr: DerivedPullRequest, open: boolean): AllCommentsState {
  const api = useContext(ApiContext)
  const { repo, number, updatedAt } = pr
  const [state, setState] = useState<AllCommentsState>({ status: 'loading' })
  useEffect(() => {
    if (!open) {
      return undefined
    }
    let cancelled = false
    const key = `${pullRequestKey({ repo, number })}@${updatedAt}`
    let request = allCommentsCache.get(key)
    if (!request && !isRepositoryName(repo)) {
      request = Promise.reject(new Error(`The data does not say which repository PR #${number} belongs to.`))
    } else if (!request) {
      request = fetchAllComments({
        number: number,
        repository: parseRepository(repo),
        token: api.token,
        restUrl: api.restUrl,
      })
      allCommentsCache.set(key, request)
      request.catch(() => allCommentsCache.delete(key))
    }
    // A list on screen stays while a newer version of the PR loads, so the viewer keeps their place in it.
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }))
    request.then(
      (result) => {
        if (!cancelled) {
          setState({ status: 'ready', ...result })
        }
      },
      (error: Error) => {
        if (!cancelled) {
          setState({ status: 'error', error: error.message })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [open, repo, number, updatedAt, api.token, api.restUrl])
  return state
}
