import {
  buildASTSchema,
  type ConstDirectiveNode,
  type ConstValueNode,
  type DefinitionNode,
  type DirectiveDefinitionNode,
  DirectiveLocation,
  type DirectiveNode,
  type DocumentNode,
  type EnumTypeDefinitionNode,
  type GraphQLSchema,
  type InputValueDefinitionNode,
  isTypeDefinitionNode,
  Kind,
  parse,
  type ScalarTypeDefinitionNode,
  specifiedDirectives,
  specifiedScalarTypes,
  type TypeNode,
  type ValueNode,
  visit,
} from 'graphql'

import { isObject } from '../../utils'

const ARGUMENT_SHAPE = {
  ENUM: 'enum',
  ENUM_LIST: 'enum-list',
  SCALAR: 'scalar',
} as const

type ArgumentShape = (typeof ARGUMENT_SHAPE)[keyof typeof ARGUMENT_SHAPE]

type LinkedDirectives = {
  names: Set<string>
  types: Set<string>
  namespaces: Set<string>
  links: Set<DirectiveNode>
}

type ExternalDirectiveUsage = {
  args: Map<string, ExternalDirectiveArgument>
  locations: Set<DirectiveLocation>
}

type ExternalDirectiveArgument = {
  shape: ArgumentShape | undefined
  values: Set<string>
}

type SyntheticDefinitions = {
  definitions: DefinitionNode[]
  syntheticTypeNames: string[]
}

type SyntheticDefinitionContext = SyntheticDefinitions & {
  takenTypeNames: Set<string>
  valueTypeName: string | undefined
}

const SYNTHETIC_VALUE_TYPE_NAME = 'LinkedDirectiveValue'
const SYNTHETIC_ENUM_TYPE_PREFIX = 'LinkedDirectiveEnum_'
const GRAPHQL_NAME_PATTERN = /^[_A-Za-z][_0-9A-Za-z]*$/
const LINKED_NAME_PATTERN = /^@?[_A-Za-z][_0-9A-Za-z]*$/
const LINK_URL_NAMESPACE_PATTERN = /\/([_A-Za-z][_0-9A-Za-z]*)(?:\/v\d+\.\d+)?\/?$/

const SDL_DIRECTIVE_LOCATIONS: Partial<Record<Kind, DirectiveLocation>> = {
  [Kind.SCHEMA_DEFINITION]: DirectiveLocation.SCHEMA,
  [Kind.SCHEMA_EXTENSION]: DirectiveLocation.SCHEMA,
  [Kind.SCALAR_TYPE_DEFINITION]: DirectiveLocation.SCALAR,
  [Kind.SCALAR_TYPE_EXTENSION]: DirectiveLocation.SCALAR,
  [Kind.OBJECT_TYPE_DEFINITION]: DirectiveLocation.OBJECT,
  [Kind.OBJECT_TYPE_EXTENSION]: DirectiveLocation.OBJECT,
  [Kind.INTERFACE_TYPE_DEFINITION]: DirectiveLocation.INTERFACE,
  [Kind.INTERFACE_TYPE_EXTENSION]: DirectiveLocation.INTERFACE,
  [Kind.UNION_TYPE_DEFINITION]: DirectiveLocation.UNION,
  [Kind.UNION_TYPE_EXTENSION]: DirectiveLocation.UNION,
  [Kind.ENUM_TYPE_DEFINITION]: DirectiveLocation.ENUM,
  [Kind.ENUM_TYPE_EXTENSION]: DirectiveLocation.ENUM,
  [Kind.ENUM_VALUE_DEFINITION]: DirectiveLocation.ENUM_VALUE,
  [Kind.INPUT_OBJECT_TYPE_DEFINITION]: DirectiveLocation.INPUT_OBJECT,
  [Kind.INPUT_OBJECT_TYPE_EXTENSION]: DirectiveLocation.INPUT_OBJECT,
  [Kind.FIELD_DEFINITION]: DirectiveLocation.FIELD_DEFINITION,
}

export function buildGraphQLSchema(source: string): GraphQLSchema {
  const sourceDocument = parse(source, { noLocation: true })
  const linked = getLinkedDirectives(sourceDocument)
  const definedTypes = getDefinedTypeNames(sourceDocument)
  const externalTypes = getExternalTypes(sourceDocument, linked, definedTypes)
  const externalDirectives = getExternalDirectives(sourceDocument, linked)
  const { definitions, syntheticTypeNames } = buildSyntheticDefinitions(definedTypes, externalTypes, externalDirectives)
  const document: DocumentNode = definitions.length
    ? { ...sourceDocument, definitions: [...sourceDocument.definitions, ...definitions] }
    : sourceDocument

  const schema = buildASTSchema(document)
  markSyntheticSchemaMembers(schema, syntheticTypeNames, externalDirectives.keys())
  return schema
}

