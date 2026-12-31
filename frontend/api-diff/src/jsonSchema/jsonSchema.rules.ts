import {
  allAnnotation,
  allBreaking,
  allDeprecated,
  allNonBreaking,
  allUnclassified,
  booleanClassifier,
  breaking,
  breakingIf,
  deepEqualsUniqueItemsArrayMappingResolver,
  diffDescription,
  NEVER_KEY,
  nonBreaking,
  onlyAddBreaking,
  reverseClassifyRuleTransformer,
  risky,
  TEMPLATE_PARAM_ACTION,
  TEMPLATE_PARAM_PLACE,
  TEMPLATE_PARAM_PREPOSITION,
  TEMPLATE_PARAM_PROPERTY_NAME,
  TEMPLATE_PARAM_SCHEMA_PATH,
  TEMPLATE_PARAM_SCOPE,
  transformCompareRules,
  unclassified,
} from '../core'
import {
  enumClassifyRule,
  exclusiveBooleanClassifier,
  maxClassifier,
  maximumClassifier,
  minClassifier,
  minimumClassifier,
  multipleOfClassifier,
  propertyClassifyRule,
  requiredItemClassifyRule,
  typeClassifier,
} from './jsonSchema.classify'
import { jsonSchemaAdapter } from './jsonSchema.adapter'
import { jsonSchemaMappingResolver } from './jsonSchema.mapping'
import { combinersCompareResolver } from './jsonSchema.resolver'
import { ClassifyRule, CompareRules, DescriptionTemplates } from '../types'
import { JsonSchemaRulesOptions, NativeAnySchemaFactory } from './jsonSchema.types'
import {
  JSON_SCHEMA_PROPERTY_EXCLUSIVE_MAXIMUM,
  JSON_SCHEMA_PROPERTY_EXCLUSIVE_MINIMUM,
  JSON_SCHEMA_PROPERTY_MAXIMUM,
  JSON_SCHEMA_PROPERTY_MINIMUM,
  normalize,
  SPEC_TYPE_JSON_SCHEMA_04
} from '@netcracker/qubership-apihub-api-unifier'
import { isBoolean, isNumber, isString } from '../utils'
import { createEffectiveLowerBoundClassifier, createEffectiveUpperBoundClassifier } from './jsonSchema.numeric-bounds'

const simpleRule = (classify: ClassifyRule, descriptionTemplate: DescriptionTemplates) => ({
  $: classify,
  description: diffDescription(descriptionTemplate)
})

const arrayItemsRules = (value: unknown, rules: CompareRules): CompareRules => {
  return Array.isArray(value) ? {
    '/*': {
      ...rules,
      $: allBreaking,
    },
  } : {
    ...rules,
    $: allNonBreaking,
  }
}

const jsonSchemaAnyFactory: NativeAnySchemaFactory = (schema, _, opt) => {
  return normalize(schema, {
    ...opt,
    // schema is already normalized, resolveRef is disabled and originsAlreadyDefined is true in order to prevent origins override
    resolveRef: false,
    originsAlreadyDefined: true,
    validate: false,
    allowNotValidSyntheticChanges: false,
  }) as Record<PropertyKey, unknown>
}

