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
import { getConfig, getRawConfig } from "../config/index.js";
import { createLogger } from "../lib/logger.js";
import { createPendingPair, isAllowed } from "../lib/pairing.js";
import { setSchedulerDeps } from "../tools/scheduleTools.js";
import {
	broadcastToTelegram,
	initScheduler,
	stopScheduler,
} from "./SchedulerService.js";
import { sessionManager } from "./SessionManager.js";

const log = createLogger("Telegram");

/**
 * Parse Telegram message info from MCP sampling request content
 * MCP Telegram embeds user/chat info in key-value format:
 * "NEW TELEGRAM MESSAGE FROM:\nuser_id: 123\nchat_id: 456\n...\ncontent: message text"
 */
function parseTelegramMessage(content: string): {
	userId: string;
	chatId: string;
	messageText: string;
} {
	const lines = content.split("\n");
	let userId = "unknown";
	let chatId = "unknown";
	let messageText = "";
	let foundContent = false;

	for (const line of lines) {
		const trimmed = line.trim();

		if (trimmed.startsWith("user_id:")) {
			userId = trimmed.replace("user_id:", "").trim();
		} else if (trimmed.startsWith("chat_id:")) {
			chatId = trimmed.replace("chat_id:", "").trim();
		} else if (trimmed.startsWith("content:")) {
			messageText = trimmed.replace("content:", "").trim();
			foundContent = true;
		}
	}

	// Fallback: if no content: field found, use blank-line separator format
	if (!foundContent) {
		let messageStartIndex = 0;
		for (let i = 0; i < lines.length; i++) {
			if (lines[i].trim() === "" && i > 0) {
				messageStartIndex = i + 1;
				break;
			}
		}
		messageText = lines.slice(messageStartIndex).join("\n").trim();
	}

	return { userId, chatId, messageText };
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
 * Bot commands to register with Telegram
 */
const BOT_COMMANDS = [
	{ command: "start", description: "Start the bot and pair" },
	{ command: "new", description: "Save session and start fresh" },
	{ command: "reset", description: "Clear session without saving" },
	{ command: "help", description: "Show available commands" },
];

/**
 * Register bot commands with Telegram API
 */
async function registerBotCommands(botToken: string): Promise<void> {
	const api = `https://api.telegram.org/bot${botToken}`;
	const headers = { "Content-Type": "application/json" };
	const scopes = [
		{ type: "default" },
		{ type: "all_private_chats" },
		{ type: "all_group_chats" },
	];
	try {
		// Delete commands at all scopes to clear stale cache
		for (const scope of scopes) {
			await fetch(`${api}/deleteMyCommands`, {
				method: "POST",
				headers,
				body: JSON.stringify({ scope }),
			});
		}

		// Set commands at all scopes
		for (const scope of scopes) {
			const response = await fetch(`${api}/setMyCommands`, {
				method: "POST",
				headers,
				body: JSON.stringify({ commands: BOT_COMMANDS, scope }),
			});
			const result = (await response.json()) as {
				ok: boolean;
				description?: string;
			};
			if (!result.ok) {
				log.warn(
					`Failed to register commands for scope ${scope.type}: ${result.description}`,
				);
			}
		}
		log.info(
			`Registered ${BOT_COMMANDS.length} bot commands: ${BOT_COMMANDS.map((c) => `/${c.command}`).join(", ")}`,
		);
	} catch (error) {
		log.warn(`Could not register bot commands: ${error}`);
	}
}

/**
 * Command handlers
 */
type CommandHandler = (chatId: string, userId: string) => Promise<string>;

/**
 * Generate pairing response for unpaired users
 */
function getPairingResponse(
	userId: string,
	username: string | undefined,
	chatId: string,
): string {
	const code = createPendingPair("telegram", userId, username, chatId);

	if (!code) {
		return `⚠️ Too many pending pairing requests. Please try again later.

Contact the bot owner if this persists.`;
	}

	return `🔐 Pairing required!

Your code: ${code}

Ask the bot owner to run:
adk-claw pairing approve telegram ${code}

Code expires in 1 hour.`;
}

const commands: Record<string, CommandHandler> = {
	"/start": async (chatId, userId) => {
		const config = getRawConfig();

		// Check if user is already allowed
		if (isAllowed("telegram", userId)) {
			return `👋 Welcome back!

I'm ${config.agent.name}, your personal AI assistant.

Commands:
/new - Save session & start fresh
/reset - Clear session without saving
/help - Show available commands`;
		}

		// User needs pairing
		return getPairingResponse(userId, undefined, chatId);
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

	"/help": async (_chatId, _userId) => {
		return `📚 Available commands:

/start - Start the bot and pair
/new - Save session & start fresh
/reset - Clear session without saving
/help - Show this help message

Just send a message to chat with me!`;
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

	log.info(`Starting ${config.agentName} Telegram bot...`);

	// Create the agent with Telegram channel context
	const { runner, sessionService, session, memoryService } =
		await createClawdAgent({
			channel: "telegram",
		});

	// Wire memory service into session manager for /new command
	if (memoryService) {
		sessionManager.setDeps(memoryService, sessionService, session);
	}

	// Create sampling handler with command detection
	const samplingHandler = createSamplingHandler(
		async (request: LlmRequest): Promise<string> => {
			const rawContent = getTextFromRequest(request);
			const { userId, chatId, messageText } = parseTelegramMessage(rawContent);

			log.info(
				`Message from userId=${userId} chatId=${chatId}: "${messageText.slice(0, 50)}..."`,
			);

			// Check for commands
			const trimmed = messageText.trim();
			if (trimmed.startsWith("/")) {
				const cmd = trimmed.split(" ")[0].split("@")[0].toLowerCase();
				const handler = commands[cmd];
				if (handler) {
					return await handler(chatId, userId);
				}
				return `Unknown command: ${cmd}\n\nType /help for available commands.`;
			}

			// Check pairing for non-command messages
			if (!isAllowed("telegram", userId)) {
				return getPairingResponse(userId, undefined, chatId);
			}

			// Track in session
			sessionManager.getOrCreate(chatId, userId);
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

	// Register commands after MCP init so they aren't overwritten
	await registerBotCommands(config.telegramBotToken);

	// Initialize scheduler with the same runner
	const scheduler = await initScheduler(
		runner,
		sessionService,
		session.appName,
	);

	// Bind scheduler deps so schedule tools can dynamically manage jobs
	setSchedulerDeps({
		scheduler,
		runner,
		sessionService,
		appName: session.appName,
		broadcastToTelegram,
	});

	log.info(`${config.agentName} is now listening on Telegram`);
	log.info("DM your bot to start chatting. Press Ctrl+C to stop");

	// Keep process alive
	await keepAlive();
}

/**
 * Keep the process alive
 */
async function keepAlive(): Promise<void> {
	const shutdown = async (signal: string) => {
		log.info(`Shutting down (${signal})...`);
		await stopScheduler();
		process.exit(0);
	};

	process.on("SIGINT", () => shutdown("SIGINT"));
	process.on("SIGTERM", () => shutdown("SIGTERM"));

	await new Promise(() => {
		setInterval(() => {}, 1000);
	});
}
