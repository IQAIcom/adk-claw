/**
 * Workspace configuration types
 */

export interface SoulConfig {
	name: string;
	version: string;
	content: string;
	instruction: string;
}

export interface AgentsConfig {
	workspace: string;
	created: string;
	content: string;
}

export interface UserConfig {
	user: string;
	created: string;
	content: string;
}

export interface WorkspaceConfig {
	soul: SoulConfig;
	agents: AgentsConfig;
	user: UserConfig;
	workspacePath: string;
}

export interface MemoryFile {
	type: string;
	updated: string;
	content: string;
}

/**
 * Runtime information for system prompt
 */
export interface RuntimeInfo {
	channel?: string;
	model?: string;
	timezone?: string;
}

/**
 * Parameters for building the system prompt
 */
export interface SystemPromptParams {
	workspaceConfig: WorkspaceConfig;
	runtime?: RuntimeInfo;
}
