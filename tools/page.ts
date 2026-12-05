// Builds the page from its template: the bundled script and styles go into the page itself, so a phone never pairs a
// saved page with newer scripts or styles (standard MW-021), and the page carries a version stamp that changes
// whenever anything in it does, which the service worker compares (MW-023). Pure: tools/build.ts does the files.

import { createHash } from "node:crypto";

/** The marks in the template that the build fills; each must appear exactly once (the label at most once). */
const MARKS = { version: "{{version}}", style: "{{style}}", script: "{{script}}", label: "{{label}}" } as const;

export interface Page {
  readonly html: string;
  readonly version: string;
}

/** Text that would end the inline element early, or start an HTML comment the parser treats specially in a script. */
function check(text: string, name: string, forbidden: readonly RegExp[]): void {
  for (const pattern of forbidden) {
    if (pattern.test(text)) throw new Error(`the ${name} can't go inline: it contains ${String(pattern)}`);
  }
}

/** Puts `value` where `mark` is, as plain text: no `$` patterns, as String.replace would apply. */
function fill(template: string, mark: string, value: string): string {
  const parts = template.split(mark);
  if (parts.length !== 2) throw new Error(`the template must hold ${mark} exactly once, not ${parts.length - 1} times`);
  return parts.join(value);
}

/** The first 16 hex digits of the text's SHA-256. */
export function stamp(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/** The version number people read (About), as a build makes it: "15.12" for the 12th change to the rebuilt app. */
export function versionLabel(changes: number | null): string {
  return changes === null || !Number.isInteger(changes) || changes < 0 ? "" : `15.${changes}`;
}

/**
 * The page with `script` and `style` inline, stamped with a version made from everything else in it, and `label`
 * (the version number people read) where the template asks for it.
 */
export function assemblePage(template: string, script: string, style: string, label = ""): Page {
  check(script, "script", [/<\/script/i, /<!--/]);
  check(style, "style", [/<\/style/i]);
  if (!/^[0-9.]*$/.test(label)) throw new Error(`the version label must be digits and dots, not ${label}`);
  const labelled = template.includes(MARKS.label) ? fill(template, MARKS.label, label) : template;
  // The version mark is filled last, so the stamp covers the template, the styles and the script.
  const body = fill(fill(labelled, MARKS.style, style), MARKS.script, script);
  const version = stamp(body);
  return { html: fill(body, MARKS.version, version), version };
}
