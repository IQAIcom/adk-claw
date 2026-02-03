import { LlmAgent, type SamplingHandler } from "@iqai/adk";
import { getConfig } from "../../config/index.js";
import { openrouter } from "../../lib/open-router.js";
import { getTelegramMcpTools } from "./tool.js";

/**
 * Creates and configures a Telegram agent with MCP tools for Telegram interactions.
 *
 * This agent provides comprehensive Telegram functionality including sending messages,
 * managing chats, retrieving channel/group information, and performing Telegram
 * management tasks through the Model Context Protocol (MCP) interface.
 *
 * @param samplingHandler - The sampling handler that enables Telegram MCP communication
 * @returns A configured LlmAgent instance with Telegram interaction capabilities
 */
export const getTelegramAgent = async (samplingHandler: SamplingHandler) => {
	const config = getConfig();
	const telegramMcpTools = await getTelegramMcpTools(samplingHandler);
	const telegramAgent = new LlmAgent({
		name: "telegram_agent",
		description:
			"An agent capable of interacting with Telegram. It can send messages, add reactions to messages, retrieve group and channel information, and perform various Telegram management tasks.",
		model: openrouter(config.model),
		tools: telegramMcpTools,
	});

	return telegramAgent;
};
