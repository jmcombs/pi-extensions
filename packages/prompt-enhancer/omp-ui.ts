import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { fuzzyFilter } from "@oh-my-pi/pi-coding-agent/utils/fuzzy";
import { decodeKey } from "@oh-my-pi/pi-tui/driver/input/keys";
import { truncate } from "@oh-my-pi/pi-tui/text/width";
import {
  computePickerMaxVisible,
  type EnhancerPickerChoice,
  type EnhancerPickerItem,
  type EnhancerUI,
  formatEnhancerPickerHelp,
  PICKER_NO_MATCH,
  PICKER_TITLE,
} from "./ui.js";

interface Rows {
  render(width: number): readonly string[];
  handleInput(data: string): void;
  dispose?(): void;
}

// Only the custom-view boundary differs from the common ExtensionContext.
interface OmpUI {
  custom<T>(
    factory: (
      ui: { requestRender(): void; size(): { rows: number } },
      theme: { fg(color: "accent" | "muted", text: string): string },
      keys: { keysFor(binding: string): readonly string[] },
      done: (value: T) => void,
    ) => Rows,
  ): Promise<T | undefined>;
}

function custom(ctx: ExtensionContext): OmpUI {
  return ctx.ui as unknown as OmpUI;
}

function keyEvent(data: string): ReturnType<typeof decodeKey> {
  return decodeKey(data, { kitty: true, backspaceIsCtrl: false });
}

const ompUI: EnhancerUI = {
  pick(
    ctx: ExtensionContext,
    items: EnhancerPickerItem[],
    initialIndex: number,
    saveBinding: string,
  ): Promise<EnhancerPickerChoice | undefined> {
    return custom(ctx).custom<EnhancerPickerChoice | undefined>((ui, theme, keys, done) => {
      const confirm = keys.keysFor("tui.select.confirm");
      const cancel = keys.keysFor("tui.select.cancel");
      const up = keys.keysFor("tui.select.up");
      const down = keys.keysFor("tui.select.down");
      const configuredSave = keys.keysFor(saveBinding);
      const save = configuredSave.length === 0 ? ["ctrl+s"] : configuredSave;
      const help = formatEnhancerPickerHelp(confirm.join("/"), save.join("/"), cancel.join("/"));
      let filtered: readonly EnhancerPickerItem[] = items;
      let selected = initialIndex;
      let query = "";
      let cursor = 0;

      const change = (text: string, offset: number) => {
        query = text;
        cursor = offset;
        const normalized = text.trim();
        filtered = normalized ? fuzzyFilter([...items], normalized, (item) => item.label) : items;
        selected = 0;
      };

      return {
        handleInput(data: string): void {
          const event = keyEvent(data);
          if (event?.kind === "release") return;
          const key = event?.id ?? "";
          const row = filtered[selected];
          if (cancel.includes(key)) {
            done(undefined);
            return;
          }
          if (confirm.includes(key) || save.includes(key)) {
            if (row) done({ value: row.value, persist: save.includes(key) });
            return;
          }
          if (up.includes(key) || down.includes(key)) {
            if (filtered.length === 0) return;
            selected = (selected + (up.includes(key) ? -1 : 1) + filtered.length) % filtered.length;
          } else if (key === "backspace" && cursor > 0) {
            const before = query.slice(0, cursor).replace(/.$/u, "");
            change(before + query.slice(cursor), before.length);
          } else if (key === "delete" && cursor < query.length) {
            change(query.slice(0, cursor) + query.slice(cursor).replace(/^./u, ""), cursor);
          } else if (key === "left") {
            cursor = query.slice(0, cursor).replace(/.$/u, "").length;
          } else if (key === "right") {
            const cp = query.codePointAt(cursor);
            if (cp !== undefined) cursor += cp > 0xffff ? 2 : 1;
          } else if (key === "home" || key === "ctrl+a") {
            cursor = 0;
          } else if (key === "end" || key === "ctrl+e") {
            cursor = query.length;
          } else if (key === "ctrl+u") {
            change(query.slice(cursor), 0);
          } else {
            const text = event?.text ?? (event === null ? pasteText(data) : "");
            if (!text) return;
            change(query.slice(0, cursor) + text + query.slice(cursor), cursor + text.length);
          }
          ui.requestRender();
        },
        render(width: number): string[] {
          const rows = [
            theme.fg("accent", PICKER_TITLE),
            `Search: ${query.slice(0, cursor)}▏${query.slice(cursor)}`,
          ];
          if (filtered.length === 0) rows.push(PICKER_NO_MATCH);
          const visible = computePickerMaxVisible(ui.size().rows, filtered.length);
          const start = Math.max(
            0,
            Math.min(selected - Math.floor(visible / 2), filtered.length - visible),
          );
          const end = Math.min(start + visible, filtered.length);
          for (const item of filtered.slice(start, end)) {
            const current = item === filtered[selected];
            const line = `${current ? "› " : "  "}${item.label}${item.description ? ` · ${item.description}` : ""}`;
            rows.push(current ? theme.fg("accent", line) : line);
          }
          if (visible < filtered.length)
            rows.push(theme.fg("muted", `(${selected + 1}/${filtered.length})`));
          rows.push(theme.fg("muted", help));
          return rows.map((row) => truncate(row, width));
        },
      };
    });
  },
  async progress<T>(
    ctx: ExtensionContext,
    message: string,
    cancelled: T,
    run: (signal: AbortSignal, update: (message: string) => void) => Promise<T>,
  ): Promise<T | undefined> {
    let started = false;
    const result = await custom(ctx).custom<T>((ui, _theme, keys, done) => {
      started = true;
      const controller = new AbortController();
      const cancel = keys.keysFor("tui.select.cancel");
      let current = message;
      void run(controller.signal, (status) => {
        if (controller.signal.aborted) return;
        current = status;
        ui.requestRender();
      }).then((value) => {
        if (!controller.signal.aborted) done(value);
      });
      return {
        render: (width: number): string[] => [truncate(current, width)],
        handleInput(data: string): void {
          const event = keyEvent(data);
          if (!event || event.kind === "release" || !cancel.includes(event.id)) return;
          controller.abort();
          done(cancelled);
        },
        dispose: () => controller.abort(),
      };
    });
    return started ? (result ?? cancelled) : undefined;
  },
};

// Rows receive either one terminal key sequence or a raw paste.
function pasteText(data: string): string {
  const text =
    data.startsWith("\x1b[200~") && data.endsWith("\x1b[201~") ? data.slice(6, -6) : data;
  return /\p{Cc}/u.test(text) ? "" : text;
}

export { ompUI };
