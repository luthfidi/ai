import type { ToolBinding } from '../types'

/**
 * Options for type stub generation
 */
export interface TypeGeneratorOptions {
  /**
   * Include JSDoc comments with descriptions
   * @default true
   */
  includeDescriptions?: boolean
}

/**
 * Generate TypeScript type stubs for all tool bindings
 *
 * These stubs are included in the LLM system prompt so it knows
 * the exact type signatures of available tools.
 *
 * Tool names match the actual function names injected into the sandbox.
 */
export function generateTypeStubs(
  bindings: Record<string, ToolBinding>,
  options: TypeGeneratorOptions = {},
): string {
  const { includeDescriptions = true } = options

  const declarations: Array<string> = []

  for (const [name, binding] of Object.entries(bindings)) {
    const inputTypeName = `${capitalize(name)}Input`
    const outputTypeName = `${capitalize(name)}Output`

    // Generate input type
    const inputType = jsonSchemaToTypeScript(
      binding.inputSchema,
      inputTypeName,
      includeDescriptions,
    )
    if (inputType.declaration) {
      declarations.push(inputType.declaration)
    }

    // Generate output type if present
    let outputTypeRef = 'unknown'
    if (binding.outputSchema) {
      const outputType = jsonSchemaToTypeScript(
        binding.outputSchema,
        outputTypeName,
        includeDescriptions,
      )
      if (outputType.declaration) {
        declarations.push(outputType.declaration)
      }
      outputTypeRef = outputType.name
    }

    // Generate function declaration matching the actual sandbox function name
    const description =
      includeDescriptions && binding.description
        ? jsDoc(binding.description)
        : ''

    declarations.push(
      `${description}declare function ${name}(input: ${inputType.name}): Promise<${outputTypeRef}>;`,
    )
  }

  return declarations.join('\n\n')
}

interface TypeResult {
  name: string
  declaration: string
}

interface StubContext {
  /** The schema that holds the definitions of each `$ref`. */
  root: Record<string, unknown>
  typeName: string
  includeDescriptions: boolean
  /** The named type of each `$ref`. */
  refs: Map<string, { name: string; type: string }>
}

/**
 * Convert a JSON Schema to a TypeScript type
 *
 * A schema behind a `$ref` becomes a named type in the declaration.
 */
export function jsonSchemaToTypeScript(
  schema: Record<string, unknown>,
  typeName: string,
  includeDescriptions = true,
): TypeResult {
  const refs: StubContext['refs'] = new Map()
  const type = schemaToType(schema, {
    root: schema,
    typeName,
    includeDescriptions,
    refs,
  })
  const refDeclarations = Array.from(
    refs.values(),
    (ref) => `type ${ref.name} = ${ref.type};`,
  )

  // For object schemas with properties, create a named interface. An enum or
  // const wins in schemaToType, so its literal type stays an inline alias
  if (
    schema.type === 'object' &&
    schema.properties &&
    Object.keys(schema.properties).length > 0 &&
    !Array.isArray(schema.enum) &&
    !('const' in schema)
  ) {
    return {
      name: typeName,
      declaration: [`interface ${typeName} ${type}`, ...refDeclarations].join(
        '\n\n',
      ),
    }
  }

  // For simple types or empty objects, create a type alias
  return {
    name: type,
    declaration: refDeclarations.join('\n\n'),
  }
}

/**
 * Convert a JSON Schema to a TypeScript type string
 */
