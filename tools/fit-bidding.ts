// Fits Texas 42's bidding chances (R-042 stage 3) to the solved deals of tools/bid-deals.ts: for each way of judging
// a contract (ai/chances.ts) and each bid level, a logistic curve over the hand's features, fitted to the share of
// deals that reached the level; dealt hands, and strong ones (five trumps or more, rare among dealt hands). The first
// hands of each fit, the rest are held out to measure the fit: predicted chance against the solved rate, in bands.
// Writes src/engine/ai/t42/chance-curves.ts.
// Run: node tools/fit-bidding.ts <folder> <hands to fit on> [strong folder] [strong hands to fit on] [--write]
// (folders of bid-deals JSON files)

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ChanceKind, Curves } from "../src/engine/ai/chances.ts";
import { kindOf, rawChances } from "../src/engine/ai/chances.ts";
import { featuresOf } from "../src/engine/ai/hand-features.ts";
import type { Contract } from "../src/engine/core/contract.ts";
import type { SolvedHand } from "./bid-deals.ts";
import { BID_CONTRACTS, LEVELS } from "./bid-deals.ts";
import { logisticRegression } from "./fit.ts";

/** One hand under one contract: its features, and per level the share of its solved deals that reached it. */
interface Sample {
  readonly kind: ChanceKind;
  readonly features: readonly number[];
  readonly rates: readonly number[];
  readonly deals: number;
}

const KINDS: readonly ChanceKind[] = ["pip", "doublesFollow", "doubles", "noTrump", "nello", "nelloDoubles"];

function samplesOf(solved: SolvedHand): Sample[] {
  return BID_CONTRACTS.flatMap((contract: Contract, c): Sample[] => {
    const results = solved.results[c] ?? [];
    if (results.length === 0) return [];
    const share = (ok: (r: number) => boolean): number => results.filter(ok).length / results.length;
    const rates = contract.kind === "nello" ? [share((r) => r === 1)] : LEVELS.map((_, i) => share((r) => r >= i));
    return [{ kind: kindOf(contract), features: featuresOf(solved.hand, contract), rates, deals: results.length }];
  });
}

function readHands(folder: string): SolvedHand[] {
  const parts = readdirSync(folder)
    .filter((name: string) => /^part-\d+\.json$/.test(name))
    .sort((a: string, b: string) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
  return parts.flatMap((name: string) => JSON.parse(readFileSync(join(folder, name), "utf8")) as SolvedHand[]);
}

function fitKind(samples: readonly Sample[]): Curves {
  const levels = samples[0]?.rates.length ?? 0;
  const rows = samples.map((s) => s.features);
  const weights = samples.map((s) => s.deals);
  const fitted = Array.from({ length: levels }, (_, level) =>
    logisticRegression(
      rows,
      samples.map((s) => s.rates[level] ?? 0),
      weights,
    ).map((x) => Number(x.toFixed(4))),
  );
  const unique = [...new Set(fitted.map((row) => JSON.stringify(row)))];
  return {
    rows: unique.map((row) => JSON.parse(row) as number[]),
    at: fitted.map((row) => unique.indexOf(JSON.stringify(row))),
  };
}

/** Predicted chance against the solved rate on held-out hands, in bands of predicted chance, all levels together. */
function report(kind: ChanceKind, curves: Curves, held: readonly Sample[]): string {
  const bands = Array.from({ length: 10 }, () => ({ n: 0, predicted: 0, solved: 0 }));
  let brier = 0;
  let count = 0;
  for (const s of held) {
    rawChances(curves, s.features).forEach((p, level) => {
      const band = bands[Math.min(9, Math.floor(p * 10))];
      const rate = s.rates[level] ?? 0;
      if (band === undefined) return;
      band.n += 1;
      band.predicted += p;
      band.solved += rate;
      brier += (p - rate) ** 2;
      count += 1;
    });
  }
  const cells = bands
    .filter((b) => b.n > 0)
    .map((b) => `${(b.predicted / b.n).toFixed(2)}:${(b.solved / b.n).toFixed(2)} (${b.n})`);
  return `${kind}: mean squared error ${(brier / count).toFixed(4)}; predicted:solved (n) ${cells.join("  ")}`;
}

/** Numbers as prettier lays out an array of them: as many to a line as fit in 120 columns, at `indent`. */
function filled(numbers: readonly number[], indent: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const item of numbers.map((n) => `${n},`)) {
    if (line !== "" && indent + line.length + 1 + item.length > 120) {
      lines.push(" ".repeat(indent) + line);
      line = item;
    } else line = line === "" ? item : `${line} ${item}`;
  }
  return line === "" ? lines : [...lines, " ".repeat(indent) + line];
}

