import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { getConfig } from "../config/index.js";

// Set env var from config so OpenRouter client can read it
const config = getConfig();
process.env.OPENROUTER_API_KEY = config.apiKey;

export const openrouter = createOpenRouter();
