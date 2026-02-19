#!/usr/bin/env node
import dotenv from "dotenv";
import { init } from "./init.js";

dotenv.config();

const args = process.argv.slice(2);
const command = args[0];

async function main() {
	switch (command) {
		case "init":
		case undefined:
			await init();
			break;
		case "start":
			await import("./start.js").then((m) => m.start());
			break;
		case "skill":
		case "skills":
			await import("./skill.js").then((m) => m.skillCommand(args.slice(1)));
			break;
		case "pairing":
			await import("./pairing.js").then((m) => m.pairingCommand(args.slice(1)));
			break;
		case "service":
			await import("./service.js").then((m) => m.serviceCommand(args.slice(1)));
			break;
		case "help":
		case "--help":
		case "-h":
			printHelp();
			break;
		case "version":
		case "--version":
		case "-v":
			printVersion();
			break;
		default:
			console.error(`Unknown command: ${command}`);
			printHelp();
			process.exit(1);
	}
}

function printHelp() {
	console.log(`
adk-claw - Personal AI Assistant Setup

Usage:
  adk-claw [command]

Commands:
  init           Initialize ADK Claw (default)
  start          Start the Telegram bot
  skill <cmd>    Manage skills (add, list, remove)
  service <cmd>  Manage the systemd user service (install, start, stop, logs, ...)
  pairing <cmd>  Manage user pairing (list, approve, deny, users, remove)
  help           Show this help message
  version        Show version

Examples:
  adk-claw                           # Run setup wizard
  adk-claw init                      # Same as above
  adk-claw start                     # Launch Telegram bot
  adk-claw skill add anthropics/skills --skill frontend-design # Install a skill
  adk-claw skill list                # List installed skills
  adk-claw service install           # Install as a systemd service
  adk-claw service logs              # Follow live service logs
  adk-claw pairing list telegram     # List pending pairing requests
  adk-claw pairing approve telegram ABC12DEF  # Approve a user
`);
}

function printVersion() {
	console.log("adk-claw v0.1.0");
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
