/**
 * Configuration loader for ADK Claw
 * Reads from .adk-claw/config.json
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const CONFIG_PATH = join(process.cwd(), ".adk-claw", "config.json");

/**
 * Config file schema matching what CLI generates
 */
const configFileSchema = z.object({
	meta: z.object({
		version: z.string(),
		createdAt: z.string(),
		lastUpdatedAt: z.string(),
	}),
	auth: z.object({
		provider: z.string(),
		model: z.string(),
		apiKey: z.string(),
	}),
	agent: z.object({
		name: z.string(),
		workspace: z.string(),
		heartbeat: z.object({
			enabled: z.boolean(),
			interval: z.string(),
		}),
	}),
	channels: z.object({
		telegram: z.object({
			enabled: z.boolean(),
			botToken: z.string(),
			dmPolicy: z.string(),
			pairedUsers: z.array(z.string()),
		}),
	}),
	tools: z.object({
		fileSystem: z.object({
			enabled: z.boolean(),
			allowedPaths: z.array(z.string()),
		}),
		scriptRunner: z.object({
			enabled: z.boolean(),
			allowedCommands: z.array(z.string()),
		}),
	}),
	skills: z.object({
		enabled: z.boolean(),
		directory: z.string(),
		installed: z.array(z.string()),
	}),
	memory: z.object({
		enabled: z.boolean(),
		provider: z.string(),
	}),
	cron: z.object({
		enabled: z.boolean(),
		jobs: z.array(z.unknown()),
	}),
});

export type ConfigFile = z.infer<typeof configFileSchema>;

/**
 * Runtime config interface (what the app uses)
 */
export interface AppConfig {
	debug: boolean;

	// Auth
	apiKey: string;
	model: string;
	provider: string;

	// Agent
	agentName: string;
	workspacePath: string;

	// Telegram
	telegramEnabled: boolean;
	telegramBotToken: string;

	// Features
	memoryEnabled: boolean;
	skillsEnabled: boolean;
	cronEnabled: boolean;
}

/**
 * Load and parse config file
 */
function loadConfigFile(): ConfigFile {
	if (!existsSync(CONFIG_PATH)) {
		throw new Error(
			`Config not found at ${CONFIG_PATH}\nRun 'adk-claw init' to set up your project.`,
		);
	}

	const raw = readFileSync(CONFIG_PATH, "utf-8");
	const json = JSON.parse(raw);
	return configFileSchema.parse(json);
}

/**
 * Transform config file to app config
 */
function toAppConfig(file: ConfigFile): AppConfig {
	const workspacePath = file.agent.workspace.startsWith(".")
		? join(process.cwd(), file.agent.workspace)
		: file.agent.workspace;

	return {
		debug: process.env.ADK_DEBUG === "true",

		// Auth
		apiKey: file.auth.apiKey,
		model: file.auth.model,
		provider: file.auth.provider,

		// Agent
		agentName: file.agent.name,
		workspacePath,

		// Telegram
		telegramEnabled: file.channels.telegram.enabled,
		telegramBotToken: file.channels.telegram.botToken,

		// Features
		memoryEnabled: file.memory.enabled,
		skillsEnabled: file.skills.enabled,
		cronEnabled: file.cron.enabled,
	};
}

/**
 * Cached config instance
 */
let configInstance: AppConfig | null = null;

/**
 * Get the application config
 * Loads from .adk-claw/config.json on first call, then caches
 */
export function getConfig(): AppConfig {
	if (!configInstance) {
		const file = loadConfigFile();
		configInstance = toAppConfig(file);
	}
	return configInstance;
}

/**
 * Get raw config file (for advanced use cases)
 */
export function getRawConfig(): ConfigFile {
	return loadConfigFile();
}

/**
 * Check if config exists
 */
export function configExists(): boolean {
	return existsSync(CONFIG_PATH);
}

/**
 * Check if a user is paired
 */
export function isPairedUser(userId: string): boolean {
	if (!existsSync(CONFIG_PATH)) {
		return false;
	}

	try {
		const raw = readFileSync(CONFIG_PATH, "utf-8");
		const config = JSON.parse(raw);
		const pairedUsers = config.channels?.telegram?.pairedUsers || [];

		// If no users paired, allow all (first user will be auto-paired)
		if (pairedUsers.length === 0) {
			return true;
		}

		return pairedUsers.includes(userId);
	} catch {
		return false;
	}
}

/**
 * Add a user to the paired users list
 */
export function addPairedUser(userId: string): void {
	if (!existsSync(CONFIG_PATH)) {
		return;
	}

	const raw = readFileSync(CONFIG_PATH, "utf-8");
	const config = JSON.parse(raw);

	if (!config.channels?.telegram?.pairedUsers) {
		config.channels = config.channels || {};
		config.channels.telegram = config.channels.telegram || {};
		config.channels.telegram.pairedUsers = [];
	}

	if (!config.channels.telegram.pairedUsers.includes(userId)) {
		config.channels.telegram.pairedUsers.push(userId);
		config.meta.lastUpdatedAt = new Date().toISOString();
		writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
	}
}

/**
 * Remove a user from the paired users list
 */
export function removePairedUser(userId: string): void {
	if (!existsSync(CONFIG_PATH)) {
		return;
	}

	const raw = readFileSync(CONFIG_PATH, "utf-8");
	const config = JSON.parse(raw);

	if (config.channels?.telegram?.pairedUsers) {
		config.channels.telegram.pairedUsers =
			config.channels.telegram.pairedUsers.filter((u: string) => u !== userId);
		config.meta.lastUpdatedAt = new Date().toISOString();
		writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
	}
}

/**
 * Get list of paired users
 */
export function getPairedUsers(): string[] {
	if (!existsSync(CONFIG_PATH)) {
		return [];
	}

	try {
		const raw = readFileSync(CONFIG_PATH, "utf-8");
		const config = JSON.parse(raw);
		return config.channels?.telegram?.pairedUsers || [];
	} catch {
		return [];
	}
}
