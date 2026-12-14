// Who the player on this device is, for the game logs (John, 2026-12-13): a tag of ten letters and digits, made once
// at random and never shown, that stays when the player changes their name; and the device in a line (its kind,
// browser, screen size and whether it runs from the home screen), to tell players apart. The tag is kept in
// localStorage and, as a spare, in the game history's IndexedDB (history-db.ts): a page whose storage was cleared
// takes it back from there. A home-screen app on an iPhone has storage of its own, so it may get a tag of its own.

import type { PlayerWho } from "../../protocol/messages.ts";
import { PLAYER_TAG_LENGTH, PLAYER_TAG_PATTERN } from "../../protocol/parse.ts";
import type { KeyValue } from "./local-store.ts";
import { readKey, writeKey } from "./local-store.ts";

const TAG_KEY = "tx42.player.tag";
const TAG_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** A new tag from random bytes (at least PLAYER_TAG_LENGTH of them). */
export function makeTag(bytes: Uint8Array): string {
  return Array.from(bytes.slice(0, PLAYER_TAG_LENGTH), (b) => TAG_LETTERS[b % TAG_LETTERS.length] ?? "A").join("");
}

/** Whether `tag` is one: kept values are read back through this. */
export function isTag(tag: unknown): tag is string {
  return typeof tag === "string" && PLAYER_TAG_PATTERN.test(tag);
}

/** The parts of the browser this reads to describe the device. */
export interface DeviceFacts {
  readonly userAgent: string;
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly standalone: boolean;
  readonly language: string;
}

/** The kind of device from its user agent, in a word or two. */
function kindOf(ua: string): string {
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad|Macintosh.*Mobile/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Android phone" : "Android tablet";
  if (/Windows/.test(ua)) return "Windows";
  if (/Macintosh/.test(ua)) return "Mac";
  return /Linux/.test(ua) ? "Linux" : "device";
}

/** The device in a line: "iPhone · screen 393x852 @3x · home-screen app · en-US · <user agent>". */
export function deviceLine(facts: DeviceFacts): string {
  const screen = `screen ${facts.width}x${facts.height} @${Math.round(facts.pixelRatio * 100) / 100}x`;
  const from = facts.standalone ? "home-screen app" : "browser";
  return [kindOf(facts.userAgent), screen, from, facts.language, facts.userAgent].join(" · ");
}

/** This device's tag and description, the tag made and kept the first time it is asked for. */
export class PlayerIdentity {
  readonly #storage: KeyValue;
  readonly #random: (n: number) => Uint8Array;
  readonly #device: () => string | null;

  constructor(storage: KeyValue, random: (n: number) => Uint8Array, device: () => string | null) {
    this.#storage = storage;
    this.#random = random;
    this.#device = device;
  }

  /** The kept tag, or null before one is made. */
  get kept(): string | null {
    const tag = readKey(this.#storage, TAG_KEY);
    return isTag(tag) ? tag : null;
  }

  /** Takes back a tag kept elsewhere, unless this device has one already. */
  restore(tag: string): void {
    if (this.kept === null && isTag(tag)) writeKey(this.#storage, TAG_KEY, tag);
  }

  /** The tag, made now if there is none. */
  get tag(): string {
    const kept = this.kept;
    if (kept !== null) return kept;
    const made = makeTag(this.#random(PLAYER_TAG_LENGTH));
    writeKey(this.#storage, TAG_KEY, made);
    return made;
  }

  /** Who this player is, as create, join and resume send it. */
  who(): PlayerWho {
    return { tag: this.tag, device: this.#device() };
  }
}

/** This page's device in a line, read from the browser now; null where it can't be read. */
export function pageDevice(): string | null {
  try {
    return deviceLine({
      userAgent: navigator.userAgent,
      width: screen.width,
      height: screen.height,
      pixelRatio: window.devicePixelRatio,
      standalone: window.matchMedia("(display-mode: standalone)").matches,
      language: navigator.language,
    });
  } catch {
    return null;
  }
}
