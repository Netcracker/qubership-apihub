import { splitSseFrames } from './sse'

describe('splitSseFrames', () => {
  it('parses an event frame and keeps an incomplete frame in the rest', () => {
    const input = 'event: new-version\r\ndata: {"version":"1.0","revision":1,"status":"draft"}\r\n\r\nevent: new-revision\ndata: {"version"'

    const { frames, rest } = splitSseFrames(input)

    expect(frames).toEqual([
      {
        event: 'new-version',
        data: '{"version":"1.0","revision":1,"status":"draft"}',
      },
    ])
    expect(rest).toBe('event: new-revision\ndata: {"version"')
  })

  it('joins multi-line data and ignores heartbeat comments', () => {
    const input = ': ping\n\nevent: new-revision\ndata: {"version":"1.0",\ndata: "revision":4}\n\n'

    const { frames } = splitSseFrames(input)

    expect(frames).toEqual([
      {
        event: 'new-revision',
        data: '{"version":"1.0",\n"revision":4}',
      },
    ])
  })

  it('ignores malformed frame fields and drops frames without data', () => {
    const input = 'unknown: ignored\n\n: heartbeat\n\n'

    const { frames, rest } = splitSseFrames(input)

    expect(frames).toEqual([])
    expect(rest).toBe('')
  })
})
