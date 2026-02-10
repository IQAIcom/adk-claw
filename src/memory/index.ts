/**
 * Memory Service factory
 * Creates ADK MemoryService with FileStorageProvider, embeddings, and summarization
 */

import * as path from "node:path";
import {
	FileStorageProvider,
	LlmSummaryProvider,
	MemoryService,
	OpenRouterEmbeddingProvider,
} from "@iqai/adk";

interface CreateMemoryServiceOptions {
	workspacePath: string;
	apiKey: string;
	model: string;
}

export function createMemoryService(
	options: CreateMemoryServiceOptions,
): MemoryService {
	const { workspacePath, apiKey, model } = options;

	const storage = new FileStorageProvider({
		basePath: path.join(workspacePath, "memory"),
		format: "markdown",
	});

	const embeddingProvider = new OpenRouterEmbeddingProvider({
		apiKey,
		model: "openai/text-embedding-3-small",
	});

	const summaryProvider = new LlmSummaryProvider({
		model,
		apiKey,
		baseUrl: "https://openrouter.ai/api/v1",
	});

	return new MemoryService({
		storage,
		summaryProvider,
		embeddingProvider,
		searchLimit: 10,
	});
}
