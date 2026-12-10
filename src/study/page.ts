// The study page (study.html on the site, not linked from the game; John, 2026-12-09): its modes (modes.ts), each with
// settings for how many games each hand gets and which share of the hands this phone plays, Start and Pause,
// progress, and its results file to share or load. Results and settings are kept on the phone, so the page carries
// on where it stopped.

import type { Share } from "./combos.ts";
import { idsOf, inShare } from "./combos.ts";
import type { Kit } from "./modes.ts";
import { kitOf, modeOf, versionIn } from "./modes.ts";
import type { Counted, Done, Mode, StudyThread } from "./runner.ts";
import { Runner } from "./runner.ts";
import { readSetting, readText, writeSetting, writeText } from "./store.ts";

declare const STUDY_WORKER_SOURCE: string | undefined;

const MODE_KEY = "tn51-study-mode";
/** How often the results are written to the phone while running. */
const SAVE_EVERY_MS = 15_000;

interface Settings extends Share {
  readonly games: number;
}

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`the study page has no #${id}`);
  return found as T;
}

const whole = (value: unknown, least: number, fallback: number): number =>
  typeof value === "number" && Number.isInteger(value) && value >= least ? value : fallback;

function settingsFrom(saved: Partial<Record<keyof Settings, unknown>>, games: number): Settings {
  const phones = whole(saved.phones, 1, 1);
  return {
    games: whole(saved.games, 1, games),
    size: whole(saved.size, 1, 4),
    phones,
    phone: Math.min(phones, whole(saved.phone, 1, 1)),
  };
}

function savedSettings(key: string, games: number): Settings {
  try {
    return settingsFrom(JSON.parse(readSetting(`${key}-settings`) ?? "{}") as Record<string, unknown>, games);
  } catch {
    return settingsFrom({}, games);
  }
}

const inputs = (): Record<keyof Settings, HTMLInputElement> => ({
  games: el("games"),
  size: el("size"),
  phones: el("phones"),
  phone: el("phone"),
});

function workerThread<T extends Counted>(source: string): StudyThread<T> {
  const worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
  return {
    post: (job) => worker.postMessage(job),
    listen: (done) => worker.addEventListener("message", (e: MessageEvent<Done<T>>) => done(e.data)),
    stop: () => worker.terminate(),
  };
}

