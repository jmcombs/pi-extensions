import * as piAiCompat from "@earendil-works/pi-ai/compat";
import {
  type AssistantMessage,
  clampThinkingLevel,
  complete,
  completeSimple,
  getSupportedThinkingLevels,
  type RetryCallbacks,
  type RetryPolicy,
} from "@earendil-works/pi-ai/compat";
import {
  BorderedLoader,
  DynamicBorder,
  type ExtensionAPI,
  type ExtensionContext,
  type Theme,
} from "@earendil-works/pi-coding-agent";
import {
  Container,
  fuzzyFilter,
  getKeybindings,
  Input,
  type SelectItem,
  SelectList,
  Text,
} from "@earendil-works/pi-tui";
import {
  ENHANCER_RETRY_BASE_MS,
  ENHANCER_RETRY_LIMIT,
  type EnhancerHost,
  registerPromptEnhancer,
} from "./core.js";
import {
  computePickerMaxVisible,
  type EnhancerPickerChoice,
  formatEnhancerPickerHelp,
  PICKER_NO_MATCH,
  PICKER_TITLE,
} from "./ui.js";

export * from "./core.js";
export {
  computePickerMaxVisible,
  type EnhancerPickerChoice,
  formatEnhancerPickerHelp,
} from "./ui.js";

const MODEL_SAVE_BINDING = "app.models.save";

/** Same tokenized fuzzy filter `/model` uses (`fuzzyFilter` from pi-tui). */
export function filterPickerItems(items: readonly SelectItem[], query: string): SelectItem[] {
  const q = query.trim();
  if (q.length === 0) return [...items];
  return fuzzyFilter([...items], q, (item) => item.label);
}

export interface EnhancerKeybindings {
  matches(data: string, keybinding: string): boolean;
  getKeys(keybinding: string): readonly string[];
}

function bindingKeys(id: string, keybindings: EnhancerKeybindings): readonly string[] {
  return keybindings.getKeys(id);
}

function formatBindingKeys(keys: readonly string[]): string {
  return keys
    .map((key) =>
      key
        .split("+")
        .map((part) =>
          process.platform === "darwin" && part.toLowerCase() === "alt" ? "option" : part,
        )
        .join("+"),
    )
    .join("/");
}

function pickerHelpLine(saveBinding: string, keybindings: EnhancerKeybindings): string {
  return formatEnhancerPickerHelp(
    formatBindingKeys(bindingKeys("tui.select.confirm", keybindings)),
    formatBindingKeys(bindingKeys(saveBinding, keybindings)),
    formatBindingKeys(bindingKeys("tui.select.cancel", keybindings)),
  );
}

function resolveKeybindings(keybindings?: EnhancerKeybindings): EnhancerKeybindings {
  return keybindings ?? (getKeybindings() as EnhancerKeybindings);
}

export interface EnhancerModelPickerHandle {
  render(width: number): string[];
  invalidate(): void;
  handleInput(data: string): void;
}

/** Official Pattern 1 selector: DynamicBorder + SelectList, editor-replace. */
export function createEnhancerModelSelector(
  tui: { terminal?: { rows?: number }; requestRender: () => void },
  theme: Pick<Theme, "fg" | "bold">,
  items: SelectItem[],
  done: (choice: EnhancerPickerChoice | undefined) => void,
  selectedIndex = 0,
  saveBinding: string = MODEL_SAVE_BINDING,
  keybindings?: EnhancerKeybindings,
): EnhancerModelPickerHandle {
  const kb = resolveKeybindings(keybindings);
  const listTheme = {
    selectedPrefix: (t: string) => theme.fg("accent", t),
    selectedText: (t: string) => theme.fg("accent", t),
    description: (t: string) => theme.fg("muted", t),
    scrollInfo: (t: string) => theme.fg("dim", t),
    noMatch: (t: string) => theme.fg("warning", t),
  };

  const searchInput = new Input();
  searchInput.focused = true;

  const listContainer = new Container();
  let selectList: SelectList | undefined;
  let highlighted: SelectItem | undefined;

  const buildList = (visible: SelectItem[], index = 0): void => {
    listContainer.clear();
    if (visible.length === 0) {
      selectList = undefined;
      highlighted = undefined;
      listContainer.addChild(new Text(theme.fg("warning", PICKER_NO_MATCH), 1, 0));
      return;
    }
    const maxVisible = computePickerMaxVisible(tui.terminal?.rows ?? 24, visible.length);
    const list = new SelectList(visible, maxVisible, listTheme);
    const selected = Math.max(0, Math.min(index, visible.length - 1));
    list.setSelectedIndex(selected);
    highlighted = visible[selected];
    list.onSelectionChange = (item: SelectItem): void => {
      highlighted = item;
    };
    list.onSelect = (item: SelectItem): void => {
      done({ value: item.value, persist: false });
    };
    list.onCancel = (): void => {
      done(undefined);
    };
    selectList = list;
    listContainer.addChild(list);
  };

  buildList(items, selectedIndex);

  const container = new Container();
  container.addChild(new DynamicBorder((s: string) => theme.fg("accent", s)));
  container.addChild(new Text(theme.fg("accent", theme.bold(PICKER_TITLE)), 1, 0));
  container.addChild(searchInput);
  container.addChild(listContainer);
  const help = new Text(theme.fg("dim", pickerHelpLine(saveBinding, kb)), 1, 0);
  container.addChild(help);
  container.addChild(new DynamicBorder((s: string) => theme.fg("accent", s)));

  return {
    render: (width: number): string[] => [...container.render(width)],
    invalidate: (): void => {
      container.invalidate();
    },
    handleInput: (data: string): void => {
      if (kb.matches(data, saveBinding)) {
        if (highlighted) done({ value: highlighted.value, persist: true });
      } else if (
        kb.matches(data, "tui.select.up") ||
        kb.matches(data, "tui.select.down") ||
        kb.matches(data, "tui.select.confirm") ||
        kb.matches(data, "tui.select.cancel")
      ) {
        if (selectList) {
          selectList.handleInput(data);
        } else if (kb.matches(data, "tui.select.cancel")) {
          done(undefined);
        }
      } else {
        searchInput.handleInput(data);
        buildList(filterPickerItems(items, searchInput.getValue()));
      }
      tui.requestRender();
    },
  };
}

