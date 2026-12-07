import {
  type ASTVisitor,
  buildASTSchema,
  type ConstValueNode,
  type DirectiveNode,
  type DocumentNode,
  getEnterLeaveForKind,
  type GraphQLSchema,
  Kind,
  KnownDirectivesRule,
  parse,
  specifiedDirectives,
} from 'graphql'
import { specifiedSDLRules } from 'graphql/validation/specifiedRules'
import { validateSDL } from 'graphql/validation/validate'
import type { SDLValidationContext } from 'graphql/validation/ValidationContext'

type LinkedDirectives = {
  names: Set<string>
  links: Set<DirectiveNode>
}

const SDL_RULES = specifiedSDLRules.map(rule => rule === KnownDirectivesRule ? validateDefinedDirectives : rule)

export function buildGraphQLSchema(source: string): GraphQLSchema {
  const document = parse(source, { noLocation: true })
  const errors = validateSDL(document, undefined, SDL_RULES)
  if (errors.length) {
    throw new Error(errors.map(error => error.message).join('\n\n'))
  }

  // SDL was validated above; retain external directive usages in the AST for GraphAPI conversion.
  return buildASTSchema(document, { assumeValidSDL: true })
}

function validateDefinedDirectives(context: SDLValidationContext): ASTVisitor {
  const { names, links } = getLinkedDirectives(context.getDocument())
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
      if (definedNames.has(node.name.value) || (!names.has(node.name.value) && !links.has(node))) {
        enter?.(node, key, parent, path, ancestors)
      }
    },
  }
}

function getLinkedDirectives(document: DocumentNode): LinkedDirectives {
  const names = new Set<string>()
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
      const imports = directive.arguments?.find(argument => argument.name.value === 'import')?.value
      if (!imports) {
        continue
      }
      for (const entry of imports.kind === Kind.LIST ? imports.values : [imports]) {
        const name = getImportedDirectiveName(entry)
        if (name) {
          names.add(name)
        }
      }
    }
  }
  return { names, links }
}

function getImportedDirectiveName(entry: ConstValueNode): string | undefined {
  if (entry.kind !== Kind.OBJECT) {
    return getDirectiveName(entry)
  }
  const name = entry.fields.find(field => field.name.value === 'name')?.value
  const alias = entry.fields.find(field => field.name.value === 'as')?.value
  if (!getDirectiveName(name)) {
    return undefined
  }
  return getDirectiveName(alias ?? name)
}

function getDirectiveName(value: ConstValueNode | undefined): string | undefined {
  return value?.kind === Kind.STRING && /^@[_A-Za-z][_0-9A-Za-z]*$/.test(value.value)
    ? value.value.slice(1)
    : undefined
}
