/**
 * File system tools for workspace access
 * Provides read/write access to the workspace directory via MCP
 */

import { McpFilesystem, type McpServerConfig } from "@iqai/adk";
import { getConfig } from "../config/index.js";

/**
 * Get filesystem MCP tools with workspace directory access
 */
export async function getFileSystemTools() {
	const config = getConfig();

	// Configure filesystem MCP with workspace directory allowed
	const mcpConfig: McpServerConfig = {
		env: {
			ALLOWED_DIRECTORIES: config.workspacePath,
		},
	};

	const mcpToolset = McpFilesystem(mcpConfig);
	const tools = await mcpToolset.getTools();

	return tools;
}