/** Anything exposing pi-tui's `Loader.setMessage`. */
type MessageSettable = { setMessage: (message: string) => void };

function isMessageSettable(value: unknown): value is MessageSettable {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { setMessage?: unknown }).setMessage === "function"
  );
}

/**
 * Update the text a `BorderedLoader` is showing.
 *
 * `BorderedLoader` wraps a pi-tui `Loader` (which owns `setMessage`) without
 * re-exposing it, so this feature-detects the wrapper first — in case a later
 * pi surfaces the method — then the wrapped loader. If neither is there the
 * message simply stays as it was: retry feedback is additive and must never
 * become a failure path of its own.
 */
function setLoaderMessage(loader: BorderedLoader, message: string): void {
  if (isMessageSettable(loader)) {
    loader.setMessage(message);
    return;
  }
  const inner = (loader as unknown as { loader?: unknown }).loader;
  if (isMessageSettable(inner)) inner.setMessage(message);
}

export const ENHANCER_RETRY_POLICY: RetryPolicy = {
  enabled: true,
  maxRetries: ENHANCER_RETRY_LIMIT,
  baseDelayMs: ENHANCER_RETRY_BASE_MS,
};

/**
 * Run one assistant call under pi's own retry policy and classifier.
 *
 * `retryAssistantCall` is pi's shared helper: it returns success and `aborted`
 * immediately (an abort is the user pressing Esc and must never be retried),
 * fails fast on errors its `isRetryableAssistantError` classifier rejects, and
 * otherwise backs off between attempts while honouring `signal` — an abort
 * during the backoff sleep comes back as an `aborted` message rather than an
 * error, so Esc is felt at once instead of after the remaining delay.
 *
 * If the host does not expose the helper, this degrades to a single attempt.
 */
export async function completeWithRetry(
  produce: () => Promise<AssistantMessage>,
  signal: AbortSignal | undefined,
  policy: RetryPolicy = ENHANCER_RETRY_POLICY,
  callbacks?: RetryCallbacks,
): Promise<AssistantMessage> {
  const retryAssistantCall = piAiCompat.retryAssistantCall as
    | typeof piAiCompat.retryAssistantCall
    | undefined;
  if (typeof retryAssistantCall !== "function") return produce();
  return retryAssistantCall(produce, policy, signal, callbacks);
}

const host: EnhancerHost = {
  ui: {
    pick: (ctx, items, selectedIndex, saveBinding) =>
      ctx.ui.custom((tui, theme, kb, done) =>
        createEnhancerModelSelector(tui, theme, items, done, selectedIndex, saveBinding, kb),
      ),
    progress: async <T>(
      ctx: ExtensionContext,
      message: string,
      cancelled: T,
      run: (signal: AbortSignal, update: (message: string) => void) => Promise<T>,
    ): Promise<T | undefined> => {
      let started = false;
      const result = await ctx.ui.custom<T>((tui, theme, _kb, done) => {
        started = true;
        const loader = new BorderedLoader(tui, theme, message, { cancellable: true });
        loader.onAbort = () => done(cancelled);
        void run(loader.signal, (status) => {
          if (!loader.signal.aborted) setLoaderMessage(loader, status);
        }).then((value) => {
          if (!loader.signal.aborted) done(value);
        });
        return loader;
      });
      return started ? (result ?? cancelled) : undefined;
    },
  },
  claimInput: async (_ctx, rewrite) => {
    await rewrite();
    return { action: "handled" };
  },
  clampThinking: clampThinkingLevel,
  supportedThinking: getSupportedThinkingLevels,
  watchModel: (pi, onModel, onThinking) => {
    pi.on("model_select", (_event, ctx) => onModel(ctx));
    pi.on("thinking_level_select", (_event, ctx) => onThinking(ctx));
  },
  complete: ({ model, context, auth, signal, thinking, retryCallbacks }) => {
    const options = { apiKey: auth.apiKey, headers: auth.headers, signal };
    return completeWithRetry(
      () =>
        thinking === undefined
          ? complete(model, context, options)
          : completeSimple(model, context, {
              ...options,
              ...(thinking === "off" ? {} : { reasoning: thinking }),
            }),
      signal,
      undefined,
      retryCallbacks,
    );
  },
};

export default function (pi: ExtensionAPI): void {
  registerPromptEnhancer(pi, host);
}
