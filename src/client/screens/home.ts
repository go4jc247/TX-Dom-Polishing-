// The first screen: a new game against bots, back to the stored game, or a room to play online (make one or join one
// by its code). The rules card picks the game, with its house rules behind a Game Settings button (R-029). They and
// the player's name are kept. Quiet About and Check for Updates links sit under the buttons (E7), and John's living
// sunburst turns behind the logo (G1).

import logo from "../../../assets/images/home-logo.png";
import type { GameId, Options } from "../../engine/games.ts";
import { JOIN_CODE_LENGTH, JOIN_CODE_PATTERN, NAME_MAX } from "../../protocol/parse.ts";
import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import { LANDING, landingMs, linksAt } from "../ui/splash.ts";
import { AboutCard } from "./about-card.ts";
import { BurstView } from "./burst-view.ts";
import { button, el, shown } from "./dom.ts";
import type { Layers } from "./layers.ts";
import { RulesCard } from "./rules-card.ts";
import type { Sounds } from "./sound.ts";
import type { SplashTarget } from "./splash-view.ts";
import type { UpdateResult } from "./update-check.ts";
import { updateButton } from "./update-check.ts";
import "./home.css";

export interface HomeActions {
  newGame(game: GameId, options: Options): void; // solo game vs bots
  resume(): void; // back to the stored solo game
  create(name: string, game: GameId, options: Options): void; // online room
  join(code: string, name: string): void;
  cancel(): void; // gives up a create or join still waiting
  checkForUpdate(): Promise<UpdateResult>;
  /** The build's version stamp, and the version number people read, for About. */
  readonly version: string;
  readonly label: string;
}

const NAME_KEY = "tx42.name";

type Mode = "solo" | "online";

/** The name trimmed, or null when it is empty or too long. */
function cleanName(text: string): string | null {
  const name = text.trim();
  return name.length > 0 && name.length <= NAME_MAX ? name : null;
}

function textField(className: string, placeholder: string, maxLength: number): HTMLInputElement {
  const input = el("input", `field ${className}`);
  input.type = "text";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", placeholder);
  input.maxLength = maxLength;
  input.autocomplete = "off";
  input.spellcheck = false;
  return input;
}

