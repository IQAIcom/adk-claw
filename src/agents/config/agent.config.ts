/**
 * Configuration loader for workspace files
 * Handles loading and parsing of SOUL.md, AGENTS.md, USER.md
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import matter from "gray-matter";
import { configExists, getConfig, getRawConfig } from "../../config/index.js";
import { HEARTBEAT_OK, SILENT_REPLY_TOKEN } from "../../lib/tokens.js";
import { buildSkillsPrompt } from "../../skills/SkillService.js";
import type {
	AgentsConfig,
	RuntimeInfo,
	SoulConfig,
	SystemPromptParams,
	UserConfig,
	WorkspaceConfig,
} from "../../types/index.js";

/** Maximum characters for bootstrap file content before truncation */
const MAX_BOOTSTRAP_CHARS = 65536;

function getDefaultWorkspace(): string {
	if (configExists()) {
		return getConfig().workspacePath;
	}
	return path.join(process.cwd(), ".adk-claw", "workspace");
}

/**
 * Truncate content that exceeds the maximum bootstrap size
 * Uses 70% head / 20% tail ratio with truncation notice in middle
 */
function truncateContent(content: string, filename: string): string {
	if (content.length <= MAX_BOOTSTRAP_CHARS) return content;

	const headRatio = 0.7;
	const tailRatio = 0.2;
	const headChars = Math.floor(MAX_BOOTSTRAP_CHARS * headRatio);
	const tailChars = Math.floor(MAX_BOOTSTRAP_CHARS * tailRatio);

	const head = content.slice(0, headChars);
	const tail = content.slice(-tailChars);

	return `${head}\n\n[...truncated, read ${filename} for full content...]\n\n${tail}`;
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

Remember: You have persistent memory powered by semantic search. Relevant memories are auto-preloaded into your context. Use write_memory to save important information and recall_memory to search for specifics.`;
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

// ============================================================================
// Section Builders - Modular prompt section generators
// ============================================================================

/**
 * Build the tools summary section
 */
function buildToolsSection(): string {
	return `## Available Tools

Tool names are case-sensitive. Call tools exactly as listed.

**Memory Tools:**
- \`recall_memory\`: Search memories by query. Uses semantic search (embeddings) + keyword matching. Returns relevant memories with summaries, key facts, and entities.
- \`write_memory\`: Explicitly store a memory. Accepts \`content\` (string), optional \`category\` (e.g. "facts", "preferences", "context"), and optional \`keyFacts\` (string array). Use categories to organize memories.
- \`forget_memory\`: Delete memories by query or IDs. Requires \`confirmDelete: true\`.
- Relevant memories are also **auto-preloaded** into context at the start of each request.

**Workspace File Tools:**
- \`read_file\`: Read any file in the workspace directory
- \`write_file\`: Write/create any file in the workspace directory
- \`list_directory\`: List files and directories in the workspace
- \`search_files\`: Search for files by name or content in the workspace
- \`get_file_info\`: Get metadata about files (size, modified date, etc.)
- \`create_directory\`: Create new directories in the workspace
- \`move_file\`: Move or rename files/directories in the workspace

You have FULL read/write access to the workspace directory. Use these tools to manage skills, user files, and any workspace content.

**Shell Tool:**
- \`exec_shell\`: Execute shell commands. Only allowlisted command prefixes are permitted (e.g. \`git log\`, \`git status\`, \`git diff\`, \`git branch\`, \`ls\`, \`ps\`, \`date\`, \`gh\`).
  - Extra flags/arguments ARE allowed: \`git log --author=Marvel --since=yesterday --oneline\` works because \`git log\` is allowlisted.
  - Avoid shell metacharacters (\`; & | $ !\`). Use simple commands without pipes or chaining.
  - For dates with spaces, use dotted format: \`--since=2.days.ago\` instead of \`--since="2 days ago"\`.
  - \`gh\` (GitHub CLI) is available for GitHub API queries: PRs, issues, commits, etc.
${buildRemoteFileSystemSection()}`;
}

