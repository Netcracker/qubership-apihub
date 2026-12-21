import type { RequestJsonExtraOptions, RequestVoidExtraOptions } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { getResponseError } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { portalRequestJson, portalRequestVoid } from './requests'

export async function requestJsonWithError<T extends object>(
  input: RequestInfo | URL,
  init: RequestInit,
  options: Omit<RequestJsonExtraOptions, 'customErrorHandler' | 'ignoreNotFound'>,
  signal?: AbortSignal,
): Promise<T> {
  let failedResponse: Response | undefined
  const result = await portalRequestJson<T>(input, init, {
    ...options,
    customErrorHandler: response => {
      failedResponse = response
    },
  }, signal)
  await throwResponseError(failedResponse)
  return result
}

export async function requestVoidWithError(
  input: RequestInfo | URL,
  init: RequestInit,
  options: Omit<RequestVoidExtraOptions, 'customErrorHandler' | 'ignoreNotFound'>,
): Promise<void> {
  let failedResponse: Response | undefined
  await portalRequestVoid(input, init, {
    ...options,
    customErrorHandler: response => {
      failedResponse = response
    },
  })
  await throwResponseError(failedResponse)
}

async function throwResponseError(failedResponse?: Response): Promise<void> {
  if (failedResponse) {
    const [message, code, , params] = await getResponseError(failedResponse)
    throw new HttpError(message, code, failedResponse.status, params)
  }
}
