/**
 * SkillService - Core skill management
 * Handles fetching, parsing, installing, and removing skills
 */

import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import type {
	InstalledSkill,
	SkillMetadata,
	SkillSource,
} from "../types/skills.js";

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
 * Parse GitHub input to extract owner, repo, and skill name
 *
 * Supports multiple formats:
 * - Owner/repo: "anthropics/skills" with --skill flag
 * - Full URL: "https://github.com/owner/repo" with --skill flag
 *
 * @example
 * parseGitHubInput("anthropics/skills", "frontend-design")
 * // → { owner: "anthropics", repo: "skills", skillName: "frontend-design" }
 *
 * parseGitHubInput("https://github.com/getsentry/skills", "find-bugs")
 * // → { owner: "getsentry", repo: "skills", skillName: "find-bugs" }
 */
export function parseGitHubInput(
	input: string,
	skillName?: string,
): { owner: string; repo: string; skillName: string } {
	// Handle full GitHub URLs
	if (input.startsWith("https://github.com/")) {
		const urlPath = input.replace("https://github.com/", "");
		const parts = urlPath.split("/").filter(Boolean);
		if (parts.length < 2) {
			throw new Error(`Invalid GitHub URL: ${input}`);
		}
		const owner = parts[0];
		const repo = parts[1];
		const name = skillName || repo;
		return { owner, repo, skillName: name };
	}

	// Handle owner/repo format
	if (input.includes("/")) {
		const parts = input.split("/");
		if (parts.length !== 2) {
			throw new Error(
				`Invalid repository format: ${input}. Expected "owner/repo"`,
			);
		}
		const owner = parts[0];
		const repo = parts[1];
		const name = skillName || repo;
		return { owner, repo, skillName: name };
	}

	throw new Error(
		`Invalid skill source: "${input}". Use owner/repo format (e.g. anthropics/skills --skill frontend-design)`,
	);
}

/**
 * Generate possible SKILL.md paths to try
 * Different repos structure their skills differently
 */
function getSkillPaths(
	owner: string,
	repo: string,
	skillName: string,
): string[] {
	const paths: string[] = [];

	// Try both main and master branches
	for (const branch of ["main", "master"]) {
		const base = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}`;
		paths.push(
			// Most common: skills/{name}/SKILL.md (anthropics convention)
			`${base}/skills/${skillName}/SKILL.md`,
			// Skill folder at root: {name}/SKILL.md
			`${base}/${skillName}/SKILL.md`,
			// Single skill repo: SKILL.md at root
			`${base}/SKILL.md`,
		);
	}

	return paths;
}

/**
 * Fetch SKILL.md by trying multiple possible paths
 */
export async function fetchSkillFromRepo(
	owner: string,
	repo: string,
	skillName: string,
): Promise<{ content: string; url: string }> {
	const paths = getSkillPaths(owner, repo, skillName);
	const errors: string[] = [];

	for (const url of paths) {
		try {
			const response = await fetch(url);
			if (response.ok) {
				const content = await response.text();
				return { content, url };
			}
			if (response.status !== 404) {
				errors.push(`${url}: ${response.status} ${response.statusText}`);
			}
		} catch (err) {
			errors.push(
				`${url}: ${err instanceof Error ? err.message : "fetch failed"}`,
			);
		}
	}

	throw new Error(
		`Could not find SKILL.md for "${skillName}" in ${owner}/${repo}.\n` +
			`Tried paths:\n${paths.map((p) => `  - ${p}`).join("\n")}` +
			(errors.length > 0
				? `\nErrors:\n${errors.map((e) => `  - ${e}`).join("\n")}`
				: ""),
	);
}

/**
 * Fetch SKILL.md content from a direct URL (legacy support)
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
export async function installSkill(
	workspacePath: string,
	skillContent: string,
	metadata: SkillMetadata,
	source: SkillSource,
): Promise<InstalledSkill> {
	const skillsDir = join(workspacePath, "skills");
	const skillDir = join(skillsDir, metadata.name);
	const skillMdPath = join(skillDir, "SKILL.md");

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
	writeFileSync(skillMdPath, skillContent);

	// Write metadata file for tracking
	const installedSkill: InstalledSkill = {
		name: metadata.name,
		description: metadata.description,
		installedAt: new Date().toISOString(),
		source,
		location: skillMdPath,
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

	try {
		await fs.access(skillsDir);
	} catch {
		return [];
	}

	const entries = await fs.readdir(skillsDir, { withFileTypes: true });
	const skills: InstalledSkill[] = [];

	for (const entry of entries) {
		if (!entry.isDirectory()) continue;

		const metaPath = join(skillsDir, entry.name, ".skill-meta.json");
		if (existsSync(metaPath)) {
			try {
				const content = await fs.readFile(metaPath, "utf-8");
				const meta = JSON.parse(content) as InstalledSkill;
				// Backfill location if missing from older installs
				if (!meta.location) {
					meta.location = join(skillsDir, entry.name, "SKILL.md");
				}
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
							location: skillMdPath,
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
 * Escape XML special characters
 */
function escapeXml(str: string): string {
	return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Build the skills section for the system prompt.
 * Returns null if no skills are installed.
 */
export async function buildSkillsPrompt(
	workspacePath: string,
): Promise<string | null> {
	const skills = await listSkills(workspacePath);

	if (skills.length === 0) {
		return null;
	}

	const skillEntries = skills
		.map(
			(skill) =>
				`  <skill>
    <name>${escapeXml(skill.name)}</name>
    <description>${escapeXml(skill.description)}</description>
    <location>${escapeXml(skill.location)}</location>
  </skill>`,
		)
		.join("\n");

	return `## Installed Skills

The following skills are available. When a user request matches a skill's description, read its SKILL.md file at the given location for full instructions, then follow them.

<installed-skills>
${skillEntries}
</installed-skills>`;
}
