/**
 * Configuration loader for ADK Claw
 * Reads from .adk-claw/config.json
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const CONFIG_PATH = join(process.cwd(), ".adk-claw", "config.json");

const cronJobSchema = z.object({
	id: z.string(),
	cron: z.string().optional(),
	intervalMs: z.number().optional(),
	input: z.string(),
	enabled: z.boolean().optional().default(true),
	maxExecutions: z.number().optional(),
	executionCount: z.number().optional().default(0),
});

export type CronJobConfig = z.infer<typeof cronJobSchema>;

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
		discord: z
			.object({
				enabled: z.boolean(),
				userToken: z.string(),
			})
			.optional()
			.default({ enabled: false, userToken: "" }),
		github: z
			.object({
				enabled: z.boolean(),
				token: z.string(),
			})
			.optional()
			.default({ enabled: false, token: "" }),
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
		remoteFileSystem: z
			.object({
				enabled: z.boolean(),
				sshHost: z.string(),
				sshKeyPath: z.string(),
				sshPort: z.number().default(22),
				allowedPaths: z.array(z.string()),
			})
			.optional()
			.default({
				enabled: false,
				sshHost: "",
				sshKeyPath: "",
				sshPort: 22,
				allowedPaths: [],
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
		jobs: z.array(cronJobSchema),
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

	// Discord
	discordEnabled: boolean;
	discordUserToken: string;

	// GitHub
	githubEnabled: boolean;
	githubToken: string;

	// Remote Filesystem
	remoteFileSystemEnabled: boolean;

	// Features
	memoryEnabled: boolean;
	skillsEnabled: boolean;
	cronEnabled: boolean;
	cronJobs: CronJobConfig[];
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

		// Discord
		discordEnabled: file.channels.discord?.enabled ?? false,
		discordUserToken: file.channels.discord?.userToken ?? "",

		// GitHub
		githubEnabled: file.channels.github?.enabled ?? false,
		githubToken: file.channels.github?.token ?? "",

		// Remote Filesystem
		remoteFileSystemEnabled: file.tools.remoteFileSystem?.enabled ?? false,

		// Features
		memoryEnabled: file.memory.enabled,
		skillsEnabled: file.skills.enabled,
		cronEnabled: file.cron.enabled,
		cronJobs: file.cron.jobs,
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
 * Add a skill to the installed array in config
 */
export function addInstalledSkill(skillName: string): void {
	if (!existsSync(CONFIG_PATH)) {
		return;
	}

	const raw = readFileSync(CONFIG_PATH, "utf-8");
	const config = JSON.parse(raw);

	if (!config.skills) {
		config.skills = {
			enabled: true,
			directory: ".adk-claw/workspace/skills",
			installed: [],
		};
	}
	if (!Array.isArray(config.skills.installed)) {
		config.skills.installed = [];
	}

	if (!config.skills.installed.includes(skillName)) {
		config.skills.installed.push(skillName);
		config.meta = config.meta || {};
		config.meta.lastUpdatedAt = new Date().toISOString();
		writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
	}
}

/**
 * Remove a skill from the installed array in config
 */
export function removeInstalledSkill(skillName: string): void {
	if (!existsSync(CONFIG_PATH)) {
		return;
	}

	const raw = readFileSync(CONFIG_PATH, "utf-8");
	const config = JSON.parse(raw);

	if (!config.skills?.installed) {
		return;
	}

	config.skills.installed = config.skills.installed.filter(
		(s: string) => s !== skillName,
	);
	config.meta = config.meta || {};
	config.meta.lastUpdatedAt = new Date().toISOString();
	writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}

/**
 * Get list of installed skills from config
 */
export function getInstalledSkills(): string[] {
	if (!existsSync(CONFIG_PATH)) {
		return [];
	}

	try {
		const raw = readFileSync(CONFIG_PATH, "utf-8");
		const config = JSON.parse(raw);
		return config.skills?.installed || [];
	} catch {
		return [];
	}
}
