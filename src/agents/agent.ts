/**
 * Agent builder wrapper for ADK Claw
 * Integrates OpenRouter with ADK-TS and Memory System
 */

import { AgentBuilder } from "@iqai/adk";
import { getConfig } from "../config/index.js";
import { openrouter } from "../lib/open-router.js";
import { getMemoryService } from "../memory/index.js";
import { buildSkillsPrompt } from "../skills/SkillService.js";
import {
	getFileSystemTools,
	loadPrivateTools,
	memoryTools,
	scheduleTools,
	shellTools,
} from "../tools/index.js";
import type { RuntimeInfo } from "../types/index.js";
import {
	buildSystemPrompt,
	loadWorkspaceConfig,
	validateWorkspace,
} from "./config/agent.config.js";

export interface CreateAgentOptions {
	/** Channel the agent is running on (e.g., 'telegram', 'cli') */
	channel?: string;
}

/**
 * Create the main agent with workspace configuration and memory
 */
export async function createClawdAgent(options: CreateAgentOptions = {}) {
	const appConfig = getConfig();

	// Validate workspace
	const validation = await validateWorkspace(appConfig.workspacePath);

	if (!validation.valid) {
		throw new Error(
			`Invalid workspace. Missing files: ${validation.missing.join(", ")}`,
		);
	}

	// Load workspace configuration
	const config = await loadWorkspaceConfig(appConfig.workspacePath);

	// Initialize memory service with workspace path
	const memoryServiceOld = getMemoryService({
		workspacePath: appConfig.workspacePath,
		maxFileLines: 500,
		summaryThreshold: 100,
	});

	// Ensure memory directories exist
	await memoryServiceOld.ensureDirectories();

	// Build runtime info for system prompt
	const runtime: RuntimeInfo = {
		channel: options.channel,
		model: appConfig.model,
	};

	// Build system prompt from workspace files with runtime context
	let systemPrompt = buildSystemPrompt(config, runtime);

	// Append installed skills to the system prompt
	const skillsPrompt = await buildSkillsPrompt(appConfig.workspacePath);
	if (skillsPrompt) {
		systemPrompt += `\n\n${skillsPrompt}`;
	}

	// Load private (gitignored) tools dynamically
	const privateTools = await loadPrivateTools();

	// Get filesystem tools for workspace access
	const fileSystemTools = await getFileSystemTools();

	// Build with AgentBuilder for runner capabilities
	return AgentBuilder.create(config.soul.name.toLowerCase())
		.withDescription(
			`${config.soul.name} - Personal AI Assistant with persistent memory`,
		)
		.withInstruction(systemPrompt)
		.withModel(openrouter(appConfig.model))
		.withTools(
			...memoryTools,
			...scheduleTools,
			...shellTools,
			...fileSystemTools,
			...privateTools,
		)
		.build();
}
