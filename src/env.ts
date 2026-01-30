import { config } from "dotenv";
import { z } from "zod";

config();

/**
 * Environment variable schema for Jarvis
 *
 * Supports multiple LLM providers via OpenRouter:
 * - OPENROUTER_API_KEY: Required for OpenRouter access
 * - LLM_MODEL: Model identifier (e.g., "anthropic/claude-sonnet-4-5")
 */
export const envSchema = z.object({
	// Debug mode
	ADK_DEBUG: z.coerce.boolean().default(false),

	// OpenRouter configuration
	OPENROUTER_API_KEY: z.string().min(1, "OPENROUTER_API_KEY is required"),

	// Model configuration (OpenRouter model format)
	LLM_MODEL: z.string().default("anthropic/claude-sonnet-4-5"),

	// Optional: Telegram integration
	TELEGRAM_BOT_TOKEN: z.string().optional(),

	// Optional: Legacy Google API key (for backward compatibility)
	GOOGLE_API_KEY: z.string().optional(),

	// Workspace path (defaults to ./workspace)
	WORKSPACE_PATH: z.string().default(`${process.cwd()}/workspace`),
});

/**
 * Validated environment variables
 */
export const env = envSchema.parse(process.env);

/**
 * Type export for environment
 */
export type Env = z.infer<typeof envSchema>;
