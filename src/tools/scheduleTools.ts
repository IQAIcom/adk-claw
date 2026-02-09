/**
 * Schedule Tools for Agent
 * Enables the agent to dynamically add, remove, and list scheduled jobs
 */

import {
	type AgentScheduler,
	type BaseSessionService,
	createTool,
	type Event,
} from "@iqai/adk";
import { z } from "zod";
import { updateConfig } from "../lib/configWriter.js";
import { createLogger } from "../lib/logger.js";
import { wrapScheduledInput } from "../services/SchedulerService.js";

const log = createLogger("ScheduleTools");

/**
 * Lazy-bound dependencies set after scheduler initialization
 */
interface SchedulerDeps {
	scheduler: AgentScheduler;
	runner: Parameters<AgentScheduler["schedule"]>[0]["runner"];
	sessionService: BaseSessionService;
	appName: string;
	broadcastToTelegram: (jobId: string, text: string) => Promise<void>;
}

let deps: SchedulerDeps | null = null;

export function setSchedulerDeps(d: SchedulerDeps): void {
	deps = d;
}

function requireDeps(): SchedulerDeps {
	if (!deps) {
		throw new Error("Scheduler not initialized yet. Try again shortly.");
	}
	return deps;
}

/**
 * Helper to extract text from events (same logic as SchedulerService)
 */
function extractResponseText(events: Event[]): string {
	for (let i = events.length - 1; i >= 0; i--) {
		const event = events[i];
		if (event.author !== "user" && event.isFinalResponse()) {
			if (event.text) return event.text;
			if (event.content?.parts) {
				const text = event.content.parts
					.map((part) => part.text || "")
					.filter(Boolean)
					.join("");
				if (text) return text;
			}
		}
	}
	return "";
}

/**
 * Tool: Add a new scheduled job
 */
const addScheduleTool = createTool({
	name: "add_schedule",
	description:
		"Create a new scheduled/recurring task. Use cron expressions for specific times (e.g. '0 9 * * *' for daily at 9 AM) or intervalMs for fixed intervals in milliseconds. The input is the prompt that will be sent to you on each scheduled run.",
	schema: z.object({
		id: z
			.string()
			.describe("Unique job identifier (kebab-case, e.g. 'morning-briefing')"),
		cron: z
			.string()
			.optional()
			.describe("Cron expression (e.g. '0 9 * * *' for daily at 9 AM)"),
		intervalMs: z
			.number()
			.optional()
			.describe("Interval in milliseconds (alternative to cron)"),
		input: z
			.string()
			.describe("The prompt/instruction to execute on each scheduled run"),
		maxExecutions: z
			.number()
			.optional()
			.describe(
				"Maximum number of times to run. Use 1 for one-off tasks. Omit for unlimited recurring jobs.",
			),
	}),
	fn: async ({ id, cron, intervalMs, input, maxExecutions }) => {
		const { scheduler, runner, sessionService, appName, broadcastToTelegram } =
			requireDeps();

		if (!cron && !intervalMs) {
			return { success: false, error: "Either cron or intervalMs is required" };
		}

		// Check for duplicate
		if (scheduler.getJobIds().includes(id)) {
			return { success: false, error: `Job '${id}' already exists` };
		}

		const userId = "scheduler";
		const sessionId = `scheduled-${id}`;

		// Persist to config.json
		updateConfig((config) => {
			if (!config.cron) {
				config.cron = { enabled: true, jobs: [] };
			}
			config.cron.enabled = true;
			config.cron.jobs.push({
				id,
				...(cron ? { cron } : {}),
				...(intervalMs ? { intervalMs } : {}),
				input,
				enabled: true,
				...(maxExecutions ? { maxExecutions } : {}),
			});
		});

		// Pre-create session
		await sessionService.createSession(appName, userId, {}, sessionId);

		// Schedule live
		scheduler.schedule({
			id,
			cron,
			intervalMs,
			runner,
			userId,
			sessionId,
			input: wrapScheduledInput(input),
			enabled: true,
			maxExecutions,
			onTrigger: (jobId) => log.info(`Job triggered: ${jobId}`),
			onComplete: async (jobId, events) => {
				log.info(`Job completed: ${jobId} (${events.length} events)`);
				const text = extractResponseText(events);
				if (text) {
					await broadcastToTelegram(jobId, text);
				}
			},
			onError: (jobId, error) =>
				log.error(`Job failed: ${jobId} - ${error.message}`),
		});

		const schedule = cron || `every ${intervalMs}ms`;
		log.info(`Job added: ${id} (${schedule})`);

		const type = maxExecutions === 1 ? "one-off" : "recurring";
		return {
			success: true,
			id,
			schedule,
			input,
			maxExecutions: maxExecutions ?? null,
			message: `Scheduled ${type} job '${id}' with schedule: ${schedule}`,
		};
	},
});

