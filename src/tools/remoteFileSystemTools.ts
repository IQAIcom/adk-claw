/**
 * Remote file system tools for SSH-based access to a remote machine
 * Uses the same @modelcontextprotocol/server-filesystem via SSH stdio tunnel
 */

import { type McpConfig, McpToolset } from "@iqai/adk";
import { getConfig, getRawConfig } from "../config/index.js";

/**
 * Get remote filesystem MCP tools via SSH tunnel
 * Returns empty array when disabled — zero impact on existing functionality
 */
export async function getRemoteFileSystemTools() {
	const rawConfig = getRawConfig();
	const remoteFsConfig = rawConfig.tools.remoteFileSystem;

	if (!remoteFsConfig?.enabled) {
		return [];
	}

	return [];
}
