/**
 * Agent builder wrapper for ADK Claw
 * Integrates OpenRouter with ADK-TS and Memory System
 */

import { AgentBuilder, LlmAgent } from "@iqai/adk";
import { getConfig } from "../config/index.js";
import { openrouter } from "../lib/open-router.js";
import { getMemoryService } from "../memory/index.js";
import { memoryTools } from "../tools/index.js";
import {
	buildSystemPrompt,
	loadWorkspaceConfig,
	validateWorkspace,
} from "./config/agent.config.js";

/**
 * Create the main agent with workspace configuration and memory
 */
export async function createClawdAgent() {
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
	const memoryService = getMemoryService({
		workspacePath: appConfig.workspacePath,
		maxFileLines: 500,
		summaryThreshold: 100,
	});

	// Ensure memory directories exist
	await memoryService.ensureDirectories();

	// Build system prompt from workspace files
	const systemPrompt = buildSystemPrompt(config);

	// Build with AgentBuilder for runner capabilities

	return new LlmAgent({
		name: `config.soul.name.toLowerCase()`,
		description: `${config.soul.name} - Personal AI Assistant with persistent memory`,
		instruction: `systemPrompt`,
		model: openrouter(`appConfig.model`),
		tools: memoryTools,
	});

	// return AgentBuilder.create(config.soul.name.toLowerCase())
	// 	.withDescription(
	// 		`${config.soul.name} - Personal AI Assistant with persistent memory`,
	// 	)
	// 	.withInstruction(systemPrompt)
	// 	.withModel(openrouter(appConfig.model))
	// 	.withTools(...memoryTools)
	// 	.build();
}
