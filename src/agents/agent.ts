/**
 * Agent builder wrapper for Jarvis
 * Integrates OpenRouter with ADK-TS and Memory System
 */

import { AgentBuilder, LlmAgent } from "@iqai/adk";
import { env } from "../env";
import { openrouter } from "../lib/open-router";
import { getMemoryService } from "../memory";
import { memoryTools } from "../tools";
import {
	buildSystemPrompt,
	loadWorkspaceConfig,
	validateWorkspace,
} from "./config/agent.config";

/**
 * Create the main Jarvis agent with workspace configuration and memory
 */
export async function createClawdAgent() {
	// Validate workspace
	const validation = await validateWorkspace(env.WORKSPACE_PATH);
	if (!validation.valid) {
		throw new Error(
			`Invalid workspace. Missing files: ${validation.missing.join(", ")}`,
		);
	}

	// Load workspace configuration
	const config = await loadWorkspaceConfig(env.WORKSPACE_PATH);

	// Initialize memory service with workspace path
	const memoryService = getMemoryService({
		workspacePath: env.WORKSPACE_PATH,
		maxFileLines: 500,
		summaryThreshold: 100,
	});

	// Ensure memory directories exist
	await memoryService.ensureDirectories();

	if (env.ADK_DEBUG) {
		console.log(`📦 Workspace: ${env.WORKSPACE_PATH}`);
		console.log(`🤖 Agent: ${config.soul.name} v${config.soul.version}`);
		console.log(`🧠 Model: ${env.LLM_MODEL}`);
		console.log(`🧠 Memory: Enabled`);
	}

	// Build system prompt from workspace files
	const systemPrompt = buildSystemPrompt(config);

	// Create the agent using LlmAgent with OpenRouter model and memory tools
	const agent = new LlmAgent({
		name: config.soul.name.toLowerCase(),
		description: `${config.soul.name} - Personal AI Assistant with persistent memory`,
		instruction: systemPrompt,
		model: openrouter(env.LLM_MODEL),
		tools: memoryTools,
	});

	// Build with AgentBuilder for runner capabilities
	const { runner } = await AgentBuilder.create(config.soul.name.toLowerCase())
		.withDescription(
			`${config.soul.name} - Personal AI Assistant with persistent memory`,
		)
		.withInstruction(systemPrompt)
		.withModel(openrouter(env.LLM_MODEL))
		.withTools(...memoryTools)
		.build();

	return { agent, runner, config };
}
