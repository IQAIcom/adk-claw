/**
 * Markdown-based Memory Service
 * Handles persistent memory storage using markdown files
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import matter from "gray-matter";
import { configExists, getConfig } from "../config/index.js";
import type {
	ConversationEntry,
	MemoryConfig,
	MemoryFileType,
	MemoryOperation,
	MemoryResult,
} from "../types/index.js";

function getDefaultConfig(): MemoryConfig {
	if (configExists()) {
		const appConfig = getConfig();
		return {
			workspacePath: appConfig.workspacePath,
			maxFileLines: 500,
			summaryThreshold: 100,
		};
	}
	// Fallback for when config doesn't exist yet (during init)
	return {
		workspacePath: path.join(process.cwd(), ".adk-claw", "workspace"),
		maxFileLines: 500,
		summaryThreshold: 100,
	};
}

export class MarkdownMemoryService {
	private config: MemoryConfig;

	constructor(config: Partial<MemoryConfig> = {}) {
		this.config = { ...getDefaultConfig(), ...config };
	}

	/**
	 * Get the memory directory path
	 */
	private get memoryPath(): string {
		return path.join(this.config.workspacePath, "memory");
	}

	/**
	 * Ensure memory directories exist
	 */
	async ensureDirectories(): Promise<void> {
		const dirs = [
			this.memoryPath,
			path.join(this.memoryPath, "conversations"),
			path.join(this.memoryPath, "summaries"),
			path.join(this.memoryPath, "summaries", "weekly"),
			path.join(this.memoryPath, "summaries", "monthly"),
		];

		for (const dir of dirs) {
			await fs.mkdir(dir, { recursive: true });
		}
	}

	/**
	 * Read a memory file
	 */
	async readMemoryFile(
		fileType: MemoryFileType,
		query?: string,
	): Promise<string> {
		const filePath = this.getFilePath(fileType);

		try {
			const content = await fs.readFile(filePath, "utf-8");
			const { content: body } = matter(content);

			if (query) {
				// Filter content based on query
				const lines = body.split("\n");
				const matches = lines.filter((line) =>
					line.toLowerCase().includes(query.toLowerCase()),
				);
				return matches.length > 0
					? matches.join("\n")
					: `No matches found for "${query}"`;
			}

			return body;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") {
				return `Memory file "${fileType}" not found or empty.`;
			}
			throw error;
		}
	}

	/**
	 * Write to a memory file
	 */
	async writeMemoryFile(
		fileType: MemoryFileType,
		content: string,
		operation: MemoryOperation = "append",
	): Promise<string> {
		if (fileType === "recent_conversations") {
			return "Cannot directly write to conversations. Use addConversation instead.";
		}

		const filePath = this.getFilePath(fileType);
		await this.ensureDirectories();

		try {
			let existingContent = "";
			let frontmatter: Record<string, unknown> = {};

			try {
				const existing = await fs.readFile(filePath, "utf-8");
				const parsed = matter(existing);
				existingContent = parsed.content;
				frontmatter = parsed.data;
			} catch {
				// File doesn't exist, that's fine
			}

			// Update frontmatter
			frontmatter.type = fileType;
			frontmatter.updated = new Date().toISOString().split("T")[0];

			let newContent: string;
			switch (operation) {
				case "replace":
					newContent = content;
					break;
				case "update":
					// For update, we expect content to be in format "## Section\nContent"
					newContent = this.updateSection(existingContent, content);
					break;
				default: {
					const timestamp = new Date().toISOString();
					newContent = existingContent
						? `${existingContent}\n\n- [${timestamp}] ${content}`
						: `- [${timestamp}] ${content}`;
					break;
				}
			}

			// Write with frontmatter
			const output = matter.stringify(newContent, frontmatter);
			await fs.writeFile(filePath, output);

			// Check if summarization is needed
			await this.checkAndSummarize(filePath);

			return `Successfully ${operation}ed to ${fileType}`;
		} catch (error) {
			throw new Error(`Failed to write to ${fileType}: ${error}`);
		}
	}

	/**
	 * Search across all memory files
	 */
	async searchMemory(query: string, limit = 10): Promise<MemoryResult[]> {
		const results: MemoryResult[] = [];
		const queryLower = query.toLowerCase();

		// Search facts.md
		const factsResults = await this.searchFile("facts.md", queryLower);
		results.push(...factsResults);

		// Search preferences.md
		const prefsResults = await this.searchFile("preferences.md", queryLower);
		results.push(...prefsResults);

		// Search context.md
		const contextResults = await this.searchFile("context.md", queryLower);
		results.push(...contextResults);

		// Search recent conversations
		const convResults = await this.searchRecentConversations(queryLower);
		results.push(...convResults);

		// Search summaries
		const summaryResults = await this.searchSummaries(queryLower);
		results.push(...summaryResults);

		// Sort by relevance and limit
		return results
			.sort((a, b) => (b.relevance || 0) - (a.relevance || 0))
			.slice(0, limit);
	}

	/**
	 * Add a conversation entry
	 */
	async addConversation(entry: ConversationEntry): Promise<void> {
		const today = new Date().toISOString().split("T")[0];
		const filePath = path.join(this.memoryPath, "conversations", `${today}.md`);

		await this.ensureDirectories();

		let content = "";
		let frontmatter: Record<string, unknown> = {
			date: today,
			type: "conversation",
		};

		try {
			const existing = await fs.readFile(filePath, "utf-8");
			const parsed = matter(existing);
			content = parsed.content;
			frontmatter = { ...frontmatter, ...parsed.data };
		} catch {
			// New file
			content = `# Conversation Log - ${today}\n`;
		}

		// Format entry
		const roleLabel = entry.role === "user" ? "**User**" : "**Jarvis**";
		const timestamp = entry.timestamp || new Date().toISOString();
		const newEntry = `\n### ${timestamp}\n${roleLabel}: ${entry.content}\n`;

		content += newEntry;
		frontmatter.updated = new Date().toISOString();

		const output = matter.stringify(content, frontmatter);
		await fs.writeFile(filePath, output);

		// Check if summarization is needed
		await this.checkAndSummarize(filePath);
	}

	/**
	 * Get recent conversations
	 */
	async getRecentConversations(days = 7): Promise<string> {
		const conversations: string[] = [];
		const convPath = path.join(this.memoryPath, "conversations");

		try {
			const files = await fs.readdir(convPath);
			const mdFiles = files
				.filter((f) => f.endsWith(".md"))
				.sort()
				.reverse()
				.slice(0, days);

			for (const file of mdFiles) {
				const content = await fs.readFile(path.join(convPath, file), "utf-8");
				const { content: body } = matter(content);
				conversations.push(`## ${file.replace(".md", "")}\n${body}`);
			}
		} catch {
			return "No conversation history found.";
		}

		return conversations.length > 0
			? conversations.join("\n\n---\n\n")
			: "No recent conversations.";
	}

	/**
	 * Get file path for memory type
	 */
	private getFilePath(fileType: MemoryFileType): string {
		switch (fileType) {
			case "facts":
				return path.join(this.memoryPath, "facts.md");
			case "preferences":
				return path.join(this.memoryPath, "preferences.md");
			case "context":
				return path.join(this.memoryPath, "context.md");
			case "recent_conversations": {
				// Return today's conversation file
				const today = new Date().toISOString().split("T")[0];
				return path.join(this.memoryPath, "conversations", `${today}.md`);
			}
			default:
				throw new Error(`Unknown memory file type: ${fileType}`);
		}
	}

	/**
	 * Search within a specific file
	 */
	private async searchFile(
		fileName: string,
		query: string,
	): Promise<MemoryResult[]> {
		const filePath = path.join(this.memoryPath, fileName);
		const results: MemoryResult[] = [];

		try {
			const content = await fs.readFile(filePath, "utf-8");
			const { content: body } = matter(content);
			const lines = body.split("\n");

			for (const line of lines) {
				if (line.toLowerCase().includes(query)) {
					const relevance = this.calculateRelevance(line, query);
					results.push({
						source: fileName,
						content: line.trim(),
						relevance,
					});
				}
			}
		} catch {
			// File doesn't exist or can't be read
		}

		return results;
	}

	/**
	 * Search recent conversations
	 */
	private async searchRecentConversations(
		query: string,
	): Promise<MemoryResult[]> {
		const results: MemoryResult[] = [];
		const convPath = path.join(this.memoryPath, "conversations");

		try {
			const files = await fs.readdir(convPath);
			const mdFiles = files
				.filter((f) => f.endsWith(".md"))
				.sort()
				.reverse()
				.slice(0, 14); // Last 2 weeks

			for (const file of mdFiles) {
				const content = await fs.readFile(path.join(convPath, file), "utf-8");
				const { content: body } = matter(content);
				const lines = body.split("\n");

				for (const line of lines) {
					if (line.toLowerCase().includes(query)) {
						results.push({
							source: `conversations/${file}`,
							content: line.trim(),
							relevance: this.calculateRelevance(line, query),
							timestamp: file.replace(".md", ""),
						});
					}
				}
			}
		} catch {
			// No conversations directory
		}

		return results;
	}

	/**
	 * Search summaries
	 */
	private async searchSummaries(query: string): Promise<MemoryResult[]> {
		const results: MemoryResult[] = [];
		const summaryPath = path.join(this.memoryPath, "summaries");

		const searchDir = async (dir: string) => {
			try {
				const files = await fs.readdir(dir);
				for (const file of files) {
					const filePath = path.join(dir, file);
					const stat = await fs.stat(filePath);

					if (stat.isDirectory()) {
						await searchDir(filePath);
					} else if (file.endsWith(".md")) {
						const content = await fs.readFile(filePath, "utf-8");
						const { content: body } = matter(content);

						if (body.toLowerCase().includes(query)) {
							results.push({
								source: `summaries/${file}`,
								content: `${body.substring(0, 500)}...`,
								relevance: this.calculateRelevance(body, query) * 0.8, // Summaries slightly less relevant
							});
						}
					}
				}
			} catch {
				// Directory doesn't exist
			}
		};

		await searchDir(summaryPath);
		return results;
	}

	/**
	 * Calculate search relevance score
	 */
	private calculateRelevance(text: string, query: string): number {
		const textLower = text.toLowerCase();
		const queryLower = query.toLowerCase();

		// Exact match gets highest score
		if (textLower === queryLower) return 1.0;

		// Count occurrences
		const occurrences = (textLower.match(new RegExp(queryLower, "g")) || [])
			.length;

		// Calculate based on occurrences and text length
		const density = occurrences / (text.length / 100);
		return Math.min(0.9, density * 0.3 + occurrences * 0.1);
	}

	/**
	 * Update a section in content
	 */
	private updateSection(existing: string, newSection: string): string {
		// Extract section header from new content
		const headerMatch = newSection.match(/^(#{1,3}\s+.+)/m);
		if (!headerMatch) {
			// No header, just append
			return `${existing}\n\n${newSection}`;
		}

		const sectionHeader = headerMatch[1];
		const headerRegex = new RegExp(
			`${sectionHeader.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?(?=\\n#{1,3}\\s|$)`,
		);

		if (existing.match(headerRegex)) {
			// Replace existing section
			return existing.replace(headerRegex, newSection);
		}
		// Add new section
		return `${existing}\n\n${newSection}`;
	}

	/**
	 * Check if file needs summarization
	 */
	private async checkAndSummarize(filePath: string): Promise<void> {
		try {
			const content = await fs.readFile(filePath, "utf-8");
			const lines = content.split("\n").length;

			if (lines > this.config.maxFileLines) {
				console.log(
					`📝 File ${filePath} has ${lines} lines, triggering summarization...`,
				);
				// Note: Actual summarization would require LLM call
				// For now, we'll just truncate and save old content to summaries
				await this.archiveOldContent(filePath);
			}
		} catch {
			// File doesn't exist or can't be read
		}
	}

	/**
	 * Archive old content to summaries
	 */
	private async archiveOldContent(filePath: string): Promise<void> {
		const content = await fs.readFile(filePath, "utf-8");
		const { data: frontmatter, content: body } = matter(content);
		const lines = body.split("\n");

		// Keep last 100 lines, archive the rest
		const keepLines = lines.slice(-100);
		const archiveLines = lines.slice(0, -100);

		if (archiveLines.length < this.config.summaryThreshold) {
			return; // Not enough to archive
		}

		// Create archive file
		const timestamp = new Date().toISOString().split("T")[0];
		const fileName = path.basename(filePath, ".md");
		const archivePath = path.join(
			this.memoryPath,
			"summaries",
			`${fileName}-${timestamp}.md`,
		);

		const archiveContent = matter.stringify(archiveLines.join("\n"), {
			type: "archive",
			source: filePath,
			archived: timestamp,
			lines: archiveLines.length,
		});

		await fs.writeFile(archivePath, archiveContent);

		// Update original file with only recent content
		const newContent = matter.stringify(keepLines.join("\n"), {
			...frontmatter,
			updated: timestamp,
			lastArchived: timestamp,
		});

		await fs.writeFile(filePath, newContent);
		console.log(`📦 Archived ${archiveLines.length} lines to ${archivePath}`);
	}
}

// Singleton instance
let memoryServiceInstance: MarkdownMemoryService | null = null;

export function getMemoryService(
	config?: Partial<MemoryConfig>,
): MarkdownMemoryService {
	if (!memoryServiceInstance || config) {
		memoryServiceInstance = new MarkdownMemoryService(config);
	}
	return memoryServiceInstance;
}
