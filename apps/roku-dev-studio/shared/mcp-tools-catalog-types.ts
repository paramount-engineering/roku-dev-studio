/**
 * Shape of the generated MCP tool catalog (`shared/mcp-tools-catalog.ts`, written by
 * packages/roku-dev-studio-mcp/scripts/gen-docs-entry.ts from the same TOOLS array the running MCP
 * server uses — the same data as docs/mcp-tools.json minus `generatedAt`). Consumed by the Settings
 * "View MCP Tools" modal, which renders each tool the way docs/mcp-tools.html does.
 */
/** The JSON Schema subset the renderer reads; real schemas carry more (`default`, `maxLength`, …), hence the index signature. */
export interface McpJsonSchema {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  properties?: Record<string, McpJsonSchema>;
  required?: string[];
  oneOf?: McpJsonSchema[];
  items?: McpJsonSchema;
  additionalProperties?: boolean | McpJsonSchema;
  [extra: string]: unknown;
}

export interface McpToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpCatalogTool {
  name: string;
  title: string | null;
  /** One paragraph, or discrete points (rendered as a bullet list). */
  description: string | string[];
  category: string;
  example: Record<string, unknown> | undefined;
  inputSchema: McpJsonSchema;
  outputSchema: McpJsonSchema | null;
  annotations: McpToolAnnotations | null;
}

export interface McpToolsCatalog {
  count: number;
  /** Display order — the order TOOL_CATEGORY_GROUPS declares in the MCP package. */
  categories: string[];
  tools: McpCatalogTool[];
}
