export async function pauseThread(timeoutMs: number = 0, message: string = 'Thread is paused'): Promise<void> {
  await new Promise(resolve => {
    console.log(message)
    if (timeoutMs > 0) {
      setTimeout(() => {
        resolve(undefined)
      }, timeoutMs)
    }
  })
}
