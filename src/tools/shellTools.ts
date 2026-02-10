/**
 * Shell Execution Tools for Agent
 * Enables the agent to execute shell commands with allowlist-based security
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createTool } from "@iqai/adk";
import { z } from "zod";
import { getRawConfig } from "../config/index.js";
import { createLogger } from "../lib/logger.js";

const execFileAsync = promisify(execFile);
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
	"gh",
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

		// Parse command into program and arguments
		const parts = command.trim().split(/\s+/);
		if (parts.length === 0 || !parts[0]) {
			return { success: false, error: "Empty command.", command };
		}

		// Check allowlist: match the leading tokens against each allowed entry
		const isAllowed = allowedCommands.some((allowed) => {
			const allowedParts = allowed.split(/\s+/);
			return allowedParts.every((part, i) => parts[i] === part);
		});

		if (!isAllowed) {
			log.warn(`Blocked command: ${command}`);
			return {
				success: false,
				error: `Command not allowed. Allowed commands: ${allowedCommands.join(", ")}`,
				command,
			};
		}

		// Defense-in-depth: block shell metacharacters
		// execFile doesn't use a shell, but reject these to prevent surprises
		const metaChars = /[;&|()<>`$!]/;
		if (metaChars.test(command)) {
			log.warn(`Blocked command with metacharacters: ${command}`);
			return {
				success: false,
				error: "Command contains forbidden shell metacharacters.",
				command,
			};
		}

		const program = parts[0];
		const args = parts.slice(1);

		try {
			log.info(`Executing: ${command}`);
			const { stdout, stderr } = await execFileAsync(program, args, {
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
