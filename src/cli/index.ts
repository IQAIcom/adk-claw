#!/usr/bin/env node
import dotenv from "dotenv";
import { init } from "./init.js";

dotenv.config();

const args = process.argv.slice(2);
const command = args[0];

const LOGO = `
${pc.magenta("   █████╗ ██████╗ ██╗  ██╗     ██████╗██╗      █████╗ ██╗    ██╗")}
${pc.magenta("  ██╔══██╗██╔══██╗██║ ██╔╝    ██╔════╝██║     ██╔══██╗██║    ██║")}
${pc.magenta("  ███████║██║  ██║█████╔╝     ██║     ██║     ███████║██║ █╗ ██║")}
${pc.magenta("  ██╔══██║██║  ██║██╔═██╗     ██║     ██║     ██╔══██║██║███╗██║")}
${pc.magenta("  ██║  ██║██████╔╝██║  ██╗    ╚██████╗███████╗██║  ██║╚███╔███╔╝")}
${pc.magenta("  ╚═╝  ╚═╝╚═════╝ ╚═╝  ╚═╝     ╚═════╝╚══════╝╚═╝  ╚═╝ ╚══╝╚══╝")}`;

function printSplash() {
	console.log(LOGO);
	console.log();
	console.log(
		pc.dim("  Personal AI assistant with memory, Telegram & skills."),
	);
	console.log();
	console.log(pc.dim(`  v${VERSION}`));
	console.log();
	console.log(`  ${pc.magenta("init")}      Create a new ADK Claw project`);
	console.log(`  ${pc.magenta("start")}     Start the AI agent`);
	console.log(
		`  ${pc.magenta("chat")}      Chat with the agent in your terminal`,
	);
	console.log(`  ${pc.magenta("config")}    View and update configuration`);
	console.log(`  ${pc.magenta("doctor")}    Run health checks`);
	console.log(`  ${pc.magenta("skill")}     Manage agent skills`);
	console.log(`  ${pc.magenta("service")}   Manage the systemd user service`);
	console.log(`  ${pc.magenta("pairing")}   Manage Telegram user pairing`);
	console.log();
	console.log(pc.dim(`  Docs:     https://github.com/IQAIcom/adk-claw#readme`));
	console.log(pc.dim(`  GitHub:   https://github.com/IQAIcom/adk-claw`));
	console.log();
}

async function main() {
	switch (command) {
		case "init":
		case undefined:
			await init();
			break;
		case "start":
			await import("./start.js").then((m) => m.start());
			break;
		case "chat":
			await import("./chat.js").then((m) => m.chat());
			break;
		case "config":
			await import("./config.js").then((m) => m.configCommand(args.slice(1)));
			break;
		case "doctor":
			await import("./doctor.js").then((m) => m.doctor());
			break;
		case "skill":
		case "skills":
			await import("./skill.js").then((m) => m.skillCommand(args.slice(1)));
			break;
		case "pairing":
			await import("./pairing.js").then((m) => m.pairingCommand(args.slice(1)));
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
  pairing <cmd>  Manage user pairing (list, approve, deny, users, remove)
  help           Show this help message
  version        Show version

Examples:
  adk-claw                           # Run setup wizard
  adk-claw init                      # Same as above
  adk-claw start                     # Launch Telegram bot
  adk-claw skill add anthropics/skills --skill frontend-design # Install a skill
  adk-claw skill list                # List installed skills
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