function buildSyntheticDefinitions(
  definedTypes: Set<string>,
  externalTypes: string[],
  externalDirectives: Map<string, ExternalDirectiveUsage>,
): SyntheticDefinitions {
  const syntheticTypeNames = [...externalTypes]
  const takenTypeNames = new Set([...definedTypes, ...externalTypes])
  let valueTypeName: string | undefined
  if (hasScalarDirectiveArgs(externalDirectives)) {
    valueTypeName = allocateSyntheticTypeName(SYNTHETIC_VALUE_TYPE_NAME, takenTypeNames, syntheticTypeNames)
  }

  // Linked contracts are unavailable locally, so inject opaque AST definitions before standard SDL validation.
  const definitions: DefinitionNode[] = syntheticTypeNames.map(createSyntheticScalarDefinition)
  const context: SyntheticDefinitionContext = { definitions, syntheticTypeNames, takenTypeNames, valueTypeName }
  for (const [name, usage] of externalDirectives) {
    const definition = buildSyntheticDirectiveDefinition(name, usage, context)
    definitions.push(definition)
  }
  return { definitions, syntheticTypeNames }
}

function hasScalarDirectiveArgs(externalDirectives: Map<string, ExternalDirectiveUsage>): boolean {
  return [...externalDirectives.values()].some(usage =>
    [...usage.args.values()].some(argument => !isSyntheticEnumArgument(argument)),
  )
}

function isSyntheticEnumArgument(argument: ExternalDirectiveArgument): boolean {
  return (argument.shape === ARGUMENT_SHAPE.ENUM || argument.shape === ARGUMENT_SHAPE.ENUM_LIST) &&
    argument.values.size > 0
}

function createSyntheticScalarDefinition(name: string): ScalarTypeDefinitionNode {
  return {
    kind: Kind.SCALAR_TYPE_DEFINITION,
    name: { kind: Kind.NAME, value: name },
  }
}

function createSyntheticEnumDefinition(name: string, values: Set<string>): EnumTypeDefinitionNode {
  return {
    kind: Kind.ENUM_TYPE_DEFINITION,
    name: { kind: Kind.NAME, value: name },
    values: [...values].sort().map(value => ({
      kind: Kind.ENUM_VALUE_DEFINITION,
      name: { kind: Kind.NAME, value },
    })),
  }
}

function buildSyntheticDirectiveDefinition(
  name: string,
  usage: ExternalDirectiveUsage,
  context: SyntheticDefinitionContext,
): DirectiveDefinitionNode {
  return {
    kind: Kind.DIRECTIVE_DEFINITION,
    name: { kind: Kind.NAME, value: name },
    repeatable: true,
    arguments: [...usage.args].map(([argName, argument]) =>
      buildSyntheticDirectiveArgument(name, argName, argument, context),
    ),
    locations: [...usage.locations].map(location => ({
      kind: Kind.NAME,
      value: location,
    })),
  }
}

function buildSyntheticDirectiveArgument(
  directiveName: string,
  argName: string,
  argument: ExternalDirectiveArgument,
  context: SyntheticDefinitionContext,
): InputValueDefinitionNode {
  let type: TypeNode
  if (isSyntheticEnumArgument(argument)) {
    const enumTypeName = allocateSyntheticTypeName(
      `${SYNTHETIC_ENUM_TYPE_PREFIX}${directiveName}_${argName}`,
      context.takenTypeNames,
      context.syntheticTypeNames,
    )
    context.definitions.push(createSyntheticEnumDefinition(enumTypeName, argument.values))
    type = { kind: Kind.NAMED_TYPE, name: { kind: Kind.NAME, value: enumTypeName } }
    if (argument.shape === ARGUMENT_SHAPE.ENUM_LIST) {
      type = { kind: Kind.LIST_TYPE, type }
    }
  } else {
    type = { kind: Kind.NAMED_TYPE, name: { kind: Kind.NAME, value: context.valueTypeName! } }
  }
  return {
    kind: Kind.INPUT_VALUE_DEFINITION,
    name: { kind: Kind.NAME, value: argName },
    type,
  }
}

