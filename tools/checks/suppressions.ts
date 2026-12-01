// The no-disable-comments check (Palladium's EXC-003, the markers of its suppression-scan tool that apply to
// JavaScript, TypeScript and CSS): no comment may switch a check off. The markers are written so this file doesn't
// match them itself.

import type { Problem } from "./problem.ts";

const MARKERS = [/eslint[-]disable/i, /prettier[-]ignore/i, /@ts-(?:ignore|nocheck|expect-error)/i, /jscpd[:]ignore/i];

/** The marker a line carries, if any. */
export function suppressionIn(line: string): string | null {
  for (const marker of MARKERS) {
    const match = marker.exec(line);
    if (match !== null) return match[0];
  }
  return null;
}

/** One problem per line of a file that switches a check off. */
export function suppressionProblems(file: string, text: string): Problem[] {
  const problems: Problem[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const marker = suppressionIn(line);
    if (marker === null) return;
    problems.push({
      file,
      line: index + 1,
      message:
        `"${marker}" switches a check off. Rule: no comment may turn off the linter, the formatter or the type ` +
        "check. Remove it and fix the code the check complains about; if the check is truly wrong, ask John.",
    });
  });
  return problems;
}
