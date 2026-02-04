/**
 * Telegram Service
 * Bot startup with command handling using MCP Telegram sampling
 */

import {
	createSamplingHandler,
	extractTextFromContent,
	type LlmRequest,
} from "@iqai/adk";
import { createClawdAgent } from "../agents/agent.js";
import { getTelegramAgent } from "../agents/telegram-agent/agent.js";
import {
	addPairedUser,
	getConfig,
	getRawConfig,
	isPairedUser,
} from "../config/index.js";
import { sessionManager } from "./SessionManager.js";

/**
 * Parse Telegram message info from MCP sampling request content
 * MCP Telegram embeds user/chat info in the message like:
 * "NEW TELEGRAM MESSAGE FROM:\nuser_id: 123\nchat_id: 456\nusername: foo\n\nmessage text"
 */
function parseTelegramMessage(content: string): {
	userId: string;
	chatId: string;
	username?: string;
	messageText: string;
} {
	const lines = content.split("\n");
	let userId = "unknown";
	let chatId = "unknown";
	let username: string | undefined;
	let messageStartIndex = 0;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i].trim();

		if (line.startsWith("user_id:")) {
			userId = line.replace("user_id:", "").trim();
		} else if (line.startsWith("chat_id:")) {
			chatId = line.replace("chat_id:", "").trim();
		} else if (line.startsWith("username:")) {
			username = line.replace("username:", "").trim();
		} else if (line === "" && i > 0) {
			// Empty line marks end of header
			messageStartIndex = i + 1;
			break;
		}
	}

	const messageText = lines.slice(messageStartIndex).join("\n").trim();

	return { userId, chatId, username, messageText };
}

/**
 * Extract text from LlmRequest
 */
function getTextFromRequest(request: LlmRequest): string {
	const contents = request.contents || [];
	if (contents.length === 0) return "";
	const lastContent = contents[contents.length - 1];
	return extractTextFromContent(lastContent);
}

/**
 * Command handlers
 */
type CommandHandler = (chatId: string, userId: string) => Promise<string>;

const commands: Record<string, CommandHandler> = {
	"/start": async (_chatId, userId) => {
		const config = getRawConfig();
		const pairedUsers = config.channels.telegram.pairedUsers;

		if (pairedUsers.length === 0) {
			addPairedUser(userId);
			return `👋 Welcome! You've been paired as the first user.

I'm ${config.agent.name}, your personal AI assistant.

Commands:
/new - Save session & start fresh
/reset - Clear session without saving`;
		}

		if (!pairedUsers.includes(userId)) {
			return "⛔ Access denied. You're not paired with this bot.";
		}

		return `👋 Welcome back!

Commands:
/new - Save session & start fresh
/reset - Clear session without saving`;
	},

	"/new": async (chatId, _userId) => {
		const summary = await sessionManager.saveAndReset(chatId);
		return `✅ Session saved to memory.

📝 Summary: ${summary}

🆕 New session started!`;
	},

	"/reset": async (chatId, _userId) => {
		sessionManager.reset(chatId);
		return "🔄 Session cleared (not saved). Fresh start!";
	},
};

/**
 * Start the Telegram bot with MCP sampling
 */
export async function startTelegramBot(): Promise<void> {
	const config = getConfig();

	if (!config.telegramEnabled) {
		throw new Error("Telegram is not enabled in config");
	}

	console.log(`🤖 Starting ${config.agentName} Telegram bot...`);

	// Create the agent
	const { runner } = await createClawdAgent();

	// Create sampling handler with command detection
	const samplingHandler = createSamplingHandler(
		async (request: LlmRequest): Promise<string> => {
			const rawContent = getTextFromRequest(request);
			const { userId, chatId, username, messageText } =
				parseTelegramMessage(rawContent);

			console.log(
				`[Telegram] userId=${userId}, chatId=${chatId}, message="${messageText.slice(0, 50)}..."`,
			);

			// Check for commands
			const trimmed = messageText.trim();
			if (trimmed.startsWith("/")) {
				const cmd = trimmed.split(" ")[0].toLowerCase();
				const handler = commands[cmd];
				if (handler) {
					return await handler(chatId, userId);
				}
				return `Unknown command: ${cmd}\n\nAvailable: /start, /new, /reset`;
			}

			// Check pairing for non-command messages
			if (!isPairedUser(userId)) {
				return "⛔ Access denied. Send /start to pair with this bot.";
			}

			// Track in session
			sessionManager.getOrCreate(chatId, userId, username);
			sessionManager.addMessage(chatId, "user", messageText);

			// Get response from agent
			const response = await runner.ask(messageText);

			// Track response
			sessionManager.addMessage(chatId, "assistant", response);

			return response;
		},
	);

	// Initialize Telegram agent with sampling
	await getTelegramAgent(samplingHandler);

	console.log(`✅ ${config.agentName} is now listening on Telegram!`);
	console.log("📱 DM your bot to start chatting");
	console.log("Press Ctrl+C to stop\n");

	// Keep process alive
	await keepAlive();
}

/**
 * Keep the process alive
 */
async function keepAlive(): Promise<void> {
	process.on("SIGINT", () => {
		console.log("\n👋 Shutting down...");
		process.exit(0);
	});

	process.on("SIGTERM", () => {
		console.log("\n👋 Shutting down...");
		process.exit(0);
	});

	await new Promise(() => {
		setInterval(() => {}, 1000);
	});
}
