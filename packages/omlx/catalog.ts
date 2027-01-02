import type { ClassifierModel, Model } from "@earendil-works/pi-ai";
import type { OmlxListedModel, OmlxStatusRow } from "./client.js";
import { omlxInferenceUrl } from "./url.js";

/** Matches `OMLX_PROVIDER_ID`. Kept here so catalog mapping does not import the provider. */
const OMLX_PROVIDER = "omlx";

/** Last fallback in the llama context-window chain. */
export const FALLBACK_CONTEXT_WINDOW = 128_000;

const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as const;

type ThinkingLevelMap = NonNullable<Model<"openai-completions">["thinkingLevelMap"]>;

/**
 * Fallback map for older omlx builds that do not report `reasoning_levels`.
 * Keeps the previous llama-compatible level selection.
 */
const LEGACY_THINKING_LEVEL_MAP: ThinkingLevelMap = {
  off: "off",
  minimal: null,
  low: null,
  medium: "medium",
  high: null,
  xhigh: null,
};

const PI_THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

/** Chat rows are `llm` and `vlm`. Decision, embedding, rerank, and audio are not. */
export function isChatRow(row: OmlxStatusRow): boolean {
  return row.model_type === "llm" || row.model_type === "vlm";
}

/** Decision models are classifier-only. Phase 3 publishes them; chat never does. */
export function isDecisionRow(row: OmlxStatusRow): boolean {
  return row.model_type === "decision";
}

/** GGUF rows are outside this extension even when omlx can serve them. */
export function isGgufRow(row: OmlxStatusRow): boolean {
  return row.model_format === "gguf";
}

/**
 * `/model` lists loaded MLX chat rows only.
 *
 * Mirrors llama.cpp `--no-models-autoload`: unloaded rows stay hidden until
 * `/omlx` loads them. Loading, hidden, and GGUF rows are not selectable.
 */
export function isSelectableChatRow(row: OmlxStatusRow): boolean {
  return isChatRow(row) && row.loaded && !row.is_loading && !row.is_hidden && !isGgufRow(row);
}

/**
 * Classifiers are every selectable chat row, plus loaded decision rows.
 * GGUF is excluded from both. Decision rows are classifier-only.
 */
export function isSelectableClassifierRow(row: OmlxStatusRow): boolean {
  if (isGgufRow(row)) return false;
  if (isSelectableChatRow(row)) return true;
  return isDecisionRow(row) && row.loaded;
}

/** Pi model id: the `/v1/models` alias when `model_alias` is set, else the pool id. */
export function displayIdOf(row: OmlxStatusRow): string {
  const alias = row.model_alias?.trim();
  return alias ? alias : row.id;
}

