/**
 * Start command - Launch the Telegram bot
 */

import { configExists } from "../config/index.js";
import { startTelegramBot } from "../services/TelegramService.js";

export async function start(): Promise<void> {
	if (!configExists()) {
		console.error("❌ No config found. Run 'adk-claw init' first.");
		process.exit(1);
	}

	try {
		await startTelegramBot();
	} catch (error) {
		console.error("❌ Failed to start:", error);
		process.exit(1);
	}
}
