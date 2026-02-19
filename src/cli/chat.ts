/**
 * CLI command for interactive terminal chat with the agent
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";

const CONFIG_PATH = join(process.cwd(), ".adk-claw", "config.json");

export async function chat() {
	if (!existsSync(CONFIG_PATH)) {
		p.log.error("ADK Claw is not initialized. Run 'adk-claw init' first.");
		process.exit(1);
	}

	const s = p.spinner();
	s.start("Initializing agent...");

	const { createClawdAgent } = await import("../agents/agent.js");
	const { getConfig } = await import("../config/index.js");

	let agentResult: Awaited<ReturnType<typeof createClawdAgent>>;
	let agentName: string;

	try {
		agentResult = await createClawdAgent({ channel: "cli" });
		agentName = getConfig().agentName;
		s.stop(`${pc.cyan(agentName)} is ready`);
	} catch (err) {
		s.stop("Failed to initialize agent");
		p.log.error(err instanceof Error ? err.message : "Unknown error");
		process.exit(1);
	}

	p.intro(
		`${pc.bold(pc.magenta(agentName))}  ${pc.dim("type /help for commands, /exit to quit")}`,
	);

	while (true) {
		const input = await p.text({
			message: pc.cyan("You:"),
			placeholder: "Say something...",
		});

		if (p.isCancel(input)) {
			break;
		}

		const trimmed = (input as string).trim();

		if (!trimmed) {
			continue;
		}

		if (trimmed === "/exit" || trimmed === "/quit") {
			break;
		}

		if (trimmed === "/help") {
			console.log(`
  ${pc.bold("Commands:")}
    /help   Show this help
    /new    Start a fresh session
    /exit   Quit the chat
`);
			continue;
		}

		if (trimmed === "/new") {
			const newS = p.spinner();
			newS.start("Starting new session...");
			try {
				agentResult = await createClawdAgent({ channel: "cli" });
				newS.stop("New session started");
			} catch (err) {
				newS.stop("Failed to start new session");
				p.log.error(err instanceof Error ? err.message : "Unknown error");
			}
			continue;
		}

		const thinkS = p.spinner();
		thinkS.start("Thinking...");

		try {
			const response = await agentResult.runner.ask(trimmed);
			thinkS.stop("");
			console.log(`\n  ${pc.bold(pc.magenta(agentName))}: ${response}\n`);
		} catch (err) {
			thinkS.stop("Error");
			p.log.error(err instanceof Error ? err.message : "Unknown error");
		}
	}

	p.outro("Goodbye!");
}
