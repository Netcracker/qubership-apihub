export async function pauseThread(timeoutMs: number, message: string = 'Thread is paused'): Promise<void> {
  console.log(message)
  await new Promise(resolve => setTimeout(resolve, timeoutMs))
}
