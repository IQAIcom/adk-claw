import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as p from "@clack/prompts";
import pc from "picocolors";

// Project-based paths (current working directory)
const PROJECT_DIR = process.cwd();
const ADK_CLAW_DIR = join(PROJECT_DIR, ".adk-claw");
const CONFIG_PATH = join(ADK_CLAW_DIR, "config.json");
const WORKSPACE_PATH = join(ADK_CLAW_DIR, "workspace");

// Get templates directory - works in both dev (tsx) and built (node) modes
const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = existsSync(join(__dirname, "../templates"))
	? join(__dirname, "../templates") // Built mode: dist/cli -> dist/templates
	: join(__dirname, "../../templates"); // Dev mode: src/cli -> templates

interface Config {
	meta: {
		version: string;
		createdAt: string;
		lastUpdatedAt: string;
	};
	auth: {
		provider: string;
		model: string;
		apiKey: string;
	};
	agent: {
		name: string;
		workspace: string;
		heartbeat: {
			enabled: boolean;
			interval: string;
		};
	};
	channels: {
		telegram: {
			enabled: boolean;
			botToken: string;
			dmPolicy: string;
			pairedUsers: string[];
		};
	};
	tools: {
		fileSystem: {
			enabled: boolean;
			allowedPaths: string[];
		};
		scriptRunner: {
			enabled: boolean;
			allowedCommands: string[];
		};
	};
	skills: {
		enabled: boolean;
		directory: string;
		installed: string[];
	};
	memory: {
		enabled: boolean;
		provider: string;
	};
	cron: {
		enabled: boolean;
		jobs: unknown[];
	};
}

const OPENROUTER_MODELS = [
	{
		value: "anthropic/claude-sonnet-4",
		label: "Claude Sonnet 4 (Recommended)",
	},
	{ value: "anthropic/claude-3.5-sonnet", label: "Claude 3.5 Sonnet" },
	{ value: "openai/gpt-4o", label: "GPT-4o" },
	{ value: "openai/gpt-4o-mini", label: "GPT-4o Mini" },
	{ value: "google/gemini-2.0-flash-001", label: "Gemini 2.0 Flash" },
	{ value: "meta-llama/llama-3.3-70b-instruct", label: "Llama 3.3 70B" },
];

export async function init() {
	console.clear();

	p.intro(pc.bgCyan(pc.black(" ADK Claw Setup ")));

	// Check if already configured
	if (existsSync(CONFIG_PATH)) {
		const overwrite = await p.confirm({
			message: "ADK Claw is already configured. Do you want to reconfigure?",
			initialValue: false,
		});

		if (p.isCancel(overwrite) || !overwrite) {
			p.cancel("Setup cancelled.");
			process.exit(0);
		}
	}

	// Collect configuration
	const config = await collectConfig();

	if (!config) {
		p.cancel("Setup cancelled.");
		process.exit(0);
	}

	// Create directories and files
	const s = p.spinner();

	s.start("Creating configuration...");
	createConfig(config);
	s.stop("Configuration created");

	s.start("Setting up workspace...");
	setupWorkspace(config.agent.name);
	s.stop("Workspace created");

	s.start("Initializing git repository...");
	initGit();
	s.stop("Git repository initialized");

	p.note(
		`Project:   ${pc.cyan(PROJECT_DIR)}
Config:    ${pc.cyan(".adk-claw/config.json")}
Workspace: ${pc.cyan(".adk-claw/workspace/")}

Next steps:
1. Add ${pc.cyan(".adk-claw/")} to your .gitignore (contains secrets)
2. Start your Telegram bot
3. Run ${pc.cyan("adk-claw start")} to begin`,
		"Setup complete!",
	);

	p.outro(pc.green("ADK Claw is ready!"));
}

