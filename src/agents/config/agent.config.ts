/**
 * Configuration loader for workspace files
 * Handles loading and parsing of SOUL.md, AGENTS.md, USER.md
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import matter from "gray-matter";
import { configExists, getConfig } from "../../config/index.js";
import { buildSkillsPrompt } from "../../skills/SkillService.js";
import type {
	AgentsConfig,
	SoulConfig,
	UserConfig,
	WorkspaceConfig,
} from "../../types/index.js";

function getDefaultWorkspace(): string {
	if (configExists()) {
		return getConfig().workspacePath;
	}
	return path.join(process.cwd(), ".adk-claw", "workspace");
}

/**
 * Load and parse a markdown file with frontmatter
 */
async function loadMarkdownFile(filePath: string): Promise<{
	data: Record<string, unknown>;
	content: string;
}> {
	try {
		const fileContent = await fs.readFile(filePath, "utf-8");
		const { data, content } = matter(fileContent);
		return { data, content: content.trim() };
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			console.warn(`File not found: ${filePath}`);
			return { data: {}, content: "" };
		}
		throw error;
	}
}

/**
 * Load SOUL.md configuration
 */
export async function loadSoul(
	workspacePath: string = getDefaultWorkspace(),
): Promise<SoulConfig> {
	const filePath = path.join(workspacePath, "SOUL.md");
	const { data, content } = await loadMarkdownFile(filePath);

	return {
		name: (data.name as string) || "Jarvis",
		version: (data.version as string) || "1.0.0",
		content,
		instruction: buildInstruction(content, data),
	};
}

/**
 * Build the agent instruction from SOUL.md content
 */
function buildInstruction(
	content: string,
	data: Record<string, unknown>,
): string {
	const name = (data.name as string) || "Jarvis";
	return `You are ${name}, a personal AI assistant.

${content}

Remember: Your memory files in the workspace/memory/ directory ARE your memory. Read them at the start of sessions and update them as you learn new information.`;
}

/**
 * Load AGENTS.md configuration
 */
export async function loadAgentsConfig(
	workspacePath: string = getDefaultWorkspace(),
): Promise<AgentsConfig> {
	const filePath = path.join(workspacePath, "AGENTS.md");
	const { data, content } = await loadMarkdownFile(filePath);

	return {
		workspace: (data.workspace as string) || "default",
		created: (data.created as string) || new Date().toISOString().split("T")[0],
		content,
	};
}

/**
 * Load USER.md configuration
 */
export async function loadUserConfig(
	workspacePath: string = getDefaultWorkspace(),
): Promise<UserConfig> {
	const filePath = path.join(workspacePath, "USER.md");
	const { data, content } = await loadMarkdownFile(filePath);

	return {
		user: (data.user as string) || "default",
		created: (data.created as string) || new Date().toISOString().split("T")[0],
		content,
	};
}

/**
 * Load all workspace configuration files
 */
export async function loadWorkspaceConfig(
	workspacePath: string = getDefaultWorkspace(),
): Promise<WorkspaceConfig> {
	const [soul, agents, user] = await Promise.all([
		loadSoul(workspacePath),
		loadAgentsConfig(workspacePath),
		loadUserConfig(workspacePath),
	]);

	return {
		soul,
		agents,
		user,
		workspacePath,
	};
}

/**
 * Build the full system prompt from workspace configuration
 */
export function buildSystemPrompt(config: WorkspaceConfig): string {
	const parts: string[] = [config.soul.instruction];

	if (config.agents.content) {
		parts.push(`\n## Workspace Context\n${config.agents.content}`);
	}

	if (config.user.content) {
		parts.push(`\n## User Profile\n${config.user.content}`);
	}

	// Add memory system instructions
	parts.push(`
## Memory System

You have access to a persistent memory system. USE IT ACTIVELY:

**Available Memory Tools:**
- \`read_memory\`: Read from facts, preferences, context, or recent_conversations
- \`write_memory\`: Write to facts, preferences, or context (append/update/replace)
- \`search_memory\`: Search across all memory for relevant information
- \`get_conversations\`: Retrieve recent conversation history

**Memory Guidelines:**
1. At the START of conversations, read relevant memory (facts, preferences, context)
2. When you learn something new about the user, SAVE it to facts or preferences
3. Update context when the user's current focus changes
4. Search memory when you need to recall something specific
5. Your memory persists across sessions - use it to build continuity

**Memory Files:**
- \`facts\`: Long-term facts about the user and world
- \`preferences\`: User preferences and settings
- \`context\`: Current focus, active projects, state
- \`recent_conversations\`: Past chat history (read-only)`);

	return parts.join("\n");
}

/**
 * Build the full system prompt with skills included (async version)
 */
export async function buildSystemPromptWithSkills(
	config: WorkspaceConfig,
): Promise<string> {
	const basePrompt = buildSystemPrompt(config);
	const skillsPrompt = await buildSkillsPrompt(config.workspacePath);

	if (skillsPrompt) {
		return `${basePrompt}\n\n${skillsPrompt}`;
	}

	return basePrompt;
}

/**
 * Check if workspace exists and has required files
 */
export async function validateWorkspace(
	workspacePath: string = getDefaultWorkspace(),
): Promise<{
	valid: boolean;
	missing: string[];
}> {
	const requiredFiles = ["SOUL.md", "AGENTS.md", "USER.md"];
	const missing: string[] = [];

	for (const file of requiredFiles) {
		const filePath = path.join(workspacePath, file);
		try {
			await fs.access(filePath);
		} catch {
			missing.push(file);
		}
	}

	return {
		valid: missing.length === 0,
		missing,
	};
}
