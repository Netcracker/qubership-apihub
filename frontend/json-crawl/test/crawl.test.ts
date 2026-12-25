import { crawl, CrawlContext, CrawlRules, JsonPath, syncCrawl } from '../src'

describe('crawl test', () => {
  const jestConsole = console
  beforeEach(() => {
    global.console = require('console')
  })
  afterEach(() => {
    global.console = jestConsole
  })

  it('should crawl all nodes', () => {
    const source = {
      name: 'John',
      age: 30,
      address: {
        street: '123 Main St',
        city: 'New York',
      },
    }

    let counter = 0
    syncCrawl(source, (value) => {
      counter++
    })

    expect(counter).toEqual(6)
  })

  it('should crawl all items in array', () => {
    const sym = Symbol('s')
    const source: unknown[] = []
    source[0] = 0
    source[2] = undefined
    source[4] = 4
    source[-4] = -4
    source[sym as any] = 100500

    const keys: any[] = []
    const values: any[] = []
    syncCrawl(source, (ctx) => {
      keys.push(ctx.key)
      values.push(ctx.value)
    })

    expect(keys).toEqual([undefined, 0, 2, 4, -4, sym])
    expect(values).toEqual([source, 0, undefined, 4, -4, 100500])
  })

  it('test skip root level mode', () => {
    function createHook1() {
      return (ctx: CrawlContext<any, any>) => {
        const { value } = ctx
        return { value }
      }
    }

    function createHook2() {
      return (ctx: CrawlContext<any, any>) => {
        const { key, value } = ctx
        visitedKeys.add(key)
        return { value }
      }
    }

    const source = { a: 1, b: 'test' }
    const visitedKeys: Set<unknown> = new Set()

    const hooks = [createHook1(), createHook2()]

    syncCrawl(source, hooks)
    expect(Array.from(visitedKeys)).toEqual([undefined, 'a', 'b'])

    visitedKeys.clear()

    syncCrawl(source, hooks, undefined, true)
    expect(Array.from(visitedKeys)).toEqual(['a', 'b'])
  })

  it('keeps stored child paths intact without mutating parent, sibling, or resolver paths', async () => {
    const source = {
      a: { x: 1, y: 2 },
      b: { z: 3 },
    }
    const expectedHookPaths: JsonPath[] = [
      [],
      ['a'],
      ['a', 'x'],
      ['a', 'y'],
      ['b'],
      ['b', 'z'],
    ]
    const expectedRulePaths: JsonPath[] = [
      ['a'],
      ['a', 'x'],
      ['a', 'y'],
      ['b'],
      ['b', 'z'],
    ]

    const syncStoredPaths: JsonPath[] = []
    const syncRulePaths: JsonPath[] = []
    const mutatingRules = (rulePaths: JsonPath[]): CrawlRules<{ tag?: string }> => ({
      '/**': ({ path }) => {
        rulePaths.push([...path])
        path.push('mutated')
        return { tag: 'visited' }
      },
      '/a': ({ path }) => {
        path.pop()
        return {}
      },
    })

    syncCrawl(source, (ctx) => {
      syncStoredPaths.push(ctx.path)
    }, { rules: mutatingRules(syncRulePaths) })

    expect(syncStoredPaths).toEqual(expectedHookPaths)
    expect(syncRulePaths).toEqual(expectedRulePaths)
    expect(syncStoredPaths[1]).not.toBe(syncStoredPaths[2])
    expect(syncStoredPaths[2]).not.toBe(syncStoredPaths[3])

    const asyncStoredPaths: JsonPath[] = []
    const asyncRulePaths: JsonPath[] = []
    await crawl(source, async (ctx) => {
      asyncStoredPaths.push(ctx.path)
    }, { rules: mutatingRules(asyncRulePaths) })

    expect(asyncStoredPaths).toEqual(expectedHookPaths)
    expect(asyncRulePaths).toEqual(expectedRulePaths)
  })

  it('reuses context on unchanged hook responses and updates on value, state, and rules changes', () => {
    const seenContexts: CrawlContext<{ step: number }, { mark?: string }>[] = []
    const clearedRules: CrawlRules<{ mark?: string }> = { mark: 'initial' }
    const replacedRules: CrawlRules<{ mark?: string }> = { mark: 'replaced' }

    syncCrawl(
      { keep: 1, clearVal: 2, clearRules: 3 },
      [
        (ctx) => {
          seenContexts.push(ctx)
          if (ctx.key === 'keep') {
            return { value: ctx.value, state: ctx.state, rules: ctx.rules }
          }
          if (ctx.key === 'clearVal') {
            return { value: undefined, state: { step: 2 }, rules: replacedRules }
          }
          if (ctx.key === 'clearRules') {
            return { rules: undefined }
          }
          return undefined
        },
        (ctx) => {
          seenContexts.push(ctx)
        },
      ],
      {
        state: { step: 1 },
        rules: {
          '/keep': clearedRules,
          '/clearVal': clearedRules,
          '/clearRules': clearedRules,
        },
      },
    )

    // Root (indices 0, 1): hook 1 returned undefined -> same context
    expect(seenContexts[1]).toBe(seenContexts[0])
    // keep (indices 2, 3): hook 1 returned identical references -> same context
    expect(seenContexts[3]).toBe(seenContexts[2])
    // clearVal (indices 4, 5): value, state, and rules updated
    expect(seenContexts[5]).not.toBe(seenContexts[4])
    expect(seenContexts[5].value).toBeUndefined()
    expect(seenContexts[5].state).toEqual({ step: 2 })
    expect(seenContexts[5].rules).toBe(replacedRules)
    // clearRules (indices 6, 7): rules cleared to undefined
    expect(seenContexts[7]).not.toBe(seenContexts[6])
    expect(seenContexts[7].rules).toBeUndefined()
  })

  it('preserves done, terminate, afterHooksHook, and exitHook semantics in syncCrawl and crawl', async () => {
    const runSequence = () => {
      const events: string[] = []
      syncCrawl(
        { skip: { hidden: 1 }, visit: { child: 2 }, stop: { never: 3 }, afterStop: 4 },
        [
          (ctx) => {
            const label = String(ctx.key ?? 'root')
            events.push(`h1:${label}`)
            if (ctx.key === 'stop') {
              return { terminate: true }
            }
            if (ctx.key === 'skip') {
              return {
                done: true,
                afterHooksHook: () => events.push(`after1:${label}`),
                exitHook: () => events.push(`exit1:${label}`),
              }
            }
            return {
              afterHooksHook: () => events.push(`after1:${label}`),
              exitHook: () => events.push(`exit1:${label}`),
            }
          },
          (ctx) => {
            const label = String(ctx.key ?? 'root')
            events.push(`h2:${label}`)
            return {
              afterHooksHook: () => events.push(`after2:${label}`),
              exitHook: () => events.push(`exit2:${label}`),
            }
          },
        ],
      )
      return events
    }

    const syncEvents = runSequence()
    expect(syncEvents).toEqual([
      'h1:root', 'h2:root', 'after2:root', 'after1:root',
      'h1:skip', 'after1:skip', 'exit1:skip',
      'h1:visit', 'h2:visit', 'after2:visit', 'after1:visit',
      'h1:child', 'h2:child', 'after2:child', 'after1:child', 'exit2:child', 'exit1:child',
      'exit2:visit', 'exit1:visit',
      'h1:stop',
    ])

    const asyncEvents: string[] = []
    await crawl(
      { skip: { hidden: 1 }, visit: { child: 2 }, stop: { never: 3 }, afterStop: 4 },
      [
        async (ctx) => {
          const label = String(ctx.key ?? 'root')
          asyncEvents.push(`h1:${label}`)
          if (ctx.key === 'stop') {
            return { terminate: true }
          }
          if (ctx.key === 'skip') {
            return {
              done: true,
              afterHooksHook: () => asyncEvents.push(`after1:${label}`),
              exitHook: () => asyncEvents.push(`exit1:${label}`),
            }
          }
          return {
            afterHooksHook: () => asyncEvents.push(`after1:${label}`),
            exitHook: () => asyncEvents.push(`exit1:${label}`),
          }
        },
        async (ctx) => {
          const label = String(ctx.key ?? 'root')
          asyncEvents.push(`h2:${label}`)
          return {
            afterHooksHook: () => asyncEvents.push(`after2:${label}`),
            exitHook: () => asyncEvents.push(`exit2:${label}`),
          }
        },
      ],
    )
    expect(asyncEvents).toEqual(syncEvents)
  })
})
