/**
 * Chip label check for prompt-enhancer on current oh-my-pi. Run under Bun.
 *
 * omp folds pastes, attachments and mentions into chips and gives extensions only
 * their labels. prompt-enhancer recognises a label by its theme icon, because omp
 * has no API that reports chips. This builds the labels below with omp's OWN
 * formatter, icons and extension theme, and fails when prompt-enhancer no longer
 * recognises one. A chip type omp adds later has to be added here.
 */

import { ompInput } from "../packages/prompt-enhancer/omp-input.ts";

const loaderPath = process.env.OMP_LOADER;
if (!loaderPath) {
  console.error("FAIL: OMP_LOADER env not set");
  process.exit(1);
}
const scope = loaderPath.slice(0, loaderPath.indexOf("/pi-coding-agent/"));
const { formatAtomChip } = await import(`${scope}/pi-coding-agent/src/atoms/format.ts`);
const { extensionTheme } = await import(
  `${scope}/pi-coding-agent/src/ui/extensions/render-output.tsx`
);
const { MENTIONABLE_PRELUDES, preludeMentionUrl } = await import(
  `${scope}/pi-coding-agent/src/eval/mentionable-preludes.ts`
);
const { ThemeSymbols } = await import(`${scope}/pi-tui/src/theme/symbols.ts`);

const mention = (url: string, category: string, agent?: string): object => ({
  type: "mention",
  label: "name",
  url,
  category,
  agent,
});
const CHIPS: { expected: "content" | "mention"; chip: object }[] = [
  { expected: "content", chip: { type: "paste", n: 1, content: ["text"] } },
  { expected: "content", chip: { type: "image", n: 1, blob: "x" } },
  { expected: "content", chip: { type: "video", n: 1, blob: "x" } },
  { expected: "content", chip: { type: "audio", n: 1, blob: "x" } },
  { expected: "content", chip: { type: "secret", id: "key" } },
  { expected: "mention", chip: { type: "model", selector: "a/b", name: "name" } },
  { expected: "mention", chip: { type: "skill", name: "name" } },
  ...[
    ["git://branch/x", "vcs"],
    ["git://commit/x", "vcs"],
    ["git://tag/x", "vcs"],
    ["git://diff/x", "vcs"],
    ["pr://1", "vcs"],
    ["issue://1", "vcs"],
    ["agent://x", "chat"],
    ["session://x", "chat"],
    ["mcp://x", "integrations"],
    ["ssh://x", "ssh"],
  ].map(([url = "", category = ""]) => ({
    expected: "mention" as const,
    chip: mention(url, category),
  })),
];
CHIPS.push({ expected: "mention", chip: mention("agent://x", "chat", "scout") });
const ORDINARY = "please fix issue #1 in the parser and run the tests";

let fail = 0;
let labels = 0;
for (const preset of ["unicode", "nerd", "ascii"]) {
  const symbols = new ThemeSymbols({ preset });
  const ctx = { ui: { theme: extensionTheme({ symbols }) } } as never;
  const check = (what: string, text: string, expected: string | undefined): void => {
    labels += 1;
    const actual = ompInput.fragileContent?.(ctx, text, true);
    if (actual === expected) return;
    fail += 1;
    console.error(`FAIL ${preset} ${what}: ${JSON.stringify(text)} -> ${actual}, not ${expected}`);
  };
  for (const { expected, chip } of CHIPS) {
    const label = formatAtomChip(chip, (key: string) => symbols.symbol(key))?.label;
    // omp formats a chip type it does not know to nothing: renamed or removed.
    check(JSON.stringify(chip), `use ${label ?? "(no label)"} for this`, expected);
  }
  for (const prelude of MENTIONABLE_PRELUDES) {
    // Computer use and the like; the ASCII icon set draws some without an icon.
    if (symbols.symbol(prelude.symbol) === "") continue;
    const chip = mention(preludeMentionUrl(prelude), "integrations");
    const { label } = formatAtomChip(chip, (key: string) => symbols.symbol(key));
    check(prelude.name, `use ${label} for this`, "mention");
  }
  check("ordinary text", ORDINARY, undefined);
}
console.log(`CHIP-CHECK: checks=${labels} fail=${fail}`);
console.log(`RESULT: ${fail === 0 ? "PASS" : "FAILED"}`);
process.exit(fail === 0 ? 0 : 1);
