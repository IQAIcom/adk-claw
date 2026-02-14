/**
 * Agent builder wrapper for ADK Claw
 * Integrates OpenRouter with ADK-TS and Memory System
 */

import {
	AgentBuilder,
	ForgetMemoryTool,
	PreloadMemoryTool,
	RecallMemoryTool,
	WriteMemoryTool,
} from "@iqai/adk";

/** Number of relevant memories to auto-inject into agent context */
const PRELOAD_MEMORY_COUNT = 5;

import { getConfig } from "../config/index.js";
import { openrouter } from "../lib/open-router.js";
import { createMemoryService } from "../memory/index.js";
import { buildSkillsPrompt } from "../skills/SkillService.js";
import {
	createDelegateTaskTool,
	getFileSystemTools,
	getRemoteFileSystemTools,
	loadPrivateTools,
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

	// Create ADK memory service
	const memoryService = createMemoryService({
		workspacePath: appConfig.workspacePath,
		apiKey: appConfig.apiKey,
		model: appConfig.model,
	});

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

	// Get remote filesystem tools (SSH tunnel, empty array when disabled)
	const remoteFileSystemTools = await getRemoteFileSystemTools();

	// Memory tools shared with subagents (no ForgetMemoryTool for safety)
	const memoryTools = [new RecallMemoryTool(), new WriteMemoryTool()];

	// Create delegate tool for spawning subagents
	const model = openrouter(appConfig.model);
	const delegateTool = createDelegateTaskTool({
		model,
		memoryService,
		toolGroups: {
			shell: shellTools,
			filesystem: fileSystemTools,
			remoteFilesystem: remoteFileSystemTools,
			memory: memoryTools,
		},
	});

	const agentName = config.soul.name.toLowerCase();

	// Build with AgentBuilder for runner capabilities
	return AgentBuilder.create(agentName)
		.withDescription(
			`${config.soul.name} - Personal AI Assistant with persistent memory`,
		)
		.withInstruction(systemPrompt)
		.withModel(model)
		.withMemory(memoryService)
		.withQuickSession({ userId: "user", appName: agentName })
		.withTools(
			...memoryTools,
			new ForgetMemoryTool(),
			new PreloadMemoryTool(PRELOAD_MEMORY_COUNT),
			...scheduleTools,
			...shellTools,
			...fileSystemTools,
			...remoteFileSystemTools,
			...privateTools,
			delegateTool,
		)
		.build();
}
