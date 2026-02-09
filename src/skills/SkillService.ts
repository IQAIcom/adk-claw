/**
 * Skill Service - Stub for skill management
 * TODO: Implement skill fetching and installation
 */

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
			url: `https://raw.githubusercontent.com/${owner}/${repo}/main/${name}.md`,
			source: { owner, repo },
			name,
		};
	}

	// Default to anthropics/skills repo
	return {
		url: `https://raw.githubusercontent.com/anthropics/skills/main/${input}.md`,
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
 * Parse skill markdown content
 */
export function parseSkillMd(content: string): { metadata: SkillMetadata } {
	// Extract name from first heading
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
export function installSkill(
	workspacePath: string,
	_content: string,
	metadata: SkillMetadata,
	source: SkillSource,
): InstalledSkill {
	// TODO: Actually write skill files to workspace
	console.log(
		`Would install skill to ${workspacePath}/skills/${metadata.name}`,
	);

	return {
		name: metadata.name,
		description: metadata.description,
		source,
		location: path.join(workspacePath, "skills", metadata.name, "SKILL.md"),
	};
}

/**
 * List installed skills
 */
export async function listSkills(
	_workspacePath: string,
): Promise<InstalledSkill[]> {
	// TODO: Read from workspace/skills directory
	return [];
}

/**
 * Remove a skill
 */
export function removeSkill(
	_workspacePath: string,
	_skillName: string,
): boolean {
	// TODO: Actually remove skill files
	return true;
}
