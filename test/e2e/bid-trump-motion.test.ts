// R-063, R-064, R-065: what Ann's phone shows as bids and trump land, in a Tennessee 51 room on two phones where Ann
// declares Low in the first hand. A recorder in her page notes, every frame, each animation the HUD starts, when each
// bid and the first lead appear, and the trump marker's place, turn and caption while it moves; the checks read it
// once both hands are played.

import assert from "node:assert/strict";
import type { Page } from "playwright";
import { playUntil, startGame, testOnline } from "./online.ts";
import { Player } from "./player.ts";

/** One frame at 60 Hz, and a little: how far apart two things the page did in one task can be seen. */
const FRAME_MS = 20;
const LIFT_MS = 1500;
const BUZZ_MS = 600;
const ANNOUNCE_MS = 2000;
/** The caption's fade after the marker settles (400 ms), and time to see it end. */
const AFTER_MS = 1000;
const LOW_CAPTIONS = ["Regular", "Doubles catch doubles"];

/** An animation the HUD started: on which element, when, for how long, and whether its keyframes turn it. */
interface Moved {
  readonly on: string;
  readonly start: number;
  readonly ms: number;
  readonly turns: boolean;
}

/** A bid shown in a seat's cutout, or the first tile of a trick shown in the LEAD box. */
interface Appeared {
  readonly what: "bid" | "lead";
  readonly place: number;
  readonly t: number;
  readonly text: string;
}

/** The trump marker in one frame while it moves, or just after: how far into its move it is (null once it ended). */
interface TrumpFrame {
  readonly t: number;
  readonly moveT: number | null;
  /** From the marker's centre to the LEAD box's, in pixels. */
  readonly fromLead: number;
  readonly markTurn: number;
  readonly trumpTurn: number;
  readonly captionTurn: number;
  readonly captionOpacity: number;
  readonly letter: string;
  readonly caption: string;
}

interface Recording {
  readonly moved: Moved[];
  readonly appeared: Appeared[];
  readonly frames: TrumpFrame[];
  /** Any text the page put up that says Nello or Nel-O. */
  readonly nello: string[];
}

/** Runs in the page: how far an element is turned by its own rotate and transform, in degrees. */
function turnOf(node: Element): number {
  const style = getComputedStyle(node);
  const rotate = style.rotate === "none" ? 0 : parseFloat(style.rotate);
  const matrix = style.transform === "none" ? new DOMMatrix() : new DOMMatrix(style.transform);
  return rotate + (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
}

/** Runs in the page: the HUD element an animation moves, by name, or null for anything else. */
function movedName(target: Element): string | null {
  if (target.matches(".trump, .trump .mark, .trump .caption")) return target.className.split(" ")[0] ?? null;
  if (!target.matches(".cutout")) return null;
  return `cutout ${[...document.querySelectorAll(".cutout")].indexOf(target)}`;
}

/** Runs in the page: notes each HUD animation once it has a start time. */
function noteMoved(moved: Moved[], seen: WeakSet<Animation>): void {
  for (const animation of document.getAnimations()) {
    const effect = animation.effect;
    const target = effect instanceof KeyframeEffect ? effect.target : null;
    const on = target === null ? null : movedName(target);
    if (on === null || seen.has(animation) || animation.startTime === null || !(effect instanceof KeyframeEffect))
      continue;
    seen.add(animation);
    const turns = effect.getKeyframes().some((frame) => frame.rotate !== undefined);
    moved.push({
      on,
      start: Number(animation.startTime),
      ms: Number(effect.getTiming().duration),
      turns,
    });
  }
}

/** Runs in the page: notes each bid as it appears in a cutout, and each first tile of a trick in the LEAD box. */
function noteAppeared(appeared: Appeared[], shown: Map<string, string>, t: number): void {
  const now: [string, Element | null][] = [...document.querySelectorAll(".cutout .bidLabel")].map((label, place) => [
    `bid ${place}`,
    label.classList.contains("off") ? null : label,
  ]);
  now.push(["lead 0", document.querySelector(".lead .mark")]);
  for (const [key, node] of now) {
    const text = node === null ? "" : key.startsWith("lead") ? node.innerHTML : (node.textContent ?? "");
    if (text === (shown.get(key) ?? "")) continue;
    shown.set(key, text);
    const [what, place] = key.split(" ");
    if (text !== "")
      appeared.push({
        what: what === "lead" ? "lead" : "bid",
        place: Number(place),
        t,
        text,
      });
  }
}

/** Runs in the page: the trump marker in this frame, or null when it hasn't moved for AFTER_MS. */
function trumpFrame(t: number, lastMove: number, afterMs: number): TrumpFrame | null {
  const trump = document.querySelector(".trump");
  const mark = document.querySelector(".trump .mark");
  const caption = document.querySelector(".trump .caption");
  const lead = document.querySelector(".lead");
  if (trump === null || mark === null || caption === null || lead === null) return null;
  const move = trump.getAnimations()[0];
  if (move === undefined && t - lastMove > afterMs) return null;
  const centre = (node: Element): DOMPoint => {
    const box = node.getBoundingClientRect();
    return new DOMPoint(box.x + box.width / 2, box.y + box.height / 2);
  };
  const [a, b] = [centre(trump), centre(lead)];
  return {
    t,
    moveT: move === undefined ? null : Number(move.currentTime),
    fromLead: Math.hypot(a.x - b.x, a.y - b.y),
    markTurn: turnOf(mark),
    trumpTurn: turnOf(trump),
    captionTurn: turnOf(caption),
    captionOpacity: Number(getComputedStyle(caption).opacity),
    letter: (mark.textContent ?? "").trim(),
    caption: (caption.textContent ?? "").trim(),
  };
}

/** Runs in the page: notes any text put up that says Nello or Nel-O, from now on. */
function watchNello(nello: string[]): void {
  const says = (text: string): void => {
    if (/nel-?l?o/i.test(text)) nello.push(text.slice(0, 80));
  };
  says(document.body.innerText);
  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === "characterData") says(change.target.textContent ?? "");
      for (const node of change.addedNodes)
        if (!["SCRIPT", "STYLE"].includes(node.nodeName)) says(node.textContent ?? "");
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
}