/** One kind's curves as source lines, laid out as prettier would. */
function curvesSource(kind: ChanceKind, curves: Curves): string[] {
  const rowLines = (row: readonly number[]): string[] => {
    const line = `      [${row.join(", ")}],`;
    return line.length <= 120 ? [line] : ["      [", ...filled(row, 8), "      ],"];
  };
  const at = `at: [${curves.at.join(", ")}]`;
  const one = `  ${kind}: { rows: [[${curves.rows[0]?.join(", ") ?? ""}]], ${at} },`;
  if (curves.rows.length === 1 && one.length <= 120) return [one];
  return [`  ${kind}: {`, "    rows: [", ...curves.rows.flatMap(rowLines), "    ],", `    ${at},`, "  },"];
}

/** The curves' source; `counts`: dealt hands fitted on and held out, strong hands fitted on and held out. */
function source(curves: { readonly [K in ChanceKind]: Curves }, counts: readonly number[]): string {
  const body = KINDS.flatMap((kind) => curvesSource(kind, curves[kind]));
  return [
    "// Texas 42's bidding curves (ai/chances.ts): per way of judging a contract, per bid level (30 up to 42; Nello one),",
    "// a logistic curve's weights. Fitted by `node tools/fit-bidding.ts` to hands solved by tools/bid-deals.ts (seeded):",
    `// ${counts[0]} dealt hands (${counts[1]} more held out) and ${counts[2]} strong ones (${counts[3]} held out). Written`,
    "// by the tool, never by hand.",
    "",
    'import type { ChanceKind, Curves } from "../chances.ts";',
    "",
    "export const T42_CHANCE_CURVES: { readonly [K in ChanceKind]: Curves } = {",
    ...body,
    "};",
    "",
  ].join("\n");
}

/** Hands from `folder`, the first `fitOn` to fit and the rest held out; none when no folder is named. */
function split(folder: string | undefined, fitOn: number): { fit: SolvedHand[]; held: SolvedHand[] } {
  const hands = folder === undefined ? [] : readHands(folder);
  return { fit: hands.slice(0, fitOn), held: hands.slice(fitOn) };
}

function main(): void {
  const args = process.argv.slice(2);
  const [folder, fitOn, strongFolder, strongFitOn] = args.filter((a: string) => a !== "--write");
  if (folder === undefined || !(Number(fitOn) > 0)) {
    console.error(
      "usage: node tools/fit-bidding.ts <folder> <hands to fit on> [strong folder] [strong to fit on] [--write]",
    );
    process.exitCode = 2;
    return;
  }
  const dealt = split(folder, Number(fitOn));
  const strong = split(strongFolder, Number(strongFitOn ?? 0));
  const fit = [...dealt.fit, ...strong.fit].flatMap(samplesOf);
  const curves = Object.fromEntries(
    KINDS.map((kind) => [kind, fitKind(fit.filter((s) => s.kind === kind))]),
  ) as unknown as { [K in ChanceKind]: Curves };
  const counts = [dealt.fit.length, dealt.held.length, strong.fit.length, strong.held.length];
  console.log(
    `dealt hands: fitted on ${counts[0]}, ${counts[1]} held out; strong: ${counts[2]}, ${counts[3]} held out`,
  );
  const held = dealt.held.flatMap(samplesOf);
  for (const kind of KINDS)
    console.log(
      report(
        kind,
        curves[kind],
        held.filter((s) => s.kind === kind),
      ),
    );
  console.log(`strong ${report("pip", curves.pip, strong.held.flatMap(samplesOf))}`);
  if (!args.includes("--write")) return;
  const out = new URL("../src/engine/ai/t42/chance-curves.ts", import.meta.url);
  writeFileSync(out, source(curves, counts));
  console.log(`wrote ${out.pathname}`);
}

main();
