/**
 * Dynamic loader for private (gitignored) tools.
 *
 * Scans dist/tools/private/ at runtime and imports any modules that
 * export an array of tools following the naming convention:
 *   export const <name>Tools = [...]
 *
 * This lets developers drop tool files into src/tools/private/ without
 * touching any tracked source files.
 */

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { BaseTool } from "@iqai/adk";

export async function loadPrivateTools(): Promise<BaseTool[]> {
	// Resolve private tools dir relative to this file's location
	// Works in both dev mode (src/tools/) and built mode (dist/tools/)
	const __dirname = new URL(".", import.meta.url).pathname;
	const privateDir = join(__dirname, "private");

	if (!existsSync(privateDir)) {
		return [];
	}

	const files = readdirSync(privateDir).filter(
		(f) =>
			(f.endsWith(".js") || f.endsWith(".ts")) &&
			!f.endsWith(".d.ts") &&
			!f.startsWith("_"),
	);

	const allTools: BaseTool[] = [];

	for (const file of files) {
		try {
			const filePath = join(privateDir, file);
			const moduleUrl = pathToFileURL(filePath).href;
			const mod = await import(moduleUrl);

			// Look for exports matching *Tools (array) or *Tool (single)
			for (const [key, value] of Object.entries(mod)) {
				if (Array.isArray(value) && key.endsWith("Tools")) {
					allTools.push(...(value as BaseTool[]));
				}
			}
		} catch (err) {
			console.warn(`[private-loader] Failed to load ${file}:`, err);
		}
	}

	return allTools;
}
