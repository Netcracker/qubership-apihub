/**
 * Fixtures: packages/samples/json-schema-diffs/node-changes-summary/case-8-multi-hop-circular-combiner-variant/
 * Edit together with
 * src/stories/json-schema-diffs-node-changes-summary-suite/case-8-multi-hop-circular-combiner-variant.stories.tsx
 */
import { StoryPage } from "../service/story-page";
import { ViewComponent } from "../service/view-component";
import { storyPage } from "../service/storybook-service";
import { waitForJsonSchemaDiffsViewer } from "../service/viewer-waits";

const META_ID = "json-schema-diffs-suite-node-changes-summary-case-8-multi-hop-circular-combiner-variant";

describe("JSON Schema Diffs Suite (Node Changes Summary)/Case 8 — Multi-Hop Circular Combiner Variant", () => {
  let story: StoryPage;
  let component: ViewComponent;

  beforeEach(async () => {
    await jestPuppeteer.resetPage();
  });

  it("expanded-root-default-choice-collapsed-box", async () => {
    story = await storyPage(page, `${META_ID}--expanded-root-default-choice-collapsed-box`);
    await waitForJsonSchemaDiffsViewer(page);
    component = await story.viewComponent();
    expect(await component.captureScreenshot()).toMatchImageSnapshot();
  });

  it("expanded-root-default-choice-collapsed-offering", async () => {
    story = await storyPage(page, `${META_ID}--expanded-root-default-choice-collapsed-offering`);
    await waitForJsonSchemaDiffsViewer(page);
    component = await story.viewComponent();
    expect(await component.captureScreenshot()).toMatchImageSnapshot();
  });

  it("expanded-root-chosen-changed-variant", async () => {
    story = await storyPage(page, `${META_ID}--expanded-root-chosen-changed-variant`);
    await waitForJsonSchemaDiffsViewer(page);
    component = await story.viewComponent();
    expect(await component.captureScreenshot()).toMatchImageSnapshot();
  });

  it("collapsed-root", async () => {
    story = await storyPage(page, `${META_ID}--collapsed-root`);
    await waitForJsonSchemaDiffsViewer(page);
    component = await story.viewComponent();
    expect(await component.captureScreenshot()).toMatchImageSnapshot();
  });
});
