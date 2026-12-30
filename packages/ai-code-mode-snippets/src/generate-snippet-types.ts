import { jsonSchemaToTypeScript } from '@tanstack/ai-code-mode'
import type { Snippet } from './types'

/**
 * Capitalize the first letter of a string
 */
function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

/**
 * Convert snake_case to PascalCase
 */
function toPascalCase(str: string): string {
  return str
    .split('_')
    .map((part) => capitalize(part))
    .join('')
}

/**
 * Generate TypeScript type stubs for snippets.
 * These are included in the system prompt so the LLM knows
 * the exact type signatures of available snippets.
 */
export function generateSnippetTypes(snippets: Array<Snippet>): string {
  const declarations: Array<string> = []

  for (const snippet of snippets) {
    const baseName = toPascalCase(snippet.name)
    const input = jsonSchemaToTypeScript(
      snippet.inputSchema,
      `Snippet${baseName}Input`,
    )
    const output = jsonSchemaToTypeScript(
      snippet.outputSchema,
      `Snippet${baseName}Output`,
    )
    for (const { declaration } of [input, output]) {
      if (declaration) declarations.push(declaration)
    }

    // Generate function declaration with JSDoc
    const hintsDoc = snippet.usageHints.map((h) => ` * @hint ${h}`).join('\n')

    declarations.push(
      `/**
 * ${snippet.description}
${hintsDoc}
 */
declare function snippet_${snippet.name}(input: ${input.name}): Promise<${output.name}>;`,
    )
  }

  return declarations.join('\n\n')
}
