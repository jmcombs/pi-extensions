import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { complete, fauxAssistantMessage, registerFauxProvider } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type EnhancerHost, registerPromptEnhancer } from "./core.js";
import { ompInput } from "./omp-input.js";

const DRAFT = "rework the widget rendering so the segments collapse cleanly";
const REWRITE = "Rework widget.ts so empty segments collapse.";

let faux: ReturnType<typeof registerFauxProvider>;
let agentDir: string;
beforeAll(async () => {
  // Never read the developer's own saved enhancer model.
  agentDir = await mkdtemp(join(tmpdir(), "pi-prompt-enhancer-omp-"));
  vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
  faux = registerFauxProvider({ api: "faux-omp-input", provider: "faux-omp-input" });
});
afterAll(async () => {
  faux.unregister();
  vi.unstubAllEnvs();
  await rm(agentDir, { recursive: true, force: true });
});

/** OMP's default icons for the draft chips used below. */
const ICONS: Record<string, string> = {
  "chip.paste": "📄",
  "chip.image": "📷",
  "icon.extensionSkill": "✦",
  "mention.branch": "⑂",
  "mention.commit": "○",
};

type Handler = (event: unknown, ctx: ExtensionContext) => unknown;

interface Session {
  /** Enter: OMP empties the editor, then asks the input handlers about the text. */
  submit(text: string): unknown;
  command(name: string, args?: string): Promise<void>;
  emit(event: string, payload?: object): Promise<void>;
  /** OMP binds the same factory again for each subagent and starts a UI-less session on it. */
  runSubagent(): Promise<void>;
  /** Ctrl+Shift+E on whatever the editor holds. */
  pressEnhance(): Promise<void>;
  busy: boolean;
  mode: string;
  /** What the widget last given to the host shows now. */
  widget(): string;
  rawWidget: unknown;
  editor: string;
  /** How often the extension has set the editor text. */
  writes: number;
  /** What happened, in order. */
  log: string[];
  notifications: string[];
  /** Resolves the pending key lookup. */
  answerKey(auth: { ok: boolean; apiKey?: string; error?: string }): void;
  /** Esc in the progress view. */
  escape(): void;
}

/** The shared enhancer wired to OMP's input rules, with a terminal-free progress view. */
async function openSession(): Promise<Session> {
  const events = new Map<string, Handler>();
  const commands = new Map<string, (args: string, ctx: ExtensionContext) => Promise<void>>();
  const childEvents = new Map<string, Handler>();
  const shortcuts = new Map<string, (ctx: ExtensionContext) => Promise<void>>();
  let answer: Session["answerKey"] = () => {};
  let pressEscape: () => void = () => {};

  const host: EnhancerHost = {
    ...ompInput,
    ui: {
      pick: () => Promise.resolve({ value: "low", persist: false }),
      progress: (_ctx, _message, cancelled, run) => {
        session.log.push("progress view");
        const controller = new AbortController();
        return new Promise((resolve) => {
          pressEscape = () => {
            controller.abort();
            resolve(cancelled);
          };
          void run(controller.signal, () => {}).then(resolve);
        });
      },
    },
    clampThinking: (_model, level) => level,
    supportedThinking: () => ["off", "low", "high"],
    complete: ({ model, context, auth, signal }) => {
      session.log.push("model call");
      return complete(model, context, { apiKey: auth.apiKey, signal });
    },
  };
  registerPromptEnhancer(
    {
      on: (name: string, handler: Handler) => events.set(name, handler),
      registerCommand: (name: string, def: { handler: never }) => commands.set(name, def.handler),
      registerShortcut: (key: string, def: { handler: never }) => shortcuts.set(key, def.handler),
      getThinkingLevel: () => "low",
    } as unknown as ExtensionAPI,
    host,
  );
  const childApi = {
    on: (name: string, handler: Handler) => childEvents.set(name, handler),
    registerCommand: () => {},
    registerShortcut: () => {},
    getThinkingLevel: () => "high",
  } as unknown as ExtensionAPI;

  const ctx = {
    hasUI: true,
    get mode() {
      return session.mode;
    },
    cwd: import.meta.dirname,
    model: faux.getModel(),
    isIdle: () => !session.busy,
    sessionManager: { getBranch: () => [] },
    modelRegistry: {
      getAvailable: () => [],
      getApiKeyAndHeaders: () => {
        session.log.push("key lookup");
        return new Promise((resolve) => {
          answer = resolve;
        });
      },
    },
    ui: {
      theme: { symbols: { symbol: (key: string) => ICONS[key] ?? "" } },
      getEditorText: () => session.editor,
      setEditorText: (text: string) => {
        session.editor = text;
        session.writes += 1;
      },
      setStatus: () => {},
      setWidget: (_key: string, content: unknown) => {
        session.rawWidget = content;
      },
      notify: (message: string) => session.notifications.push(message),
    },
  } as unknown as ExtensionContext;

  const session: Session = {
    editor: "",
    writes: 0,
    log: [],
    notifications: [],
    submit: (text) => {
      session.editor = "";
      return events.get("input")?.({ source: "interactive", text }, ctx);
    },
    pressEnhance: async () => {
      // Not awaited to the end: a run that starts waits for its key.
      void shortcuts.get("ctrl+shift+e")?.(ctx);
      await Promise.resolve();
    },
    command: async (name, args = "") => commands.get(name)?.(args, ctx),
    emit: async (event, payload = {}) => {
      await events.get(event)?.(payload, ctx);
    },
    runSubagent: async () => {
      registerPromptEnhancer(childApi, host);
      const child = { ...ctx, hasUI: false, mode: "print" } as unknown as ExtensionContext;
      await childEvents.get("session_start")?.({}, child);
      await childEvents.get("input")?.({ source: "extension", text: "do the subtask" }, child);
      await childEvents.get("session_shutdown")?.({}, child);
    },
    busy: false,
    mode: "tui",
    rawWidget: undefined,
    widget: () => {
      const content = session.rawWidget;
      const lines = typeof content === "function" ? content().render(120) : content;
      return (lines as string[]).join("\n");
    },
    answerKey: (auth) => answer(auth),
    escape: () => pressEscape(),
  };
  await session.emit("session_start");
  return session;
}

