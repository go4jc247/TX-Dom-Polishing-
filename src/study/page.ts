// The study page (study.html on the site, not linked from the game; John, 2026-12-09): settings for how many games
// each hand gets and which share of the hands this phone plays, Start and Pause, progress, and the results file to
// share or load. Results and settings are kept on the phone, so the page carries on where it stopped.

import type { Share } from "./combos.ts";
import { allCombos, idsFor } from "./combos.ts";
import type { Tally } from "./play.ts";
import { doneCount, fromCsv, merge, toCsv } from "./results.ts";
import type { Done, StudyThread } from "./runner.ts";
import { Runner } from "./runner.ts";

declare const STUDY_WORKER_SOURCE: string | undefined;

const RESULTS_KEY = "tn51-study-results";
const SETTINGS_KEY = "tn51-study-settings";
/** How often the results are written to the phone's storage while running. */
const SAVE_EVERY_MS = 5000;

interface Settings extends Share {
  readonly games: number;
}

const DEFAULTS: Settings = { games: 50, size: 4, phones: 1, phone: 1 };
const combos = allCombos();

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`the study page has no #${id}`);
  return found as T;
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    el("detail").textContent = "This phone wouldn't save the results: share them now so they aren't lost.";
  }
}

const whole = (value: unknown, least: number, fallback: number): number =>
  typeof value === "number" && Number.isInteger(value) && value >= least ? value : fallback;

function readSettings(): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {};
  try {
    saved = JSON.parse(stored(SETTINGS_KEY) ?? "{}") as typeof saved;
  } catch {
    saved = {};
  }
  const phones = whole(saved.phones, 1, DEFAULTS.phones);
  return {
    games: whole(saved.games, 1, DEFAULTS.games),
    size: whole(saved.size, 1, DEFAULTS.size),
    phones,
    phone: Math.min(phones, whole(saved.phone, 1, DEFAULTS.phone)),
  };
}

const inputs = (): Record<keyof Settings, HTMLInputElement> => ({
  games: el("games"),
  size: el("size"),
  phones: el("phones"),
  phone: el("phone"),
});

function settingsFromInputs(): Settings {
  const i = inputs();
  const n = (input: HTMLInputElement, fallback: number): number => whole(Number(input.value), 1, fallback);
  const phones = n(i.phones, 1);
  return { games: n(i.games, 50), size: n(i.size, 4), phones, phone: Math.min(phones, n(i.phone, 1)) };
}

function workerThread(source: string): StudyThread {
  const worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
  return {
    post: (job) => worker.postMessage(job),
    listen: (done) => worker.addEventListener("message", (e: MessageEvent<Done>) => done(e.data)),
    stop: () => worker.terminate(),
  };
}

function threads(): StudyThread[] {
  if (typeof STUDY_WORKER_SOURCE !== "string") return [];
  const count = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
  return Array.from({ length: count }, () => workerThread(STUDY_WORKER_SOURCE));
}

/** Keeps the screen on while running, asking again when the page comes back to the front. */
class Awake {
  #lock: WakeLockSentinel | null = null;
  #wanted = false;

  constructor() {
    document.addEventListener("visibilitychange", () => {
      if (this.#wanted && document.visibilityState === "visible") void this.#ask();
    });
  }

  set wanted(on: boolean) {
    this.#wanted = on;
    if (on) void this.#ask();
    else void this.#lock?.release();
  }

  async #ask(): Promise<void> {
    try {
      this.#lock = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {
      this.#lock = null;
    }
  }
}

const sections = (s: Settings): string => {
  const first = [0, 1, 2].map((k) => s.phone + k * s.phones);
  return `${first.join(", ")} …`;
};

const duration = (ms: number): string => {
  const min = ms / 60000;
  if (min < 1) return "under a minute";
  return min < 90 ? `about ${Math.round(min)} min` : `about ${(min / 60).toFixed(1)} hours`;
};

class StudyPage {
  readonly #results: Map<number, Tally>;
  #settings: Settings;
  #runner: Runner | null = null;
  readonly #awake = new Awake();
  #savedAt = 0;
  #startedAt = 0;
  #startGames = 0;

