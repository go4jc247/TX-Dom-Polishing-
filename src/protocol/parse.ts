// Checks a message from a client (untrusted JSON) and returns it typed, or a reason it was refused. Unknown fields are
// dropped. Actions are only checked for being present here: the engine matches them against the seat's legal moves.

import { isSeat } from "../engine/seats.ts";
import { GAME_IDS, GAMES, isGameId } from "../engine/games.ts";
import type { ClientMessage, PlayerWho } from "./messages.ts";

export const NAME_MAX = 20;
export const CHAT_MAX = 200;
/** Join codes use consonants only, so no code spells a word, and no letters that read alike (no O, I or Y). */
export const JOIN_CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
export const JOIN_CODE_LENGTH = 5;
/** A seat token is 128 random bits in hex. */
export const TOKEN_PATTERN = /^[0-9a-f]{32}$/;
/** A player's tag (messages.ts PlayerWho): letters and digits, never shown. */
export const PLAYER_TAG_LENGTH = 10;
export const PLAYER_TAG_PATTERN = new RegExp(`^[A-Z0-9]{${PLAYER_TAG_LENGTH}}$`);
/** The most a device line may hold. */
export const DEVICE_MAX = 300;

export const JOIN_CODE_PATTERN = new RegExp(`^[${JOIN_CODE_LETTERS}]{${JOIN_CODE_LENGTH}}$`);

/** A bot character's id (engine/ai/characters.ts): lowercase words joined by hyphens; the room checks it is known. */
const CHARACTER_ID = /^[a-z]+(-[a-z]+){0,4}$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const CONTROL_CHARACTERS_ALL = /[\u0000-\u001f\u007f]/g;

type Fields = Readonly<Record<string, unknown>>;
type Parsed = ClientMessage | string;

/** Trimmed text of 1 to `max` characters with no control characters, or why not. */
function parseText(value: unknown, what: string, max: number): string | { readonly error: string } {
  if (typeof value !== "string") return { error: `${what} must be text` };
  const text = value.trim();
  if (text.length === 0 || text.length > max) return { error: `${what} must be 1 to ${max} characters` };
  if (CONTROL_CHARACTERS.test(text)) return { error: `${what} has a control character` };
  return text;
}

function parseCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return JOIN_CODE_PATTERN.test(code) ? code : null;
}

/** Who a player says they are; undefined when it is missing or wrong, which never refuses the message. */
export function parseWho(value: unknown): PlayerWho | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { tag, device } = value as { tag?: unknown; device?: unknown };
  if (typeof tag !== "string" || !PLAYER_TAG_PATTERN.test(tag)) return undefined;
  const line = typeof device === "string" ? device.replace(CONTROL_CHARACTERS_ALL, " ").slice(0, DEVICE_MAX) : null;
  return { tag, device: line };
}

/** Adds `who` to a message when it is given. */
function withWho<M extends object>(message: M, m: Fields): M | (M & { readonly who: PlayerWho }) {
  const who = parseWho(m.who);
  return who === undefined ? message : { ...message, who };
}

const PARSERS: { readonly [T in ClientMessage["t"]]: (m: Fields) => Parsed } = {
  create: (m) => {
    const name = parseText(m.name, "name", NAME_MAX);
    if (typeof name !== "string") return name.error;
    const game = m.game === undefined ? "t42" : m.game;
    if (!isGameId(game)) return `game must be one of ${GAME_IDS.join(", ")}`;
    const options = GAMES[game].parseOptions(m.options);
    return typeof options === "string" ? options : withWho({ t: "create", game, name, options } as const, m);
  },
  join: (m) => {
    const code = parseCode(m.code);
    if (code === null) return "that is not a join code";
    const name = parseText(m.name, "name", NAME_MAX);
    return typeof name === "string" ? withWho({ t: "join", code, name } as const, m) : name.error;
  },
  resume: (m) => {
    const code = parseCode(m.code);
    if (code === null) return "that is not a join code";
    if (typeof m.token !== "string" || !TOKEN_PATTERN.test(m.token)) return "that is not a seat token";
    const after = m.after;
    const isEventNumber = typeof after === "number" && Number.isSafeInteger(after) && after >= 0;
    if (after !== null && !isEventNumber) return "after must be an event number or null";
    return withWho({ t: "resume", code, token: m.token, after } as const, m);
  },
  sit: (m) => (isSeat(m.seat) ? { t: "sit", seat: m.seat } : "seat must be 0 to 5"),
  start: () => ({ t: "start" }),
  botAs: (m) => {
    if (!isSeat(m.seat)) return "seat must be 0 to 5";
    const character = m.character;
    if (typeof character !== "string" || !CHARACTER_ID.test(character)) return "that is not a character";
    return { t: "botAs", seat: m.seat, character };
  },
  act: (m) => (m.action === undefined ? "act needs an action" : { t: "act", action: m.action }),
  ready: () => ({ t: "ready" }),
  chat: (m) => {
    const text = parseText(m.text, "chat", CHAT_MAX);
    return typeof text === "string" ? { t: "chat", text } : text.error;
  },
  leave: () => ({ t: "leave" }),
  bestOf: () => ({ t: "bestOf" }),
  noBestOf: () => ({ t: "noBestOf" }),
};

function isMessageType(t: unknown): t is ClientMessage["t"] {
  return typeof t === "string" && Object.hasOwn(PARSERS, t);
}

/** The message `raw` (already parsed from JSON) as a ClientMessage, or why it was refused. */
export function parseClientMessage(raw: unknown): Parsed {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return "a message must be an object";
  const fields = raw as Fields;
  if (!isMessageType(fields.t)) return "unknown message type";
  return PARSERS[fields.t](fields);
}
