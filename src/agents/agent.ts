/**
 * Agent builder wrapper for Jarvis
 * Integrates OpenRouter with ADK-TS
 */

import { AgentBuilder, LlmAgent } from "@iqai/adk";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  loadWorkspaceConfig,
  buildSystemPrompt,
  validateWorkspace,
} from "./config/agent.config";
import type { WorkspaceConfig } from "../types";
import { env } from "../env";

// Initialize OpenRouter provider
export const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
});

export interface ClawdAgentConfig {
  workspacePath?: string;
  model?: string;
  debug?: boolean;
}

export interface ClawdAgentResult {
  agent: LlmAgent;
  runner: {
    ask: (message: string) => Promise<string>;
  };
  config: WorkspaceConfig;
}

/**
 * Create the main Jarvis agent with workspace configuration
 */
export async function createClawdAgent(
): Promise<ClawdAgentResult> {

  // Validate workspace
  const validation = await validateWorkspace(env.WORKSPACE_PATH);
  if (!validation.valid) {
    throw new Error(
      `Invalid workspace. Missing files: ${validation.missing.join(", ")}`,
    );
  }

  // Load workspace configuration
  const config = await loadWorkspaceConfig(env.WORKSPACE_PATH);

  if (env.ADK_DEBUG) {
    console.log(`📦 Workspace: ${env.WORKSPACE_PATH}`);
    console.log(`🤖 Agent: ${config.soul.name} v${config.soul.version}`);
    console.log(`🧠 Model: ${env.LLM_MODEL}`);
  }

  // Build system prompt from workspace files
  const systemPrompt = buildSystemPrompt(config);

  // Create the agent using LlmAgent with OpenRouter model
  const agent = new LlmAgent({
    name: config.soul.name.toLowerCase(),
    description: `${config.soul.name} - Personal AI Assistant`,
    instruction: systemPrompt,
    model: openrouter(env.LLM_MODEL),
  });

  // Build with AgentBuilder for runner capabilities
  const { runner } = await AgentBuilder.create(config.soul.name.toLowerCase())
    .withDescription(`${config.soul.name} - Personal AI Assistant`)
    .withInstruction(systemPrompt)
    .withModel(openrouter(env.LLM_MODEL))
    .build();

  return { agent, runner, config };
}
