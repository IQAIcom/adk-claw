/**
 * Skill Service - Skill management and prompt building
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";

export interface SkillMetadata {
	name: string;
	description: string;
	version?: string;
}

export interface SkillSource {
	owner: string;
	repo: string;
}

export interface InstalledSkill {
	name: string;
	description: string;
	source: SkillSource;
	location: string;
}

/**
 * Parse skill URL from input
 */
export function parseSkillUrl(
	input: string,
	skillName?: string,
): { url: string; source: SkillSource; name: string } {
	// Handle owner/repo format
	if (input.includes("/")) {
		const [owner, repo] = input.split("/");
		const name = skillName || repo;
		return {
			url: `https://raw.githubusercontent.com/${owner}/${repo}/main/skills/${name}/SKILL.md`,
			source: { owner, repo },
			name,
		};
	}

	// Default to anthropics/skills repo
	return {
		url: `https://raw.githubusercontent.com/anthropics/skills/main/skills/${input}/SKILL.md`,
		source: { owner: "anthropics", repo: "skills" },
		name: input,
	};
}

/**
 * Fetch skill content from URL
 */
export async function fetchSkill(url: string): Promise<string> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`Failed to fetch skill: ${response.statusText}`);
	}
	return response.text();
}

/**
 * Parse skill markdown content (supports YAML frontmatter and heading fallback)
 */
export function parseSkillMd(content: string): { metadata: SkillMetadata } {
	// Try YAML frontmatter first
	const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
	if (frontmatterMatch) {
		const fm = frontmatterMatch[1];
		const nameMatch = fm.match(/^name:\s*(.+)/m);
		const descMatch = fm.match(/^description:\s*(.+)/m);
		if (nameMatch) {
			return {
				metadata: {
					name: nameMatch[1].trim(),
					description: descMatch ? descMatch[1].trim() : "",
				},
			};
		}
	}

	// Fallback: extract name from first heading
	const nameMatch = content.match(/^#\s+(.+)/m);
	const name = nameMatch ? nameMatch[1].trim() : "unknown";

	// Extract description from first paragraph after heading
	const descMatch = content.match(/^#.+\n\n(.+)/m);
	const description = descMatch ? descMatch[1].trim() : "";

	return {
		metadata: {
			name,
			description,
		},
	};
}

/**
 * Install a skill to the workspace
 */
export async function installSkill(
	workspacePath: string,
	content: string,
	metadata: SkillMetadata,
	source: SkillSource,
): Promise<InstalledSkill> {
	const skillDir = path.join(workspacePath, "skills", metadata.name);
	const skillMdPath = path.join(skillDir, "SKILL.md");

	await fs.mkdir(skillDir, { recursive: true });
	await fs.writeFile(skillMdPath, content, "utf-8");

	return {
		name: metadata.name,
		description: metadata.description,
		source,
		location: skillMdPath,
	};
}

/**
 * List installed skills by scanning the workspace/skills directory
 */
export async function listSkills(
	workspacePath: string,
): Promise<InstalledSkill[]> {
	const skillsDir = path.join(workspacePath, "skills");

	try {
		const entries = await fs.readdir(skillsDir, { withFileTypes: true });
		const skills: InstalledSkill[] = [];

		for (const entry of entries) {
			if (!entry.isDirectory()) continue;

			const skillMdPath = path.join(skillsDir, entry.name, "SKILL.md");
			try {
				const content = await fs.readFile(skillMdPath, "utf-8");
				const { metadata } = parseSkillMd(content);
				skills.push({
					name: metadata.name,
					description: metadata.description,
					source: { owner: "", repo: "" },
					location: skillMdPath,
				});
			} catch {
				// Skip directories without a valid SKILL.md
			}
		}

		return skills;
	} catch {
		// skills directory doesn't exist yet
		return [];
	}
}

/**
 * Remove a skill
 */
export async function removeSkill(
	workspacePath: string,
	skillName: string,
): Promise<boolean> {
	const skillDir = path.join(workspacePath, "skills", skillName);
	try {
		await fs.rm(skillDir, { recursive: true });
		return true;
	} catch {
		return false;
	}
}

/**
 * Escape XML special characters
 */
function escapeXml(str: string): string {
	return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Build the skills prompt XML for inclusion in the system prompt.
 * Returns null if no skills are installed.
 */
export async function buildSkillsPrompt(
	workspacePath: string,
): Promise<string | null> {
	const skills = await listSkills(workspacePath);
	if (skills.length === 0) return null;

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
