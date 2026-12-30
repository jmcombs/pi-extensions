import type {
  ExtensionAPI,
  ExtensionContext,
  InputEventResult,
} from "@earendil-works/pi-coding-agent";
import type { EnhancerHost } from "./core.js";

/** OMP's own event, absent from Pi's `on` overloads. */
interface OmpSessionEvents {
  on(
    event: "session_switch",
    handler: (event: { reason: string }, ctx: ExtensionContext) => Promise<void>,
  ): void;
}

/**
 * `/name`, not a path such as `/Users/me/app.ts`; `!` shell, not a Markdown
 * image; `$$ ` Python; and the `->` / `=>` queue shorthand.
 */
const COMMAND = /^(?:\/[^\s/:]*(?:[\s:]|$)|!(?!\[[^\]]*\]\()|\$\$\s|->|=>)/;
/**
 * A single `$ ` runs Python unless the text looks like a pasted shell prompt,
 * which OMP sends as a message. Both patterns mirror OMP's input-controller.
 */
const PYTHON = /^\$\s+/;
const SHELL_PROMPT =
  /^(?:\.{0,2}\/|~\/|(?:cd|sudo|git|bun|npm|pnpm|yarn|node|python\d*|cargo|go|make|docker|kubectl)(?:\s|$))|(?:^|\s)(?:&&|\|\||\||2>&1|[<>]{1,2})(?:\s|$)/;

/** An attachment as OMP spells it in submitted text. Rewriting the text would leave it behind. */
const MEDIA = /<(?:IMG|AUD|VID) id="/;

/** Draft chips numbered `<icon> #<n>`: OMP's symbol keys. */
const NUMBERED_CHIPS = ["paste", "image", "video", "audio", "secret"].map((kind) => `chip.${kind}`);
/** Draft chips named `<icon> <name>`. File and folder mentions stay plain text, so they are safe. */
const NAMED_CHIPS = [
  "icon.extensionSkill",
  "mention.model",
  "mention.agent",
  "mention.peer",
  "mention.session",
  "mention.git",
  "mention.diff",
  "mention.branch",
  "mention.commit",
  "mention.tag",
  "mention.pr",
  "mention.issue",
  "mention.integration",
  "mention.ssh",
  "cmd.computer",
  "cmd.globe",
  "icon.camera",
];

/** What of OMP's theme this file reads. */
interface OmpTheme {
  symbols?: { symbol(key: string): string | undefined };
}

function isPython(draft: string): boolean {
  if (!PYTHON.test(draft)) return false;
  const [firstLine = ""] = draft.replace(PYTHON, "").split("\n", 1);
  return !SHELL_PROMPT.test(firstLine);
}

/** How Oh My Pi's events differ from Pi's. */
export const ompInput: Pick<
  EnhancerHost,
  "claimInput" | "fragileContent" | "leaveToHost" | "liveWidget" | "skipBusyInput" | "watchSession"
> = {
  // OMP does not emit Pi's model/thinking events; read the live model on render.
  liveWidget: true,
  skipBusyInput: true,
  /** OMP asks input handlers first and dispatches its commands afterwards. */
  leaveToHost(draft: string): boolean {
    return COMMAND.test(draft) || isPython(draft) || MEDIA.test(draft);
  },
  /**
   * OMP collapses pastes, attachments and mentions into chips, and its editor
   * text holds only their labels. Writing that text back drops what they stood
   * for. No OMP API reports chips, so this looks for their icons, taken from the
   * active theme. `docker/ohmypi-chip-check.mts` fails when the OMP it runs on
   * draws one of the labels it knows differently. In a command's argument OMP has
   * already expanded the chips, except for attachments.
   */
  fragileContent(
    ctx: ExtensionContext,
    text: string,
    fromEditor: boolean,
  ): "content" | "mention" | undefined {
    if (!fromEditor) return MEDIA.test(text) ? "content" : undefined;
    const symbols = (ctx.ui.theme as unknown as OmpTheme | undefined)?.symbols;
    const icons = (keys: readonly string[]): string[] =>
      keys.map((key) => symbols?.symbol(key) ?? "").filter((icon) => icon !== "");
    if (icons(NUMBERED_CHIPS).some((icon) => text.includes(`${icon} #`))) return "content";
    // Many of these icons are ordinary characters, so this one can be wrong.
    const mentioned = icons(NAMED_CHIPS).some((icon) =>
      ` ${text}`
        .split(`${icon} `)
        .slice(0, -1)
        .some((before) => /[^\p{L}\p{N}]$/u.test(before)),
    );
    return mentioned ? "mention" : undefined;
  },
  /**
   * OMP reads `handled: true`, not Pi's `action: "handled"`; anything else sends
   * the draft to the agent. It also abandons an `input` handler after 30 s and
   * sends the draft, which a slow rewrite or its retries can exceed. So the claim
   * is answered at once and the rewrite runs on after the handler has returned.
   */
  claimInput(ctx: ExtensionContext, rewrite: () => Promise<void>): InputEventResult {
    void rewrite().catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      ctx.ui.notify(`Prompt Enhancer: ${message}`, "error");
    });
    return { handled: true } as unknown as InputEventResult;
  },
  /** OMP announces `/new` and resume here. A fork continues the same conversation. */
  watchSession(pi: ExtensionAPI, onSession: (ctx: ExtensionContext) => Promise<void>): void {
    (pi as unknown as OmpSessionEvents).on("session_switch", async (event, ctx) => {
      if (event.reason !== "fork") await onSession(ctx);
    });
  },
};
