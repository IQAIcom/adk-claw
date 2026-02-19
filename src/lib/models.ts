/**
 * Shared OpenRouter model list used by init and config commands
 */

export const OPENROUTER_MODELS = [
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
