/**
 * File system tools for workspace access
 * Provides read/write access to the workspace directory via MCP
 */

import { type McpConfig, McpToolset } from "@iqai/adk";
import { getConfig } from "../config/index.js";

/**
 * Get filesystem MCP tools with workspace directory access
 */
export async function getFileSystemTools() {
	const config = getConfig();

	// Configure filesystem MCP with workspace directory as command-line arg
	// The MCP filesystem server expects directories as CLI args, not env vars
	const mcpConfig: McpConfig = {
		name: "Filesystem MCP Client",
		description: "Client for Filesystem MCP with workspace access",
		transport: {
			mode: "stdio",
			command: "npx",
			args: [
				"-y",
				"@modelcontextprotocol/server-filesystem",
				config.workspacePath,
			],
			env: {
				PATH: process.env.PATH || "",
			},
		},
		retryOptions: { maxRetries: 2, initialDelay: 200 },
		debug: config.debug,
	};

	if (config.debug) {
		console.log(
			`[FileSystemTools] Allowing workspace directory: ${config.workspacePath}`,
		);
	}

	const mcpToolset = new McpToolset(mcpConfig);
	const tools = await mcpToolset.getTools();

	return tools;
}
