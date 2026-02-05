/**
 * Session Manager for Telegram conversations
 * Handles per-chat session state and memory persistence
 */

import { getMemoryService } from "../memory/index.js";

interface Message {
	role: "user" | "assistant";
	content: string;
	timestamp: string;
}

interface Session {
	chatId: string;
	userId: string;
	username?: string;
	history: Message[];
	startedAt: string;
}

class SessionManager {
	private sessions = new Map<string, Session>();

	/**
	 * Get or create a session for a chat
	 */
	getOrCreate(chatId: string, userId: string, username?: string): Session {
		if (!this.sessions.has(chatId)) {
			this.sessions.set(chatId, {
				chatId,
				userId,
				username,
				history: [],
				startedAt: new Date().toISOString(),
			});
		}
		return this.sessions.get(chatId)!;
	}

	/**
	 * Check if session exists
	 */
	has(chatId: string): boolean {
		return this.sessions.has(chatId);
	}

	/**
	 * Add a message to session history
	 */
	addMessage(
		chatId: string,
		role: "user" | "assistant",
		content: string,
	): void {
		const session = this.sessions.get(chatId);
		if (session) {
			session.history.push({
				role,
				content,
				timestamp: new Date().toISOString(),
			});
		}
	}

	/**
	 * Save session to memory and reset
	 */
	async saveAndReset(chatId: string): Promise<string> {
		const session = this.sessions.get(chatId);
		if (!session || session.history.length === 0) {
			return "No conversation to save.";
		}

		const memory = getMemoryService();

		// Save each message to conversation log
		for (const msg of session.history) {
			await memory.addConversation({
				role: msg.role,
				content: msg.content,
				timestamp: msg.timestamp,
			});
		}

		// Generate summary
		const messageCount = session.history.length;
		const duration = this.formatDuration(session.startedAt);
		const summary = `${messageCount} messages over ${duration}`;

		// Save summary to context
		const contextEntry = `Telegram session ended: ${summary}`;
		await memory.writeMemoryFile("context", contextEntry, "append");

		// Reset session
		this.reset(chatId);

		return summary;
	}

	/**
	 * Reset session without saving
	 */
	reset(chatId: string): void {
		const session = this.sessions.get(chatId);
		if (session) {
			session.history = [];
			session.startedAt = new Date().toISOString();
		}
	}

	/**
	 * Get conversation history
	 */
	getHistory(chatId: string): Message[] {
		return this.sessions.get(chatId)?.history || [];
	}

	/**
	 * Get recent history for context (last N messages)
	 */
	getRecentHistory(chatId: string, count = 10): Message[] {
		const history = this.getHistory(chatId);
		return history.slice(-count);
	}

	/**
	 * Format duration between start and now
	 */
	private formatDuration(startIso: string): string {
		const start = new Date(startIso).getTime();
		const now = Date.now();
		const diffMs = now - start;

		const minutes = Math.floor(diffMs / 60000);
		const hours = Math.floor(minutes / 60);

		if (hours > 0) {
			return `${hours}h ${minutes % 60}m`;
		}
		return `${minutes}m`;
	}
}

// Singleton instance
export const sessionManager = new SessionManager();
