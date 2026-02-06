/**
 * Shell Execution Tools for Agent
 * Enables the agent to execute shell commands with allowlist-based security
 */

import { exec } from "node:child_process";
import { promisify } from "node:util";
import { createTool } from "@iqai/adk";
import { z } from "zod";
import { getRawConfig } from "../config/index.js";
import { createLogger } from "../lib/logger.js";

const execAsync = promisify(exec);
const log = createLogger("Shell");

const DEFAULT_ALLOWED = [
	"cd",
	"ls",
	"pwd",
	"whoami",
	"df",
	"free",
	"ps",
	"uptime",
	"date",
	"cat",
	"head",
	"tail",
	"git status",
	"git log",
	"git diff",
	"git branch",
];

/**
 * Tool for executing shell commands
 */
export const execShellTool = createTool({
	name: "exec_shell",
	description:
		"Execute a shell command. Only commands in the allowlist can run. Use this when the user asks about system information, disk space, git status, or other shell operations.",
	schema: z.object({
		command: z.string().describe("The shell command to execute"),
	}),
	fn: async ({ command }) => {
		const config = getRawConfig();
		const configuredCommands = config.tools?.scriptRunner?.allowedCommands;
		const allowedCommands =
			configuredCommands && configuredCommands.length > 0
				? configuredCommands
				: DEFAULT_ALLOWED;

		// Check if command starts with any allowed prefix
		const isAllowed = allowedCommands.some(
			(allowed) => command === allowed || command.startsWith(`${allowed} `),
		);

		if (!isAllowed) {
			log.warn(`Blocked command: ${command}`);
			return {
				success: false,
				error: `Command not allowed. Allowed commands: ${allowedCommands.join(", ")}`,
				command,
			};
		}

		try {
			log.info(`Executing: ${command}`);
			const { stdout, stderr } = await execAsync(command, {
				timeout: 30000, // 30 second timeout
				maxBuffer: 1024 * 1024, // 1MB max output
			});
			return {
				success: true,
				stdout: stdout.trim(),
				stderr: stderr.trim(),
				command,
			};
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : "Unknown error";
			log.error(`Command failed: ${command} - ${errorMessage}`);
			return {
				success: false,
				error: errorMessage,
				command,
			};
		}
	},
});

/**
 * All shell tools bundled together
 */
export const shellTools = [execShellTool];