export class HomeScreen {
  readonly #layer = el("div", "home off");
  readonly #main = el("div", "view");
  readonly #online = el("div", "view off");
  readonly #name = textField("name", "Your name", NAME_MAX);
  readonly #code = textField("code", "Code", JOIN_CODE_LENGTH);
  readonly #actions: HomeActions;
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #resume: HTMLButtonElement;
  readonly #create: HTMLButtonElement;
  readonly #join: HTMLButtonElement;
  readonly #rules: RulesCard;
  readonly #about: AboutCard;
  readonly #logo = el("img", "logo");
  readonly #burst = new BurstView((canvas) => {
    const box = this.#logo.getBoundingClientRect();
    return { x: box.left + box.width / 2 - canvas.left, y: box.top + box.height / 2 - canvas.top };
  });
  #mode: Mode = "solo";
  /** A create or join was sent: its buttons wait for reset() or hide(). */
  #busy = false;

  constructor(root: HTMLElement, actions: HomeActions, storage: KeyValue, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#storage = storage;
    this.#sounds = sounds;
    this.#resume = button("Resume", "blue", () => this.#tap(() => actions.resume()));
    this.#create = button("Create Game", "go", () => this.#openRules("online"));
    this.#join = button("Join", "blue", () => this.#joinTapped());
    this.#rules = new RulesCard(storage, sounds, { go: (game, options) => this.#go(game, options) }, layers);
    this.#about = new AboutCard(actions.label, actions.version, layers);
    this.#logo.src = logo;
    this.#logo.alt = "Texas Dominoes";
    const stage = el("div", "stage");
    stage.append(this.#main, this.#online);
    const body = el("div", "homeBody");
    body.append(this.#logo, stage);
    this.#buildMain();
    this.#buildOnline();
    this.#layer.append(this.#burst.canvas, body, ...this.#rules.nodes, this.#about.scrim, this.#about.card);
    root.append(this.#layer);
  }

  /** Makes it visible; the Resume button shows only if canResume. */
  show(canResume: boolean): void {
    shown(this.#resume, canResume);
    // Called on every change while an entry waits: once shown, the online form and its rules card stay as they are.
    if (!this.#layer.classList.contains("off")) return;
    this.#view(false);
    this.#rules.close();
    this.#busy = false;
    this.#refresh();
    // Settle the hidden layer's insides first, so only the layer itself fades in.
    void this.#layer.offsetHeight;
    shown(this.#layer, true);
    this.#burst.start();
  }

  hide(): void {
    shown(this.#layer, false);
    this.#burst.stop();
    // A hidden screen leaves no layer open: the next press would only close it.
    this.#rules.close();
    this.#about.close();
    this.reset();
  }

  /**
   * For the loading screen (splash-view.ts): the logo, sunburst and buttons wait until it hands over; then the
   * sunburst fades in and the buttons rise from below the screen into place, one after another (John, 2026-12-04).
   */
  intro(): SplashTarget {
    this.#layer.classList.add("intro");
    return { logo: () => this.#logo.getBoundingClientRect(), land: () => this.#land() };
  }

  #land(): void {
    // Resume, New Game and Multiplayer rise; the links after them fade in.
    const buttons = this.#main.children.length - 1;
    const style = this.#layer.style;
    style.setProperty("--burst-in", `${LANDING.burstMs}ms`);
    style.setProperty("--rise", `${LANDING.riseMs}ms`);
    style.setProperty("--stagger", `${LANDING.staggerMs}ms`);
    style.setProperty("--links-in", `${LANDING.linksMs}ms`);
    style.setProperty("--links-at", `${linksAt(LANDING, buttons)}ms`);
    // Settle the waiting places first, so the change below runs as transitions.
    void this.#layer.offsetHeight;
    this.#layer.classList.replace("intro", "landing");
    this.#burst.burstIn();
    setTimeout(() => this.#layer.classList.remove("landing"), landingMs(LANDING, buttons) + 100);
  }

  /** Re-enables the buttons after a failed create/join (the app calls it when an error arrives). */
  reset(): void {
    this.#busy = false;
    this.#refresh();
  }

  #buildMain(): void {
    const newGame = button("New Game", "go", () => this.#openRules("solo"));
    const multiplayer = button("Multiplayer", "nello", () => this.#tap(() => this.#view(true)));
    const about = button("About", "link", () => this.#tap(() => this.#about.open()));
    const links = el("div", "homeLinks");
    links.append(
      about,
      el("span", "dot", "·"),
      updateButton("link", () => this.#actions.checkForUpdate(), this.#sounds),
    );
    // Resume on top (John): with no game to resume, its hidden box leaves the space above the buttons, not between.
    this.#main.append(this.#resume, newGame, multiplayer, links);
  }

  #buildOnline(): void {
    this.#name.setAttribute("autocomplete", "nickname");
    this.#name.value = readKey(this.#storage, NAME_KEY) ?? "";
    this.#name.addEventListener("input", () => {
      writeKey(this.#storage, NAME_KEY, this.#name.value);
      this.#refresh();
    });
    this.#code.autocapitalize = "characters";
    this.#code.addEventListener("input", () => {
      const at = this.#code.selectionStart;
      this.#code.value = this.#code.value.toUpperCase();
      if (at !== null) this.#code.setSelectionRange(at, at);
      this.#refresh();
    });
    const joinRow = el("div", "pair");
    joinRow.append(this.#code, this.#join);
    const back = button("Back", "plain", () => this.#tap(() => this.#back()));
    this.#online.append(this.#name, this.#create, joinRow, back);
  }

  #tap(then: () => void): void {
    this.#sounds.play("click");
    then();
  }

  /** Back to the main buttons, giving up a create or join that is still waiting. */
  #back(): void {
    if (this.#busy) this.#actions.cancel();
    this.reset();
    this.#view(false);
  }

  #view(online: boolean): void {
    shown(this.#main, !online);
    shown(this.#online, online);
  }

  #refresh(): void {
    const named = cleanName(this.#name.value) !== null;
    this.#create.disabled = this.#busy || !named;
    this.#join.disabled = this.#busy || !named || !JOIN_CODE_PATTERN.test(this.#code.value.trim());
    // Only an online create waits on the server; a solo game can always start.
    this.#rules.lock(this.#busy && this.#mode === "online");
  }

  #openRules(mode: Mode): void {
    this.#sounds.play("click");
    this.#mode = mode;
    this.#refresh();
    this.#rules.open(mode === "solo" ? "Start" : "Create");
  }

  #go(game: GameId, options: Options): void {
    if (this.#mode === "solo") {
      this.#actions.newGame(game, options);
      return;
    }
    const name = cleanName(this.#name.value);
    if (name === null || this.#busy) return;
    this.#busy = true;
    this.#refresh();
    this.#actions.create(name, game, options);
  }

  #joinTapped(): void {
    this.#sounds.play("click");
    const name = cleanName(this.#name.value);
    const code = this.#code.value.trim().toUpperCase();
    if (name === null || !JOIN_CODE_PATTERN.test(code) || this.#busy) return;
    this.#busy = true;
    this.#refresh();
    this.#actions.join(code, name);
  }
}
