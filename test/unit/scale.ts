// How many seeded games the long tests play. `npm test` plays a few, so the unit suite runs in seconds;
// `npm run test:stress` plays the full counts. npm names the script it runs in the environment it gives the test
// processes, which is how a test knows which run it is in.

const STRESS = process.env.npm_lifecycle_event === "test:stress";

/** `unit` games in the unit suite, `stress` in the stress run. */
export function games(unit: number, stress: number): number {
  return STRESS ? stress : unit;
}
