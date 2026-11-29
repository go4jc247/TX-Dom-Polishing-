// Seats and teams for a four-player partnership game. Partners sit opposite: seats 0 and 2 are team 0, 1 and 3 team 1.

export type Seat = 0 | 1 | 2 | 3;
export type Team = 0 | 1;
export type PerSeat<T> = [T, T, T, T];
export type PerTeam<T> = [T, T];

export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export function seatAt(n: number): Seat {
  return (((n % 4) + 4) % 4) as Seat;
}

export function teamOf(seat: Seat): Team {
  return (seat % 2) as Team;
}

export function partnerOf(seat: Seat): Seat {
  return seatAt(seat + 2);
}

/** The next seat to the left, passing over `skip` (the partner who sits out a Nello hand). */
export function nextSeat(seat: Seat, skip: Seat | null = null): Seat {
  const after = seatAt(seat + 1);
  return after === skip ? seatAt(seat + 2) : after;
}

export function isSeat(value: unknown): value is Seat {
  return value === 0 || value === 1 || value === 2 || value === 3;
}
