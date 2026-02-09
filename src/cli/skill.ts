/**
 * CLI command handlers for skill management
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import {
	fetchSkill,
	installSkill,
	listSkills,
	parseSkillMd,
	parseSkillUrl,
	removeSkill,
} from "../skills/SkillService.js";

const PROJECT_DIR = process.cwd();
const ADK_CLAW_DIR = join(PROJECT_DIR, ".adk-claw");
const CONFIG_PATH = join(ADK_CLAW_DIR, "config.json");
const WORKSPACE_PATH = join(ADK_CLAW_DIR, "workspace");

/**
 * Main skill command router
 */
export async function skillCommand(args: string[]) {
	const subcommand = args[0];

	// Check if config exists
	if (!existsSync(CONFIG_PATH)) {
		p.log.error("ADK Claw is not initialized. Run 'adk-claw init' first.");
		process.exit(1);
	}

	switch (subcommand) {
		case "add":
		case "install":
			await addSkill(args.slice(1));
			break;
		case "list":
		case "ls":
			await listSkillsCommand();
			break;
		case "remove":
		case "rm":
		case "uninstall":
			await removeSkillCommand(args.slice(1));
			break;
		case "help":
		case "--help":
		case "-h":
		case undefined:
			printSkillHelp();
			break;
		default:
			p.log.error(`Unknown skill command: ${subcommand}`);
			printSkillHelp();
			process.exit(1);
	}
}

/**
 * Add/install a skill
 */
async function addSkill(args: string[]) {
	const input = args[0];

	if (!input) {
		p.log.error("Please specify a skill to install.");
		p.log.info("Usage: adk-claw skill add <skill-name>");
		p.log.info("       adk-claw skill add owner/repo --skill <name>");
		process.exit(1);
	}

	// Parse --skill flag for custom repos
	let skillName: string | undefined;
	const skillFlagIndex = args.indexOf("--skill");
	if (skillFlagIndex !== -1 && args[skillFlagIndex + 1]) {
		skillName = args[skillFlagIndex + 1];
	}

	const s = p.spinner();

	try {
		// Parse the URL
		const { url, source, name } = parseSkillUrl(input, skillName);

		s.start(`Fetching skill ${pc.cyan(name)}...`);

		// Fetch the skill
		const content = await fetchSkill(url);

		s.message(`Parsing skill ${pc.cyan(name)}...`);

		// Parse and validate
		const { metadata } = parseSkillMd(content);

		s.message(`Installing skill ${pc.cyan(metadata.name)}...`);

		// Install the skill
		const installed = await installSkill(
			WORKSPACE_PATH,
			content,
			metadata,
			source,
		);

		// Update config.json
		updateConfigInstalledSkills(metadata.name, "add");

		s.stop(`Installed skill ${pc.cyan(metadata.name)}`);

		p.note(
			`Name:        ${pc.cyan(installed.name)}
Description: ${installed.description}
Source:      ${pc.dim(`${source.owner}/${source.repo}`)}
Location:    ${pc.dim(`.adk-claw/workspace/skills/${installed.name}/`)}`,
			"Skill installed",
		);
	} catch (error) {
		s.stop("Failed to install skill");
		p.log.error(
			error instanceof Error ? error.message : "Unknown error occurred",
		);
		process.exit(1);
	}
}

/**
 * List installed skills
 */
async function listSkillsCommand() {
	const s = p.spinner();
	s.start("Loading installed skills...");

	try {
		const skills = await listSkills(WORKSPACE_PATH);
		s.stop("Skills loaded");

		if (skills.length === 0) {
			p.log.info("No skills installed.");
			p.log.info(
				`Run ${pc.cyan("adk-claw skill add <skill-name>")} to install a skill.`,
			);
			return;
		}

		console.log("");
		console.log(pc.bold("Installed Skills:"));
		console.log("");

		for (const skill of skills) {
			console.log(`  ${pc.cyan(skill.name)}`);
			console.log(`    ${pc.dim(skill.description)}`);
			console.log(
				`    Source: ${pc.dim(`${skill.source.owner}/${skill.source.repo}`)}`,
			);
			console.log("");
		}

		console.log(pc.dim(`Total: ${skills.length} skill(s)`));
	} catch (error) {
		s.stop("Failed to list skills");
		p.log.error(
			error instanceof Error ? error.message : "Unknown error occurred",
		);
		process.exit(1);
	}
}

/**
 * Remove a skill
 */
async function removeSkillCommand(args: string[]) {
	const skillName = args[0];

	if (!skillName) {
		p.log.error("Please specify a skill to remove.");
		p.log.info("Usage: adk-claw skill remove <skill-name>");
		process.exit(1);
	}

	const s = p.spinner();
	s.start(`Removing skill ${pc.cyan(skillName)}...`);

	try {
		const removed = await removeSkill(WORKSPACE_PATH, skillName);

		if (!removed) {
			s.stop(`Skill ${pc.cyan(skillName)} not found`);
			process.exit(1);
		}

		// Update config.json
		updateConfigInstalledSkills(skillName, "remove");

		s.stop(`Removed skill ${pc.cyan(skillName)}`);
	} catch (error) {
		s.stop("Failed to remove skill");
		p.log.error(
			error instanceof Error ? error.message : "Unknown error occurred",
		);
		process.exit(1);
	}
}

/**
 * Update the installed skills array in config.json
 */
function updateConfigInstalledSkills(
	skillName: string,
	action: "add" | "remove",
) {
	if (!existsSync(CONFIG_PATH)) {
		return;
	}

	try {
		const raw = readFileSync(CONFIG_PATH, "utf-8");
		const config = JSON.parse(raw);

		if (!config.skills) {
			config.skills = {
				enabled: true,
				directory: ".adk-claw/workspace/skills",
				installed: [],
			};
		}

		if (!Array.isArray(config.skills.installed)) {
			config.skills.installed = [];
		}

		if (action === "add") {
			if (!config.skills.installed.includes(skillName)) {
				config.skills.installed.push(skillName);
			}
		} else {
			config.skills.installed = config.skills.installed.filter(
				(s: string) => s !== skillName,
			);
		}

		config.meta = config.meta || {};
		config.meta.lastUpdatedAt = new Date().toISOString();

		writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
	} catch (error) {
		p.log.warn(
			`Could not update config.json: ${error instanceof Error ? error.message : "Unknown error"}`,
		);
	}
}

/**
 * Print skill command help
 */
function printSkillHelp() {
	console.log(`
${pc.bold("adk-claw skill")} - Manage skills

${pc.bold("Usage:")}
  adk-claw skill <command> [options]

${pc.bold("Commands:")}
  add <skill>        Install a skill
  list               List installed skills
  remove <skill>     Remove an installed skill

${pc.bold("Examples:")}
  ${pc.dim("# Install from anthropics/skills repo (shorthand)")}
  adk-claw skill add frontend-design

  ${pc.dim("# Install from a custom GitHub repo")}
  adk-claw skill add owner/repo --skill skill-name

  ${pc.dim("# List all installed skills")}
  adk-claw skill list

  ${pc.dim("# Remove a skill")}
  adk-claw skill remove frontend-design
`);
}
