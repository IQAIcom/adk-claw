import * as dotenv from "dotenv";
import { createClawdAgent } from "./agents/agent";
import { env } from "./env";

dotenv.config();

/**
 * Jarvis - Personal AI Assistant
 *
 * A Clawdbot-inspired AI assistant built with ADK-TS
 * Features persistent memory, configurable personality, and extensible skills.
 */

async function main() {
	console.log("🤖 Initializing Jarvis...\n");

	try {
		// Create the agent
		const { runner, config } = await createClawdAgent();

		console.log(`✅ ${config.soul.name} v${config.soul.version} ready!`);
		console.log(`🧠 Model: ${env.LLM_MODEL}`);
		console.log(`📁 Workspace: ${config.workspacePath}\n`);

		const response = await runner.ask(
			"Hello, how are you? I want to see something, a story, something random to memory...don't ask a question to clarify...just take an action",
		);
		console.log(`\nJarvis: ${response}\n`);
	} catch (error) {
		console.error("❌ Failed to initialize:", error);
		process.exit(1);
	}
}

main().catch(console.error);