function threads<T extends Counted>(): StudyThread<T>[] {
  if (typeof STUDY_WORKER_SOURCE !== "string") return [];
  const count = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
  return Array.from({ length: count }, () => workerThread<T>(STUDY_WORKER_SOURCE));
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

const sections = (s: Settings): string => `${[0, 1, 2].map((k) => s.phone + k * s.phones).join(", ")} …`;

const duration = (ms: number): string => {
  const min = ms / 60000;
  if (min < 1) return "under a minute";
  return min < 90 ? `about ${Math.round(min)} min` : `about ${(min / 60).toFixed(1)} hours`;
};

const n = (x: number): string => x.toLocaleString();

/** One mode's results, settings and running state. */
class Session<T extends Counted> {
  readonly kit: Kit<T>;
  readonly results: Map<number, T>;
  settings: Settings;
  runner: Runner<T> | null = null;
  #startedAt = 0;
  #startGames = 0;

  constructor(kit: Kit<T>, results: Map<number, T>) {
    this.kit = kit;
    this.results = results;
    this.settings = savedSettings(kit.key, kit.defaultGames);
  }

  get running(): boolean {
    return this.runner?.running === true;
  }

  /** Games played toward the target in this phone's share. */
  played(): number {
    let sum = 0;
    for (const [id, t] of this.results) if (inShare(id, this.settings)) sum += Math.min(this.settings.games, t.games);
    return sum;
  }

  /** Hands in this phone's share that have the target's games. */
  doneHere(): number {
    let count = 0;
    for (const [id, t] of this.results) if (t.games >= this.settings.games && inShare(id, this.settings)) count++;
    return count;
  }

  doneAll(): number {
    let count = 0;
    for (const t of this.results.values()) if (t.games >= this.settings.games) count++;
    return count;
  }

  shareSize(): number {
    const { size, phones, phone } = this.settings;
    const full = Math.floor(this.kit.total / (size * phones)) * size;
    const left = this.kit.total % (size * phones);
    return full + Math.max(0, Math.min(size, left - (phone - 1) * size));
  }

  start(changed: () => void): void {
    const total = this.kit.total;
    const share = this.settings;
    this.runner = new Runner(this.kit, this.results, () => idsOf(total, share), this.settings.games, changed);
    this.#startedAt = Date.now();
    this.#startGames = this.played();
    this.runner.start(threads<T>());
  }

  /** Games a minute since Start, and for a mode that ends, the time left. */
  pace(): string {
    const played = this.played() - this.#startGames;
    if (!this.running || played <= 0) return "";
    const perGame = (Date.now() - this.#startedAt) / played;
    const rate = ` · ${n(Math.round(60000 / perGame))} games a minute`;
    if (!this.kit.finite) return `${rate}; runs until you pause`;
    return `${rate}, ${duration(perGame * (this.shareSize() * this.settings.games - this.played()))} left`;
  }
}

type AnySession = Session<Counted>;

async function sessionOf(mode: Mode): Promise<AnySession> {
  const kit = kitOf(mode) as unknown as Kit<Counted>;
  return new Session(kit, kit.read((await readText(`${kit.key}-results`)) ?? ""));
}

class StudyPage {
  #s: AnySession;
  readonly #awake = new Awake();
  #savedAt = 0;

  constructor(session: AnySession) {
    this.#s = session;
    el<HTMLSelectElement>("mode").value = session.kit.mode;
    el<HTMLSelectElement>("mode").addEventListener("change", () => void this.#switch());
    for (const input of Object.values(inputs())) input.addEventListener("change", () => this.#changeSettings());
    el("go").addEventListener("click", () => this.#toggle());
    el("share").addEventListener("click", () => void this.#share());
    el("update").addEventListener("click", () => void this.#update());
    el("load").addEventListener("click", () => el<HTMLInputElement>("file").click());
    el<HTMLInputElement>("file").addEventListener("change", () => void this.#load());
    this.#fill();
  }

  async #switch(): Promise<void> {
    if (this.#s.running) return;
    const mode = modeOf(el<HTMLSelectElement>("mode").value);
    writeSetting(MODE_KEY, mode);
    this.#s = await sessionOf(mode);
    this.#fill();
  }

  /** The inputs from the session's settings. */
  #fill(): void {
    const i = inputs();
    for (const key of Object.keys(i) as (keyof Settings)[]) i[key].value = String(this.#s.settings[key]);
    this.#show();
  }

  #changeSettings(): void {
    const i = inputs();
    const read = (input: HTMLInputElement, fallback: number): number => whole(Number(input.value), 1, fallback);
    const phones = read(i.phones, 1);
    const games = read(i.games, this.#s.kit.defaultGames);
    this.#s.settings = { games, size: read(i.size, 4), phones, phone: Math.min(phones, read(i.phone, 1)) };
    writeSetting(`${this.#s.kit.key}-settings`, JSON.stringify(this.#s.settings));
    this.#show();
  }

  #toggle(): void {
    if (this.#s.running) {
      this.#s.runner?.stop();
      this.#finish();
      return;
    }
    el<HTMLFieldSetElement>("settings").disabled = true;
    el<HTMLSelectElement>("mode").disabled = true;
    this.#awake.wanted = true;
    this.#s.start(() => this.#progress());
    if (!this.#s.running) this.#finish();
    this.#show();
  }

  #finish(): void {
    this.#awake.wanted = false;
    el<HTMLFieldSetElement>("settings").disabled = false;
    el<HTMLSelectElement>("mode").disabled = false;
    void this.#save();
    this.#show();
  }

  #progress(): void {
    if (Date.now() - this.#savedAt > SAVE_EVERY_MS) void this.#save();
    if (!this.#s.running) this.#finish();
    else this.#show();
  }

  async #save(): Promise<void> {
    this.#savedAt = Date.now();
    const kept = await writeText(`${this.#s.kit.key}-results`, this.#s.kit.write(this.#s.results));
    if (!kept) el("detail").textContent = "This phone wouldn't save the results: share them now so they aren't lost.";
  }

  #show(): void {
    const s = this.#s;
    const { games, size } = s.settings;
    const here = s.doneHere();
    const ofHere = s.kit.finite ? ` of ${n(s.shareSize())}` : "";
    el("about").textContent = s.kit.title;
    el("plan").textContent =
      `${n(s.kit.total)} hands in sections of ${size}. This phone plays sections ${sections(s.settings)}` +
      (s.kit.finite ? ` (${n(s.shareSize())} hands).` : ", until you pause.");
    el("go").textContent = s.running ? "Pause" : s.kit.finite && here === s.shareSize() ? "Done" : "Start";
    el("status").textContent = `This phone: ${n(here)}${ofHere} hands have ${n(games)} games`;
    const fill = s.kit.finite ? s.played() / Math.max(1, s.shareSize() * games) : 0;
    el("fill").style.width = `${100 * fill}%`;
    const score = s.kit.summary === undefined ? "" : ` ${s.kit.summary(s.results)}`;
    el("detail").textContent =
      `All results here (every phone's you loaded): ${n(s.doneAll())} hands at ${n(games)} games${s.pace()}.${score}`;
  }

  /**
   * Fetches the page from the site, past every cache, and compares its version with this one's. A newer one is loaded
   * at once, the work paused and saved first, so nothing is lost: Start carries on from there.
   */
  async #update(): Promise<void> {
    const note = el("updateNote");
    note.textContent = "Checking…";
    const here = versionIn(el("version").textContent ?? "");
    let latest = "";
    try {
      const response = await fetch(`study.html?check=${Date.now()}`, { cache: "no-store" });
      latest = versionIn(await response.text());
    } catch {
      note.textContent = "Couldn't reach the site. Check the connection and try again.";
      return;
    }
    if (latest === "" || latest === here) {
      note.textContent = `You have the latest version (${here || "unknown"}).`;
      return;
    }
    note.textContent = `Updating to ${latest}…`;
    if (this.#s.running) this.#s.runner?.stop();
    await this.#save();
    location.reload();
  }

  async #share(): Promise<void> {
    await this.#save();
    const { phone, phones } = this.#s.settings;
    const name = `${this.#s.kit.file}-phone${phone}-of${phones}.csv`;
    const file = new File([this.#s.kit.write(this.#s.results)], name, { type: "text/csv" });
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
    const loaded = this.#s.kit.read(await file.text());
    // In place: a running runner adds to the same results, and drops its own games where a loaded hand got further.
    for (const [id, t] of loaded) if (t.games > (this.#s.results.get(id)?.games ?? 0)) this.#s.results.set(id, t);
    await this.#save();
    this.#show();
    el("detail").textContent += ` Loaded ${n(loaded.size)} hands from ${file.name}.`;
  }
}

void sessionOf(modeOf(readSetting(MODE_KEY))).then((session) => new StudyPage(session));

// Installable to the home screen, opening in its own window; the worker's scope is this page only, never the game.
navigator.serviceWorker?.register("study-sw.js", { scope: "./study.html" }).catch(() => undefined);
