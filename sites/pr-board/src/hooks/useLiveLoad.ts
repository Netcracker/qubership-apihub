import { useEffect, useRef, useState } from 'react'
import { applyProgress, LOAD_SUMMARY_MS, startProgress } from '../board/progress.ts'
import type { LoadState } from '../board/progress.ts'
import { fetchOpenPullRequests, LoadAborted } from '../github/graphql.ts'
import type { FetchOptions } from '../github/graphql.ts'
import { GitHubError } from '../github/http.ts'
import { repositoryName } from '../repository.ts'
import type { Report } from '../types.ts'

// Why the last load failed. tokenRefused says a new or changed token is the fix.
export interface LoadError {
  message: string
  tokenRefused: boolean
}

interface LiveLoad {
  start: (options: Omit<FetchOptions, 'onProgress' | 'signal'>, onLoaded: (report: Report) => void) => void
  refreshing: boolean
  load: LoadState | null
  error: LoadError | null
  lastAttempt: number
}

// A live load from GitHub: whether one runs, what it is doing, and why the last one failed. A newer load,
// such as one after a token is saved mid-load, takes over: the older one stops reading, and its results, error, and
// status are dropped. lastAttempt is when the last load ended, so the next automatic one waits a whole interval.
export function useLiveLoad(): LiveLoad {
  const [refreshing, setRefreshing] = useState(false)
  const [load, setLoad] = useState<LoadState | null>(null)
  const [error, setError] = useState<LoadError | null>(null)
  const [lastAttempt, setLastAttempt] = useState(0)
  const loadId = useRef(0)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => {
    if (controller.current) {
      controller.current.abort()
    }
  }, [])

  const start = (options: Omit<FetchOptions, 'onProgress' | 'signal'>, onLoaded: (report: Report) => void): void => {
    if (controller.current) {
      controller.current.abort()
    }
    const abort = new AbortController()
    controller.current = abort
    setRefreshing(true)
    setError(null)
    const startedAt = Date.now()
    const id = ++loadId.current
    const isCurrentLoad = (): boolean => loadId.current === id
    setLoad({ id: id, startedAt: startedAt, repos: startProgress(options.repositories.map(repositoryName)) })
    const updateLoad = (change: (prev: LoadState) => LoadState | null): void =>
      setLoad((prev) => (prev && prev.id === id ? change(prev) : prev))
    fetchOpenPullRequests({
      ...options,
      signal: abort.signal,
      onProgress: (event) => updateLoad((prev) => ({ ...prev, repos: applyProgress(prev.repos, event) })),
    })
      .then((report) => {
        if (!isCurrentLoad()) {
          return
        }
        onLoaded(report)
        updateLoad((prev) => ({
          ...prev,
          finished: { at: Date.now(), prs: report.prs.length, repos: report.repos.length },
        }))
      })
      .catch((failure: Error) => {
        if (!isCurrentLoad() || failure instanceof LoadAborted) {
          return
        }
        setError({
          message: failure.message,
          tokenRefused: failure instanceof GitHubError && failure.tokenRefused,
        })
        updateLoad(() => null)
      })
      .finally(() => {
        if (!isCurrentLoad()) {
          return
        }
        setRefreshing(false)
        setLastAttempt(Date.now())
      })
  }

  // The summary of a finished load stays a few seconds, then goes.
  useEffect(() => {
    if (!load || !load.finished) {
      return undefined
    }
    const timer = window.setTimeout(() => setLoad((prev) => (prev === load ? null : prev)), LOAD_SUMMARY_MS)
    return () => window.clearTimeout(timer)
  }, [load])

  return { start, refreshing, load, error, lastAttempt }
}
