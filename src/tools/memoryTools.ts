/**
 * Memory Tools for Jarvis Agent
 * Enables the agent to read, write, and search memory
 */

import { createTool } from "@iqai/adk";
import { z } from "zod";
import { getMemoryService } from "../memory/index.js";
import type { MemoryFileType, MemoryOperation } from "../types/index.js";

/**
 * Tool for reading memory files
 */
export const readMemoryTool = createTool({
	name: "read_memory",
	description:
		"Read from memory files to recall information. Use this to remember facts, preferences, context, or recent conversations.",
	schema: z.object({
		file: z
			.enum(["facts", "preferences", "context", "recent_conversations"])
			.describe(
				"Memory file to read: facts (long-term facts), preferences (user preferences), context (current state), recent_conversations (chat history)",
			),
		query: z
			.string()
			.optional()
			.describe("Optional search query to filter results within the file"),
	}),
	fn: async ({ file, query }) => {
		const memoryService = getMemoryService();
		const content = await memoryService.readMemoryFile(
			file as MemoryFileType,
			query,
		);
		return { content, file, query };
	},
});

/**
 * Tool for writing to memory files
 */
export const writeMemoryTool = createTool({
	name: "write_memory",
	description:
		"Write to memory files to store information for later recall. Use this to save facts you learn, user preferences, or update context.",
	schema: z.object({
		file: z
			.enum(["facts", "preferences", "context"])
			.describe(
				"Memory file to write to: facts (for long-term facts), preferences (for user preferences), context (for current state/focus)",
			),
		content: z.string().describe("The content to write to memory"),
		operation: z
			.enum(["append", "update", "replace"])
			.default("append")
			.describe(
				"How to write: append (add to end), update (update a section), replace (overwrite entire file)",
			),
	}),
	fn: async ({ file, content, operation }) => {
		const memoryService = getMemoryService();
		const result = await memoryService.writeMemoryFile(
			file as MemoryFileType,
			content,
			operation as MemoryOperation,
		);
		return { success: true, message: result, file, operation };
	},
});

/**
 * Tool for searching across all memory
 */
export const searchMemoryTool = createTool({
	name: "search_memory",
	description:
		"Search through all memory files for relevant information. Use this when you need to find something but don't know which file it's in.",
	schema: z.object({
		query: z
			.string()
			.describe("Search query to find relevant information across all memory"),
		limit: z
			.number()
			.optional()
			.default(10)
			.describe("Maximum number of results to return"),
	}),
	fn: async ({ query, limit }) => {
		const memoryService = getMemoryService();
		const results = await memoryService.searchMemory(query, limit);
		return {
			query,
			resultsCount: results.length,
			results: results.map((r) => ({
				source: r.source,
				content: r.content,
				relevance: r.relevance,
			})),
		};
	},
});

/**
 * Tool for getting recent conversations
 */
export const getConversationsTool = createTool({
	name: "get_conversations",
	description:
		"Get recent conversation history. Use this to recall what was discussed in past sessions.",
	schema: z.object({
		days: z
			.number()
			.optional()
			.default(7)
			.describe("Number of days of conversation history to retrieve"),
	}),
	fn: async ({ days }) => {
		const memoryService = getMemoryService();
		const conversations = await memoryService.getRecentConversations(days);
		return { days, conversations };
	},
});

/**
 * All memory tools bundled together
 */
export const memoryTools = [
	readMemoryTool,
	writeMemoryTool,
	searchMemoryTool,
	getConversationsTool,
];
