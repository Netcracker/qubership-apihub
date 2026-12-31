/**
 * Java Class Viewer stories use the hand-written jdiff samples in packages/samples/javaapi
 * (legacy and enriched reports and a diff of an example library).
 * Each story picks one class of a sample by its binary name.
 */
import { JavaClassViewer } from '@apihub/components/JavaClassViewer/JavaClassViewer'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { API_DIFF, API_DIFF_ENRICHED, API_REPORT, API_REPORT_ENRICHED, javaClassKey } from './java-samples-common'
import { javaStoryNavigationLinkBuilder } from './java-story-navigation'

const PACKAGE = 'com.example.catalog'
// Simple type names need this width so importAll wraps and only summarize's return type moves to the next line.
const NARROW_WIDTH = 320

const meta = {
  id: 'javaapi-suite-java-class-viewer',
  title: 'Java API Suite/Java Class Viewer',
  component: JavaClassViewer,
  parameters: {
    controls: { disable: true },
  },
  args: {
    navigationLinkBuilder: javaStoryNavigationLinkBuilder,
  },
} satisfies Meta<typeof JavaClassViewer>

export default meta

type Story = StoryObj<typeof JavaClassViewer>

export const ClassWithFieldsConstructorAndMethods: Story = {
  args: {
    source: API_REPORT,
    classKey: javaClassKey(`${PACKAGE}.client.KeyValueClient`),
  },
}

export const ClassWithNestedClasses: Story = {
  args: {
    source: API_REPORT,
    classKey: javaClassKey(`${PACKAGE}.model.Order`),
  },
}

export const DiffBreakingAndNonBreakingMembers: Story = {
  args: {
    source: API_DIFF,
    classKey: javaClassKey(`${PACKAGE}.model.Order`),
  },
}

export const EnumWithConstants: Story = {
  args: {
    source: API_REPORT,
    classKey: javaClassKey(`${PACKAGE}.model.OrderStatus`),
  },
}

export const InterfaceWithMethods: Story = {
  args: {
    source: API_REPORT,
    classKey: javaClassKey(`${PACKAGE}.repository.OrderRepository`),
  },
}

export const NestedClass: Story = {
  args: {
    source: API_REPORT,
    classKey: javaClassKey(`${PACKAGE}.model.Order$OrderBuilder`),
  },
}

export const NarrowClassWithWrappedSignatures: Story = {
  decorators: [(Story) => (
    <div style={{ width: NARROW_WIDTH }}>
      <Story />
    </div>
  )],
  args: {
    source: API_REPORT,
    classKey: javaClassKey(`${PACKAGE}.client.BulkImportClient`),
  },
}

export const NarrowDiffWithWrappedSignatures: Story = {
  decorators: [(Story) => (
    <div style={{ width: NARROW_WIDTH }}>
      <Story />
    </div>
  )],
  args: {
    source: API_DIFF,
    classKey: javaClassKey(`${PACKAGE}.client.BulkImportClient`),
  },
}

export const ClassWithMetadataHierarchyAndTypeRefs: Story = {
  args: {
    source: API_REPORT_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.service.LegacyOrderService`),
  },
}

export const ClassWithMetadataNoHeading: Story = {
  args: {
    source: API_REPORT_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.service.LegacyOrderService`),
    noHeading: true,
  },
}

export const EnumWithAliasField: Story = {
  args: {
    source: API_REPORT_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.model.Priority`),
  },
}

export const NarrowInterfaceWithSuperinterfaces: Story = {
  decorators: [(Story) => (
    <div style={{ width: NARROW_WIDTH }}>
      <Story />
    </div>
  )],
  args: {
    source: API_REPORT_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.repository.TransitiveOrderRepository`),
  },
}

export const DiffClassHierarchyAndModifiers: Story = {
  args: {
    source: API_DIFF_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.service.OrderServiceImpl`),
  },
}

export const DiffRemovedClass: Story = {
  args: {
    source: API_DIFF_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.service.RemovedLegacyClient`),
  },
}

export const DiffAnnotationChange: Story = {
  args: {
    source: API_DIFF_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.audit.DeprecatedAuditMarker`),
  },
}

export const RecordWithComponents: Story = {
  args: {
    source: API_REPORT_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.model.OrderSummary`),
  },
}

export const AnnotationWithElements: Story = {
  args: {
    source: API_REPORT_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.audit.Audited`),
  },
}

export const ClassReferencingRecord: Story = {
  args: {
    source: API_REPORT_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.service.OrderSummaryFacade`),
  },
}

export const DiffAddedClass: Story = {
  args: {
    source: API_DIFF_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.service.NewCatalogClient`),
  },
}

export const DiffEnumAndFieldChanges: Story = {
  args: {
    source: API_DIFF_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.model.OrderPriorityDiff`),
  },
}

export const DiffInterfaceWithNestedChange: Story = {
  args: {
    source: API_DIFF_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.repository.CatalogRepository`),
  },
}

export const DiffNestedClassRoot: Story = {
  args: {
    source: API_DIFF,
    classKey: javaClassKey(`${PACKAGE}.model.Order$OrderBuilder`),
  },
}

export const DiffClassWithMetadataNoHeading: Story = {
  args: {
    source: API_DIFF_ENRICHED,
    classKey: javaClassKey(`${PACKAGE}.service.OrderServiceImpl`),
    noHeading: true,
  },
}
