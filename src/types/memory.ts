/**
 * Memory system types
 */

export interface MemoryConfig {
	workspacePath: string;
	maxFileLines: number; // Trigger summarization when exceeded
	summaryThreshold: number; // Minimum lines before summarization is considered
}

export interface MemoryResult {
	source: string; // File path or identifier
	content: string;
	relevance?: number; // Optional relevance score for search results
	timestamp?: string;
}

export interface ConversationEntry {
	timestamp: string;
	role: "user" | "assistant";
	content: string;
}

export interface MemorySearchOptions {
	query: string;
	sources?: MemoryFileType[];
	limit?: number;
}

export type MemoryFileType =
	| "facts"
	| "preferences"
	| "context"
	| "recent_conversations";

export type MemoryOperation = "append" | "update" | "replace";

export interface MemorySummary {
	date: string;
	period: "daily" | "weekly" | "monthly";
	content: string;
	sourceFiles: string[];
}

export interface MemoryStats {
	totalFiles: number;
	totalLines: number;
	lastUpdated: string;
	summariesCount: number;
}