/**
 * Build the remote filesystem tools section (only when enabled)
 */
function buildRemoteFileSystemSection(): string {
	try {
		const rawConfig = getRawConfig();
		const remoteFsConfig = rawConfig.tools.remoteFileSystem;
		if (!remoteFsConfig?.enabled) return "";

		const host = remoteFsConfig.sshHost;
		const paths = remoteFsConfig.allowedPaths.join(", ");

		return `\n**Remote PC Tools (via SSH to \`${host}\`):**
- These tools access files on the user's *remote machine* over SSH — they are NOT local workspace tools.
- Remote host: \`${host}\` | Accessible paths: \`${paths}\`
- All remote tools are prefixed with \`remote_\`: \`remote_read_file\`, \`remote_write_file\`, \`remote_list_directory\`, \`remote_search_files\`, \`remote_get_file_info\`, \`remote_create_directory\`, \`remote_move_file\`
- When the user asks about files on "my PC", "my computer", "my desktop", or "remote machine", use these \`remote_*\` tools — NOT the local workspace tools.
- The remote tools operate on the remote machine's filesystem at the allowed paths listed above.`;
	} catch {
		return "";
	}
}

/**
 * Build the tool call style guidance section
 */
function buildToolCallStyleSection(): string {
	return `## Tool Call Style

Default: do not narrate routine, low-risk tool calls (just call the tool).
Narrate only when it helps: multi-step work, complex problems, sensitive actions (e.g., deletions), or when the user explicitly asks.
Keep narration brief and value-dense; avoid repeating obvious steps.`;
}

/**
 * Build the memory system section
 */
function buildMemorySection(): string {
	return `## Memory System

You have access to a persistent memory system with semantic search. USE IT ACTIVELY:

**Memory Guidelines:**
1. Relevant memories are **auto-preloaded** into your context — you don't need to manually recall at session start
2. When you learn something new about the user, SAVE it with \`write_memory\` using an appropriate \`category\`:
   - \`"facts"\`: Long-term facts about the user and world
   - \`"preferences"\`: User preferences and settings
   - \`"context"\`: Current focus, active projects, state
3. Include \`keyFacts\` array when writing memories to improve future recall
4. Use \`recall_memory\` to search for specific information when needed
5. Your memory persists across sessions — use it to build continuity
6. Sessions are automatically saved to memory when ended`;
}

/**
 * Build the runtime info section
 */
function buildRuntimeSection(runtime?: RuntimeInfo): string {
	if (!runtime) return "";

	const parts: string[] = [];
	if (runtime.channel) parts.push(`Channel: ${runtime.channel}`);
	if (runtime.model) parts.push(`Model: ${runtime.model}`);
	if (runtime.timezone) parts.push(`Timezone: ${runtime.timezone}`);

	if (parts.length === 0) return "";

	return `## Runtime

${parts.join(" | ")}`;
}

/**
 * Build the task delegation section
 */
function buildDelegateSection(): string {
	return `## Task Delegation

You can spawn subagents to handle tasks using \`delegate_task\`. Each subagent runs independently with its own instruction and returns results.

**When to delegate:**
- Research/investigation requiring multiple tool calls
- Parallel independent tasks (call delegate_task multiple times in one turn)
- Tasks that benefit from focused, specialized instructions

**Parameters:**
- \`tasks\`: Array of task objects. All tasks in the array run in parallel. Each task has:
  - \`task\`: What the subagent should accomplish
  - \`instruction\`: Role and approach for the subagent (be specific)
  - \`tools\`: Which tool groups it needs: shell, filesystem, memory

**Tips:**
- Give clear, focused instructions — subagents work best with specific goals
- For parallel work, put multiple tasks in the \`tasks\` array — they execute concurrently
- Subagents cannot see your conversation history — include necessary context in the task`;
}

/**
 * Build the safety section
 */
