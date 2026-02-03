/**
 * SkillService - Core skill management
 * Handles fetching, parsing, installing, and removing skills
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import type {
	InstalledSkill,
	SkillMetadata,
	SkillSource,
} from "../types/skills.js";

// Default anthropics/skills repo for shorthand skill names
const DEFAULT_OWNER = "anthropics";
const DEFAULT_REPO = "skills";

/**
 * Schema for validating SKILL.md frontmatter
 */
const skillFrontmatterSchema = z.object({
	name: z.string().min(1, { message: "Skill name is required" }),
	description: z.string().min(1, { message: "Skill description is required" }),
	license: z.string().optional(),
	metadata: z.record(z.string(), z.string()).optional(),
});

/**
 * Parse skill input to a raw GitHub URL
 *
 * @param input - Either a skill name (e.g., "frontend-design") or "owner/repo"
 * @param skillName - Optional skill name when using owner/repo format
 * @returns Raw GitHub URL to the SKILL.md file
 *
 * @example
 * parseSkillUrl("frontend-design")
 * // → https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md
 *
 * parseSkillUrl("myorg/myrepo", "custom-skill")
 * // → https://raw.githubusercontent.com/myorg/myrepo/main/skills/custom-skill/SKILL.md
 */
export function parseSkillUrl(
	input: string,
	skillName?: string,
): { url: string; source: SkillSource; name: string } {
	let owner: string;
	let repo: string;
	let name: string;

	if (input.includes("/")) {
		// Format: owner/repo
		const parts = input.split("/");
		if (parts.length !== 2) {
			throw new Error(
				`Invalid repository format: ${input}. Expected "owner/repo"`,
			);
		}
		owner = parts[0];
		repo = parts[1];
		name = skillName || repo; // If no skill name provided, use repo name
	} else {
		// Shorthand: just the skill name from anthropics/skills
		owner = DEFAULT_OWNER;
		repo = DEFAULT_REPO;
		name = input;
	}

	const url = `https://raw.githubusercontent.com/${owner}/${repo}/main/skills/${name}/SKILL.md`;

	return {
		url,
		source: { type: "github", owner, repo },
		name,
	};
}

/**
 * Fetch SKILL.md content from a URL
 */
export async function fetchSkill(url: string): Promise<string> {
	const response = await fetch(url);

	if (!response.ok) {
		if (response.status === 404) {
			throw new Error(`Skill not found at ${url}`);
		}
		throw new Error(
			`Failed to fetch skill: ${response.status} ${response.statusText}`,
		);
	}

	return response.text();
}

/**
 * Parse SKILL.md content and validate frontmatter
 */
export function parseSkillMd(content: string): {
	metadata: SkillMetadata;
	content: string;
} {
	const { data, content: body } = matter(content);

	const result = skillFrontmatterSchema.safeParse(data);
	if (!result.success) {
		// Format Zod v4 errors
		const errorMessages: string[] = [];
		for (const issue of result.error.issues) {
			const path = issue.path.map(String).join(".");
			errorMessages.push(`${path}: ${issue.message}`);
		}
		throw new Error(
			`Invalid SKILL.md frontmatter: ${errorMessages.join(", ") || "validation failed"}`,
		);
	}

	return {
		metadata: result.data as SkillMetadata,
		content: body.trim(),
	};
}

/**
 * Install a skill to the workspace
 */
export function installSkill(
	workspacePath: string,
	skillContent: string,
	metadata: SkillMetadata,
	source: SkillSource,
): InstalledSkill {
	const skillsDir = join(workspacePath, "skills");
	const skillDir = join(skillsDir, metadata.name);

	// Create skill directory
	if (!existsSync(skillsDir)) {
		mkdirSync(skillsDir, { recursive: true });
	}

	if (existsSync(skillDir)) {
		// Remove existing skill directory to update
		rmSync(skillDir, { recursive: true });
	}

	mkdirSync(skillDir, { recursive: true });

	// Write SKILL.md
	writeFileSync(join(skillDir, "SKILL.md"), skillContent);

	// Write metadata file for tracking
	const installedSkill: InstalledSkill = {
		name: metadata.name,
		description: metadata.description,
		installedAt: new Date().toISOString(),
		source,
	};

	writeFileSync(
		join(skillDir, ".skill-meta.json"),
		JSON.stringify(installedSkill, null, 2),
	);

	return installedSkill;
}

/**
 * List all installed skills
 */
export async function listSkills(
	workspacePath: string,
): Promise<InstalledSkill[]> {
	const skillsDir = join(workspacePath, "skills");

	if (!existsSync(skillsDir)) {
		return [];
	}

	const entries = readdirSync(skillsDir, { withFileTypes: true });
	const skills: InstalledSkill[] = [];

	for (const entry of entries) {
		if (!entry.isDirectory()) continue;

		const metaPath = join(skillsDir, entry.name, ".skill-meta.json");
		if (existsSync(metaPath)) {
			try {
				const content = await fs.readFile(metaPath, "utf-8");
				const meta = JSON.parse(content) as InstalledSkill;
				skills.push(meta);
			} catch {
				// If metadata is corrupted, try to get info from SKILL.md
				const skillMdPath = join(skillsDir, entry.name, "SKILL.md");
				if (existsSync(skillMdPath)) {
					try {
						const skillContent = await fs.readFile(skillMdPath, "utf-8");
						const { metadata } = parseSkillMd(skillContent);
						skills.push({
							name: metadata.name,
							description: metadata.description,
							installedAt: "unknown",
							source: { type: "github", owner: "unknown", repo: "unknown" },
						});
					} catch {
						// Skip invalid skills
					}
				}
			}
		}
	}

	return skills;
}

/**
 * Remove an installed skill
 */
export function removeSkill(workspacePath: string, skillName: string): boolean {
	const skillDir = join(workspacePath, "skills", skillName);

	if (!existsSync(skillDir)) {
		return false;
	}

	rmSync(skillDir, { recursive: true });
	return true;
}

/**
 * Get a single installed skill by name
 */
export async function getSkill(
	workspacePath: string,
	skillName: string,
): Promise<InstalledSkill | null> {
	const skills = await listSkills(workspacePath);
	return skills.find((s) => s.name === skillName) || null;
}

/**
 * Build the skills section for the system prompt
 */
export async function buildSkillsPrompt(
	workspacePath: string,
): Promise<string | null> {
	const skills = await listSkills(workspacePath);

	if (skills.length === 0) {
		return null;
	}

	const skillsXml = skills
		.map(
			(skill) => `  <skill>
    <name>${skill.name}</name>
    <description>${skill.description}</description>
  </skill>`,
		)
		.join("\n");

	return `## Available Skills

<available_skills>
${skillsXml}
</available_skills>

To use a skill, read the full SKILL.md file from the workspace/skills/{skill-name}/ directory for detailed instructions.`;
}