describe("auto-enhance on Oh My Pi", () => {
  let session: Session;

  beforeEach(async () => {
    faux.setResponses([fauxAssistantMessage(REWRITE)]);
    session = await openSession();
    await session.command("prompt_enhance_auto");
  });

  it("claims the draft in OMP's shape without waiting for the rewrite", async () => {
    // OMP abandons an input handler after 30 s and sends the draft.
    expect(await session.submit(DRAFT)).toMatchObject({ handled: true });
    expect(session.log).not.toContain("model call");

    session.answerKey({ ok: true, apiKey: "key" });
    await expect.poll(() => session.editor).toBe(REWRITE);
  });

  it("covers the editor before looking up the key, so typing cannot be overwritten", async () => {
    await session.submit(DRAFT);
    expect(session.log).toEqual(["progress view", "key lookup"]);
  });

  it("keeps the draft when the key cannot be resolved", async () => {
    await session.submit(DRAFT);
    session.answerKey({ ok: false, error: "keychain locked" });
    await expect.poll(() => session.notifications).toEqual(["Prompt Enhancer: keychain locked"]);
    expect(session.editor).toBe(DRAFT);
  });

  it("makes no model call when Esc lands during the key lookup", async () => {
    await session.submit(DRAFT);
    session.escape();
    session.answerKey({ ok: true, apiKey: "key" });
    // Long enough for a call to have gone out if Esc were ignored.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(session.editor).toBe(DRAFT);
    expect(session.log).not.toContain("model call");
  });

  it("leaves a message sent while the agent is working alone", async () => {
    session.busy = true;
    expect(await session.submit(DRAFT)).not.toHaveProperty("handled");
    expect(session.log).toEqual([]);
  });

  // OMP runs input handlers before its own command dispatch; Pi does not.
  it.each([
    "/prompt_enhance_auto",
    "/new",
    "/model anthropic/claude-haiku-4-5",
    "/skill:tdd add a test for the parser",
    "!echo hello from the shell please",
    "!!git status --short --branch please",
    "![ -f README.md ] && echo yes it is there",
    "![[ -f README.md ]] && echo yes it is there",
    "$ print('hello from python please')",
    "$$ print('hello from python please')",
    "-> then update the changelog as well",
    "=> then update the changelog as well",
    // The input event leaves audio and video out, so claiming these would lose them.
    '<AUD id="1" path="/tmp/note.wav"/> do what I say in this recording',
    'please watch <VID id="1" path="/tmp/bug.mp4"/> and fix the bug',
  ])("leaves %s for OMP to run", async (text) => {
    expect(await session.submit(text)).not.toHaveProperty("handled");
    expect(session.log).toEqual([]);
  });

  // OMP sends these to the agent (the image when pasted), so letting one through
  // would skip the review.
  it.each([
    "/Users/me/app/widget.ts crashes on resize, please fix it",
    "$HOME is wrong in the installer, fix it",
    "replace the <IMG SRC=logo.gif> tag with a picture element",
    "$ git status shows my files as deleted, why is that",
    "![screenshot](shot.png) shows the bug, please fix it",
  ])("still rewrites %s", async (text) => {
    expect(await session.submit(text)).toMatchObject({ handled: true });
  });

  it.each(["/skill:tdd ", "=> ", "/loop 3 "])(
    "ends the review when the rewrite is sent behind %s",
    async (prefix) => {
      await session.submit(DRAFT);
      session.answerKey({ ok: true, apiKey: "key" });
      await expect.poll(() => session.editor).toBe(REWRITE);

      expect(await session.submit(prefix + REWRITE)).not.toHaveProperty("handled");
      expect(await session.submit(DRAFT)).toMatchObject({ handled: true });
    },
  );

  it("ends the review when an edited rewrite is sent behind a command", async () => {
    await session.submit(DRAFT);
    session.answerKey({ ok: true, apiKey: "key" });
    await expect.poll(() => session.editor).toBe(REWRITE);

    await session.submit(`/ship ${REWRITE.replace("empty", "blank")}`);
    expect(await session.submit(DRAFT)).toMatchObject({ handled: true });
  });

  it("survives a subagent, which shares this module but has no editor", async () => {
    await session.runSubagent();
    expect(await session.submit(DRAFT)).toMatchObject({ handled: true });
  });

  it("still clears its own status message after a subagent has come and gone", async () => {
    vi.useFakeTimers();
    try {
      await session.command("prompt_enhance_revert");
      expect(session.widget()).toContain("Nothing to revert.");
      await session.runSubagent();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(session.widget()).not.toContain("Nothing to revert.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps comparing thinking levels with the main session, not a subagent's", async () => {
    // The level is shown only when it differs from the session's own, "low".
    vi.useFakeTimers();
    try {
      await session.command("prompt_enhance_thinking");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(session.widget()).not.toContain("low");
      await session.runSubagent();
      expect(session.widget()).not.toContain("low");
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives an RPC client the widget as text, which is all it can receive", async () => {
    session.mode = "rpc";
    await session.command("prompt_enhance_auto");
    expect(session.rawWidget).toEqual([expect.stringContaining("Auto-enhance off")]);
  });

  it("gives the terminal a live widget, since OMP does not announce model changes", () => {
    expect(session.rawWidget).toBeTypeOf("function");
  });

  it("keeps the original for revert while a subagent runs", async () => {
    await session.submit(DRAFT);
    session.answerKey({ ok: true, apiKey: "key" });
    await expect.poll(() => session.editor).toBe(REWRITE);
    await session.runSubagent();
    await session.command("prompt_enhance_revert");
    expect(session.editor).toBe(DRAFT);
  });

  it("lets a typed /prompt_enhance_revert bring the original back", async () => {
    await session.submit(DRAFT);
    session.answerKey({ ok: true, apiKey: "key" });
    await expect.poll(() => session.editor).toBe(REWRITE);

    await session.submit("/prompt_enhance_revert");
    await session.command("prompt_enhance_revert");
    expect(session.editor).toBe(DRAFT);
  });

  it.each(["new", "resume"])("turns off on a %s session", async (reason) => {
    await session.emit("session_switch", { reason });
    expect(await session.submit(DRAFT)).not.toHaveProperty("handled");
  });

  it("stays on across a fork, which continues the conversation", async () => {
    await session.emit("session_switch", { reason: "fork" });
    expect(await session.submit(DRAFT)).toMatchObject({ handled: true });
  });
});

describe("Ctrl+Shift+E on Oh My Pi", () => {
  let session: Session;

  beforeEach(async () => {
    faux.setResponses([fauxAssistantMessage(REWRITE)]);
    session = await openSession();
  });

  // OMP's editor text holds a chip's label only; writing it back drops what it stood for.
  it.each(["📄 #1 fix the failure shown here", "see this:📷 #12 what is wrong"])(
    "never touches a paste or attachment, however often it is pressed: %s",
    async (draft) => {
      session.editor = draft;
      await session.pressEnhance();
      await session.pressEnhance();
      expect(session.log).toEqual([]);
      expect(session.editor).toBe(draft);
      expect(session.notifications.at(-1)).toContain("would lose your paste or attachment");
    },
  );

  it.each(["use ✦ tidy for this request", "(⑂ main) is behind", "the output says ○ skipped"])(
    "asks for a second press before it may drop a mention: %s",
    async (draft) => {
      session.editor = draft;
      await session.pressEnhance();
      expect(session.log).toEqual([]);
      expect(session.editor).toBe(draft);
      expect(session.notifications).toEqual([expect.stringContaining("Enhance again")]);

      await session.pressEnhance();
      expect(session.log).toEqual(["progress view", "key lookup"]);
    },
  );

  it("stops a command whose attachment would be left behind", async () => {
    await session.command("prompt_enhance", 'describe <IMG id="1" path="/tmp/shot.png"/> please');
    expect(session.log).toEqual([]);
    expect(session.editor).toBe("");
    expect(session.notifications.at(-1)).toContain("Press Up to get it back");
  });

  it("does not look for labels in a command's text, which OMP has expanded", async () => {
    void session.command("prompt_enhance", "the crop in 📷 #2 is ✦ wrong");
    await expect.poll(() => session.log).toEqual(["progress view", "key lookup"]);
  });

  it("does not rewrite the editor on Esc, which would drop the mention after all", async () => {
    session.editor = "use ✦ tidy for this request";
    await session.pressEnhance();
    await session.pressEnhance();
    session.writes = 0;
    session.escape();
    await expect.poll(() => session.widget()).toContain("Cancelled.");
    expect(session.writes).toBe(0);
  });

  it.each(["sending it", "a new session"])("warns afresh after %s", async (what) => {
    const draft = "use ✦ tidy for this request";
    session.editor = draft;
    await session.pressEnhance();
    if (what === "sending it") await session.submit(draft);
    else await session.emit("session_switch", { reason: "new" });
    session.editor = draft;
    await session.pressEnhance();
    expect(session.log).toEqual([]);
    expect(session.notifications).toHaveLength(2);
  });

  it("warns afresh after going ahead once", async () => {
    const draft = "use ✦ tidy for this request";
    session.editor = draft;
    await session.pressEnhance();
    await session.pressEnhance();
    session.escape();
    await expect.poll(() => session.editor).toBe(draft);
    await session.pressEnhance();
    expect(session.notifications).toHaveLength(2);
  });

  it("warns again once the draft has changed", async () => {
    session.editor = "use ✦ tidy for this request";
    await session.pressEnhance();
    session.editor = "use ✦ tidy and ⑂ main for this request";
    await session.pressEnhance();
    expect(session.log).toEqual([]);
  });

  it("re-rolls its own rewrite without a warning, since that is already plain text", async () => {
    faux.setResponses([
      fauxAssistantMessage("Use the ✦ tidy skill."),
      fauxAssistantMessage(REWRITE),
    ]);
    session.editor = DRAFT;
    await session.pressEnhance();
    session.answerKey({ ok: true, apiKey: "key" });
    await expect.poll(() => session.editor).toBe("Use the ✦ tidy skill.");
    await session.pressEnhance();
    session.answerKey({ ok: true, apiKey: "key" });
    await expect.poll(() => session.editor).toBe(REWRITE);
  });

  it.each([DRAFT, "fix issue #1 and check the img tag", "naïve✦ tidy has no label"])(
    "enhances ordinary text at once: %s",
    async (draft) => {
      session.editor = draft;
      await session.pressEnhance();
      expect(session.log).toEqual(["progress view", "key lookup"]);
    },
  );
});

describe("claimInput", () => {
  it("reports a rewrite that throws after the claim", async () => {
    const notifications: string[] = [];
    const ctx = {
      ui: { notify: (message: string) => notifications.push(message) },
    } as unknown as ExtensionContext;
    ompInput.claimInput(ctx, () => Promise.reject(new Error("editor went away")));
    await expect.poll(() => notifications).toEqual(["Prompt Enhancer: editor went away"]);
  });
});
