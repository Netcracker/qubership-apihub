import fileDownload from 'js-file-download'
import type { ErrorMessage } from './packages-builder'
import { HttpError } from './responses'
import { handleAuthentication, isTokenRefreshed } from './security'
import type { Key } from './types'

export const API_V1 = '/api/v1'
export const API_V2 = '/api/v2'
export const API_V3 = '/api/v3'
export const API_V4 = '/api/v4'

export const API_BASE_PATH_PATTERN = '/api/:apiVersion'

export const STATUS_REFETCH_INTERVAL = 3 * 1000 // three seconds
export const DEFAULT_REFETCH_INTERVAL = 5 * (60 * 1000) // five minutes

export type CustomErrorHandler = (response: Response) => void
export type CustomRedirectHandler = (response: Response) => FetchRedirectDetails | null

export type RequestJsonExtraOptions = {
  basePath?: string
  customErrorHandler?: CustomErrorHandler
  customRedirectHandler?: CustomRedirectHandler
  ignoreNotFound?: boolean
  suppressGlobalError?: boolean
}

export async function requestJson<T extends object | null>(
  input: RequestInfo | URL,
  init?: RequestInit,
  options: RequestJsonExtraOptions = {},
  signal?: AbortSignal,
): Promise<T> {
  const { basePath = '', customErrorHandler, customRedirectHandler, ignoreNotFound = false, suppressGlobalError = false } = options

  const response = await fetch(`${basePath}${input}`, {
    ...init,
    signal: signal,
    credentials: 'include',
  })

  if (!response.ok) {
    const tokenRefreshResult = await handleAuthentication(response.status)
    if (isTokenRefreshed(tokenRefreshResult)) {
      return requestJson(input, init, options, signal)
    }

    await handleFetchError(response, { 401: true, 404: ignoreNotFound }, customErrorHandler, suppressGlobalError)
    return null as T
  }

  await handleFetchRedirect(response, customRedirectHandler, suppressGlobalError)

  return await response.json() as T
}

export type RequestUnknownExtraOptions = {
  basePath?: string
  customErrorHandler?: CustomErrorHandler
  customRedirectHandler?: CustomRedirectHandler
  ignoreNotFound?: boolean
  mediaTypes?: string[]
}

export async function requestUnknown<T extends Record<PropertyKey, unknown> | null>(
  input: RequestInfo | URL,
  init?: RequestInit,
  options: RequestUnknownExtraOptions = {},
  signal?: AbortSignal,
): Promise<T> {
  const {
    basePath = '',
    customErrorHandler,
    customRedirectHandler,
    ignoreNotFound = false,
    mediaTypes = [],
  } = options

  const response = await fetch(`${basePath}${input}`, {
    headers: {
      ...mediaTypes.length ? { 'Accept': mediaTypes.join(', ') } : {},
    },
    ...init,
    signal: signal,
    credentials: 'include',
  })

  if (!response.ok) {
    const tokenRefreshResult = await handleAuthentication(response.status)
    if (isTokenRefreshed(tokenRefreshResult)) {
      return requestJson(input, init, options, signal)
    }

    await handleFetchError(response, { 401: true, 404: ignoreNotFound }, customErrorHandler)
    return null as T
  }

  await handleFetchRedirect(response, customRedirectHandler)

  // Handle unknown response
  const contentType = response.headers.get('content-type')
  if (contentType?.includes('application/json')) {
    return await response.json()
  }
  if (contentType?.includes('application/octet-stream')) {
    const getFilename = (): string => response.headers
      .get('content-disposition')!
      .split('filename=')[1]
      .split(';')[0]
    const data = await response.blob()
    fileDownload(data, getFilename())
    return null as T
  }
  return null as T
}

export type RequestTextExtraOptions = {
  basePath?: string
  customErrorHandler?: CustomErrorHandler
  customRedirectHandler?: CustomRedirectHandler
}

export async function requestText(
  input: RequestInfo | URL,
  init?: RequestInit,
  options: RequestTextExtraOptions = {},
): Promise<string> {
  const { basePath = '', customErrorHandler, customRedirectHandler } = options

  const response = await fetch(`${basePath ?? ''}${input}`, {
    ...init,
    credentials: 'include',
  })

  if (!response.ok) {
    const tokenRefreshResult = await handleAuthentication(response.status)
    if (isTokenRefreshed(tokenRefreshResult)) {
      return requestText(input, init, options)
    }

    await handleFetchError(response, { 401: true }, customErrorHandler)
    return ''
  }

  await handleFetchRedirect(response, customRedirectHandler)
  return await response.text()
}

export type RequestBlobExtraOptions = {
  basePath?: string
  customErrorHandler?: CustomErrorHandler
  customRedirectHandler?: CustomRedirectHandler
}

export async function requestBlob(
  input: RequestInfo | URL,
  init?: RequestInit,
  options: RequestBlobExtraOptions = {},
): Promise<Response> {
  const { basePath = '', customErrorHandler, customRedirectHandler } = options

  const response = await fetch(`${basePath ?? ''}${input}`, {
    ...init,
    credentials: 'include',
  })

  if (!response.ok) {
    const tokenRefreshResult = await handleAuthentication(response.status)
    if (isTokenRefreshed(tokenRefreshResult)) {
      return requestBlob(input, init, options)
    }

    if (customErrorHandler) {
      customErrorHandler(response)
    } else {
      await handleError(response)
    }
  }

  await handleFetchRedirect(response, customRedirectHandler)
  return response
}

