/**
 * CLI command handlers for skill management
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { addInstalledSkill, removeInstalledSkill } from "../config/index.js";
import {
	fetchSkillFromRepo,
	installSkill,
	listSkills,
	parseGitHubInput,
	parseSkillMd,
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
		p.log.info("Usage: adk-claw skill add owner/repo --skill <name>");
		p.log.info(
			"       adk-claw skill add https://github.com/owner/repo --skill <name>",
		);
		process.exit(1);
	}

	// Parse --skill flag for custom repos
	let skillNameArg: string | undefined;
	const skillFlagIndex = args.indexOf("--skill");
	if (skillFlagIndex !== -1 && args[skillFlagIndex + 1]) {
		skillNameArg = args[skillFlagIndex + 1];
	}

	const s = p.spinner();

	try {
		// Parse the input to get owner, repo, and skill name
		const { owner, repo, skillName } = parseGitHubInput(input, skillNameArg);
		const source = { type: "github" as const, owner, repo };

		s.start(`Fetching skill ${pc.cyan(skillName)} from ${owner}/${repo}...`);

		// Fetch the skill (tries multiple paths)
		const { content } = await fetchSkillFromRepo(owner, repo, skillName);

		s.message(`Parsing skill ${pc.cyan(skillName)}...`);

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
		addInstalledSkill(metadata.name);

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
		removeInstalledSkill(skillName);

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
  ${pc.dim("# Install from a GitHub URL")}
  adk-claw skill add https://github.com/getsentry/skills --skill find-bugs

  ${pc.dim("# Install from owner/repo format")}
  adk-claw skill add anthropics/skills --skill frontend-design

  ${pc.dim("# List all installed skills")}
  adk-claw skill list

  ${pc.dim("# Remove a skill")}
  adk-claw skill remove frontend-design
`);
}
