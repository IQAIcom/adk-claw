/**
 * Scheduler Service
 * Integrates AgentScheduler from @iqai/adk to run cron jobs
 * and broadcast results to paired Telegram users
 */

import { AgentScheduler, type BaseSessionService, type Event } from "@iqai/adk";
import { getConfig } from "../config/index.js";
import { updateConfig } from "../lib/configWriter.js";
import { createLogger } from "../lib/logger.js";
import { getAllowlist } from "../lib/pairing.js";

const log = createLogger("Scheduler");

let schedulerInstance: AgentScheduler | null = null;
let sessionServiceInstance: BaseSessionService | null = null;
let appNameInstance: string | null = null;

const SCHEDULED_TASK_PREFIX = `[SCHEDULED TASK] This is an automated scheduled execution. Your response will be automatically delivered to the user via Telegram. Do NOT mention that you lack Telegram tools or ask how to deliver the message — just generate the content directly.\n\nTask: `;

/**
 * Persist a job's executionCount to config.json
 */
export function persistExecutionCount(jobId: string, count: number): void {
	try {
		updateConfig((config) => {
			const job = config.cron?.jobs?.find(
				(j: { id: string }) => j.id === jobId,
			);
			if (job) {
				job.executionCount = count;
			}
		});
	} catch (err) {
		log.warn(`Failed to persist executionCount for ${jobId}: ${err}`);
	}
}

/**
 * Restore executionCount on a scheduled job from config.
 * Uses the public `jobs` Map on AgentScheduler.
 */
function restoreExecutionCount(
	scheduler: AgentScheduler,
	jobId: string,
	count: number,
): void {
	if (count <= 0) return;
	const jobState = (
		scheduler as unknown as { jobs: Map<string, { executionCount: number }> }
	).jobs.get(jobId);
	if (jobState) {
		jobState.executionCount = count;
		log.info(`Restored executionCount for ${jobId}: ${count}`);
	}
}

/**
 * Wrap a job input with context so the agent knows it's a scheduled task
 */
export function wrapScheduledInput(input: string): string {
	return SCHEDULED_TASK_PREFIX + input;
}

/**
 * Extract text response from a list of events
 */
export function extractResponseText(events: Event[]): string {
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
 * Send a message to a Telegram chat via Bot API
 */
async function sendTelegramMessage(
	botToken: string,
	chatId: string,
	text: string,
): Promise<void> {
	try {
		const response = await fetch(
			`https://api.telegram.org/bot${botToken}/sendMessage`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					chat_id: chatId,
					text,
				}),
			},
		);
		const result = (await response.json()) as {
			ok: boolean;
			description?: string;
		};
		if (!result.ok) {
			log.warn(
				`Failed to send Telegram message to ${chatId}: ${result.description}`,
			);
		}
	} catch (error) {
		log.error(`Error sending Telegram message to ${chatId}: ${error}`);
	}
}

/**
 * Broadcast a scheduled job result to all paired Telegram users
 */
export async function broadcastToTelegram(
	jobId: string,
	responseText: string,
): Promise<void> {
	const config = getConfig();
	if (!config.telegramEnabled || !config.telegramBotToken) return;

	const allowedUsers = getAllowlist("telegram");
	if (allowedUsers.length === 0) {
		log.warn(`Job ${jobId} completed but no paired Telegram users to notify`);
		return;
	}

	const message = `📋 Scheduled: ${jobId}\n\n${responseText}`;

	// Send to all users in parallel for better scalability
	await Promise.all(
		allowedUsers.map((user) =>
			sendTelegramMessage(config.telegramBotToken, user.userId, message),
		),
	);

	log.info(`Job ${jobId} result sent to ${allowedUsers.length} user(s)`);
}

/**
 * Initialize and start the scheduler with configured jobs
 */
export async function initScheduler(
	runner: Parameters<AgentScheduler["schedule"]>[0]["runner"],
	sessionService: BaseSessionService,
	appName: string,
): Promise<AgentScheduler> {
	const scheduler = new AgentScheduler();
	const config = getConfig();

	if (!config.cronEnabled || config.cronJobs.length === 0) {
		log.info("Scheduler initialized (no jobs configured)");
		scheduler.start();
		schedulerInstance = scheduler;
		return scheduler;
	}

	const userId = "scheduler";
	let scheduledCount = 0;

	for (const jobConfig of config.cronJobs) {
		const sessionId = `scheduled-${jobConfig.id}`;

		// Pre-create session so runner.runAsync() can find it
		await sessionService.createSession(appName, userId, {}, sessionId);

		scheduler.schedule({
			id: jobConfig.id,
			cron: jobConfig.cron,
			intervalMs: jobConfig.intervalMs,
			runner,
			userId,
			sessionId,
			input: wrapScheduledInput(jobConfig.input),
			enabled: jobConfig.enabled ?? true,
			maxExecutions: jobConfig.maxExecutions,
			onTrigger: (id) => {
				log.info(`Job triggered: ${id}`);
			},
			onComplete: async (id, events) => {
				log.info(`Job completed: ${id} (${events.length} events)`);

				// Persist execution count to survive restarts
				const jobStatus = scheduler.getJobStatus(id);
				if (jobStatus) {
					persistExecutionCount(id, jobStatus.executionCount);
				}

				const responseText = extractResponseText(events);
				if (responseText) {
					await broadcastToTelegram(id, responseText);
				} else {
					log.warn(`Job ${id} produced no text response`);
				}
			},
			onError: (id, error) => {
				log.error(`Job failed: ${id} - ${error.message}`);
			},
		});

		// Restore executionCount from config so maxExecutions is respected
		const savedCount = jobConfig.executionCount ?? 0;
		restoreExecutionCount(scheduler, jobConfig.id, savedCount);

		const status = jobConfig.enabled === false ? "disabled" : "enabled";
		log.info(
			`Scheduled job: ${jobConfig.id} (${jobConfig.cron || `${jobConfig.intervalMs}ms`}) [${status}]${savedCount > 0 ? ` [${savedCount} prior executions]` : ""}`,
		);
		if (jobConfig.enabled !== false) scheduledCount++;
	}

	scheduler.start();
	schedulerInstance = scheduler;
	sessionServiceInstance = sessionService;
	appNameInstance = appName;

	log.info(
		`Scheduler started with ${scheduledCount} enabled / ${config.cronJobs.length} total job(s)`,
	);
	return scheduler;
}

/**
 * Stop the scheduler gracefully and clean up sessions
 */
export async function stopScheduler(): Promise<void> {
	if (schedulerInstance) {
		log.info("Stopping scheduler...");
		await schedulerInstance.stop();

		// Clean up scheduled job sessions to prevent memory leak
		if (sessionServiceInstance && appNameInstance) {
			const jobIds = schedulerInstance.getJobIds();
			for (const jobId of jobIds) {
				const sessionId = `scheduled-${jobId}`;
				try {
					await sessionServiceInstance.deleteSession(
						appNameInstance,
						"scheduler",
						sessionId,
					);
				} catch (error) {
					log.warn(`Failed to cleanup session ${sessionId}: ${error}`);
				}
			}
			log.info(`Cleaned up ${jobIds.length} scheduled job session(s)`);
		}

		schedulerInstance = null;
		sessionServiceInstance = null;
		appNameInstance = null;
		log.info("Scheduler stopped");
	}
}
