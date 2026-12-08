import {
  buildASTSchema,
  type ConstValueNode,
  type DefinitionNode,
  type DirectiveDefinitionNode,
  DirectiveLocation,
  type DirectiveNode,
  type DocumentNode,
  type GraphQLSchema,
  isTypeDefinitionNode,
  Kind,
  parse,
  specifiedDirectives,
  specifiedScalarTypes,
  visit,
} from 'graphql'

type LinkedDirectives = {
  names: Set<string>
  types: Set<string>
  namespaces: Set<string>
  links: Set<DirectiveNode>
}

type ExternalDirectiveUsage = {
  args: Set<string>
  locations: Set<DirectiveLocation>
}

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

  const syntheticTypes = [...externalTypes]
  const hasDirectiveArgs = [...externalDirectives.values()].some(usage => usage.args.size > 0)
  let valueTypeName: string | undefined
  if (hasDirectiveArgs) {
    const takenTypeNames = new Set([...definedTypes, ...externalTypes])
    valueTypeName = 'LinkedDirectiveValue'
    while (takenTypeNames.has(valueTypeName)) { valueTypeName += '_' }
    syntheticTypes.push(valueTypeName)
  }

  // Linked contracts are unavailable locally, so inject opaque AST definitions before standard SDL validation.
  const syntheticDefinitions: DefinitionNode[] = [
    ...syntheticTypes.map(name => ({
      kind: Kind.SCALAR_TYPE_DEFINITION as const,
      name: { kind: Kind.NAME as const, value: name },
    })),
    ...[...externalDirectives].map(([name, usage]): DirectiveDefinitionNode => ({
      kind: Kind.DIRECTIVE_DEFINITION,
      name: { kind: Kind.NAME, value: name },
      repeatable: true,
      arguments: [...usage.args].map(argName => ({
        kind: Kind.INPUT_VALUE_DEFINITION,
        name: { kind: Kind.NAME, value: argName },
        type: {
          kind: Kind.NAMED_TYPE,
          name: { kind: Kind.NAME, value: valueTypeName! },
        },
      })),
      locations: [...usage.locations].map(location => ({
        kind: Kind.NAME,
        value: location,
      })),
    })),
  ]

  const document: DocumentNode = syntheticDefinitions.length
    ? { ...sourceDocument, definitions: [...sourceDocument.definitions, ...syntheticDefinitions] }
    : sourceDocument

  const schema = buildASTSchema(document)
  for (const name of syntheticTypes) {
    const type = schema.getType(name)
    if (type) {
      type.extensions = { ...type.extensions, synthetic: true }
    }
  }
  for (const name of externalDirectives.keys()) {
    const directive = schema.getDirective(name)
    if (directive) {
      directive.extensions = { ...directive.extensions, synthetic: true }
    }
  }
  return schema
}

function getLinkedDirectives(document: DocumentNode): LinkedDirectives {
  const names = new Set<string>()
  const types = new Set<string>()
  const namespaces = new Set<string>()
  const links = new Set<DirectiveNode>()
  for (const definition of document.definitions) {
    if (definition.kind !== Kind.SCHEMA_DEFINITION && definition.kind !== Kind.SCHEMA_EXTENSION) {
      continue
    }
    for (const directive of definition.directives ?? []) {
      if (directive.name.value !== 'link') {
        continue
      }
      const url = directive.arguments?.find(argument => argument.name.value === 'url')?.value
      if (url?.kind !== Kind.STRING || !url.value) {
        continue
      }
      links.add(directive)
      const alias = directive.arguments?.find(argument => argument.name.value === 'as')?.value
      const namespace = alias?.kind === Kind.STRING
        ? alias.value
        : url.value.match(/\/([_A-Za-z][_0-9A-Za-z]*)\/v\d+\.\d+\/?$/)?.[1]
      if (namespace && /^[_A-Za-z][_0-9A-Za-z]*$/.test(namespace)) {
        namespaces.add(`${namespace}__`)
      }
      const imports = directive.arguments?.find(argument => argument.name.value === 'import')?.value
      if (!imports) {
        continue
      }
      for (const entry of imports.kind === Kind.LIST ? imports.values : [imports]) {
        const name = getImportedName(entry)
        if (name) {
          if (name.startsWith('@')) {
            names.add(name.slice(1))
          } else {
            types.add(name)
          }
        }
      }
    }
  }
  return { names, types, namespaces, links }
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
  return value?.kind === Kind.STRING && /^@?[_A-Za-z][_0-9A-Za-z]*$/.test(value.value)
    ? value.value
    : undefined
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

function getExternalDirectives(document: DocumentNode, linked: LinkedDirectives): Map<string, ExternalDirectiveUsage> {
  const definedDirectives = new Set([
    ...specifiedDirectives.map(directive => directive.name),
    ...document.definitions
      .filter(definition => definition.kind === Kind.DIRECTIVE_DEFINITION)
      .map(definition => definition.name.value),
  ])
  const usages = new Map<string, ExternalDirectiveUsage>()
  visit(document, {
    Directive(node, _key, _parent, _path, ancestors): void {
      const name = node.name.value
      if (definedDirectives.has(name)) { return }
      const isExternal = isLinkedName(name, linked.names, linked.namespaces) || linked.links.has(node)
      if (!isExternal) { return }
      const location = getDirectiveLocation(ancestors)
      if (!location) { return }
      const usage = usages.get(name) ?? { args: new Set<string>(), locations: new Set<DirectiveLocation>() }
      node.arguments?.forEach(argument => usage.args.add(argument.name.value))
      usage.locations.add(location)
      usages.set(name, usage)
    },
  })
  return usages
}

function getDirectiveLocation(ancestors: ReadonlyArray<unknown>): DirectiveLocation | undefined {
  const parent = ancestors[ancestors.length - 1]
  if (!parent || Array.isArray(parent) || typeof parent !== 'object' || !('kind' in parent)) {
    return undefined
  }
  const parentKind = parent.kind as Kind
  if (parentKind !== Kind.INPUT_VALUE_DEFINITION) {
    return SDL_DIRECTIVE_LOCATIONS[parentKind]
  }
  const container = ancestors[ancestors.length - 3]
  const isInputField = !!container && !Array.isArray(container) && typeof container === 'object' && 'kind' in container &&
    (container.kind === Kind.INPUT_OBJECT_TYPE_DEFINITION || container.kind === Kind.INPUT_OBJECT_TYPE_EXTENSION)
  return isInputField ? DirectiveLocation.INPUT_FIELD_DEFINITION : DirectiveLocation.ARGUMENT_DEFINITION
}
