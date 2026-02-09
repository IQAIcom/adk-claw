/**
 * Config writer utility
 * Reads, mutates, and writes back .adk-claw/config.json
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ConfigFile } from "../config/index.js";

const CONFIG_PATH = join(process.cwd(), ".adk-claw", "config.json");

/**
 * Update the config file by applying a mutator function
 * @param updater Function that mutates the config object in place
 */
export function updateConfig(updater: (config: ConfigFile) => void): void {
	if (!existsSync(CONFIG_PATH)) {
		throw new Error("Config not found. Run 'adk-claw init' first.");
	}

	const raw = readFileSync(CONFIG_PATH, "utf-8");
	const config = JSON.parse(raw) as ConfigFile;

	updater(config);

	config.meta = config.meta || {};
	config.meta.lastUpdatedAt = new Date().toISOString();

	writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}