function markSyntheticSchemaMembers(
  schema: GraphQLSchema,
  syntheticTypeNames: string[],
  externalDirectiveNames: Iterable<string>,
): void {
  for (const name of syntheticTypeNames) {
    const type = schema.getType(name)
    if (type) {
      type.extensions = { ...type.extensions, synthetic: true }
    }
  }
  for (const name of externalDirectiveNames) {
    const directive = schema.getDirective(name)
    if (directive) {
      directive.extensions = { ...directive.extensions, synthetic: true }
    }
  }
}

function getLinkedDirectives(document: DocumentNode): LinkedDirectives {
  const linked: LinkedDirectives = {
    names: new Set<string>(),
    types: new Set<string>(),
    namespaces: new Set<string>(),
    links: new Set<DirectiveNode>(),
  }
  let hasInvalidLink = false
  for (const definition of document.definitions) {
    if (definition.kind !== Kind.SCHEMA_DEFINITION && definition.kind !== Kind.SCHEMA_EXTENSION) {
      continue
    }
    definition.directives?.forEach(directive => {
      if (!collectLinkDirective(directive, linked)) {
        hasInvalidLink = true
      }
    })
  }
  if (hasInvalidLink) {
    linked.links.clear()
    linked.names.delete('link')
  }
  return linked
}

function collectLinkDirective(directive: ConstDirectiveNode, linked: LinkedDirectives): boolean {
  if (directive.name.value !== 'link') {
    return true
  }
  const url = getDirectiveArgumentValue(directive, 'url')
  if (url?.kind !== Kind.STRING || !url.value) {
    return false
  }
  const alias = getDirectiveArgumentValue(directive, 'as')
  if (isInvalidLinkAlias(alias)) {
    return false
  }
  linked.links.add(directive)
  const namespace = resolveLinkNamespace(url.value, alias)
  if (namespace && GRAPHQL_NAME_PATTERN.test(namespace)) {
    linked.namespaces.add(`${namespace}__`)
  }
  const imports = getDirectiveArgumentValue(directive, 'import')
  if (imports) {
    registerLinkImports(imports, linked)
  }
  return true
}

function getDirectiveArgumentValue(directive: ConstDirectiveNode, argName: string): ConstValueNode | undefined {
  return directive.arguments?.find(argument => argument.name.value === argName)?.value
}

function isInvalidLinkAlias(alias: ConstValueNode | undefined): boolean {
  if (!alias || alias.kind === Kind.NULL) {
    return false
  }
  return alias.kind !== Kind.STRING || !GRAPHQL_NAME_PATTERN.test(alias.value)
}

function resolveLinkNamespace(url: string, alias: ConstValueNode | undefined): string | undefined {
  return alias?.kind === Kind.STRING ? alias.value : extractNamespaceFromUrl(url)
}

function registerLinkImports(imports: ConstValueNode, linked: LinkedDirectives): void {
  for (const entry of imports.kind === Kind.LIST ? imports.values : [imports]) {
    const name = getImportedName(entry)
    if (!name) {
      continue
    }
    if (name.startsWith('@')) {
      linked.names.add(name.slice(1))
    } else {
      linked.types.add(name)
    }
  }
}

