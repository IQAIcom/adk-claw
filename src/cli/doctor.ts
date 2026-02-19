/**
 * CLI command for running health checks on ADK Claw configuration
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import pc from "picocolors";

const PROJECT_DIR = process.cwd();
const ADK_CLAW_DIR = join(PROJECT_DIR, ".adk-claw");
const CONFIG_PATH = join(ADK_CLAW_DIR, "config.json");
const WORKSPACE_PATH = join(ADK_CLAW_DIR, "workspace");

interface CheckResult {
	label: string;
	passed: boolean;
	detail?: string;
	critical: boolean;
}

function check(
	label: string,
	passed: boolean,
	critical: boolean,
	detail?: string,
): CheckResult {
	return { label, passed, critical, detail };
}

function printResult(result: CheckResult) {
	const icon = result.passed ? pc.green("✓") : pc.red("✗");
	const label = result.passed ? result.label : pc.red(result.label);
	const detail = result.detail ? pc.dim(` — ${result.detail}`) : "";
	console.log(`  ${icon}  ${label}${detail}`);
}

export async function doctor() {
	console.log();
	console.log(pc.bold("  ADK Claw Health Check"));
	console.log();

	const results: CheckResult[] = [];

	// 1. Config file exists
	const configExists = existsSync(CONFIG_PATH);
	results.push(
		check(
			"Config file exists",
			configExists,
			true,
			configExists ? CONFIG_PATH : `Not found at ${CONFIG_PATH}`,
		),
	);

	// 2. Config is valid JSON
	let rawConfig: Record<string, unknown> | null = null;
	if (configExists) {
		try {
			const { readFileSync } = await import("node:fs");
			rawConfig = JSON.parse(readFileSync(CONFIG_PATH, "utf-8"));
			results.push(check("Config is valid JSON", true, true));
		} catch {
			results.push(
				check("Config is valid JSON", false, true, "JSON parse error"),
			);
		}
	} else {
		results.push(
			check("Config is valid JSON", false, true, "Skipped (no config file)"),
		);
	}

	// 3. Config passes Zod schema validation
	let parsedConfig: Awaited<
		ReturnType<typeof import("../config/index.js").getRawConfig>
	> | null = null;
	if (rawConfig) {
		try {
			const { getRawConfig } = await import("../config/index.js");
			parsedConfig = getRawConfig();
			results.push(check("Config schema valid", true, true));
		} catch (err) {
			results.push(
				check(
					"Config schema valid",
					false,
					true,
					err instanceof Error ? err.message : "Schema validation failed",
				),
			);
		}
	} else {
		results.push(
			check("Config schema valid", false, true, "Skipped (no valid JSON)"),
		);
	}

	// 4. Workspace directory exists
	const workspaceExists = existsSync(WORKSPACE_PATH);
	results.push(
		check("Workspace directory exists", workspaceExists, true, WORKSPACE_PATH),
	);

	// 5. Required workspace files present
	if (workspaceExists) {
		const { validateWorkspace } = await import(
			"../agents/config/agent.config.js"
		);
		const validation = await validateWorkspace(WORKSPACE_PATH);
		results.push(
			check(
				"Workspace files present (SOUL.md, AGENTS.md, USER.md)",
				validation.valid,
				true,
				validation.valid
					? undefined
					: `Missing: ${validation.missing.join(", ")}`,
			),
		);
	} else {
		results.push(
			check(
				"Workspace files present (SOUL.md, AGENTS.md, USER.md)",
				false,
				true,
				"Skipped (no workspace)",
			),
		);
	}

	// 6. memory/ directory exists
	const memoryExists = existsSync(join(WORKSPACE_PATH, "memory"));
	results.push(check("memory/ directory exists", memoryExists, false));

	// 7. skills/ directory exists
	const skillsExists = existsSync(join(WORKSPACE_PATH, "skills"));
	results.push(check("skills/ directory exists", skillsExists, false));

	// 8. API key format valid
	const apiKey = parsedConfig?.auth?.apiKey ?? "";
	const apiKeyValid = apiKey.startsWith("sk-");
	results.push(
		check(
			"API key format valid (starts with sk-)",
			apiKeyValid,
			true,
			apiKeyValid ? undefined : "Does not start with sk-",
		),
	);

	// 9. Telegram bot token format valid
	const botToken = parsedConfig?.channels?.telegram?.botToken ?? "";
	const botTokenValid = botToken.includes(":");
	results.push(
		check(
			"Telegram bot token format valid (contains :)",
			botTokenValid,
			true,
			botTokenValid ? undefined : "Does not contain :",
		),
	);

	// 10. Telegram API reachable
	if (botTokenValid) {
		try {
			const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
			const json = (await res.json()) as { ok: boolean; description?: string };
			results.push(
				check(
					"Telegram API reachable",
					json.ok === true,
					false,
					json.ok ? undefined : (json.description ?? "API returned ok: false"),
				),
			);
		} catch (err) {
			results.push(
				check(
					"Telegram API reachable",
					false,
					false,
					err instanceof Error ? err.message : "Network error",
				),
			);
		}
	} else {
		results.push(
			check(
				"Telegram API reachable",
				false,
				false,
				"Skipped (invalid bot token)",
			),
		);
	}

	// 11. OpenRouter API reachable
	if (apiKeyValid) {
		try {
			const res = await fetch("https://openrouter.ai/api/v1/models", {
				headers: {
					Authorization: `Bearer ${apiKey}`,
				},
			});
			results.push(
				check(
					"OpenRouter API reachable",
					res.ok,
					false,
					res.ok ? undefined : `HTTP ${res.status}`,
				),
			);
		} catch (err) {
			results.push(
				check(
					"OpenRouter API reachable",
					false,
					false,
					err instanceof Error ? err.message : "Network error",
				),
			);
		}
	} else {
		results.push(
			check(
				"OpenRouter API reachable",
				false,
				false,
				"Skipped (invalid API key)",
			),
		);
	}

	// Print all results
	for (const result of results) {
		printResult(result);
	}

	console.log();

	const passed = results.filter((r) => r.passed).length;
	const total = results.length;
	const criticalFailed = results.some((r) => r.critical && !r.passed);

	const summary = `${passed}/${total} checks passed`;
	console.log(
		`  ${criticalFailed ? pc.red(summary) : passed === total ? pc.green(summary) : pc.yellow(summary)}`,
	);
	console.log();

	if (criticalFailed) {
		console.log(
			pc.dim("  Run 'adk-claw init' to set up or fix your configuration."),
		);
		console.log();
		process.exit(1);
	}
}
