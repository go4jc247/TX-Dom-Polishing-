// Tennessee 51 online on two phones through a real server: Ann creates the room, Ben joins by code, four bots fill
// the other seats, and both play two hands. Ann declares Nel-O at her first chance, so she meets the sit-out card.

import assert from "node:assert/strict";
import { lobbySeats, playUntil, startGame, testOnline } from "./online.ts";
import { Player } from "./player.ts";

const HANDS = 2;

testOnline(
  "Tennessee 51 online: two phones play two hands, a Nel-O and its sit-out card among them",
  // This seed's deals give Ann a bid she wins with Nel-O within the two hands.
  { seed: [51, 6, 2, 1], size: { width: 390, height: 844 }, gameIndex: 1 },
  async (ann, ben) => {
    assert.deepEqual(await lobbySeats(ann), ["You", "Ben", "Open", "Open", "Open", "Open"]);
    assert.deepEqual(await lobbySeats(ben), ["Ann", "You", "Open", "Open", "Open", "Open"]);
    await startGame(ann);
    const annPlayer = new Player(ann, { nelloFirst: true, bidStep: 4 });
    const benPlayer = new Player(ben, { bidStep: 4 });
    const players = [annPlayer, benPlayer];
    await playUntil(players, () => players.every((p) => p.handsDone >= HANDS || p.gameOver));
    assert.equal(annPlayer.moves.get("Nel-O"), 1, "Ann declared Nel-O");
    assert.equal(annPlayer.moves.get("Sit out"), 1, "Ann's Nel-O reached the sit-out card");
    assert.ok(annPlayer.plays > 0 && benPlayer.plays > 0, "both phones played tiles");
  },
);
