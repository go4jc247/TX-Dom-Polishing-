// The seat this client holds, kept in the browser's storage under one key, so a reloaded page resumes it. Online and
// single player each use their own key. Anything unreadable there counts as no seat.

import { isSeat } from "../../engine/seats.ts";
import { JOIN_CODE_PATTERN, TOKEN_PATTERN } from "../../protocol/parse.ts";
import type { KeyValue } from "../net/local-store.ts";
import type { SeatMemory } from "./client.ts";
import type { Seating } from "./state.ts";

function parseSeating(text: string): Seating | null {
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== "object" || raw === null) return null;
  const { code, token, seat } = raw as Record<string, unknown>;
  const fits = typeof code === "string" && JOIN_CODE_PATTERN.test(code);
  return fits && typeof token === "string" && TOKEN_PATTERN.test(token) && isSeat(seat) ? { code, token, seat } : null;
}

export function storedSeat(storage: KeyValue, key: string): SeatMemory {
  return {
    load() {
      try {
        const text = storage.getItem(key);
        return text === null ? null : parseSeating(text);
      } catch {
        return null;
      }
    },
    save(seating) {
      try {
        if (seating === null) storage.removeItem(key);
        else storage.setItem(key, JSON.stringify(seating));
      } catch {
        // Storage is full or turned off: the seat lasts as long as the page.
      }
    },
  };
}
