// import dotenv from "dotenv";
import { createClawdAgent } from "./agents/agent.js";
import { configExists, getConfig } from "./config/index.js";

/**
 * ADK Claw - Personal AI Assistant
 *
 * Features persistent memory, configurable personality, and extensible skills.
 */

// dotenv.config();

async function main() {
	// Check if config exists
	if (!configExists()) {
		console.error(
			"❌ No config found. Run 'adk-claw init' to set up your project.",
		);
		process.exit(1);
	}

	const appConfig = getConfig();
	console.log(`🤖 Initializing ${appConfig.agentName}...\n`);

	try {
		// Create the agent with CLI channel context
		const { runner } = await createClawdAgent({ channel: "cli" });

		const response = await runner.ask(
			"Hello, how are you? I want to see something, a story, something random to memory...don't ask a question to clarify...just take an action",
		);
		console.log(`\n${appConfig.agentName}: ${response}\n`);
	} catch (error) {
		console.error("❌ Failed to initialize:", error);
		process.exit(1);
	}
}

main().catch(console.error);
