/**
 * CLI command for viewing and updating configuration
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { updateConfig } from "../lib/configWriter.js";
import { OPENROUTER_MODELS } from "../lib/models.js";

const CONFIG_PATH = join(process.cwd(), ".adk-claw", "config.json");

function maskSecret(value: string): string {
	if (!value || value.length <= 4) return "****";
	return `${"*".repeat(value.length - 4)}${value.slice(-4)}`;
}

async function showConfig() {
	if (!existsSync(CONFIG_PATH)) {
		p.log.error("ADK Claw is not initialized. Run 'adk-claw init' first.");
		process.exit(1);
	}

	const { getRawConfig } = await import("../config/index.js");
	const config = getRawConfig();

	p.intro(pc.bgCyan(pc.black(" ADK Claw Configuration ")));

	console.log(`  ${pc.bold("Agent")}`);
	console.log(`    Name:     ${pc.cyan(config.agent.name)}`);
	console.log(`    Workspace: ${pc.dim(config.agent.workspace)}`);
	console.log();
	console.log(`  ${pc.bold("Auth")}`);
	console.log(`    Provider: ${pc.cyan(config.auth.provider)}`);
	console.log(`    Model:    ${pc.cyan(config.auth.model)}`);
	console.log(`    API Key:  ${pc.dim(maskSecret(config.auth.apiKey))}`);
	console.log();
	console.log(`  ${pc.bold("Telegram")}`);
	console.log(
		`    Enabled:   ${config.channels.telegram.enabled ? pc.green("yes") : pc.red("no")}`,
	);
	console.log(
		`    Bot Token: ${pc.dim(maskSecret(config.channels.telegram.botToken))}`,
	);
	console.log(`    DM Policy: ${pc.dim(config.channels.telegram.dmPolicy)}`);
	console.log();
	console.log(`  ${pc.bold("Skills")}`);
	console.log(
		`    Installed: ${config.skills.installed.length > 0 ? pc.cyan(config.skills.installed.join(", ")) : pc.dim("none")}`,
	);
	console.log();
	console.log(pc.dim(`  Updated: ${config.meta.lastUpdatedAt}`));

	p.outro(pc.dim("Use 'adk-claw config set <field>' to update values."));
}

async function setModel() {
	if (!existsSync(CONFIG_PATH)) {
		p.log.error("ADK Claw is not initialized. Run 'adk-claw init' first.");
		process.exit(1);
	}

	const model = await p.select({
		message: "Select a model:",
		options: OPENROUTER_MODELS,
	});

	if (p.isCancel(model)) {
		p.cancel("Cancelled.");
		return;
	}

	const s = p.spinner();
	s.start("Updating model...");
	updateConfig((config) => {
		config.auth.model = model as string;
	});
	s.stop(`Model updated to ${pc.cyan(model as string)}`);
}

async function setApiKey() {
	if (!existsSync(CONFIG_PATH)) {
		p.log.error("ADK Claw is not initialized. Run 'adk-claw init' first.");
		process.exit(1);
	}

	const apiKey = await p.password({
		message: "Enter new OpenRouter API key:",
		validate: (value) => {
			if (!value || !value.trim()) return "API key is required";
			if (!value.startsWith("sk-"))
				return "Invalid API key format (should start with sk-)";
			return undefined;
		},
	});

	if (p.isCancel(apiKey)) {
		p.cancel("Cancelled.");
		return;
	}

	const s = p.spinner();
	s.start("Updating API key...");
	updateConfig((config) => {
		config.auth.apiKey = apiKey;
	});
	s.stop("API key updated");
}

async function setBotToken() {
	if (!existsSync(CONFIG_PATH)) {
		p.log.error("ADK Claw is not initialized. Run 'adk-claw init' first.");
		process.exit(1);
	}

	const botToken = await p.password({
		message: "Enter new Telegram bot token:",
		validate: (value) => {
			if (!value || !value.trim()) return "Bot token is required";
			if (!value.includes(":")) return "Invalid bot token format";
			return undefined;
		},
	});

	if (p.isCancel(botToken)) {
		p.cancel("Cancelled.");
		return;
	}

	const s = p.spinner();
	s.start("Updating bot token...");
	updateConfig((config) => {
		config.channels.telegram.botToken = botToken;
	});
	s.stop("Bot token updated");
}

function printConfigHelp() {
	console.log(`
${pc.bold("adk-claw config")} - View and update configuration

${pc.bold("Usage:")}
  adk-claw config [subcommand]

${pc.bold("Subcommands:")}
  show              Print current config (secrets masked)
  set model         Change the AI model
  set api-key       Change the OpenRouter API key
  set bot-token     Change the Telegram bot token
`);
}

export async function configCommand(args: string[]) {
	const subcommand = args[0];

	switch (subcommand) {
		case "show":
		case undefined:
			await showConfig();
			break;
		case "set": {
			const field = args[1];
			switch (field) {
				case "model":
					await setModel();
					break;
				case "api-key":
					await setApiKey();
					break;
				case "bot-token":
					await setBotToken();
					break;
				default:
					p.log.error(
						`Unknown field: ${field ?? "(none)"}. Valid fields: model, api-key, bot-token`,
					);
					printConfigHelp();
					process.exit(1);
			}
			break;
		}
		case "help":
		case "--help":
		case "-h":
			printConfigHelp();
			break;
		default:
			p.log.error(`Unknown config command: ${subcommand}`);
			printConfigHelp();
			process.exit(1);
	}
}
