import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

export const PICKER_TITLE = "Pick Prompt Enhancer model";
export const PICKER_NO_MATCH = "  No matching models";

// Borders, title, search, help, and the optional scroll counter.
const PICKER_CHROME_LINES = 6;
const PICKER_MIN_VISIBLE = 3;

export interface EnhancerPickerItem {
  value: string;
  label: string;
  description?: string;
}

export interface EnhancerPickerChoice {
  readonly value: string;
  readonly persist: boolean;
}

export interface EnhancerUI {
  pick(
    ctx: ExtensionContext,
    items: EnhancerPickerItem[],
    selectedIndex: number,
    saveBinding: string,
  ): Promise<EnhancerPickerChoice | undefined>;
  progress<T>(
    ctx: ExtensionContext,
    message: string,
    cancelled: T,
    run: (signal: AbortSignal, update: (message: string) => void) => Promise<T>,
  ): Promise<T | undefined>;
}

/**
 * Visible SelectList rows for a terminal height. Uses 70% of rows minus the
 * Pattern 1 chrome (borders, title, help, optional scrollInfo), clamped so a
 * tiny terminal still shows a few items and a short list is not padded.
 */
export function computePickerMaxVisible(terminalRows: number, itemCount: number): number {
  const rows = Number.isFinite(terminalRows) && terminalRows > 0 ? Math.floor(terminalRows) : 24;
  const budget = Math.floor(rows * 0.7) - PICKER_CHROME_LINES;
  return Math.max(PICKER_MIN_VISIBLE, Math.min(itemCount, budget));
}

export function formatEnhancerPickerHelp(confirm: string, save: string, cancel: string): string {
  if (save.length === 0) return `${confirm} to select · ${cancel} to cancel`;
  return `${confirm} to select · ${save} to set as default · ${cancel} to cancel`;
}