  constructor() {
    this.#results = fromCsv(stored(RESULTS_KEY) ?? "");
    this.#settings = readSettings();
    const i = inputs();
    for (const key of Object.keys(i) as (keyof Settings)[]) {
      i[key].value = String(this.#settings[key]);
      i[key].addEventListener("change", () => this.#changeSettings());
    }
    el("go").addEventListener("click", () => this.#toggle());
    el("share").addEventListener("click", () => void this.#share());
    el("load").addEventListener("click", () => el<HTMLInputElement>("file").click());
    el<HTMLInputElement>("file").addEventListener("change", () => void this.#load());
    this.#show();
  }

  #ids(): number[] {
    return idsFor(combos.length, this.#settings);
  }

  #changeSettings(): void {
    this.#settings = settingsFromInputs();
    store(SETTINGS_KEY, JSON.stringify(this.#settings));
    this.#show();
  }

  #gamesPlayed(ids: readonly number[]): number {
    return ids.reduce((sum, id) => sum + Math.min(this.#settings.games, this.#results.get(id)?.games ?? 0), 0);
  }

  #toggle(): void {
    if (this.#runner?.running === true) {
      this.#runner.stop();
      this.#finish();
      return;
    }
    const ids = this.#ids();
    this.#runner = new Runner(this.#results, ids, this.#settings.games, () => this.#progress());
    this.#startedAt = Date.now();
    this.#startGames = this.#gamesPlayed(ids);
    el<HTMLFieldSetElement>("settings").disabled = true;
    this.#awake.wanted = true;
    this.#runner.start(threads());
    if (!this.#runner.running) this.#finish();
    this.#show();
  }

  #finish(): void {
    this.#awake.wanted = false;
    el<HTMLFieldSetElement>("settings").disabled = false;
    this.#save();
    this.#show();
  }

  #progress(): void {
    if (Date.now() - this.#savedAt > SAVE_EVERY_MS) this.#save();
    if (this.#runner?.running !== true) this.#finish();
    else this.#show();
  }

  #save(): void {
    this.#savedAt = Date.now();
    store(RESULTS_KEY, toCsv(combos, this.#results));
  }

  #timeLeft(ids: readonly number[]): string {
    const played = this.#gamesPlayed(ids) - this.#startGames;
    const left = ids.length * this.#settings.games - this.#gamesPlayed(ids);
    if (played <= 0) return "";
    const perGame = (Date.now() - this.#startedAt) / played;
    return ` · ${Math.round(60000 / perGame).toLocaleString()} games a minute, ${duration(perGame * left)} left`;
  }

  #show(): void {
    const s = this.#settings;
    const ids = this.#ids();
    const running = this.#runner?.running === true;
    const done = doneCount(ids, this.#results, s.games);
    const all = doneCount(
      combos.map((c) => c.id),
      this.#results,
      s.games,
    );
    el("plan").textContent =
      `${combos.length.toLocaleString()} hands in sections of ${s.size}. This phone plays sections ` +
      `${sections(s)} (${ids.length.toLocaleString()} hands).`;
    el("go").textContent = running ? "Pause" : done === ids.length ? "Done" : "Start";
    el("status").textContent =
      `This phone: ${done.toLocaleString()} of ${ids.length.toLocaleString()} hands have ${s.games} games`;
    el("fill").style.width = `${(100 * this.#gamesPlayed(ids)) / Math.max(1, ids.length * s.games)}%`;
    el("detail").textContent =
      `All results here (every phone's you loaded): ${all.toLocaleString()} of ${combos.length.toLocaleString()} ` +
      `hands at ${s.games} games${running ? this.#timeLeft(ids) : ""}.`;
  }

  async #share(): Promise<void> {
    this.#save();
    const s = this.#settings;
    const name = `tn51-study-phone${s.phone}-of${s.phones}.csv`;
    const file = new File([toCsv(combos, this.#results)], name, { type: "text/csv" });
    try {
      if (navigator.canShare?.({ files: [file] }) === true) return await navigator.share({ files: [file] });
    } catch {
      // Cancelled or refused: fall back to a download.
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.click();
  }

  async #load(): Promise<void> {
    const input = el<HTMLInputElement>("file");
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined) return;
    const loaded = fromCsv(await file.text());
    // In place: a running runner adds to the same results, and drops its own games where a loaded hand got further.
    for (const [id, t] of merge(this.#results, loaded)) this.#results.set(id, t);
    this.#save();
    this.#show();
    el("detail").textContent += ` Loaded ${loaded.size.toLocaleString()} hands from ${file.name}.`;
  }
}

new StudyPage();

// Installable to the home screen, opening in its own window; the worker's scope is this page only, never the game.
navigator.serviceWorker?.register("study-sw.js", { scope: "./study.html" }).catch(() => undefined);
