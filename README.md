# ADK Claw

Personal AI assistant CLI with persistent memory, Telegram integration, and extensible skills. Built on [`@iqai/adk`](https://github.com/IQAICOM/adk-ts).

## Quick Start

```bash
pnpm install
pnpm dev:cli            # runs init wizard
pnpm dev:cli start      # launch the bot
```

Or with a built version:

```bash
pnpm build
pnpm cli init           # run built CLI directly
pnpm cli start
```

To use `adk-claw` as a global command (no npm publish needed):

```bash
pnpm build
pnpm link --global      # symlinks local build to global bin
adk-claw init
adk-claw start
```

## What It Does

ADK Claw creates a personal AI agent that:

- Runs on Telegram (more channels planned)
- Remembers things across conversations via persistent markdown-based memory
- Installs skills from GitHub repos to extend its capabilities
- Uses OpenRouter to access any LLM (Claude, GPT-4o, Gemini, Llama, etc.)
- Executes allow-listed shell commands on your behalf

## Setup

### Init Wizard

Running `adk-claw init` walks you through:

1. **Agent name** - your assistant's name (default: "Jarvis")
2. **Model** - which LLM to use via OpenRouter
3. **OpenRouter API key** - from [openrouter.ai/keys](https://openrouter.ai/keys)
4. **Telegram bot token** - from [@BotFather](https://t.me/BotFather)

This creates:

```
.adk-claw/
├── config.json              # All settings (API keys, model, channels)
├── credentials/             # Pairing data (auto-created on first pair)
└── workspace/
    ├── SOUL.md              # Agent personality and instructions
    ├── AGENTS.md            # Workspace context
    ├── USER.md              # User profile
    ├── memory/              # Memory storage (files auto-created by agent)
    └── skills/              # Installed skills
```

> Add `.adk-claw/` to your `.gitignore` - it contains API keys.

### Environment Variables (Optional)

The init wizard handles config, but you can also use `.env`:

```bash
OPENROUTER_API_KEY=sk-...       # Required
LLM_MODEL=anthropic/claude-sonnet-4-5  # Model identifier
TELEGRAM_BOT_TOKEN=...          # Telegram bot token
ADK_DEBUG=true                  # Enable debug logging
```

## CLI Commands

```
adk-claw init                                         # Setup wizard
adk-claw start                                        # Launch Telegram bot
adk-claw skill add owner/repo --skill name            # Install a skill
adk-claw skill list                                   # List installed skills
adk-claw skill remove <name>                          # Remove a skill
adk-claw pairing list telegram                        # Pending pairing requests
adk-claw pairing approve telegram <CODE>              # Approve a user
adk-claw pairing deny telegram <CODE>                 # Deny a request
adk-claw pairing users telegram                       # List approved users
adk-claw pairing remove telegram <USER_ID>            # Revoke access
```

## Features

### Memory System

The agent has persistent memory powered by `@iqai/adk`'s `MemoryService`. It uses four memory tools:

| Tool | Description |
|------|-------------|
| `preload_memory` | Auto-preloads the top 5 relevant memories into context at each request start |
| `recall_memory` | Semantic + keyword search across all stored memories |
| `write_memory` | Store a memory with optional `category` (`facts`, `preferences`, `context`) and `keyFacts` array |
| `forget_memory` | Delete memories by query or IDs (requires explicit `confirmDelete: true`) |

Memory is stored in `.adk-claw/workspace/memory/` using `FileStorageProvider` (markdown files with YAML frontmatter, auto-created when the agent writes). Embeddings are generated via OpenRouter (`openai/text-embedding-3-small`) for semantic search.

Sessions are saved to memory when a user runs `/new` in Telegram, which calls `memoryService.addSessionToMemory()` to persist the conversation and generate a summary.

Subagents spawned via `delegate_task` have access to `recall_memory` and `write_memory` only (`forget_memory` is withheld for safety).

### Skills

Skills are markdown instruction files fetched from GitHub repos and injected into the agent's system prompt.

**Install a skill:**

```bash
# From any GitHub repo with a skills/ directory
adk-claw skill add anthropics/skills --skill frontend-design

# Full GitHub URL
adk-claw skill add https://github.com/vercel-labs/agent-skills --skill web-design-guidelines
```

The fetcher tries multiple path patterns (`skills/{name}/SKILL.md`, `{name}/SKILL.md`, root `SKILL.md`) across both `main` and `master` branches.

Skills use YAML frontmatter for metadata:

```yaml
---
name: frontend-design
description: Create distinctive, production-grade frontend interfaces...
---
# Instructions the agent follows when this skill is triggered...
```

At runtime, installed skills appear in the system prompt as XML with name, description, and absolute file path. When a user request matches a skill's description, the agent reads the full SKILL.md for detailed instructions.

### Telegram Integration

The bot connects via MCP (Model Context Protocol) Telegram sampling. It supports:

- **Bot commands:** `/start` (pair), `/new` (save & reset session), `/reset` (clear session), `/help`
- **Session management:** Per-chat message history, persisted to memory on `/new`
- **Pairing security:** Code-based authorization (see below)

### Pairing System

Unauthorized users can't chat with your bot. The flow:

1. User sends `/start` to the bot
2. Bot generates an 8-character pairing code (expires in 1 hour, max 3 pending)
3. User shares the code with you
4. You approve: `adk-claw pairing approve telegram ABC12DEF`
5. User is added to the allowlist and can now chat

Pairing data is stored in `.adk-claw/credentials/`.

### Scheduled Tasks

The agent can manage its own scheduled/recurring tasks using cron expressions or fixed intervals. All scheduled job results are automatically broadcast to paired Telegram users.

**Schedule Tools:**

| Tool | Description |
|------|-------------|
| `add_schedule` | Create a recurring task with cron or interval |
| `remove_schedule` | Delete a scheduled task by ID |
| `list_schedules` | View all schedules with status and next run time |
| `toggle_schedule` | Pause or resume a scheduled task |

**Examples:**

```bash
# Daily morning briefing at 9 AM
"Add a schedule with ID 'morning-briefing', cron '0 9 * * *',
 input 'Provide a brief summary of today's weather and top news'"

# Check disk space every 6 hours
"Add a schedule with ID 'disk-check', intervalMs 21600000,
 input 'Check disk usage with df -h and warn if any partition is over 80%'"

# One-off reminder
"Add a schedule with ID 'meeting-reminder', cron '0 14 * * 5',
 maxExecutions 1, input 'Remind me about the team meeting at 2 PM'"
```

**Cron Expression Format:**

```
* * * * *
│ │ │ │ └─ Day of week (0-6, 0=Sunday)
│ │ │ └─── Month (1-12)
│ │ └───── Day of month (1-31)
│ └─────── Hour (0-23)
└───────── Minute (0-59)
```

Common patterns:
- `0 9 * * *` - Daily at 9 AM
- `*/15 * * * *` - Every 15 minutes
- `0 0 * * 0` - Weekly on Sunday at midnight
- `0 8 * * 1-5` - Weekdays at 8 AM

**Limits:**
- Maximum 50 scheduled jobs
- Jobs persist across restarts via `config.json`
- Sessions are cleaned up on shutdown to prevent memory leaks

### Shell Tools

The agent can run shell commands via the `exec_shell` tool, restricted to an allowlist:

```
cd, ls, pwd, whoami, df, free, ps, uptime, date,
cat, head, tail, git status, git log, git diff, git branch, gh
```

Supports chaining (`&&`, `||`, `;`) and piping (`|`) — each segment is validated independently against the allowlist.

Security:
- Simple commands run via `execFile` (no shell layer); chained/piped commands use `sh -c`
- Dangerous patterns are blocked: command substitution (`$()`, backticks), redirects (`>`, `<`), background (`&`), subshells
- 30s timeout, 1MB output cap
- Allowlist is configurable in `config.json` under `tools.scriptRunner.allowedCommands`

### Workspace File Tools

The agent has MCP-based file operations scoped to the `.adk-claw/workspace/` directory:

| Tool | Description |
|------|-------------|
| `read_file` | Read any file in workspace |
| `write_file` | Write or create files |
| `list_directory` | List files and directories |
| `search_files` | Search files by name or content |
| `get_file_info` | Get file metadata (size, modified date) |
| `create_directory` | Create directories |
| `move_file` | Move or rename files/directories |

### Task Delegation

The `delegate_task` tool spawns parallel subagents to handle complex tasks:

```
"Delegate these tasks: research X, summarize Y, update file Z"
```

Each subtask specifies which tool groups the subagent can access: `shell`, `filesystem`, `memory`. Subagents are limited to 3 LLM calls each and run concurrently.

### Private Tools

Custom tools can be added to `src/tools/private/` (gitignored). The `private-loader` auto-discovers any file exporting a `*Tools` array and loads them into the agent at startup. This lets you extend the agent with personal integrations (Discord, desktop control, etc.) without committing secrets to the repo.

## Project Structure

```
src/
├── cli/                    # CLI commands
│   ├── index.ts           # CLI router (init, start, skill, pairing, help, version)
│   ├── init.ts            # Setup wizard
│   ├── start.ts           # Launches Telegram bot
│   ├── skill.ts           # Skill management (add/list/remove)
│   └── pairing.ts         # User pairing management
├── agents/                 # Agent creation and configuration
│   ├── agent.ts           # Main agent factory (createClawdAgent)
│   ├── config/
│   │   └── agent.config.ts # System prompt builder, workspace config loader
│   └── telegram-agent/    # Telegram-specific LlmAgent and MCP tools
├── config/                 # Config loading, validation (Zod), AppConfig
├── lib/                    # Utilities (logger, pairing, OpenRouter, tokens)
├── memory/                 # Memory service factory (FileStorageProvider + embeddings)
├── services/               # External service integrations
│   ├── TelegramService.ts # Main Telegram bot with MCP sampling
│   ├── SessionManager.ts  # Per-chat session tracking
│   └── SchedulerService.ts # Cron job execution and broadcasting
├── skills/                 # SkillService - fetch, parse, install from GitHub
├── tools/                  # Agent tools
│   ├── shellTools.ts      # Allowlist-based shell execution
│   ├── fileSystemTools.ts # MCP workspace file operations
│   ├── scheduleTools.ts   # Dynamic cron job management
│   ├── delegateTools.ts   # Subagent spawning tool
│   └── private-loader.ts  # Dynamic loader for gitignored private tools
└── types/                  # TypeScript type definitions
templates/
└── workspace/              # Templates copied during init (SOUL.md, AGENTS.md, etc.)
```

## Development

```bash
pnpm dev:cli              # Run CLI in dev mode (tsx src/cli/index.ts)
pnpm dev:cli start        # Launch bot in dev mode
pnpm dev                  # Run with file watch (tsx watch src/index.ts)
pnpm build                # Compile TS + copy templates to dist/
pnpm cli                  # Run built CLI (node dist/cli/index.js)
pnpm cli start            # Launch bot from built version
pnpm lint:fix             # Fix linting issues (Biome)
```

To register `adk-claw` as a global command without publishing to npm:

```bash
pnpm build
pnpm link --global
adk-claw start            # now works from anywhere
```

The build copies `templates/` to `dist/templates/` so the packaged CLI can find them. Template path resolution checks both locations automatically.

### Tech Stack

- **Runtime:** Node.js with ES Modules
- **Language:** TypeScript (strict, ES2022 target)
- **Package Manager:** pnpm
- **Framework:** [@iqai/adk](https://github.com/IQAICOM/adk-ts)
- **LLM Provider:** [OpenRouter](https://openrouter.ai) via `@openrouter/ai-sdk-provider`
- **CLI Prompts:** @clack/prompts
- **Validation:** Zod
- **Linting:** Biome
- **Git Hooks:** Husky + lint-staged

## Config Reference

`config.json` schema (created by init):

```jsonc
{
  "meta": { "version": "0.1.0", "createdAt": "...", "lastUpdatedAt": "..." },
  "auth": {
    "provider": "openrouter",
    "model": "anthropic/claude-sonnet-4",
    "apiKey": "sk-..."
  },
  "agent": {
    "name": "Jarvis",
    "workspace": ".adk-claw/workspace",
    "heartbeat": { "enabled": true, "interval": "1h" }
  },
  "channels": {
    "telegram": {
      "enabled": true,
      "botToken": "...",
      "dmPolicy": "pairing",
      "pairedUsers": []
    },
    "discord": { "enabled": false, "userToken": "..." },  // optional
    "github": { "enabled": false, "token": "..." }         // optional
  },
  "tools": {
    "fileSystem": { "enabled": true, "allowedPaths": [".adk-claw/workspace"] },
    "scriptRunner": { "enabled": true, "allowedCommands": ["ls", "pwd", "..."] }
  },
  "skills": { "enabled": true, "directory": ".adk-claw/workspace/skills", "installed": [] },
  "memory": { "enabled": true, "provider": "native" },
  "cron": {
    "enabled": true,
    "jobs": [
      // Each job: { id, cron?, intervalMs?, input, enabled?, maxExecutions?, executionCount? }
    ]
  }
}
```

## Customizing Your Agent

Edit the workspace markdown files to change behavior:

- **`.adk-claw/workspace/SOUL.md`** - Personality, tone, core instructions
- **`.adk-claw/workspace/AGENTS.md`** - Workspace context and capabilities
- **`.adk-claw/workspace/USER.md`** - Your profile (name, preferences, background)

These are injected into the system prompt at startup. The agent also reads memory files for continuity across sessions.

## License

MIT
