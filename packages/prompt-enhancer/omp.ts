import type { AssistantMessage } from "@earendil-works/pi-ai/compat";
import * as piAi from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  ENHANCER_RETRY_BASE_MS,
  ENHANCER_RETRY_LIMIT,
  type EnhancerCompletion,
  type EnhancerHost,
  registerPromptEnhancer,
} from "./core.js";
import { ompInput } from "./omp-input.js";
import { ompUI } from "./omp-ui.js";

// OMP resolves the compat import to its own pi-ai. This is the host-only
// retry signature, not part of Pi's pi-ai declarations.
const { retryTransientCompletion } = piAi as typeof piAi & {
  retryTransientCompletion(
    run: (attempt: number) => Promise<AssistantMessage>,
    options: {
      maxAttempts: number;
      baseDelayMs: number;
      signal: AbortSignal;
      provider: string;
      baseUrl: string;
      onRetry?: (info: { attempt: number; delayMs: number; errorMessage: string }) => void;
    },
  ): Promise<AssistantMessage>;
};

const host: EnhancerHost = {
  ...ompInput,
  ui: ompUI,
  supportedThinking: piAi.getSupportedThinkingLevels,
  clampThinking: piAi.clampThinkingLevel,
  complete({
    model,
    context,
    auth,
    signal,
    thinking,
    retryCallbacks,
  }: EnhancerCompletion): Promise<AssistantMessage> {
    // Let the enhancer own transient retries so each one is visible and cancellable.
    const options = { apiKey: auth.apiKey, headers: auth.headers, signal, maxHttpAttempts: 1 };
    const simpleOptions = {
      ...options,
      ...(thinking === "off" ? { disableReasoning: true } : { reasoning: thinking }),
    };
    return retryTransientCompletion(
      (attempt) => {
        if (attempt > 1) retryCallbacks?.onRetryAttemptStart?.();
        return thinking === undefined
          ? piAi.complete(model, context, options)
          : piAi.completeSimple(model, context, simpleOptions);
      },
      {
        maxAttempts: ENHANCER_RETRY_LIMIT + 1,
        baseDelayMs: ENHANCER_RETRY_BASE_MS,
        signal,
        provider: model.provider,
        baseUrl: model.baseUrl,
        onRetry: ({ attempt, delayMs, errorMessage }): void => {
          void retryCallbacks?.onRetryScheduled?.(
            attempt,
            ENHANCER_RETRY_LIMIT,
            delayMs,
            errorMessage,
          );
        },
      },
    );
  },
};

export default function (omp: ExtensionAPI): void {
  registerPromptEnhancer(omp, host);
}