function positive(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * Context window, first hit wins: `/v1/models` `max_model_len`, status
 * `model_context_length`, the cached window from the stored catalog, else 128000.
 */
export function contextWindowOf(
  row: OmlxStatusRow,
  maxModelLen: number | undefined,
  cached: number | undefined,
): number {
  return (
    positive(maxModelLen) ??
    positive(row.model_context_length) ??
    positive(cached) ??
    FALLBACK_CONTEXT_WINDOW
  );
}

function listedMaxModelLen(listed: readonly OmlxListedModel[], id: string): number | undefined {
  return positive(listed.find((model) => model.id === id)?.max_model_len);
}

/**
 * Output limit: omlx's reported `max_tokens`, capped by the context window.
 * Older omlx builds that omit it fall back to the context window.
 */
export function maxTokensOf(row: OmlxStatusRow, contextWindow: number): number {
  const reported = positive(row.max_tokens);
  if (reported === undefined) return contextWindow;
  return Math.min(reported, contextWindow);
}

/**
 * Thinking is offered only after a loaded row reports it.
 *
 * A non-empty `reasoning_levels` list counts: omlx reports it for models whose
 * chat template has thinking levels even when `reasoning_efforts` is null. A
 * boolean `thinking_default` counts even when it is false: false means the
 * template can think and the default is off. A non-empty `reasoning_efforts`
 * list counts the same way. Unloaded rows stay non-reasoning until a later
 * refresh sees them loaded.
 */
export function supportsThinking(row: OmlxStatusRow): boolean {
  if (!row.loaded) return false;
  if ((row.reasoning_levels?.length ?? 0) > 0) return true;
  if (typeof row.thinking_default === "boolean") return true;
  return (row.reasoning_efforts?.length ?? 0) > 0;
}

/**
 * Build Pi's thinking level map from the levels omlx reports. Unsupported
 * levels are hidden with null; missing `reasoning_levels` keeps the legacy map.
 */
export function thinkingLevelMapOf(row: OmlxStatusRow): ThinkingLevelMap {
  if (!row.reasoning_levels || row.reasoning_levels.length === 0) {
    return LEGACY_THINKING_LEVEL_MAP;
  }
  const reported = new Set(row.reasoning_levels);
  const mapped = {} as Record<(typeof PI_THINKING_LEVELS)[number], string | null>;
  for (const level of PI_THINKING_LEVELS) {
    mapped[level] = reported.has(level) ? level : null;
  }
  // omlx reports "on" for a simple thinking toggle with no effort levels.
  // Pi has no "on" level; expose the toggle as its default thinking level.
  const hasEffortLevel = PI_THINKING_LEVELS.some((level) => level !== "off" && reported.has(level));
  if (reported.has("on") && !hasEffortLevel) {
    mapped.medium = "medium";
  }
  return mapped;
}

/** Map one status row to a Pi chat model. `displayId` is the id `/model` shows. */
export function toPiChatModel(
  row: OmlxStatusRow,
  displayId: string,
  serverUrl: string,
  maxModelLen: number | undefined,
  cached: number | undefined,
): Model<"openai-completions"> {
  const contextWindow = contextWindowOf(row, maxModelLen, cached);
  const maxTokens = maxTokensOf(row, contextWindow);
  const reasoning = supportsThinking(row);
  return {
    id: displayId,
    name: displayId,
    api: "openai-completions",
    provider: OMLX_PROVIDER,
    baseUrl: omlxInferenceUrl(serverUrl),
    reasoning,
    ...(reasoning ? { thinkingLevelMap: thinkingLevelMapOf(row) } : {}),
    input: row.model_type === "vlm" ? ["text", "image"] : ["text"],
    cost: { ...ZERO_COST },
    contextWindow,
    maxTokens,
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
      supportsUsageInStreaming: true,
      supportsStrictMode: false,
      maxTokensField: "max_tokens",
      ...(reasoning ? { thinkingFormat: "qwen-chat-template" as const } : {}),
    },
  };
}

/**
 * Map one status row to a Pi classifier.
 *
 * Same id as the chat model when the row is also a chat model. Text only,
 * even for `vlm`. Context window uses the chat chain. No `maxTokens`.
 */
export function toPiClassifierModel(
  row: OmlxStatusRow,
  displayId: string,
  serverUrl: string,
  maxModelLen: number | undefined,
  cached: number | undefined,
): ClassifierModel<"typesafe-system-one"> {
  return {
    type: "classifier",
    id: displayId,
    name: displayId,
    api: "typesafe-system-one",
    provider: OMLX_PROVIDER,
    baseUrl: omlxInferenceUrl(serverUrl),
    input: ["text"],
    cost: { ...ZERO_COST },
    contextWindow: contextWindowOf(row, maxModelLen, cached),
  };
}

/**
 * Selectable chat models for one status payload.
 *
 * `cached` is keyed by the Pi model id (the alias when one is published).
 */
export function chatModelsFromStatus(
  rows: readonly OmlxStatusRow[],
  listed: readonly OmlxListedModel[],
  serverUrl: string,
  cached?: ReadonlyMap<string, number>,
): Model<"openai-completions">[] {
  return rows.filter(isSelectableChatRow).map((row) => {
    const displayId = displayIdOf(row);
    return toPiChatModel(
      row,
      displayId,
      serverUrl,
      listedMaxModelLen(listed, displayId),
      cached?.get(displayId),
    );
  });
}

/**
 * Classifier models for one status payload.
 *
 * `cached` is keyed by the Pi model id (the alias when one is published).
 */
export function classifierModelsFromStatus(
  rows: readonly OmlxStatusRow[],
  listed: readonly OmlxListedModel[],
  serverUrl: string,
  cached?: ReadonlyMap<string, number>,
): ClassifierModel<"typesafe-system-one">[] {
  return rows.filter(isSelectableClassifierRow).map((row) => {
    const displayId = displayIdOf(row);
    return toPiClassifierModel(
      row,
      displayId,
      serverUrl,
      listedMaxModelLen(listed, displayId),
      cached?.get(displayId),
    );
  });
}