async function collectConfig(): Promise<Config | null> {
	// Agent name
	const agentName = await p.text({
		message: "What would you like to name your agent?",
		placeholder: "Jarvis",
		defaultValue: "Jarvis",
		validate: (value) => {
			if (!value || !value.trim()) return "Agent name is required";
			return undefined;
		},
	});

	if (p.isCancel(agentName)) return null;

	// Model provider (hardcoded to OpenRouter for now)
	p.log.info(`Using ${pc.cyan("OpenRouter")} as model provider`);

	// Model selection
	const model = await p.select({
		message: "Which model would you like to use?",
		options: OPENROUTER_MODELS,
	});

	if (p.isCancel(model)) return null;

	// API Key
	const apiKey = await p.password({
		message: "Enter your OpenRouter API key:",
		validate: (value) => {
			if (!value || !value.trim()) return "API key is required";
			if (!value.startsWith("sk-"))
				return "Invalid API key format (should start with sk-)";
			return undefined;
		},
	});

	if (p.isCancel(apiKey)) return null;

	// Channel (hardcoded to Telegram for now)
	p.log.info(`Using ${pc.cyan("Telegram")} as communication channel`);

	// Bot token
	const botToken = await p.password({
		message: "Enter your Telegram bot token:",
		validate: (value) => {
			if (!value || !value.trim()) return "Bot token is required";
			if (!value.includes(":")) return "Invalid bot token format";
			return undefined;
		},
	});

	if (p.isCancel(botToken)) return null;

	const now = new Date().toISOString();

	return {
		meta: {
			version: "0.1.0",
			createdAt: now,
			lastUpdatedAt: now,
		},
		auth: {
			provider: "openrouter",
			model: model as string,
			apiKey: apiKey,
		},
		agent: {
			name: agentName,
			workspace: ".adk-claw/workspace",
			heartbeat: {
				enabled: true,
				interval: "1h",
			},
		},
		channels: {
			telegram: {
				enabled: true,
				botToken: botToken,
				dmPolicy: "pairing",
				pairedUsers: [],
			},
		},
		tools: {
			fileSystem: {
				enabled: true,
				allowedPaths: [".adk-claw/workspace"],
			},
			scriptRunner: {
				enabled: true,
				allowedCommands: [
					"cd",
					"ls",
					"pwd",
					"whoami",
					"df",
					"free",
					"ps",
					"uptime",
					"date",
					"cat",
					"head",
					"tail",
					"git status",
					"git log",
					"git diff",
					"git branch",
				],
			},
		},
		skills: {
			enabled: true,
			directory: ".adk-claw/workspace/skills",
			installed: [],
		},
		memory: {
			enabled: true,
			provider: "native",
		},
		cron: {
			enabled: true,
			jobs: [],
		},
	};
}

function createConfig(config: Config) {
	// Ensure directory exists
	if (!existsSync(ADK_CLAW_DIR)) {
		mkdirSync(ADK_CLAW_DIR, { recursive: true });
	}

	// Write config
	writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}

function setupWorkspace(agentName: string) {
	// Create workspace directory
	if (!existsSync(WORKSPACE_PATH)) {
		mkdirSync(WORKSPACE_PATH, { recursive: true });
	}

	const now = new Date().toISOString().split("T")[0];

	// Copy and process templates
	const templateFiles = [
		{ src: "workspace/AGENTS.md", dest: "AGENTS.md" },
		{ src: "workspace/SOUL.md", dest: "SOUL.md" },
		{ src: "workspace/USER.md", dest: "USER.md" },
		{ src: "workspace/.gitignore", dest: ".gitignore" },
	];

	for (const file of templateFiles) {
		const srcPath = join(TEMPLATES_DIR, file.src);
		const destPath = join(WORKSPACE_PATH, file.dest);

		if (existsSync(srcPath)) {
			let content = readFileSync(srcPath, "utf-8");
			// Replace placeholders
			content = content.replace(/\{\{AGENT_NAME\}\}/g, agentName);
			content = content.replace(/\{\{USER_NAME\}\}/g, "default");
			content = content.replace(/\{\{CREATED_DATE\}\}/g, now);
			writeFileSync(destPath, content);
		}
	}

	// Create memory directory and files
	const memoryDir = join(WORKSPACE_PATH, "memory");
	if (!existsSync(memoryDir)) {
		mkdirSync(memoryDir, { recursive: true });
	}

	const memoryFiles = ["facts.md", "context.md", "preferences.md"];
	for (const file of memoryFiles) {
		const srcPath = join(TEMPLATES_DIR, "workspace/memory", file);
		const destPath = join(memoryDir, file);

		if (existsSync(srcPath)) {
			let content = readFileSync(srcPath, "utf-8");
			content = content.replace(/\{\{CREATED_DATE\}\}/g, now);
			writeFileSync(destPath, content);
		}
	}

	// Create skills directory
	const skillsDir = join(WORKSPACE_PATH, "skills");
	if (!existsSync(skillsDir)) {
		mkdirSync(skillsDir, { recursive: true });
	}
}

function initGit() {
	try {
		// Check if git is already initialized
		if (existsSync(join(WORKSPACE_PATH, ".git"))) {
			return;
		}

		execSync("git init", { cwd: WORKSPACE_PATH, stdio: "pipe" });
		execSync("git add .", { cwd: WORKSPACE_PATH, stdio: "pipe" });
		execSync('git commit -m "Initial workspace setup"', {
			cwd: WORKSPACE_PATH,
			stdio: "pipe",
		});
	} catch {
		// Git might not be installed, that's okay
	}
}
