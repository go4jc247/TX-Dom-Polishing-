// Seats round a table, for every game: up to six, numbered to the left from 0. A game's table says how many seats it
// has and who scores together (a seat's "side"): a team in the partnership games, each seat for itself in Moon.

export type Seat = 0 | 1 | 2 | 3 | 4 | 5;
/** One value per seat at the table, indexed by seat. */
export type PerSeat<T> = T[];
/** The two teams of a partnership game, where alternate seats play together. */
export type Team = 0 | 1;
export type PerTeam<T> = [T, T];

export interface Table {
  readonly seats: number;
  /** Who `seat` scores with: its team, or in a game without partners the seat itself. */
  readonly sideOf: (seat: Seat) => number;
}

const ALL_SEATS: readonly Seat[] = [0, 1, 2, 3, 4, 5];

/** The seats at `table`, in turn order from seat 0. */
export function seatsOf(table: Table): readonly Seat[] {
  return ALL_SEATS.slice(0, table.seats);
}

/** The seat `n` places to the left of seat 0, going round the table. */
export function seatAt(table: Table, n: number): Seat {
  return (((n % table.seats) + table.seats) % table.seats) as Seat;
}

/** A partnership game's team: alternate seats are team-mates. */
export function teamOf(seat: Seat): Team {
  return (seat % 2) as Team;
}

/** The next seat to the left, passing over the seats in `sittingOut` (those out of a Nello hand). */
export function nextSeat(table: Table, seat: Seat, sittingOut: readonly Seat[] = []): Seat {
  let after = seatAt(table, seat + 1);
  while (sittingOut.includes(after) && after !== seat) after = seatAt(table, after + 1);
  return after;
}

/** The value kept for `seat`. A seat beyond the table is a bug in the caller, so it throws. */
export function atSeat<T>(values: PerSeat<T>, seat: Seat): T {
  if (seat >= values.length) throw new RangeError(`seat ${seat} is not at this table`);
  return values[seat] as T;
}

/** Whether `value` is a seat at some table (0 to 5). */
export function isSeat(value: unknown): value is Seat {
  return typeof value === "number" && (ALL_SEATS as readonly number[]).includes(value);
}

/** Whether `value` is one of the seats at `table`. */
export function isSeatAt(table: Table, value: unknown): value is Seat {
  return isSeat(value) && value < table.seats;
}
