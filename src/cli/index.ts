#!/usr/bin/env node
import { init } from "./init.js";

const args = process.argv.slice(2);
const command = args[0];

async function main() {
	switch (command) {
		case "init":
		case undefined:
			await init();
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
  init      Initialize ADK Claw (default)
  help      Show this help message
  version   Show version

Examples:
  adk-claw          # Run setup wizard
  adk-claw init     # Same as above
`);
}

function printVersion() {
	console.log("adk-claw v0.1.0");
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
