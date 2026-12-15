// The bot characters (R-098, John, 2026-12-14: "six categories and each category have five different players"): thirty
// characters in six tiers, each with its skills in each game (character.ts), as nine figures in the order bid, nerve,
// trump, memory, read, team, look, steady, special, "A" for 10. The Professor is the full bot in every game.

import type { GameId } from "../games.ts";
import type { Skills } from "./character.ts";
import { FULL } from "./character.ts";

export const TIERS = ["Newcomers", "Kitchen table", "Club regulars", "Seasoned", "Sharks", "Masters"] as const;

export interface Character {
  /** Stable, for saved games and rooms: never changed once given. */
  readonly id: string;
  readonly name: string;
  /** Index into TIERS. */
  readonly tier: number;
  readonly skills: { readonly [Game in GameId]: Skills };
}

/** The character a bot seat plays as until one is picked: the full bot. */
export const DEFAULT_CHARACTER = "the-professor";

const ROWS: readonly (readonly [string, string, number, string, string, string])[] = [
  ["tilly-mae", "Tilly Mae", 0, "262111121", "261111121", "272111121"],
  ["bo", "Bo", 0, "212312141", "212312141", "112312141"],
  ["rusty", "Rusty", 0, "454223232", "353212131", "151111121"],
  ["gigi", "Gigi", 0, "352121111", "352121111", "362122112"],
  ["hank-jr", "Hank Jr.", 0, "2A3212223", "2A3212222", "3A3212224"],
  ["aunt-dot", "Aunt Dot", 1, "545435263", "444324252", "333323152"],
  ["cousin-ray", "Cousin Ray", 1, "494223336", "493223335", "494223335"],
  ["marlene", "Marlene", 1, "424734362", "424734362", "424735361"],
  ["junior", "Junior", 1, "353337242", "353337242", "353323242"],
  ["earl", "Earl", 1, "363322242", "363322242", "675435355"],
  ["linda", "Linda", 2, "555545464", "555545464", "555545464"],
  ["pete-the-counter", "Pete the Counter", 2, "546934373", "546934373", "546935373"],
  ["sue-ellen", "Sue Ellen", 2, "784444335", "784444335", "684444336"],
  ["domino-dan", "Domino Dan", 2, "567534353", "567534353", "566534353"],
  ["grace", "Grace", 2, "454545363", "757657565", "344434252"],
  ["walt", "Walt", 3, "857768686", "756767575", "556655474"],
  ["rosa", "Rosa", 3, "656796565", "656796565", "656798565"],
  ["clint", "Clint", 3, "797666748", "797665747", "797666749"],
  ["nadine", "Nadine", 3, "536777684", "536777684", "536789784"],
  ["gus", "Gus", 3, "759753575", "758753575", "658756574"],
  ["vera", "Vera", 4, "868988878", "868988878", "868988777"],
  ["tex", "Tex", 4, "89887787A", "798877878", "89887787A"],
  ["mae", "Mae", 4, "8388887A5", "8388887A5", "8388887A5"],
  ["calvin", "Calvin", 4, "859A57A87", "759A57886", "758A57986"],
  ["lorraine", "Lorraine", 4, "85888A786", "85888A786", "657766675"],
  ["the-professor", "The Professor", 5, "A5AAAAAAA", "A5AAAAAAA", "A5AAAAAAA"],
  ["big-jim", "Big Jim", 5, "A8AA9A99A", "989999999", "888988898"],
  ["ada", "Ada", 5, "959A999A8", "A5AAAAAA9", "859A999A7"],
  ["moonshine-mo", "Moonshine Mo", 5, "878998898", "878998898", "A7AAAAAAA"],
  ["miss-pearl", "Miss Pearl", 5, "93AAAA9A7", "93AAAA9A7", "939AAA9A6"],
];

function skillsOf(figures: string): Skills {
  const [bid, nerve, trump, memory, read, team, look, steady, special] = [...figures].map((f) =>
    f === "A" ? 10 : Number(f),
  );
  const n = (x: number | undefined): number => x ?? 10;
  return {
    bid: n(bid),
    nerve: nerve ?? FULL.nerve,
    trump: n(trump),
    memory: n(memory),
    read: n(read),
    team: n(team),
    look: n(look),
    steady: n(steady),
    special: n(special),
  };
}

export const CHARACTERS: readonly Character[] = ROWS.map(([id, name, tier, t42, tn51, moon]) => ({
  id,
  name,
  tier,
  skills: { t42: skillsOf(t42), tn51: skillsOf(tn51), moon: skillsOf(moon) },
}));

const FULL_CHARACTER: Character = {
  id: DEFAULT_CHARACTER,
  name: "The Professor",
  tier: TIERS.length - 1,
  skills: { t42: FULL, tn51: FULL, moon: FULL },
};

/** The character with this id; the full bot, The Professor, for an id nobody has (null, or one from a newer app). */
export function characterOf(id: string | null | undefined): Character {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS.find((c) => c.id === DEFAULT_CHARACTER) ?? FULL_CHARACTER;
}
