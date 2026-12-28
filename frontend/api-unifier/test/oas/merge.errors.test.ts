import { JsonPath } from '@netcracker/qubership-apihub-json-crawl'
import { mergeTraits, normalize, RefErrorType, RefErrorTypes } from '../../src'
import { merge } from '../../src/merge'

describe('merge errors handling', function () {
  it('should trigger onRefResolveError when merging broken $ref', (done) => {

    const onRefResolveError = (message: string, path: JsonPath, ref: string, errorType: RefErrorType) => {

      expect(ref).toBe('#/foo')
      expect(errorType).toBe(RefErrorTypes.REF_NOT_FOUND)
      done()
    }

    const result = normalize({
      allOf: [
        {
          $ref: '#/foo',
        },
        {
          type: 'object',
          properties: {
            name: {
              type: 'string',
            },
          },
        },
      ],
    }, { onRefResolveError })

    expect(result).toEqual({
      allOf: [
        {
          $ref: '#/foo',
        },
        {
          type: 'object',
          properties: {
            name: {
              type: 'string',
            },
          },
        },
      ],
    })
  })

  it('preserves onMergeError for unresolved $ref in normalize when document has no combiners', () => {
    const refErrors: { ref: string, errorType: RefErrorType, path: JsonPath }[] = []
    const mergeErrors: { message: string, path: JsonPath, values: unknown[] }[] = []

    const spec = {
      openapi: '3.0.3',
      info: { title: 'Broken Ref', version: '1.0.0' },
      components: {
        schemas: {
          Broken: {
            $ref: '#/components/schemas/Missing',
          },
        },
      },
    }

    const result = normalize(spec, {
      onRefResolveError: (_message, path, ref, errorType) => {
        refErrors.push({ ref, errorType, path })
      },
      onMergeError: (message, path, values) => {
        mergeErrors.push({ message, path, values })
      },
    })

    expect(refErrors).toEqual([
      {
        ref: '#/components/schemas/Missing',
        errorType: RefErrorTypes.REF_NOT_FOUND,
        path: ['components', 'schemas', 'Broken'],
      },
    ])
    expect(mergeErrors).toEqual([
      {
        message: 'Could not merge values with unresolved ref',
        path: ['components', 'schemas', 'Broken'],
        values: [{ $ref: '#/components/schemas/Missing' }],
      },
    ])
    expect(result).toMatchObject({
      components: {
        schemas: {
          Broken: { $ref: '#/components/schemas/Missing' },
        },
      },
    })
  })

  it('preserves onMergeError for unresolved $ref when liftCombiners is enabled with and without validate', () => {
    const createBrokenSpec = () => ({
      openapi: '3.0.3',
      info: { title: 'Broken Ref', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Broken: {
            $ref: '#/components/schemas/Missing',
          },
        },
      },
    })

    for (const validate of [false, true]) {
      const mergeErrors: { message: string, path: JsonPath, values: unknown[] }[] = []

      normalize(createBrokenSpec(), {
        validate,
        liftCombiners: true,
        onMergeError: (message, path, values) => {
          mergeErrors.push({ message, path, values })
        },
      })

      expect(mergeErrors).toEqual([
        {
          message: 'Could not merge values with unresolved ref',
          path: ['components', 'schemas', 'Broken'],
          values: [{ $ref: '#/components/schemas/Missing' }],
        },
      ])
    }
  })

  it('preserves onMergeError and combiner lifting when calling merge directly outside normalize', () => {
    const mergeErrors: { message: string, path: JsonPath }[] = []
    const brokenRefDoc = {
      type: 'object',
      properties: {
        broken: { $ref: '#/definitions/Missing' },
      },
    }

    merge(brokenRefDoc, {
      onMergeError: (message, path) => {
        mergeErrors.push({ message, path })
      },
    })

    expect(mergeErrors).toEqual([
      {
        message: 'Could not merge values with unresolved ref',
        path: ['properties', 'broken'],
      },
    ])

    const oneOfWithSibling = {
      type: 'object',
      properties: {
        item: {
          description: 'shared',
          oneOf: [{ type: 'string' }, { type: 'number' }],
        },
      },
    }
    const lifted = merge(oneOfWithSibling, { liftCombiners: true }) as Record<string, any>
    expect(lifted.properties.item).toEqual({
      oneOf: [
        { description: 'shared', type: 'string' },
        { description: 'shared', type: 'number' },
      ],
    })
  })

  it('skips no-op mergeTraits for AsyncAPI 3.0 without traits while keeping traits merging intact', () => {
    const withoutTraits = {
      asyncapi: '3.0.0',
      info: { title: 'No Traits', version: '1.0.0' },
      channels: {
        events: {
          messages: {
            created: { name: 'Created', summary: 'Order created' },
          },
        },
      },
    }
    expect(mergeTraits(withoutTraits)).toBe(withoutTraits)

    const withTraits = {
      asyncapi: '3.0.0',
      info: { title: 'With Traits', version: '1.0.0' },
      channels: {
        events: {
          messages: {
            created: {
              name: 'Created',
              traits: [{ summary: 'From trait' }],
            },
          },
        },
      },
    }
    const merged = mergeTraits(withTraits) as Record<string, any>
    expect(merged.channels.events.messages.created.summary).toBe('From trait')
  })
})
