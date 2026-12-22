// OMP supplies these helpers from its binary. The published Pi entry does not import them.
declare module "@oh-my-pi/pi-coding-agent/utils/fuzzy" {
  export function fuzzyFilter<T>(items: T[], query: string, getText: (item: T) => string): T[];
}

declare module "@oh-my-pi/pi-tui/driver/input/keys" {
  export function decodeKey(
    data: string,
    context: { kitty: boolean; backspaceIsCtrl: boolean },
  ): { id: string; kind: string; text?: string } | null;
}

declare module "@oh-my-pi/pi-tui/text/width" {
  export function truncate(text: string, width: number): string;
}
