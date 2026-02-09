/**
 * Skill-related type definitions
 */

export interface SkillMetadata {
	name: string;
	description: string;
	license?: string;
	metadata?: Record<string, string>;
}

export interface InstalledSkill {
	name: string;
	description: string;
	installedAt: string;
	source: SkillSource;
	location: string;
}

export interface SkillSource {
	type: "github";
	owner: string;
	repo: string;
}
