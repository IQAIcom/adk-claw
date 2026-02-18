/**
 * Remote file system tools for SSH-based access to a remote machine
 * Uses the same @modelcontextprotocol/server-filesystem via SSH stdio tunnel
 * Tools are prefixed with "remote_" to avoid conflicts with local filesystem tools
 */

import { type McpConfig, McpToolset } from "@iqai/adk";
import { getConfig, getRawConfig } from "../config/index.js";

/** Prefix applied to all remote filesystem tool names to distinguish from local tools */
const REMOTE_TOOL_PREFIX = "remote_";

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

	const mcpConfig: McpConfig = {
		name: "Remote Filesystem MCP Client",
		description: "Access to files on remote machine via SSH",
		transport: {
			mode: "stdio",
			command: "ssh",
			args: [
				"-o",
				"StrictHostKeyChecking=accept-new",
				"-o",
				"BatchMode=yes",
				"-i",
				remoteFsConfig.sshKeyPath,
				"-p",
				String(remoteFsConfig.sshPort),
				remoteFsConfig.sshHost,
				"npx",
				"-y",
				"@modelcontextprotocol/server-filesystem",
				...remoteFsConfig.allowedPaths,
			],
			env: { PATH: process.env.PATH || "" },
		},
		retryOptions: { maxRetries: 2, initialDelay: 500 },
		debug: getConfig().debug,
	};

	if (getConfig().debug) {
		console.log(
			`[RemoteFileSystemTools] SSH tunnel to ${remoteFsConfig.sshHost}, paths: ${remoteFsConfig.allowedPaths.join(", ")}`,
		);
	}

	const mcpToolset = new McpToolset(mcpConfig);
	const tools = await mcpToolset.getTools();

	// Prefix tool names with "remote_" to avoid collisions with local filesystem tools
	for (const tool of tools) {
		tool.name = `${REMOTE_TOOL_PREFIX}${tool.name}`;
		tool.description = `[Remote PC] ${tool.description}`;
	}

	return tools;
}