/** Runs in the page: starts the recorder, kept on window.__motion. */
function startRecording(afterMs: number): void {
  const recording: Recording = {
    moved: [],
    appeared: [],
    frames: [],
    nello: [],
  };
  (window as unknown as { __motion: Recording }).__motion = recording;
  const seen = new WeakSet<Animation>();
  const shown = new Map<string, string>();
  let lastMove = -Infinity;
  watchNello(recording.nello);
  const tick = (t: number): void => {
    noteMoved(recording.moved, seen);
    noteAppeared(recording.appeared, shown, t);
    const frame = trumpFrame(t, lastMove, afterMs);
    if (frame !== null) recording.frames.push(frame);
    if (frame?.moveT != null) lastMove = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function record(page: Page): Promise<void> {
  const parts = [turnOf, movedName, noteMoved, noteAppeared, trumpFrame, watchNello, startRecording];
  await page.evaluate(`(() => {\n${parts.join("\n")}\nstartRecording(${AFTER_MS});\n})()`);
}

function recorded(page: Page): Promise<Recording> {
  return page.evaluate(() => (window as unknown as { __motion: Recording }).__motion);
}

/** R-063: every bid lifts and every pass buzzes as it appears, and the next bid waits for the one before to finish. */
function checkBids(recording: Recording): void {
  const bids = recording.appeared.filter((a) => a.what === "bid");
  assert.ok(bids.length >= 6, `the bids of a hand at least (${bids.length})`);
  let endOfLast = -Infinity;
  for (const bid of bids) {
    const move = recording.moved.find((m) => m.on === `cutout ${bid.place}` && Math.abs(m.start - bid.t) <= FRAME_MS);
    if (move === undefined) throw new Error(`"${bid.text}" in cutout ${bid.place} did not move as it appeared`);
    const pass = bid.text === "Pass";
    assert.equal(move.ms, pass ? BUZZ_MS : LIFT_MS, `"${bid.text}" moves for ${pass ? BUZZ_MS : LIFT_MS} ms`);
    assert.equal(move.turns, !pass, `"${bid.text}" ${pass ? "buzzes in place" : "wiggles"}`);
    assert.ok(bid.t >= endOfLast - FRAME_MS, `"${bid.text}" waited ${Math.round(endOfLast - bid.t)} ms too few`);
    endOfLast = move.start + move.ms;
  }
  assert.ok(
    bids.some((b) => /^(\d+x )?Low$/.test(b.text)),
    `Ann's Low bid says Low (${bids.map((b) => b.text).join(", ")})`,
  );
}

/** R-064 for one announce: the frames of its move, its square's wiggle, its place in the middle, and the first lead. */
function checkAnnounce(recording: Recording, move: Moved): TrumpFrame[] {
  assert.equal(move.ms, ANNOUNCE_MS, "the trump marker moves for 2 s");
  assert.equal(move.turns, false, "the trump marker as a whole does not turn");
  const square = recording.moved.find((m) => m.on === "mark" && Math.abs(m.start - move.start) <= FRAME_MS);
  assert.ok(square?.turns === true && square.ms === ANNOUNCE_MS, "its square wiggles alongside");
  const frames = recording.frames.filter((f) => f.t >= move.start && f.t <= move.start + ANNOUNCE_MS + AFTER_MS);
  const moving = frames.filter((f) => f.moveT !== null);
  assert.ok(moving.length > 30, `the move was seen frame by frame (${moving.length} frames)`);
  const up = moving.filter((f) => f.moveT !== null && f.moveT >= 300 && f.moveT <= 1200);
  assert.ok(up.length > 0 && up.every((f) => f.fromLead < 3), "it is up at the LEAD box's centre");
  assert.ok(Math.max(...moving.map((f) => Math.abs(f.markTurn))) > 3, "the square wiggles");
  assert.ok(
    moving.every((f) => Math.abs(f.trumpTurn) < 0.01 && Math.abs(f.captionTurn) < 0.01),
    "the marker and its caption stay level",
  );
  const lead = recording.appeared.find((a) => a.what === "lead" && a.t >= move.start);
  if (lead === undefined) throw new Error("no lead followed the trump marker");
  assert.ok(lead.t >= move.start + ANNOUNCE_MS - FRAME_MS, `the first lead waited for the marker to settle`);
  return frames;
}

/** R-065 for one announce: Low hidden while it moves, then faded in; any other caption shown throughout. */
function checkCaption(frames: readonly TrumpFrame[]): boolean {
  const last = frames.at(-1);
  if (last === undefined) throw new Error("no frames");
  const moving = frames.filter((f) => f.moveT !== null);
  if (last.letter !== "Low") {
    assert.equal(last.caption, "TRUMP");
    assert.ok(
      frames.every((f) => f.captionOpacity === 1),
      "TRUMP shows all the while",
    );
    return false;
  }
  assert.ok(LOW_CAPTIONS.includes(last.caption), `a Low caption says how doubles go (${last.caption})`);
  assert.ok(
    moving.every((f) => f.captionOpacity === 0),
    "the caption is hidden while the marker moves",
  );
  const settled = frames.filter((f) => f.moveT === null);
  assert.ok(
    settled.some((f) => f.captionOpacity > 0 && f.captionOpacity < 1),
    "the caption fades in",
  );
  assert.equal(last.captionOpacity, 1, "the caption ends fully shown");
  return true;
}

testOnline(
  "Tennessee 51 online: bids and passes move as they land, one at a time; trump is announced; a Low hand's caption fades in (R-063, R-064, R-065)",
  // This seed's deals give Ann a bid she wins with Low within the two hands (as in tn51-online).
  { seed: [51, 6, 2, 1], size: { width: 390, height: 844 }, gameIndex: 1 },
  async (ann, ben) => {
    await startGame(ann);
    await record(ann.page);
    const players = [new Player(ann, { nelloFirst: true, bidStep: 4 }), new Player(ben, { bidStep: 4 })];
    await playUntil(players, () => players.every((p) => p.handsDone >= 2 || p.gameOver));
    const recording = await recorded(ann.page);
    checkBids(recording);
    const announces = recording.moved.filter((m) => m.on === "trump");
    assert.equal(announces.length, 2, "trump was announced in each hand");
    const lows = announces.map((move) => checkCaption(checkAnnounce(recording, move)));
    assert.deepEqual(lows, [true, false], "the first hand was Ann's Low, the second had a trump");
    assert.deepEqual(recording.nello, [], "no text says Nello or Nel-O");
  },
);
