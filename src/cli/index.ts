#!/usr/bin/env node
import { createRequire } from "node:module";
import dotenv from "dotenv";
import pc from "picocolors";
import { init } from "./init.js";

dotenv.config();

const require = createRequire(import.meta.url);
const { version: VERSION } = require("../../package.json");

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
			await init();
			break;
		case undefined:
			printSplash();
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
		case "service":
			await import("./service.js").then((m) => m.serviceCommand(args.slice(1)));
			break;
		case "help":
		case "--help":
		case "-h":
			printSplash();
			break;
		case "version":
		case "--version":
		case "-v":
			console.log(`adk-claw v${VERSION}`);
			break;
		default:
			console.error(`Unknown command: ${command}`);
			printSplash();
			process.exit(1);
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
