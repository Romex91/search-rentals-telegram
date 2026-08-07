import type { LLMBackend, LLMRequest } from "./backend.js";

/**
 * Placeholder for the Anthropic SDK backend (structured outputs).
 * Select with LLM_BACKEND=sdk + ANTHROPIC_API_KEY once implemented.
 */
export class AnthropicSdkBackend implements LLMBackend {
  complete(_req: LLMRequest): Promise<string> {
    throw new Error(
      "AnthropicSdkBackend not implemented yet — set LLM_BACKEND=cli (default) or implement with @anthropic-ai/sdk client.messages.parse + zodOutputFormat.",
    );
  }
}
