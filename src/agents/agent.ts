/**
 * Agent builder wrapper for ADK Claw
 * Integrates OpenRouter with ADK-TS and Memory System
 */

// import { AgentBuilder } from "@iqai/adk";
// import { getConfig } from "../config/index.js";
// import { openrouter } from "../lib/open-router.js";
// import { getMemoryService } from "../memory/index.js";
// import { memoryTools } from "../tools/index.js";
// import {
// 	buildSystemPrompt,
// 	loadWorkspaceConfig,
// 	validateWorkspace,
// } from "./config/agent.config.js";

/**
 * Create the main agent with workspace configuration and memory
 */
// export async function createClawdAgent() {
// 	const appConfig = getConfig();

// 	// Validate workspace
// 	const validation = await validateWorkspace(appConfig.workspacePath);

// 	if (!validation.valid) {
// 		throw new Error(
// 			`Invalid workspace. Missing files: ${validation.missing.join(", ")}`,
// 		);
// 	}

// 	// Load workspace configuration
// 	const config = await loadWorkspaceConfig(appConfig.workspacePath);

// 	// Initialize memory service with workspace path
// 	const memoryServiceOld = getMemoryService({
// 		workspacePath: appConfig.workspacePath,
// 		maxFileLines: 500,
// 		summaryThreshold: 100,
// 	});

// 	// Ensure memory directories exist
// 	await memoryServiceOld.ensureDirectories();

// 	// Build system prompt from workspace files
// 	const systemPrompt = buildSystemPrompt(config);

// 	// Build with AgentBuilder for runner capabilities

// 	const memoryService = new MemoryService({
// 		trigger: { type: "session_end" },
// 		summarization: {
// 				provider: new LlmSummaryProvider({
// 						model: process.env.LLM_MODEL || "openrouter/openai/gpt-4o-mini",
// 				}),
// 		},
// 		embedding: {
// 				provider: new OpenAIEmbedding({ model: "text-embedding-3-small" }),
// 		},
// 		vectorStore: new InMemoryVectorStore(),
// 		searchTopK: 3,
// });

// 	return AgentBuilder.create(config.soul.name.toLowerCase())
// 		.withDescription(
// 			`${config.soul.name} - Personal AI Assistant with persistent memory`,
// 		)
// 		.withInstruction(systemPrompt)
// 		.withModel(openrouter(appConfig.model))
// 		.withTools(...memoryTools)
// 		.build();
// }

import {
	AgentBuilder,
	InMemorySessionService,
	InMemoryVectorStore,
	LlmSummaryProvider,
	MemoryService,
	OpenAIEmbedding,
	RecallMemoryTool,
} from "@iqai/adk";
import { openrouter } from "@openrouter/ai-sdk-provider";
import { getConfig } from "../config/index.js";

export async function getRootAgent() {
	const appConfig = getConfig();
	const sessionService = new InMemorySessionService();
	const memoryService = new MemoryService({
		trigger: { type: "session_end" },
		summarization: {
			provider: new LlmSummaryProvider({
				model: process.env.LLM_MODEL || "openrouter/openai/gpt-4o-mini",
			}),
		},
		embedding: {
			provider: new OpenAIEmbedding({ model: "text-embedding-3-small" }),
		},
		vectorStore: new InMemoryVectorStore(),
		searchTopK: 3,
	});

	const result = await AgentBuilder.withModel(openrouter(appConfig.model))
		.withInstruction(
			"You are a helpful assistant with memory. Use recall_memory to search past conversations when relevant.",
		)
		.withTools(new RecallMemoryTool())
		.withSessionService(sessionService, {
			appName: "memory-demo",
			userId: "user-123",
		})
		.withMemory(memoryService)
		.build();

	return { ...result, memoryService };
}
