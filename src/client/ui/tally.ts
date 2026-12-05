// The tally marks: one drawing of a side's marks, wherever they show (the score boxes and the hand's end, R-051).
// Fives of four strokes leaning right and a fifth across them the other way. The markup sets the drawing's size; the
// CSS (.tally in screens.css) colours it with the side's colour and lets a narrow place shrink it.

/** The drawing's height, in pixels. */
const TALLY_H = 24;
/** Each stroke leans this far right over its height. */
const LEAN = 3;
/** Strokes 7px apart; a five takes 38px, the room between fives included. */
const STROKE_GAP = 7;
const FIVE_W = 38;
/** The room left of the first five and right of the last. */
const EDGE = 5;
const STROKE = 3;

/** A count's tally marks as SVG markup, as wide as its fives (one five's width for none). */
export function tally(count: number): string {
  const strokes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const x0 = EDGE + Math.floor(i / 5) * FIVE_W;
    const n = i % 5;
    const x = x0 + n * STROKE_GAP;
    strokes.push(
      n < 4
        ? line(x - LEAN / 2, TALLY_H - 2.5, x + LEAN / 2, 2.5)
        : line(x0 - 4, 6, x0 + 3 * STROKE_GAP + 4, TALLY_H - 6),
    );
  }
  const width = 2 * EDGE + Math.max(1, Math.ceil(count / 5)) * FIVE_W;
  return (
    `<svg class="tally" width="${width}" height="${TALLY_H}" viewBox="0 0 ${width} ${TALLY_H}" stroke="currentColor" ` +
    `stroke-width="${STROKE}" stroke-linecap="round" aria-hidden="true">${strokes.join("")}</svg>`
  );
}

function line(x1: number, y1: number, x2: number, y2: number): string {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
}
