// This device's own settings, kept in its storage and never sent to the server: the game speed (R-019), whether trump
// tiles are marked (R-024) and the dominoes' look (R-017). The two that change how tiles are drawn are set on the page
// at once, so every tile follows them wherever it is.

import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import type { Look } from "../ui/dominoes.ts";
import { LOOK_KEY, lookFrom, lookText } from "../ui/dominoes.ts";
import type { Speed } from "../ui/settings.ts";
import { speedFrom, trumpsFrom } from "../ui/settings.ts";
import { paintLook } from "./picker-view.ts";

const SPEED_KEY = "tx42.speed";
const TRUMPS_KEY = "tx42.trumps";

export class DevicePrefs {
  readonly #storage: KeyValue;
  readonly #page: HTMLElement;
  #speed: Speed;
  #trumps: boolean;
  #look: Look;

  /** Reads what was kept, and sets the tiles' look and trump marks on `page`. */
  constructor(storage: KeyValue, page: HTMLElement) {
    this.#storage = storage;
    this.#page = page;
    this.#speed = speedFrom(readKey(storage, SPEED_KEY));
    this.#trumps = trumpsFrom(readKey(storage, TRUMPS_KEY));
    this.#look = lookFrom(readKey(storage, LOOK_KEY));
    paintTrumps(page, this.#trumps);
    paintLook(page, this.#look);
  }

  get speed(): Speed {
    return this.#speed;
  }

  set speed(speed: Speed) {
    this.#speed = speed;
    writeKey(this.#storage, SPEED_KEY, speed);
  }

  get trumps(): boolean {
    return this.#trumps;
  }

  set trumps(on: boolean) {
    this.#trumps = on;
    writeKey(this.#storage, TRUMPS_KEY, on ? "on" : "off");
    paintTrumps(this.#page, on);
  }

  get look(): Look {
    return this.#look;
  }

  set look(look: Look) {
    this.#look = look;
    writeKey(this.#storage, LOOK_KEY, lookText(look));
    paintLook(this.#page, look);
  }
}

/** Hides every trump tile's marks (ui/domino.ts `dmTrump`, web/style.css) when they are turned off. */
function paintTrumps(page: HTMLElement, on: boolean): void {
  page.classList.toggle("plainTrumps", !on);
}
