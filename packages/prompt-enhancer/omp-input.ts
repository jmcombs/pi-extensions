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

function isPython(draft: string): boolean {
  if (!PYTHON.test(draft)) return false;
  const [firstLine = ""] = draft.replace(PYTHON, "").split("\n", 1);
  return !SHELL_PROMPT.test(firstLine);
}

/** How Oh My Pi's events differ from Pi's. */
export const ompInput: Pick<
  EnhancerHost,
  "claimInput" | "isCommand" | "liveWidget" | "skipBusyInput" | "watchSession"
> = {
  // OMP does not emit Pi's model/thinking events; read the live model on render.
  liveWidget: true,
  skipBusyInput: true,
  /** OMP asks input handlers first and dispatches its commands afterwards. */
  isCommand(draft: string): boolean {
    return COMMAND.test(draft) || isPython(draft);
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
