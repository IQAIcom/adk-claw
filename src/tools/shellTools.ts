/**
 * Shell Execution Tools for Agent
 * Enables the agent to execute shell commands with allowlist-based security.
 * Supports chained (&&, ||, ;) and piped (|) commands via segment-based validation.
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
 * Split a command string by chain operators (&&, ||, ;) respecting quotes.
 * Returns the individual chain segments as trimmed strings.
 */
function splitChain(command: string): string[] {
	const segments: string[] = [];
	let current = "";
	let quoteChar: string | null = null;
	let i = 0;

	while (i < command.length) {
		const ch = command[i];

		// Track quote state
		if ((ch === '"' || ch === "'") && !quoteChar) {
			quoteChar = ch;
			current += ch;
			i++;
			continue;
		}
		if (ch === quoteChar) {
			quoteChar = null;
			current += ch;
			i++;
			continue;
		}

		// Only split outside quotes
		if (!quoteChar) {
			// Check for && or ||
			if (
				(ch === "&" && command[i + 1] === "&") ||
				(ch === "|" && command[i + 1] === "|")
			) {
				segments.push(current.trim());
				current = "";
				i += 2;
				continue;
			}
			// Check for ;
			if (ch === ";") {
				segments.push(current.trim());
				current = "";
				i++;
				continue;
			}
		}

		current += ch;
		i++;
	}

	const last = current.trim();
	if (last) segments.push(last);
	return segments;
}

/**
 * Split a chain segment by pipe (|) respecting quotes.
 * Does NOT split on |& (stderr pipe — that gets caught by dangerous pattern check).
 */
function splitPipeline(segment: string): string[] {
	const parts: string[] = [];
	let current = "";
	let quoteChar: string | null = null;
	let i = 0;

	while (i < segment.length) {
		const ch = segment[i];

		if ((ch === '"' || ch === "'") && !quoteChar) {
			quoteChar = ch;
			current += ch;
			i++;
			continue;
		}
		if (ch === quoteChar) {
			quoteChar = null;
			current += ch;
			i++;
			continue;
		}

		if (!quoteChar && ch === "|") {
			// |& is dangerous, don't split — let hasDangerousPatterns catch it
			if (segment[i + 1] === "&") {
				current += ch;
				i++;
				continue;
			}
			parts.push(current.trim());
			current = "";
			i++;
			continue;
		}

		current += ch;
		i++;
	}

	const last = current.trim();
	if (last) parts.push(last);
	return parts;
}

/**
 * Check a single atomic command segment for dangerous patterns.
 * These are blocked regardless of allowlist status.
 */
function hasDangerousPatterns(segment: string): string | null {
	// Strip content inside quotes to avoid false positives
	const stripped = segment.replace(
		/(?:"(?:[^"\\]|\\.)*"|'[^']*')/g,
		"__QUOTED__",
	);

	// Command substitution: $(...) or backticks
	if (/\$\(/.test(stripped) || /`/.test(stripped)) {
		return "Command substitution ($() or backticks) is not allowed.";
	}

	// Redirects: >, >>, <
	if (/[<>]/.test(stripped)) {
		return "Redirects (>, >>, <) are not allowed.";
	}

	// Stderr pipe: |&
	if (/\|&/.test(stripped)) {
		return "Stderr pipe (|&) is not allowed.";
	}

	// Subshells: ( or )
	if (/[()]/.test(stripped)) {
		return "Subshells are not allowed.";
	}

	// Background execution: trailing &  (but not && which is already split out)
	if (/&\s*$/.test(stripped)) {
		return "Background execution (&) is not allowed.";
	}

	// Newlines
	if (/\n/.test(segment)) {
		return "Multi-line commands are not allowed.";
	}

	return null;
}

/**
 * Check if an atomic command (no chains/pipes) is allowed.
 */
function isCommandAllowed(
	atomicCmd: string,
	allowedCommands: string[],
): boolean {
	const parts = atomicCmd.trim().split(/\s+/);
	if (parts.length === 0 || !parts[0]) return false;

	return allowedCommands.some((allowed) => {
		const allowedParts = allowed.split(/\s+/);
		return allowedParts.every((part, i) => parts[i] === part);
	});
}

/**
 * Validate a full command string (may contain chains and pipes).
 * Returns { valid: true } or { valid: false, error: string }.
 */
function validateCommand(
	command: string,
	allowedCommands: string[],
): { valid: true } | { valid: false; error: string } {
	const chainSegments = splitChain(command);

	if (chainSegments.length === 0) {
		return { valid: false, error: "Empty command." };
	}

	for (const segment of chainSegments) {
		if (!segment) {
			return { valid: false, error: "Empty command segment." };
		}

		const pipeSegments = splitPipeline(segment);

		for (const atomic of pipeSegments) {
			if (!atomic) {
				return { valid: false, error: "Empty pipe segment." };
			}

			// Check dangerous patterns first
			const dangerResult = hasDangerousPatterns(atomic);
			if (dangerResult) {
				return { valid: false, error: dangerResult };
			}

			// Check allowlist
			if (!isCommandAllowed(atomic, allowedCommands)) {
				const cmdName = atomic.trim().split(/\s+/)[0];
				return {
					valid: false,
					error: `Command "${cmdName}" is not allowed. Allowed commands: ${allowedCommands.join(", ")}`,
				};
			}
		}
	}

	return { valid: true };
}

/**
 * Determine if a command needs shell execution (contains chains or pipes).
 */
function needsShell(command: string): boolean {
	let quoteChar: string | null = null;
	for (let i = 0; i < command.length; i++) {
		const ch = command[i];
		if ((ch === '"' || ch === "'") && !quoteChar) {
			quoteChar = ch;
			continue;
		}
		if (ch === quoteChar) {
			quoteChar = null;
			continue;
		}
		if (!quoteChar) {
			if (
				(ch === "&" && command[i + 1] === "&") ||
				(ch === "|" && command[i + 1] === "|") ||
				ch === ";" ||
				ch === "|"
			) {
				return true;
			}
		}
	}
	return false;
}

/**
 * Tool for executing shell commands
 */
export const execShellTool = createTool({
	name: "exec_shell",
	description:
		"Execute a shell command. Only commands in the allowlist can run. Supports chaining (&&, ||, ;) and piping (|) — each segment is validated independently. Use this when the user asks about system information, disk space, git status, or other shell operations.",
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

		const trimmed = command.trim();
		if (!trimmed) {
			return { success: false, error: "Empty command.", command };
		}

		// Validate all segments against allowlist and dangerous patterns
		const result = validateCommand(trimmed, allowedCommands);
		if (!result.valid) {
			log.warn(`Blocked command: ${command} — ${result.error}`);
			return { success: false, error: result.error, command };
		}

		try {
			log.info(`Executing: ${command}`);

			let stdout: string;
			let stderr: string;

			if (needsShell(trimmed)) {
				// Chained/piped commands need a shell to interpret operators
				const execResult = await execFileAsync("sh", ["-c", trimmed], {
					timeout: 30000,
					maxBuffer: 1024 * 1024,
				});
				stdout = execResult.stdout;
				stderr = execResult.stderr;
			} else {
				// Simple command — use execFile directly (no shell, safer)
				const parts = trimmed.split(/\s+/);
				const program = parts[0];
				const args = parts.slice(1);
				const execResult = await execFileAsync(program, args, {
					timeout: 30000,
					maxBuffer: 1024 * 1024,
				});
				stdout = execResult.stdout;
				stderr = execResult.stderr;
			}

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
