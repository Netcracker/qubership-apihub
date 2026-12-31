/**
 * Screenshot tests for Java API Suite/Java Class Viewer stories.
 * Edit together with src/stories/javaapi-suite/java-class-viewer.stories.tsx.
 */
import path from 'path'
import { ViewComponentImpl } from '../service/impl/view-component-impl'
import { storyPage } from '../service/storybook-service'
import { waitForJavaClassViewer } from '../service/viewer-waits'

const META_ID = 'javaapi-suite-java-class-viewer'
const SNAPSHOTS_DIR = path.resolve(__dirname, '__image_snapshots__')

const STORY_IDS: string[] = [
  'class-with-fields-constructor-and-methods',
  'class-with-nested-classes',
  'diff-breaking-and-non-breaking-members',
  'enum-with-constants',
  'interface-with-methods',
  'nested-class',
  'narrow-class-with-wrapped-signatures',
  'narrow-diff-with-wrapped-signatures',
  'class-with-metadata-hierarchy-and-type-refs',
  'class-with-metadata-no-heading',
  'enum-with-alias-field',
  'narrow-interface-with-superinterfaces',
  'diff-class-hierarchy-and-modifiers',
  'diff-removed-class',
  'diff-annotation-change',
  'record-with-components',
  'annotation-with-elements',
  'class-referencing-record',
  'diff-added-class',
  'diff-enum-and-field-changes',
  'diff-interface-with-nested-change',
  'diff-nested-class-root',
  'diff-class-with-metadata-no-heading',
]

beforeEach(async () => {
  await jestPuppeteer.resetPage()
})

for (const storyId of STORY_IDS) {
  it(storyId, async () => {
    const story = await storyPage(page, `${META_ID}--${storyId}`)
    await waitForJavaClassViewer(page)
    let component = await story.viewComponent()
    if (storyId.startsWith('narrow-')) {
      // #storybook-root can fill the viewport; capture only the viewer inside the fixed-width decorator.
      const viewer = await page.waitForSelector('[data-testid="java-class-viewer"]')
      if (!viewer) {
        throw new Error('Unable to find narrow Java class viewer')
      }
      component = new ViewComponentImpl(viewer)
    }
    expect(await component.captureScreenshot()).toMatchImageSnapshot({
      customSnapshotsDir: SNAPSHOTS_DIR,
      customSnapshotIdentifier: ({ counter }) => `${META_ID}-${storyId}-${counter}`,
    })
  })
}
