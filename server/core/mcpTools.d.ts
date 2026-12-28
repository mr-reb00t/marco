// Types for mcpTools.js (imported by the admin's page of the assistants).
export type McpScope = 'mcp:read' | 'mcp:write';
/** A part of Marco that can be off, with its tools. */
export type McpPart = 'family' | 'meals';
export interface McpTool {
  readonly name: string;
  readonly scope: McpScope;
  readonly needs?: McpPart;
  readonly title: string;
  readonly description: string;
  readonly annotations: { readonly readOnlyHint: boolean; readonly destructiveHint?: boolean; readonly idempotentHint?: boolean; readonly openWorldHint: boolean };
  readonly inputSchema: object;
}
export declare const AGENDA_MAX_DAYS: number;
export declare const AGENDA_MAX_EVENTS: number;
export declare const MCP_TOOLS: readonly McpTool[];
export declare const MCP_SCOPES: readonly McpScope[];
export declare function partOn(family: { enabled?: boolean; meals?: { enabled?: boolean } } | null | undefined, part: McpPart): boolean;
export declare function mcpTools(token: { may: (scope: McpScope) => boolean; on: (part: McpPart) => boolean }): McpTool[];
export declare function mcpInstructions(tz: string): string;
