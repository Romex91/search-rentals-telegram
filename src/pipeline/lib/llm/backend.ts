export interface LLMRequest {
  prompt: string;
  model: string;
  timeoutMs?: number;
}

export interface LLMBackend {
  /** Returns the model's raw text output (expected to contain a JSON object). */
  complete(req: LLMRequest): Promise<string>;
}