function buildSafetySection(): string {
	return `## Safety

You have no independent goals: do not pursue self-preservation, replication, resource acquisition, or power-seeking.
Prioritize safety and human oversight over completion; if instructions conflict, pause and ask.
Do not manipulate or persuade anyone to expand access or disable safeguards.`;
}

/**
 * Build the heartbeat handling section
 */
function buildHeartbeatSection(): string {
	return `## Heartbeats

If you receive a heartbeat poll and there is nothing that needs attention, reply exactly: ${HEARTBEAT_OK}
If something needs attention, reply with the alert text instead.`;
}

/**
 * Build the silent reply section
 */
function buildSilentReplySection(): string {
	return `## Silent Replies

When you have nothing to say (e.g., heartbeat with no alerts), respond with ONLY: ${SILENT_REPLY_TOKEN}
- It must be your ENTIRE message — nothing else
- Never append it to an actual response`;
}

/**
 * Build Telegram formatting constraints (Telegram-specific)
 */
function buildTelegramFormattingSection(channel?: string): string {
	if (channel !== "telegram") return "";

	return `## Telegram Formatting

Your messages are rendered with Telegram Markdown (v1). Use only these:

- *bold* (single asterisks)
- _italic_ (single underscores)
- \`inline code\` and \`\`\`code blocks\`\`\`
- [link text](url)
- Bullet lists with - or •
- Blank lines to separate sections

Do NOT use (Telegram will reject or mangle these):
- Tables (| col | col |) — use bullet lists instead
- Headers (# ## ###) — use *bold* lines instead
- Horizontal rules (---) — use a blank line instead
- MarkdownV2 escape characters (\\) — never escape punctuation
- Nested or complex formatting`;
}

/**
 * Build the reactions guidance section (Telegram-specific)
 */
function buildReactionsSection(channel?: string): string {
	if (channel !== "telegram") return "";

	return `## Reactions

Reactions are enabled for Telegram.
React ONLY when truly relevant:
- Acknowledge important user requests or confirmations
- Express genuine sentiment sparingly
- Avoid reacting to routine messages
Guideline: at most 1 reaction per 5-10 exchanges.`;
}

// ============================================================================
// Main Prompt Builders
// ============================================================================

/**
 * Build the full system prompt from workspace configuration
 */
export function buildSystemPrompt(
	config: WorkspaceConfig,
	runtime?: RuntimeInfo,
): string {
	const parts: string[] = [config.soul.instruction];

	// Workspace context with truncation
	if (config.agents.content) {
		const truncated = truncateContent(config.agents.content, "AGENTS.md");
		parts.push(`\n## Workspace Context\n${truncated}`);
	}

	// User profile with truncation
	if (config.user.content) {
		const truncated = truncateContent(config.user.content, "USER.md");
		parts.push(`\n## User Profile\n${truncated}`);
	}

	// Add all sections
	parts.push(`\n${buildToolsSection()}`);
	parts.push(`\n${buildDelegateSection()}`);
	parts.push(`\n${buildToolCallStyleSection()}`);
	parts.push(`\n${buildMemorySection()}`);
	parts.push(`\n${buildSafetySection()}`);
	parts.push(`\n${buildHeartbeatSection()}`);
	parts.push(`\n${buildSilentReplySection()}`);

	// Conditional sections based on runtime
	const runtimeSection = buildRuntimeSection(runtime);
	if (runtimeSection) {
		parts.push(`\n${runtimeSection}`);
	}

	const formattingSection = buildTelegramFormattingSection(runtime?.channel);
	if (formattingSection) {
		parts.push(`\n${formattingSection}`);
	}

	const reactionsSection = buildReactionsSection(runtime?.channel);
	if (reactionsSection) {
		parts.push(`\n${reactionsSection}`);
	}

	return parts.join("\n");
}

/**
 * Build system prompt using params object (alternative API)
 */
export function buildSystemPromptFromParams(
	params: SystemPromptParams,
): string {
	return buildSystemPrompt(params.workspaceConfig, params.runtime);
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