/**
 * Tool: Remove a scheduled job
 */
const removeScheduleTool = createTool({
	name: "remove_schedule",
	description: "Remove/cancel an existing scheduled task by its ID.",
	schema: z.object({
		id: z.string().describe("The job ID to remove"),
	}),
	fn: ({ id }) => {
		const { scheduler } = requireDeps();

		const removed = scheduler.unschedule(id);
		if (!removed) {
			return { success: false, error: `Job '${id}' not found` };
		}

		// Remove from config.json
		updateConfig((config) => {
			if (config.cron?.jobs) {
				config.cron.jobs = config.cron.jobs.filter(
					(j: { id: string }) => j.id !== id,
				);
			}
		});

		log.info(`Job removed: ${id}`);
		return { success: true, message: `Removed schedule '${id}'` };
	},
});

/**
 * Tool: List all scheduled jobs with their status
 */
const listSchedulesTool = createTool({
	name: "list_schedules",
	description:
		"List all active scheduled tasks with their status, next run time, and execution count.",
	schema: z.object({}),
	fn: () => {
		const { scheduler } = requireDeps();

		const jobIds = scheduler.getJobIds();
		if (jobIds.length === 0) {
			return { schedules: [], message: "No scheduled jobs" };
		}

		const schedules = jobIds.map((id) => {
			const status = scheduler.getJobStatus(id);
			return {
				id,
				enabled: status?.enabled ?? false,
				isRunning: status?.isRunning ?? false,
				executionCount: status?.executionCount ?? 0,
				lastRunTime: status?.lastRunTime
					? new Date(status.lastRunTime).toISOString()
					: null,
				nextRunTime: status?.nextRunTime
					? new Date(status.nextRunTime).toISOString()
					: null,
				lastError: status?.lastError ?? null,
			};
		});

		return { schedules, count: schedules.length };
	},
});

/**
 * Tool: Pause or resume a scheduled job
 */
const toggleScheduleTool = createTool({
	name: "toggle_schedule",
	description:
		"Pause or resume an existing scheduled task. Paused jobs remain in config but won't trigger until resumed.",
	schema: z.object({
		id: z.string().describe("The job ID to toggle"),
		enabled: z
			.boolean()
			.describe("true to resume/enable the job, false to pause/disable it"),
	}),
	fn: ({ id, enabled }) => {
		const { scheduler } = requireDeps();

		const status = scheduler.getJobStatus(id);
		if (!status) {
			return { success: false, error: `Job '${id}' not found` };
		}

		const result = enabled ? scheduler.resume(id) : scheduler.pause(id);
		if (!result) {
			const action = enabled ? "resume" : "pause";
			return { success: false, error: `Failed to ${action} job '${id}'` };
		}

		// Update config.json
		updateConfig((config) => {
			if (config.cron?.jobs) {
				const job = config.cron.jobs.find((j: { id: string }) => j.id === id);
				if (job) {
					job.enabled = enabled;
				}
			}
		});

		const action = enabled ? "Resumed" : "Paused";
		log.info(`Job ${action.toLowerCase()}: ${id}`);
		return { success: true, message: `${action} schedule '${id}'` };
	},
});

export const scheduleTools = [
	addScheduleTool,
	removeScheduleTool,
	listSchedulesTool,
	toggleScheduleTool,
];
