---
version: 1.0.0
created: {{CREATED_DATE}}
---

# Agents

Define your agent configurations here. Each agent has its own personality, capabilities, and tools.

## Primary Agent

```yaml
name: {{AGENT_NAME}}
description: Your personal AI assistant
enabled: true
```

### Capabilities

- Conversational interactions via Telegram
- File system operations within workspace
- Script execution (with user approval)
- Memory persistence across sessions
- Skill invocation

### Tools

- **fileSystem**: Read/write files in workspace
- **scriptRunner**: Execute approved scripts
- **memory**: Access and update memory files

### Triggers

- Direct messages on paired Telegram
- Scheduled heartbeat checks
- Cron job executions

## Adding New Agents

To add a new agent, create a section with:

```yaml
name: AgentName
description: What this agent does
enabled: true/false
tools:
  - tool1
  - tool2
triggers:
  - trigger1
```
