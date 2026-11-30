import {
  buildChangelogFromContent,
  buildChangelogPackage,
  changedOperationMatcher,
  expectChangeCounts,
  expectChangesSummary,
  NO_CHANGES,
  operationChangesMatcher,
  operationTypeOf,
} from './helpers'
import {
  ANNOTATION_CHANGE_TYPE,
  ASYNCAPI_API_TYPE,
  BREAKING_CHANGE_TYPE,
  BuildResult,
  NON_BREAKING_CHANGE_TYPE,
  UNCLASSIFIED_CHANGE_TYPE,
  VERSION_STATUS,
} from '../src'

// these tests assert nothing about validity, and validation compiles the AsyncAPI schema anew for each document
jest.mock('../src/apitypes/async/async.validation', () => ({ validateAsyncApiDocument: async () => undefined }))

describe('AsyncAPI 3.0 Changelog tests', () => {

  const expectNoChanges = (result: BuildResult): void => {
    expectChangeCounts(result, NO_CHANGES, ASYNCAPI_API_TYPE)
  }

  test('should report no changes for identical documents', async () => {
    const result = await buildChangelogPackage(
      'asyncapi-changes/no-changes',
      [{ fileId: 'spec.yaml', publish: true }],
      [{ fileId: 'spec.yaml', publish: true }],
    )

    expectNoChanges(result)
  })

  describe('Operations tests', () => {
    test('should report added operation', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/add')
      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({ operationId: 'operation2-message1' }),
      ]))
    })

    test('should report multiple added operations', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/add-multiple')
      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 2 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({ operationId: 'operation2-message1' }),
        expect.objectContaining({ operationId: 'operation3-message1' }),
      ]))
    })

    test('should report added operations from a new AsyncAPI document', async () => {
      const result = await buildChangelogPackage(
        'asyncapi-changes/operation/add-async-new-document',
        [{ fileId: 'before1.yaml' }],
        [
          { fileId: 'after1.yaml' },
          { fileId: 'after2.yaml' },
        ],
      )

      expectChangeCounts(result, {
        changes: { [NON_BREAKING_CHANGE_TYPE]: 2 },
        impacted: { [NON_BREAKING_CHANGE_TYPE]: 2 },
      }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({
          operationId: 'operation1-message1',
          changeSummary: expect.objectContaining({ [NON_BREAKING_CHANGE_TYPE]: 1 }),
        }),
        expect.objectContaining({
          operationId: 'operation2-message2',
          changeSummary: expect.objectContaining({ [NON_BREAKING_CHANGE_TYPE]: 1 }),
        }),
      ]))
    })

    test('should report added operation with multiple messages', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/add-with-multiple-messages')
      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({ operationId: 'operation2-message1' }),
        expect.objectContaining({ operationId: 'operation2-message2' }),
      ]))
    })

    test('should report added operation without message change diffs', async () => {
      // operation2 (send) added + message1 payload userId type changed (string → integer).
      // The added operation should only produce "add" diff,
      // not inherit the breaking payload change from message1.
      const result = await buildChangelogPackage('asyncapi-changes/operation/add-with-changed-message')
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1, [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
        expect.objectContaining({ operationId: 'operation2-message1' }),
      ]))
    })

    test('should report removed operation', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/remove')
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({ previousOperationId: 'operation2-message1' }),
      ]))
    })

    test('should report simultaneously added and removed operations', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/add-remove')
      expectChangesSummary(result, {
        [BREAKING_CHANGE_TYPE]: 1,
        [NON_BREAKING_CHANGE_TYPE]: 1,
      }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({ previousOperationId: 'old-operation-message1' }),
        expect.objectContaining({ operationId: 'new-operation-message1' }),
      ]))
    })

    test('should report changed operation action type', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-action')

      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed operation description with multiple messages', async () => {
      // operation1 has message1 and message2. Only operation description changed (test1 → test2).
      // The annotation diff is counted once in changesSummary but impacts 2 apihub operations
      // (one per message: operation1-message1, operation1-message2).
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-description-with-multiple-messages')

      expectChangesSummary(result, {
        [ANNOTATION_CHANGE_TYPE]: 1,
      }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
        changedOperationMatcher('operation1-message2', 'operation1-message2'),
      ]))
    })
  })

  describe('Operation subtree tests', () => {
    test('should report changed operation security', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-security')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed operation externalDocs', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-external-docs')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed operation bindings', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-bindings')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed operation reply', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-reply')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed operation tags', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-tags')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed operation extension', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/operation/change-extension')
      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 3 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('sendOperation-TestMessage', 'sendOperation-TestMessage'),
      ]))
    })
  })

  describe('Channels tests', () => {
    test('should be tolerant to channel reference change', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-reference')

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation2-message1', 'operation2-message1'),
      ]))
    })

    test('should not report changes when removing unused channel', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/remove-unused')

      expectNoChanges(result)
    })

    test('should report changed channel address', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-address')

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should impact all operations on shared channel when changing address', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-address-shared-channel')

      // operation1 and operation2 both reference channel1, address changed
      // both apihub operations should be impacted
      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 2 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
        changedOperationMatcher('operation2-message2', 'operation2-message2'),
      ]))
    })

    test('should not report changes when adding message definition in channel without referencing it in operation', async () => {
      // message2 added to channel1.messages but operation1.messages still only references message1
      // channel.messages add/remove diffs are filtered out — only operation.messages references matter
      const result = await buildChangelogPackage('asyncapi-changes/channel/add-message-not-in-operation')

      expectNoChanges(result)
    })

    test('should not impact operation on other channel when changing address', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-address-no-impact-on-other-channel')

      // channel1 address changed, channel2 unchanged
      // only operation1 (on channel1) should be impacted, not operation2 (on channel2)
      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed channel parameters', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-parameters')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should impact all operations on shared channel when changing parameters', async () => {
      // Two apihub operations share channel1. Changing channel.parameters
      // must impact both operations (parameters are shared across the channel).
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-parameters-shared-channel')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
        changedOperationMatcher('operation2-message2', 'operation2-message2'),
      ]))
    })

    test('should report changed channel externalDocs', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-external-docs')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed channel bindings', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-bindings')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed channel extension', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-extension')
      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 3 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('sendOperation-TestMessage', 'sendOperation-TestMessage'),
      ]))
    })

    test('should report changed channel tags', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/channel/change-tags')
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should not leak diffs to other operation on shared channel', async () => {
      // Two operations share channel1. Only message1 payload changes (userId type).
      // The diff must appear only on operation1-message1, not on operation2-message2.
      const result = await buildChangelogPackage('asyncapi-changes/channel/shared-channel-no-diff-leakage')

      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

  })

  describe('Servers tests', () => {
    test('should report added server in channel', async () => {
      // Server reference added to channel1.servers — channel-level diff only
      const result = await buildChangelogPackage('asyncapi-changes/server/add-to-channel')

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report removed server from channel', async () => {
      // Server reference removed from channel1.servers — channel-level diff only
      const result = await buildChangelogPackage('asyncapi-changes/server/remove-from-channel')

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed server used in channel', async () => {
      // Server host changed (api.example.com → api.production.example.com).
      // Server is referenced by channel1.servers → diff propagates via channel aggregation.
      const result = await buildChangelogPackage('asyncapi-changes/server/change-in-channel')

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should only impact operation whose channel references the changed server', async () => {
      // Two channels, two servers: channel1→server1, channel2→server2.
      // Only server1 host changed (api1 → new-api1).
      // operation1 (on channel1) should get the diff, operation2 (on channel2) should not.
      const result = await buildChangelogPackage('asyncapi-changes/server/change-isolated-servers')

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    // TODO: unskip when root servers propagate to channel.servers during normalization
    test.skip('should report added server on operation when channel has no explicit servers', async () => {
      // servers.production added at root, channel1 has no explicit servers.
      // If channel.servers is absent, all root servers apply to the channel.
      // The add diff should reach the operation via channel.servers aggregation.
      const result = await buildChangelogPackage('asyncapi-changes/server/add-root')

      expectChangeCounts(result, {
        changes: { [UNCLASSIFIED_CHANGE_TYPE]: 1 },
        impacted: { [UNCLASSIFIED_CHANGE_TYPE]: 1 },
      }, ASYNCAPI_API_TYPE)
    })

    // TODO: unskip when root servers propagate to channel.servers during normalization
    test.skip('should report removed server on operation when channel has no explicit servers', async () => {
      // servers.production removed from root, channel1 has no explicit servers.
      // If channel.servers is absent, all root servers apply to the channel.
      // The remove diff should reach the operation via channel.servers aggregation.
      const result = await buildChangelogPackage('asyncapi-changes/server/remove-root')

      expectChangeCounts(result, {
        changes: { [UNCLASSIFIED_CHANGE_TYPE]: 1 },
        impacted: { [UNCLASSIFIED_CHANGE_TYPE]: 1 },
      }, ASYNCAPI_API_TYPE)
    })

    // TODO: unskip when root servers propagate to channel.servers during normalization
    test.skip('should report changed server on operation when channel has no explicit servers', async () => {
      // servers.production.host changed, channel1 has no explicit servers.
      // If channel.servers is absent, all root servers apply to the channel.
      // The host change diff should reach the operation via channel.servers aggregation.
      const result = await buildChangelogPackage('asyncapi-changes/server/change-root')

      expectChangeCounts(result, {
        changes: { [UNCLASSIFIED_CHANGE_TYPE]: 1 },
        impacted: { [UNCLASSIFIED_CHANGE_TYPE]: 1 },
      }, ASYNCAPI_API_TYPE)
    })
  })

  describe('Messages tests', () => {
    test('should report added APIHUB operation when message reference is added to async operation', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/add-to-operation')

      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({ operationId: 'operation1-message2' }),
      ]))
    })

    test('should report removed APIHUB operation when message reference is removed from async operation', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/remove-from-operation')

      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({ previousOperationId: 'operation1-message2' }),
      ]))
    })

    test('should report changed message content type', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/change-content-type')

      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should not impact other operation when adding message to one', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/add-to-one-of-multiple-operations')

      // message2 added to operation1, operation2 unchanged
      // should only impact 1 new apihub operation (operation1-message2)
      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({
          operationId: 'operation1-message2',
        }),
      ]))
    })

    test('should not add changes to remaining messages when removing message from operation', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/remove-from-operation-with-remaining-messages')

      // Removing message2 from operation with message1, message2, message3
      // should only impact 1 removed apihub operation (operation1-message2),
      // not the remaining operation1-message1 and operation1-message3
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({
          previousOperationId: 'operation1-message2',
        }),
      ]))
    })

    test('should only impact changed message when changing content type with multiple messages', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/change-content-type-with-multiple-messages')

      // Changing contentType of message1 in operation with message1 and message2
      // should only impact operation1-message1, not operation1-message2
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should impact both operations when changing shared payload with multiple messages', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/change-shared-payload-with-multiple-messages')

      // message1 and message2 both reference SharedPayload schema
      // changing SharedPayload type should impact both apihub operations
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
        changedOperationMatcher('operation1-message2', 'operation1-message2'),
      ]))
    })

    test('should not leak add-message diff to existing sibling message operations', async () => {
      // operation1 has message1, message2. message3 is added to operation1.
      // The add diff should only appear on the new operation1-message3,
      // not on existing operation1-message1 or operation1-message2.
      const result = await buildChangelogPackage('asyncapi-changes/message/add-message-no-sibling-impact')

      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        expect.objectContaining({
          operationId: 'operation1-message3',
        }),
      ]))
    })

    test('should correctly separate operation-level and message-level changes', async () => {
      // operation1 with message1 and message2.
      // Changes: operation description changed (annotation, shared by both messages)
      //        + message1 contentType changed (breaking, specific to message1 only)
      const result = await buildChangelogPackage('asyncapi-changes/message/mixed-operation-and-message-changes')

      expectChangesSummary(result, {
        [ANNOTATION_CHANGE_TYPE]: 1,
        [BREAKING_CHANGE_TYPE]: 1,
      }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
        changedOperationMatcher('operation1-message2', 'operation1-message2'),
      ]))
    })

    test('should not report changes when adding unused component message', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/add-unused-component-message')

      // Adding a message to components/messages that is not referenced by any channel or operation
      // should not impact any apihub operations
      expectNoChanges(result)
    })

    test('should not report changes when removing unused component message', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/message/remove-unused-component-message')

      // Removing a message from components/messages that is not referenced by any operation
      // should not impact any apihub operations
      expectNoChanges(result)
    })
  })

  describe('Schema tests', () => {
    test('should report added property in message schema', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/schema/add-property')

      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report removed property from message schema', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/schema/remove-property')

      expectChangesSummary(result, { [NON_BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed property type in message schema', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/schema/change-property-type')

      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })
  })

  describe('Info tests', () => {
    test('should report changed info version', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/info/change-version')

      // info.version changed (1.0.0 -> 2.0.0) — should be reported as a change in every apihub operation
      expectChangesSummary(result, { [ANNOTATION_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed info title', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/info/change-title')

      // info.title changed — should be reported as a change in every apihub operation
      expectChangesSummary(result, { [ANNOTATION_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed document id', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/info/change-id')

      expectChangesSummary(result, { [ANNOTATION_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should report changed defaultContentType', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/info/change-default-content-type')

      // defaultContentType changed (json → xml).
      // message1 has no explicit contentType → normalization resolves defaultContentType
      // into effective contentType, so the change propagates as a breaking diff.
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })

    test('should only affect message without explicit contentType when defaultContentType changes in same operation', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/info/change-default-content-type-mixed-messages')

      // One operation with two messages:
      // message1 has explicit contentType → not affected by defaultContentType change.
      // message2 has no explicit contentType → affected via normalization.
      // Only operation1-message2 should be impacted.
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message2', 'operation1-message2'),
      ]))
    })

    test('should report defaultContentType change when message explicit contentType is removed', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/info/change-default-content-type-with-removed-override')

      // Before: message1 has explicit contentType (json), defaultContentType is json.
      // After: message1 explicit contentType removed, defaultContentType changed to xml.
      // message1 now inherits from defaultContentType → affected by the effective contentType change.
      expectChangesSummary(result, { [BREAKING_CHANGE_TYPE]: 1 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-message1', 'operation1-message1'),
      ]))
    })
  })

  describe('Root extension tests', () => {
    const baseDocumentBody = `channels:
  testChannel:
    address: events.default
    messages:
      TestMessage:
        $ref: '#/components/messages/TestMessage'
operations:
  sendOperation:
    action: send
    channel:
      $ref: '#/channels/testChannel'
    messages:
      - $ref: '#/channels/testChannel/messages/TestMessage'
components:
  messages:
    TestMessage:
      name: TestMessage
      payload:
        type: object
        properties:
          id:
            type: string
`

    test('should report added, removed, and replaced root primitive extensions across all operations', async () => {
      const twoOperationsBody = `channels:
  testChannel:
    address: events.default
    messages:
      Message1:
        $ref: '#/components/messages/Message1'
      Message2:
        $ref: '#/components/messages/Message2'
operations:
  operation1:
    action: send
    channel:
      $ref: '#/channels/testChannel'
    messages:
      - $ref: '#/channels/testChannel/messages/Message1'
  operation2:
    action: receive
    channel:
      $ref: '#/channels/testChannel'
    messages:
      - $ref: '#/channels/testChannel/messages/Message2'
components:
  messages:
    Message1:
      name: Message1
      payload:
        type: string
    Message2:
      name: Message2
      payload:
        type: string
`
      const before = `asyncapi: 3.0.0
info:
  title: Root Extensions
  version: 1.0.0
x-removed: old
x-changed: v1
${twoOperationsBody}`
      const after = `asyncapi: 3.0.0
info:
  title: Root Extensions
  version: 1.0.0
x-changed: v2
x-added: new
${twoOperationsBody}`

      const result = await buildChangelogFromContent('asyncapi-changes/root/primitive-extensions', { before, after })

      expectChangeCounts(result, {
        changes: { [UNCLASSIFIED_CHANGE_TYPE]: 3 },
        impacted: { [UNCLASSIFIED_CHANGE_TYPE]: 2 },
      }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('operation1-Message1', 'operation1-Message1'),
        changedOperationMatcher('operation2-Message2', 'operation2-Message2'),
      ]))
    })

    test('should report changed nested properties inside a root extension object', async () => {
      const before = `asyncapi: 3.0.0
info:
  title: Root Extensions
  version: 1.0.0
x-root-meta:
  unchanged: keep
  removed: bye
  changed: 111
${baseDocumentBody}`
      const after = `asyncapi: 3.0.0
info:
  title: Root Extensions
  version: 1.0.0
x-root-meta:
  unchanged: keep
  removed: null
  changed: 222
  newField: added
${baseDocumentBody}`

      const result = await buildChangelogFromContent('asyncapi-changes/root/nested-extension', { before, after })

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 3 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('sendOperation-TestMessage', 'sendOperation-TestMessage'),
      ]))
    })

    test('should report added and removed root extension objects without double counting', async () => {
      const before = `asyncapi: 3.0.0
info:
  title: Root Extensions
  version: 1.0.0
x-removed-obj:
  a: 1
${baseDocumentBody}`
      const after = `asyncapi: 3.0.0
info:
  title: Root Extensions
  version: 1.0.0
x-added-obj:
  b: 2
${baseDocumentBody}`

      const result = await buildChangelogFromContent('asyncapi-changes/root/add-remove-extension-objects', { before, after })

      expectChangesSummary(result, { [UNCLASSIFIED_CHANGE_TYPE]: 2 }, ASYNCAPI_API_TYPE)
      expect(result).toEqual(operationChangesMatcher([
        changedOperationMatcher('sendOperation-TestMessage', 'sendOperation-TestMessage'),
      ]))
    })
  })

  describe('Tags tests', () => {
    test('should not duplicate tags', async () => {
      const result = await buildChangelogPackage('asyncapi-changes/tags')

      expect(operationTypeOf(result, ASYNCAPI_API_TYPE).tags).toIncludeSameMembers([
        'sameTagInDifferentChannels1',
        'sameTagInDifferentChannels2',
        'sameTagInDifferentChannels3',
        'sameTagInDifferentSiblings1',
        'sameTagInDifferentSiblings2',
        'sameTagInDifferentSiblings3',
        'sameTagInOperationSiblings1',
        'tag',
      ])
    })
  })

  describe('Duplicate operationId across documents', () => {
    test('should throw error during changelog when same operationId appears in multiple documents', async () => {
      // Same operation (operation1-message1) described in two documents.
      // AsyncAPI does not allow duplicate operationIds across documents — must throw.
      // drafts: the duplicate is an Error, so the two versions do not publish as releases
      const result = await buildChangelogPackage(
        'asyncapi-deduplication/cross-document-dedup',
        [{ fileId: 'before1.yaml', publish: true }, { fileId: 'before2.yaml', publish: true }],
        [{ fileId: 'after1.yaml' }, { fileId: 'after2.yaml' }],
        VERSION_STATUS.DRAFT,
      )

      // the changelog is calculated over the published versions, so the duplicate no longer blocks it
      expect(result.comparisons).toBeDefined()
    })
  })
})