export type RequestVoidExtraOptions = {
  basePath?: string
  ignoreNotFound?: boolean
  customErrorHandler?: CustomErrorHandler
  customRedirectHandler?: CustomRedirectHandler
  suppressGlobalError?: boolean
}

export async function requestVoid(
  input: RequestInfo | URL,
  init?: RequestInit,
  options: RequestVoidExtraOptions = {},
): Promise<void> {
  const { basePath = '', ignoreNotFound = false, customErrorHandler, customRedirectHandler, suppressGlobalError = false } = options

  const response = await fetch(`${basePath}${input}`, {
    ...init,
    credentials: 'include',
  })

  if (!response.ok) {
    const tokenRefreshResult = await handleAuthentication(response.status)
    if (isTokenRefreshed(tokenRefreshResult)) {
      return requestVoid(input, init, options)
    }

    await handleFetchError(response, { 401: true, 404: ignoreNotFound }, customErrorHandler, suppressGlobalError)
  }

  await handleFetchRedirect(response, customRedirectHandler, suppressGlobalError)
  return
}

async function handleFetchError(
  response: Response,
  ignoredStatuses: Record<number, boolean>,
  customErrorHandler?: CustomErrorHandler,
  suppressGlobalError = false,
): Promise<void> {
  if (ignoredStatuses[response.status]) {
    return Promise.reject()
  }

  if (customErrorHandler) {
    customErrorHandler(response)
  } else {
    await handleCustomError(response, suppressGlobalError)
  }
}

async function handleFetchRedirect(
  response: Response,
  customRedirectHandler?: CustomRedirectHandler,
  suppressGlobalError = false,
): Promise<void> {
  if (response.redirected && customRedirectHandler) {
    const redirectDetails = customRedirectHandler(response)
    if (redirectDetails) {
      await handleCustomRedirect(redirectDetails)
    } else {
      await handleCustomError(response, suppressGlobalError)
    }
  }
}

async function handleCustomError(response: Response, suppressGlobalError = false): Promise<void> {
  const [message, code, status, params] = await getResponseError(response)
  if (suppressGlobalError) {
    throw new HttpError(message, code, response.status, params)
  }
  const detail = { title: `Error ${response.status}`, message: message, code: code, status: status }
  dispatchEvent(new CustomEvent<FetchErrorDetails>(FETCH_ERROR_EVENT, {
    detail: detail,
    bubbles: true,
    composed: true,
    cancelable: false,
  }))
  throw new HttpError(message, code, status, params)
}

async function handleCustomRedirect(details: FetchRedirectDetails): Promise<void> {
  dispatchEvent(new CustomEvent<FetchRedirectDetails>(FETCH_REDIRECT_EVENT, {
    detail: details,
    bubbles: true,
    composed: true,
    cancelable: false,
  }))
  window.stop()
}

export type ErrorCode = string
export type ErrorStatus = number | null

export type ResponseError = Readonly<{
  code: ErrorCode
  message: ErrorMessage
  params?: { [key: string]: string }
  status: ErrorStatus
}>

export async function getResponseError(
  response: Response,
): Promise<[ErrorMessage, ErrorCode, ErrorStatus, ResponseError['params']]> {
  const errorObject = await response.json().catch(() => null) as ResponseError | null
  const errorMessage = errorObject?.message ?? (response.statusText || 'Something went wrong')
  const errorCode = errorObject?.code ?? ''
  const errorStatus = errorObject?.status ?? null
  if (!errorObject?.params) {
    return [errorMessage, errorCode, errorStatus, undefined]
  }
  return [
    Object.entries(errorObject.params).reduce((message, [key, value]) => {
      return message.replace(`$${key}`, value)
    }, errorMessage),
    errorCode,
    errorStatus,
    errorObject.params,
  ]
}

export class NotFoundError extends Error { }

async function handleError(response: Response): Promise<void> {
  const [message] = await getResponseError(response)
  if (response.status === 404) {
    throw new NotFoundError(message)
  }
  throw new Error(message)
}

export const FETCH_ERROR_EVENT = 'fetch-error'
export const FETCH_REDIRECT_EVENT = 'fetch-redirect'

export type FetchErrorDetails = {
  title: string
  message: ErrorMessage
  code: ErrorCode
  status: ErrorStatus
  /** When true, always snackbar — never the full-page ErrorPage (used by AI Chat over the portal). */
  forceSnackbar?: boolean
}

export const FETCH_REDIRECT_TYPE_PACKAGE = 'package-redirect'
export type FetchRedirectType = typeof FETCH_REDIRECT_TYPE_PACKAGE

export type FetchRedirectDetails = {
  redirectType: FetchRedirectType
  id: Key
}

export const ERROR_CODE_OPERATION_NOT_FOUND = '2301'
export const ERROR_CODE_IDP_URL_NOT_FOUND = '2902'
