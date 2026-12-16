/**
 * Fixture: packages/samples/json-schema-diffs/node-changes-summary/case-8-multi-hop-circular-combiner-variant/
 * Multi-hop circular combiner variant (`Offering` -> `children` -> `items` -> `oneOf`, where
 * option 0 is `Holder` -> `box` -> `offering: Offering` and option 1 changes `id` from `string`
 * to `integer`) - see packages/samples/json-schema-diffs/node-changes-summary/README.md.
 * Option 0 (`Holder`) is the combiner's default selection: "default choice" stories turn
 * `autoSwitch` off so the `Holder` button marker and the collapsed `box` / `offering` markers
 * stay visible; "chosen changed variant" explicitly selects option 1 to show the `id` change.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { autoSwitchParameters } from "../shared/auto-switch";
import {
  NodeChangesSummarySampleStory,
  createNodeChangesSummaryCaseStory,
} from "./node-changes-summary-utils";

const CASE_SLUG = "8-multi-hop-circular-combiner-variant";

// eslint-disable-next-line storybook/story-exports
const meta = {
  title: "JSON Schema Diffs Suite (Node Changes Summary)/Case 8 — Multi-Hop Circular Combiner Variant",
  component: NodeChangesSummarySampleStory,
} satisfies Meta<typeof NodeChangesSummarySampleStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Expanded_root_default_choice_collapsed_box: Story = createNodeChangesSummaryCaseStory(
  CASE_SLUG, "Expanded root, default choice, collapsed box", 3, false,
);
export const Expanded_root_default_choice_collapsed_offering: Story = createNodeChangesSummaryCaseStory(
  CASE_SLUG, "Expanded root, default choice, collapsed offering", 4, false,
);
export const Expanded_root_chosen_changed_variant: Story = {
  ...createNodeChangesSummaryCaseStory(CASE_SLUG, "Expanded root, chosen changed variant", 3),
  parameters: autoSwitchParameters(["json-schema-combiner-option-1"]),
};
export const Collapsed_root: Story = createNodeChangesSummaryCaseStory(CASE_SLUG, "Collapsed root", 0);