export const jsonSchemaRules = ({
  additionalRules,
  version,
}: JsonSchemaRulesOptions): CompareRules => {
  let oneOfItemRule: CompareRules | undefined
  let anyOfItemRule: CompareRules | undefined
  let allOfItemRule: CompareRules | undefined
  let notRule: CompareRules | undefined
  let itemsTupleRule: CompareRules | undefined
  let itemsSingleRule: CompareRules | undefined
  let additionalItemsRule: CompareRules | undefined
  let propertyRule: CompareRules | undefined
  let additionalPropertiesRule: CompareRules | undefined
  let patternPropertyRule: CompareRules | undefined
  let propertyNamesRule: CompareRules | undefined
  let definitionsItemRule: CompareRules | undefined
  let defsItemRule: CompareRules | undefined

  const rules: CompareRules = {
    adapter: [
      jsonSchemaAdapter(jsonSchemaAnyFactory),
    ],
    mapping: jsonSchemaMappingResolver,
    // todo: add descriptionParamCalculator only for jsonScheme
    '/title': simpleRule(allAnnotation, resolveSchemaDescriptionTemplates('title')),
    '/description': simpleRule(allAnnotation, resolveSchemaDescriptionTemplates('description')),
    '/type': simpleRule(typeClassifier, resolveSchemaDescriptionTemplates('type')),

    '/multipleOf': simpleRule(multipleOfClassifier, resolveSchemaDescriptionTemplates('multipleOf validator')),
    ...(version === SPEC_TYPE_JSON_SCHEMA_04 ? {
      '/maximum': simpleRule(maximumClassifier, resolveSchemaDescriptionTemplates('maximum validator')),
      '/minimum': simpleRule(minimumClassifier, resolveSchemaDescriptionTemplates('minimum validator')),
      '/exclusiveMaximum': simpleRule(exclusiveBooleanClassifier, resolveSchemaDescriptionTemplates('exclusiveMaximum validator')),
      '/exclusiveMinimum': simpleRule(exclusiveBooleanClassifier, resolveSchemaDescriptionTemplates('exclusiveMinimum validator')),
    } : {
      '/maximum': {
        $: createEffectiveUpperBoundClassifier(JSON_SCHEMA_PROPERTY_MAXIMUM),
        description: diffDescription(resolveSchemaDescriptionTemplates('maximum validator')),
      },
      '/minimum': {
        $: createEffectiveLowerBoundClassifier(JSON_SCHEMA_PROPERTY_MINIMUM),
        description: diffDescription(resolveSchemaDescriptionTemplates('minimum validator')),
      },
      '/exclusiveMaximum': {
        $: createEffectiveUpperBoundClassifier(JSON_SCHEMA_PROPERTY_EXCLUSIVE_MAXIMUM),
        description: diffDescription(resolveSchemaDescriptionTemplates('exclusiveMaximum validator')),
      },
      '/exclusiveMinimum': {
        $: createEffectiveLowerBoundClassifier(JSON_SCHEMA_PROPERTY_EXCLUSIVE_MINIMUM),
        description: diffDescription(resolveSchemaDescriptionTemplates('exclusiveMinimum validator')),
      },
    }),
    '/maxLength': simpleRule(maxClassifier, resolveSchemaDescriptionTemplates('maxLength validator')),
    '/minLength': simpleRule(minClassifier, resolveSchemaDescriptionTemplates('minLength validator')),
    '/pattern': simpleRule([breaking, nonBreaking, breaking, nonBreaking, breaking, breaking], resolveSchemaDescriptionTemplates('pattern validator')),
    '/maxItems': simpleRule(maxClassifier, resolveSchemaDescriptionTemplates('maxItems validator')),
    '/minItems': simpleRule(minClassifier, resolveSchemaDescriptionTemplates('minItems validator')),
    '/uniqueItems': simpleRule(booleanClassifier, resolveSchemaDescriptionTemplates('uniqueItems validator')),
    '/maxProperties': simpleRule(maxClassifier, resolveSchemaDescriptionTemplates('maxProperties validator')),
    '/minProperties': simpleRule(minClassifier, resolveSchemaDescriptionTemplates('minProperties validator')),

    '/readOnly': simpleRule([...booleanClassifier, ...allNonBreaking] as ClassifyRule, resolveSchemaDescriptionTemplates('readOnly status')),
    '/writeOnly': simpleRule([...allNonBreaking, ...allNonBreaking] as ClassifyRule, resolveSchemaDescriptionTemplates('writeOnly status')),
    '/deprecated': simpleRule(allDeprecated, resolveSchemaDescriptionTemplates('deprecated status')),
    '/required': {
      mapping: deepEqualsUniqueItemsArrayMappingResolver,
      '/*': ({ key, value }) => {
        if (!isNumber(key) || !isString(value)) {
          return undefined
        }
        return ({
          ...simpleRule(requiredItemClassifyRule, resolveSchemaDescriptionTemplates(`required status for property '${value}'`)),
          ignoreKeyDifference: true,
        })
      },
    },

    '/format': simpleRule([breaking, nonBreaking, breaking, nonBreaking, breaking, breaking], resolveSchemaDescriptionTemplates('format')),
    '/default': simpleRule([nonBreaking, breaking, breaking], resolveSchemaDescriptionTemplates('default value')),

    '/enum': {
      $: [breaking, nonBreaking, breaking, nonBreaking, risky, nonBreaking],
      mapping: deepEqualsUniqueItemsArrayMappingResolver,
      '/*': ({ key, value }) => {
        if (!isNumber(key)) {
          return undefined
        }
        return ({
          $: enumClassifyRule,
          description: diffDescription(resolveSchemaDescriptionTemplates(isString(value) || isBoolean(value) || isNumber(value) ? `possible value '${value.toString()}'` : 'some possible value')),
          ignoreKeyDifference: true,
        })
      },
    },

    '/oneOf': {
      compare: combinersCompareResolver,
      '/*': ({ key }) => {
        if (!isNumber(key)) {
          return undefined
        }
        return (oneOfItemRule ??= {
          ...rules,
          $: [nonBreaking, breaking, breaking],
          description: (diff, ctx) => {
            const itemKey = ctx.before.key !== NEVER_KEY ? ctx.before.key : ctx.after.key
            return diffDescription(resolveSchemaDescriptionTemplates(`oneOf[${itemKey.toString()}]`))(diff, ctx)
          },
        })
      },
    },
    '/anyOf': {
      compare: combinersCompareResolver,
      '/*': ({ key }) => {
        if (!isNumber(key)) {
          return undefined
        }
        return (anyOfItemRule ??= {
          ...rules,
          $: [nonBreaking, breaking, breaking],
          description: (diff, ctx) => {
            const itemKey = ctx.before.key !== NEVER_KEY ? ctx.before.key : ctx.after.key
            return diffDescription(resolveSchemaDescriptionTemplates(`anyOf[${itemKey.toString()}]`))(diff, ctx)
          },
        })
      },
    },
    '/allOf': {
      //TODO CHECK. This node will be only if allOf broken!!! do we need merge it?
      compare: combinersCompareResolver,
      '/*': () => (allOfItemRule ??= {
        ...rules,
        $: allBreaking,
      }),
    },

    '/const': simpleRule([breaking, nonBreaking, breaking], resolveSchemaDescriptionTemplates('const')),
    '/not': () => (notRule ??= {
      // TODO check
      ...transformCompareRules(rules, reverseClassifyRuleTransformer),
      $: allBreaking,
    }),
    '/items': ({ value }) => (Array.isArray(value)
      ? (itemsTupleRule ??= arrayItemsRules(value, rules))
      : (itemsSingleRule ??= arrayItemsRules(value, rules))),
    '/additionalItems': () => (additionalItemsRule ??= {
      ...rules,
      $: [nonBreaking, breaking, unclassified],
    }),
    '/properties': {
      '/*': ({ key }) => {
        if (!isString(key)) {
          return undefined
        }
        return (propertyRule ??= {
          ...rules,
          $: propertyClassifyRule,
          description: (diff, ctx) => {
            const propertyKey = ctx.before.key !== NEVER_KEY ? ctx.before.key : ctx.after.key
            return diffDescription(resolveSchemaDescriptionTemplates(`property '${propertyKey.toString()}'`))(diff, ctx)
          },
        })
      },
    },
    '/additionalProperties': () => (additionalPropertiesRule ??= {
      ...rules,
      $: additionalPropertiesClassifier,
    }),
    '/patternProperties': {
      '/*': () => (patternPropertyRule ??= {
        ...rules,
        $: [breaking, nonBreaking, unclassified],
      }),
    },
    '/propertyNames': () => (propertyNamesRule ??= { ...rules, $: onlyAddBreaking }),
    // TODO "/dependencies": {},
    '/definitions': {
      '/*': () => (definitionsItemRule ??= {
        ...rules,
        $: allNonBreaking,
      }),
    },
    '/$defs': {
      '/*': () => (defsItemRule ??= {
        ...rules,
        $: allNonBreaking,
      }),
    },

    //TODO NOT BY SPECIFICATION. ONLY IN 06 VERSION. NC SPECIFIC EXCLUSION
    '/examples': {
      $: allAnnotation,
      '/*': { $: allAnnotation },
    },

    // unknown tags
    '/**': {
      $: allUnclassified,
    },
    ...additionalRules,
  }
  return rules
}

