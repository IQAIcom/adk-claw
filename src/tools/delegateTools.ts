/**
 * Delegate Task Tool
 * Allows the main agent to spawn subagents on-the-fly with dynamic capabilities.
 * Accepts an array of tasks for true parallel execution via Promise.all,
 * since ADK's tool handler runs tool calls sequentially.
 */

import {
	AgentBuilder,
	type BaseTool,
	createTool,
	type MemoryService,
	RunConfig,
} from "@iqai/adk";
import { z } from "zod";
import { createLogger } from "../lib/logger.js";

const log = createLogger("Delegate");

const toolGroupNames = [
	"shell",
	"filesystem",
	"remoteFilesystem",
	"memory",
] as const;
type ToolGroupName = (typeof toolGroupNames)[number];

/** Max LLM round-trips per subagent to keep delegation fast */
const MAX_LLM_CALLS = 3;

const SHELL_CONSTRAINTS = `
Shell tool constraints (exec_shell):
- Only simple commands are allowed: git status, git log, git diff, git branch, ls, date, gh, etc.
- Do NOT use shell metacharacters (; & | $ !), pipes, or command chaining.
- Do NOT use flags like -C for changing directories. Just run commands directly.`;

const taskSchema = z.object({
	task: z.string().describe("The task/question for the subagent to accomplish"),
	instruction: z
		.string()
		.describe("System instruction defining the subagent's role and approach"),
	tools: z
		.array(z.enum(toolGroupNames))
		.default(["filesystem"])
		.describe(
			"Tool groups the subagent needs: shell (exec commands), filesystem (read/write files), remoteFilesystem (read files on remote machine via SSH), memory (recall/write memories)",
		),
});

export interface DelegateToolContext {
	/** Model instance (return value of openrouter()) */
	model: Parameters<AgentBuilder["withModel"]>[0];
	toolGroups: Record<ToolGroupName, BaseTool[]>;
	/** Memory service for subagents that request memory tools */
	memoryService?: MemoryService;
}

let delegateCounter = 0;

async function runSubagent(
	context: DelegateToolContext,
	params: z.infer<typeof taskSchema>,
) {
	const id = ++delegateCounter;
	const agentName = `subagent_${id}`;
	const { task, instruction, tools: requestedGroups } = params;

	log.info(`Spawning ${agentName} with tools: [${requestedGroups.join(", ")}]`);

	// Resolve requested tool groups to actual tool instances
	const resolvedTools: BaseTool[] = [];
	for (const group of requestedGroups) {
		resolvedTools.push(...context.toolGroups[group]);
	}

	// Inject tool-specific constraints into the instruction
	let fullInstruction = instruction;
	if (requestedGroups.includes("shell")) {
		fullInstruction += `\n${SHELL_CONSTRAINTS}`;
	}

	try {
		const builder = AgentBuilder.create(agentName)
			.withDescription(`Subagent handling: ${task.slice(0, 100)}`)
			.withInstruction(fullInstruction)
			.withModel(context.model)
			.withRunConfig(new RunConfig({ maxLlmCalls: MAX_LLM_CALLS }))
			.withQuickSession({ userId: "subagent", appName: agentName })
			.withTools(...resolvedTools);

		// Attach memory service when memory tools are requested
		if (requestedGroups.includes("memory") && context.memoryService) {
			builder.withMemory(context.memoryService);
		}

		const response = await builder.ask(task);

		log.info(`${agentName} completed`);

		return {
			success: true as const,
			task,
			result: response,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unknown error";
		log.error(`${agentName} failed: ${message}`);
		return {
			success: false as const,
			task,
			error: message,
		};
	}
}

export function createDelegateTaskTool(context: DelegateToolContext): BaseTool {
	return createTool({
		name: "delegate_task",
		description:
			"Spawn one or more subagents to handle tasks. Each subagent runs with its own instruction and toolset. Multiple tasks in the array execute in parallel.",
		schema: z.object({
			tasks: z
				.array(taskSchema)
				.min(1)
				.describe("Array of tasks to delegate. All tasks run in parallel."),
		}),
		fn: async ({ tasks }) => {
			if (tasks.length === 1) {
				return runSubagent(context, tasks[0]);
			}

			log.info(`Delegating ${tasks.length} tasks in parallel`);
			const results = await Promise.all(
				tasks.map((t) => runSubagent(context, t)),
			);
			return { results };
		},
	});
}