function schemaToType(
  schema: Record<string, unknown>,
  context: StubContext,
): string {
  if (typeof schema !== 'object') {
    return 'unknown'
  }
  if (typeof schema.$ref === 'string') return refToType(schema.$ref, context)

  // Enums and consts narrow a typed schema (e.g. { type: 'string', enum: [...] }),
  // so they must win over the plain type below. const is the narrower of the two
  if ('const' in schema) {
    return JSON.stringify(schema.const)
  }
  if (Array.isArray(schema.enum)) {
    return schema.enum.map((v) => JSON.stringify(v)).join(' | ')
  }

  const schemaType = schema.type

  // Handle basic types
  if (schemaType === 'string') return 'string'
  if (schemaType === 'number' || schemaType === 'integer') return 'number'
  if (schemaType === 'boolean') return 'boolean'
  if (schemaType === 'null') return 'null'

  // Handle arrays
  if (schemaType === 'array') {
    // A tuple is an `items` array in draft 7, and `prefixItems` in draft 2020-12
    const draft7 = Array.isArray(schema.items)
    const tuple = draft7 ? schema.items : schema.prefixItems
    const rest = draft7 ? schema.additionalItems : schema.items
    const restType = `Array<${isRecord(rest) ? schemaToType(rest, context) : 'unknown'}>`
    if (!Array.isArray(tuple)) return restType
    const types = tuple.map((item) => schemaToType(item, context))
    if (isRecord(rest)) types.push(`...${restType}`)
    return `[${types.join(', ')}]`
  }

  // Handle objects with properties. A record can have an empty `properties`
  const isRecordType =
    schema.additionalProperties &&
    Object.keys(schema.properties ?? {}).length === 0
  if (schemaType === 'object' && schema.properties && !isRecordType) {
    const properties = schema.properties as Record<
      string,
      Record<string, unknown>
    >
    const required = new Set(
      (schema.required as Array<string> | undefined) ?? [],
    )

    const props = Object.entries(properties)
      .map(([key, propSchema]) => {
        const optional = required.has(key) ? '' : '?'
        const propType = schemaToType(propSchema, context)
        // Handle property names that need quoting
        const safeName = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
          ? key
          : JSON.stringify(key)
        const doc =
          context.includeDescriptions &&
          typeof propSchema.description === 'string'
            ? `  ${jsDoc(propSchema.description)}`
            : ''
        return `${doc}  ${safeName}${optional}: ${propType};`
      })
      .join('\n')

    return `{\n${props}\n}`
  }

  // Handle union types (anyOf, oneOf)
  if (schema.anyOf || schema.oneOf) {
    const variants = (schema.anyOf || schema.oneOf) as Array<
      Record<string, unknown>
    >
    return variants.map((v) => schemaToType(v, context)).join(' | ')
  }

  // Handle intersections
  if (Array.isArray(schema.allOf)) {
    return schema.allOf
      .map((part) => schemaToType(part, context))
      .map((type) => (type.includes(' | ') ? `(${type})` : type))
      .join(' & ')
  }

  // Handle records
  if (schemaType === 'object' && schema.additionalProperties !== false) {
    const { additionalProperties: values, propertyNames: names } = schema
    const valueType = isRecord(values)
      ? schemaToType(values, context)
      : 'unknown'
    if (!isRecord(names) || !Array.isArray(names.enum)) {
      return `Record<string, ${valueType}>`
    }
    const record = `Record<${schemaToType(names, context)}, ${valueType}>`
    return schema.required ? record : `Partial<${record}>`
  }

  // Handle type arrays (e.g., ["string", "null"])
  if (Array.isArray(schemaType)) {
    return schemaType
      .map((type) => schemaToType({ ...schema, type }, context))
      .join(' | ')
  }

  // Fallback for unknown schemas
  return 'unknown'
}

/**
 * Convert a `$ref` to the name of its type
 */
function refToType(ref: string, context: StubContext): string {
  const known = context.refs.get(ref)
  if (known) return known.name

  const [start, ...path] = ref.split('/')
  let schema: unknown = start === '#' ? context.root : undefined
  for (const part of path) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~')
    schema = isRecord(schema) ? schema[key] : undefined
  }
  if (!isRecord(schema)) return 'unknown'

  const name = `${context.typeName}_${(path.at(-1) ?? 'Root').replace(/\W/g, '_')}`
  const entry = { name, type: 'unknown' }
  // Set it first, so a schema that refers to itself uses the name
  context.refs.set(ref, entry)
  entry.type = schemaToType(schema, context)
  return name
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function jsDoc(text: string): string {
  return `/** ${text.replace(/\*\//g, '*\\/')} */\n`
}

/**
 * Capitalize the first letter of a string
 */
function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1)
}