function extractNamespaceFromUrl(rawUrl: string): string | undefined {
  let pathname: string
  try {
    ({ pathname } = new URL(rawUrl))
  } catch {
    [pathname] = rawUrl.split(/[?#]/, 1)
  }
  return pathname.match(LINK_URL_NAMESPACE_PATTERN)?.[1]
}

function getImportedName(entry: ConstValueNode): string | undefined {
  if (entry.kind !== Kind.OBJECT) {
    return getName(entry)
  }
  const name = entry.fields.find(field => field.name.value === 'name')?.value
  const alias = entry.fields.find(field => field.name.value === 'as')?.value
  const importedName = getName(name)
  const localName = getName(alias ?? name)
  if (!importedName || !localName || importedName.startsWith('@') !== localName.startsWith('@')) {
    return undefined
  }
  return localName
}

function getName(value: ConstValueNode | undefined): string | undefined {
  return value?.kind === Kind.STRING && LINKED_NAME_PATTERN.test(value.value)
    ? value.value
    : undefined
}

function allocateSyntheticTypeName(baseName: string, takenTypeNames: Set<string>, syntheticTypes: string[]): string {
  let name = baseName
  while (takenTypeNames.has(name)) name += '_'
  takenTypeNames.add(name)
  syntheticTypes.push(name)
  return name
}

function isLinkedName(name: string, names: Set<string>, namespaces: Set<string>): boolean {
  return names.has(name) || [...namespaces].some(prefix => name.startsWith(prefix) && name.length > prefix.length)
}

function getDefinedTypeNames(document: DocumentNode): Set<string> {
  return new Set([
    ...specifiedScalarTypes.map(type => type.name),
    ...document.definitions.filter(isTypeDefinitionNode).map(definition => definition.name.value),
  ])
}

function getExternalTypes(document: DocumentNode, linked: LinkedDirectives, definedTypes: Set<string>): string[] {
  const names = new Set<string>()
  visit(document, {
    NamedType(node): void {
      if (!definedTypes.has(node.name.value) && linked.types.has(node.name.value)) {
        names.add(node.name.value)
      }
    },
  })
  return [...names]
}

function getDefinedDirectiveNames(document: DocumentNode): Set<string> {
  return new Set([
    ...specifiedDirectives.map(directive => directive.name),
    ...document.definitions
      .filter(definition => definition.kind === Kind.DIRECTIVE_DEFINITION)
      .map(definition => definition.name.value),
  ])
}

function getExternalDirectives(document: DocumentNode, linked: LinkedDirectives): Map<string, ExternalDirectiveUsage> {
  const definedDirectives = getDefinedDirectiveNames(document)
  const usages = new Map<string, ExternalDirectiveUsage>()
  visit(document, {
    Directive(node, _key, _parent, _path, ancestors): void {
      const name = node.name.value
      if (definedDirectives.has(name)) return
      const isExternal = isLinkedName(name, linked.names, linked.namespaces) || linked.links.has(node)
      if (!isExternal) return
      const location = getDirectiveLocation(ancestors)
      if (!location) return
      recordExternalDirectiveUsage(usages, node, location)
    },
  })
  return usages
}

function recordExternalDirectiveUsage(
  usages: Map<string, ExternalDirectiveUsage>,
  node: DirectiveNode,
  location: DirectiveLocation,
): void {
  const name = node.name.value
  const usage = usages.get(name) ??
    { args: new Map<string, ExternalDirectiveArgument>(), locations: new Set<DirectiveLocation>() }
  node.arguments?.forEach(argument => {
    const argName = argument.name.value
    const arg = usage.args.get(argName) ?? { shape: undefined, values: new Set<string>() }
    observeExternalDirectiveArgument(arg, argument.value)
    usage.args.set(argName, arg)
  })
  usage.locations.add(location)
  usages.set(name, usage)
}

function observeExternalDirectiveArgument(argument: ExternalDirectiveArgument, value: ValueNode): void {
  if (value.kind === Kind.NULL || argument.shape === ARGUMENT_SHAPE.SCALAR) return
  let shape: ExternalDirectiveArgument['shape'] = ARGUMENT_SHAPE.SCALAR
  if (value.kind === Kind.ENUM) {
    shape = ARGUMENT_SHAPE.ENUM
    argument.values.add(value.value)
  } else if (
    value.kind === Kind.LIST && value.values.every(item => item.kind === Kind.ENUM || item.kind === Kind.NULL)
  ) {
    shape = ARGUMENT_SHAPE.ENUM_LIST
    value.values.filter(item => item.kind === Kind.ENUM).forEach(item => argument.values.add(item.value))
  }
  argument.shape = mergeArgumentShape(argument.shape, shape)
}

function mergeArgumentShape(current: ArgumentShape | undefined, next: ArgumentShape): ArgumentShape {
  if (current === ARGUMENT_SHAPE.SCALAR || next === ARGUMENT_SHAPE.SCALAR) {
    return ARGUMENT_SHAPE.SCALAR
  }
  if (current === ARGUMENT_SHAPE.ENUM_LIST || next === ARGUMENT_SHAPE.ENUM_LIST) {
    return ARGUMENT_SHAPE.ENUM_LIST
  }
  return next
}

function getAstNodeKind(node: unknown): Kind | undefined {
  return isObject(node) && !Array.isArray(node) && 'kind' in node ? node.kind as Kind : undefined
}

function getDirectiveLocation(ancestors: ReadonlyArray<unknown>): DirectiveLocation | undefined {
  const parentKind = getAstNodeKind(ancestors[ancestors.length - 1])
  if (!parentKind) {
    return undefined
  }
  if (parentKind !== Kind.INPUT_VALUE_DEFINITION) {
    return SDL_DIRECTIVE_LOCATIONS[parentKind]
  }
  const containerKind = getAstNodeKind(ancestors[ancestors.length - 3])
  const isInputField = containerKind === Kind.INPUT_OBJECT_TYPE_DEFINITION ||
    containerKind === Kind.INPUT_OBJECT_TYPE_EXTENSION
  return isInputField ? DirectiveLocation.INPUT_FIELD_DEFINITION : DirectiveLocation.ARGUMENT_DEFINITION
}
