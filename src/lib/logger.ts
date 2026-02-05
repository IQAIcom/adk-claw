/**
 * File-based logger with daily rotation
 * Logs to .adk-claw/logs/YYYY-MM-DD.log
 */

import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export type LogLevel = "debug" | "info" | "warn" | "error";

const LOG_LEVELS: Record<LogLevel, number> = {
	debug: 0,
	info: 1,
	warn: 2,
	error: 3,
};

/** Minimum level to write to file (info+) */
const FILE_LOG_LEVEL: LogLevel = "info";

/** Check if debug mode is enabled */
function isDebugMode(): boolean {
	return process.env.ADK_DEBUG === "true";
}

/**
 * Get logs directory path
 */
export function getLogsDir(): string {
	return join(process.cwd(), ".adk-claw", "logs");
}

/**
 * Ensure logs directory exists
 */
function ensureLogsDir(): void {
	const dir = getLogsDir();
	if (!existsSync(dir)) {
		mkdirSync(dir, { recursive: true });
	}
}

/**
 * Get today's log file path
 */
function getLogFilePath(): string {
	const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
	return join(getLogsDir(), `${today}.log`);
}

/**
 * Format timestamp for log entries
 */
function formatTimestamp(): string {
	return new Date().toISOString();
}

/**
 * Format a log entry
 */
function formatLogEntry(
	level: LogLevel,
	message: string,
	context?: string,
): string {
	const timestamp = formatTimestamp();
	const levelStr = level.toUpperCase().padEnd(5);
	const contextStr = context ? `[${context}] ` : "";
	return `${timestamp} ${levelStr} ${contextStr}${message}`;
}

/**
 * Write to log file
 */
function writeToFile(entry: string): void {
	try {
		ensureLogsDir();
		const logPath = getLogFilePath();
		appendFileSync(logPath, entry + "\n");
	} catch {
		// Silently fail if we can't write to log file
		// Don't want logging failures to crash the app
	}
}

/**
 * Write to console with appropriate formatting
 */
function writeToConsole(level: LogLevel, message: string): void {
	switch (level) {
		case "debug":
			if (isDebugMode()) {
				console.debug(message);
			}
			break;
		case "info":
			console.log(message);
			break;
		case "warn":
			console.warn(message);
			break;
		case "error":
			console.error(message);
			break;
	}
}

/**
 * Core logging function
 */
function log(level: LogLevel, message: string, context?: string): void {
	const entry = formatLogEntry(level, message, context);

	// Always write to console (respecting debug mode for debug level)
	writeToConsole(level, entry);

	// Write to file if level is info or higher
	if (LOG_LEVELS[level] >= LOG_LEVELS[FILE_LOG_LEVEL]) {
		writeToFile(entry);
	}
}

/**
 * Logger instance with context support
 */
export interface Logger {
	debug(message: string): void;
	info(message: string): void;
	warn(message: string): void;
	error(message: string): void;
}

/**
 * Create a logger with optional context prefix
 */
export function createLogger(context?: string): Logger {
	return {
		debug: (message: string) => log("debug", message, context),
		info: (message: string) => log("info", message, context),
		warn: (message: string) => log("warn", message, context),
		error: (message: string) => log("error", message, context),
	};
}

/**
 * Default logger without context
 */
export const logger = createLogger();