const additionalPropertiesClassifier: ClassifyRule = [
  breaking,
  breaking,
  (ctx) => breakingIf(!!ctx.before.value),
  breaking,
  breaking,
  (ctx) => breakingIf(!!ctx.after.value),
]

export const resolveSchemaDescriptionTemplates = (details: string = `{{${TEMPLATE_PARAM_PROPERTY_NAME}}}`): DescriptionTemplates => ([
  `[{{${TEMPLATE_PARAM_ACTION}}}] schema {{${TEMPLATE_PARAM_PLACE}}}`,
  `[{{${TEMPLATE_PARAM_ACTION}}}] schema in {{${TEMPLATE_PARAM_SCOPE}}}`,
  `[{{${TEMPLATE_PARAM_ACTION}}}] ${details} {{${TEMPLATE_PARAM_PREPOSITION}}} schema in {{${TEMPLATE_PARAM_SCOPE}}}`,
  `[{{${TEMPLATE_PARAM_ACTION}}}] ${details} {{${TEMPLATE_PARAM_PREPOSITION}}} schema {{${TEMPLATE_PARAM_PLACE}}}`,
  `[{{${TEMPLATE_PARAM_ACTION}}}] ${details} {{${TEMPLATE_PARAM_PREPOSITION}}} '{{${TEMPLATE_PARAM_SCHEMA_PATH}}}' in {{${TEMPLATE_PARAM_SCOPE}}}`,
  `[{{${TEMPLATE_PARAM_ACTION}}}] ${details} {{${TEMPLATE_PARAM_PREPOSITION}}} '{{${TEMPLATE_PARAM_SCHEMA_PATH}}}' {{${TEMPLATE_PARAM_PLACE}}}`,
])
