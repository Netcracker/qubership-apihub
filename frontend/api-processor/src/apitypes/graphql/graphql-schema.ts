import {
  type ASTVisitor,
  buildASTSchema,
  type ConstValueNode,
  type DirectiveNode,
  DirectiveLocation,
  type DocumentNode,
  getEnterLeaveForKind,
  GraphQLDirective,
  GraphQLScalarType,
  GraphQLSchema,
  isTypeDefinitionNode,
  Kind,
  KnownDirectivesRule,
  parse,
  specifiedDirectives,
  specifiedScalarTypes,
  visit,
} from 'graphql'
import { specifiedSDLRules } from 'graphql/validation/specifiedRules.js'
import { validateSDL } from 'graphql/validation/validate.js'
import type { SDLValidationContext } from 'graphql/validation/ValidationContext.js'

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

const SDL_RULES = specifiedSDLRules.map(rule => rule === KnownDirectivesRule ? validateDefinedDirectives : rule)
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
  const externalTypes = getExternalTypes(sourceDocument, linked)
  // Linked type contracts are unavailable locally, so represent referenced imports as opaque scalars.
  const document: DocumentNode = {
    ...sourceDocument,
    definitions: [...sourceDocument.definitions, ...externalTypes.map(name => ({
      kind: Kind.SCALAR_TYPE_DEFINITION as const,
      name: { kind: Kind.NAME as const, value: name },
    }))],
  }
  const errors = validateSDL(document, undefined, SDL_RULES)
  if (errors.length) {
    throw new Error(errors.map(error => error.message).join('\n\n'))
  }

  const schema = buildASTSchema(document, { assumeValidSDL: true })
  for (const name of externalTypes) {
    const type = schema.getType(name)
    if (type) {
      type.extensions = { ...type.extensions, synthetic: true }
    }
  }
  return addExternalDirectives(schema, sourceDocument)
}

function validateDefinedDirectives(context: SDLValidationContext): ASTVisitor {
  const linked = getLinkedDirectives(context.getDocument())
  const definedNames = new Set([
    ...specifiedDirectives.map(directive => directive.name),
    ...context.getDocument().definitions
      .filter(definition => definition.kind === Kind.DIRECTIVE_DEFINITION)
      .map(definition => definition.name.value),
  ])
  const { enter } = getEnterLeaveForKind(KnownDirectivesRule(context), Kind.DIRECTIVE)

  return {
    Directive(node, key, parent, path, ancestors): void {
      // @link imports need no local definitions; all other usages retain GraphQL's directive validation.
      const isExternal = isLinkedName(node.name.value, linked.names, linked.namespaces) || linked.links.has(node)
      if (definedNames.has(node.name.value) || !isExternal) {
        enter?.(node, key, parent, path, ancestors)
      }
    },
  }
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

function getExternalTypes(document: DocumentNode, linked: LinkedDirectives): string[] {
  const definedNames = new Set([
    ...specifiedScalarTypes.map(type => type.name),
    ...document.definitions.filter(isTypeDefinitionNode).map(definition => definition.name.value),
  ])
  const names = new Set<string>()
  visit(document, {
    NamedType(node): void {
      if (!definedNames.has(node.name.value) && linked.types.has(node.name.value)) {
        names.add(node.name.value)
      }
    },
  })
  return [...names]
}

function addExternalDirectives(schema: GraphQLSchema, document: DocumentNode): GraphQLSchema {
  const usages = new Map<string, ExternalDirectiveUsage>()
  visit(document, {
    Directive(node, _key, _parent, _path, ancestors): void {
      if (schema.getDirective(node.name.value)) { return }
      const usage = usages.get(node.name.value) ?? { args: new Set<string>(), locations: new Set<DirectiveLocation>() }
      node.arguments?.forEach(argument => usage.args.add(argument.name.value))
      const parent = ancestors[ancestors.length - 1]
      const container = ancestors[ancestors.length - 3]
      if (!Array.isArray(parent) && 'kind' in parent) {
        let location = SDL_DIRECTIVE_LOCATIONS[parent.kind]
        if (parent.kind === Kind.INPUT_VALUE_DEFINITION) {
          const isInputField = !Array.isArray(container) && 'kind' in container &&
            (container.kind === Kind.INPUT_OBJECT_TYPE_DEFINITION || container.kind === Kind.INPUT_OBJECT_TYPE_EXTENSION)
          location = isInputField ? DirectiveLocation.INPUT_FIELD_DEFINITION : DirectiveLocation.ARGUMENT_DEFINITION
        }
        if (location) { usage.locations.add(location) }
      }
      usages.set(node.name.value, usage)
    },
  })
  if (!usages.size) { return schema }

  let valueTypeName = 'LinkedDirectiveValue'
  while (schema.getType(valueTypeName)) { valueTypeName += '_' }
  const valueType = new GraphQLScalarType({ name: valueTypeName, extensions: { synthetic: true } })
  const directives = [...usages].map(([name, usage]) => new GraphQLDirective({
    name: name,
    locations: [...usage.locations],
    // Remote contracts are opaque: retain every usage without inventing argument or repeatability constraints.
    args: Object.fromEntries([...usage.args].map(name => [name, { type: valueType }])),
    isRepeatable: true,
    extensions: { synthetic: true },
  }))
  return new GraphQLSchema({ ...schema.toConfig(), directives: [...schema.getDirectives(), ...directives] })
}
