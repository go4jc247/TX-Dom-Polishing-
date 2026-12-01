// Texas Moon online on two phones held sideways, through a real server: Ann creates the room, Ben joins by code, a bot
// takes the third seat, and both play until the game ends. A phone that wins a bid trades for the widow with a swipe
// up the first time and keeps its hand after; Ben shoots the moon once two hands are over.

import assert from "node:assert/strict";
import { lobbySeats, playUntil, startGame, testOnline } from "./online.ts";
import { Player } from "./player.ts";

testOnline(
  "Texas Moon online: two phones play a whole game, with a widow trade and a shoot",
  // This seed's deals run four hands: Ann and Ben each win a bid and trade for the widow, and Ben shoots.
  { seed: [4, 21, 3, 1], size: { width: 844, height: 390 }, gameIndex: 2 },
  async (ann, ben) => {
    assert.deepEqual(await lobbySeats(ann), ["You", "Ben", "Open"]);
    await startGame(ann);
    const benPlayer = new Player(ben, { shootAfterHands: 2 });
    const players = [new Player(ann), benPlayer];
    await playUntil(players, () => players.every((p) => p.gameOver));
    for (const player of players) {
      assert.equal(player.moves.get("Confirm"), 1, `${player.phone.name} traded a tile for the widow with a swipe up`);
    }
    assert.equal(benPlayer.moves.get("Shoot the Moon"), 1, "Ben shot the moon");
    assert.ok(
      players.every((p) => p.handsDone >= 2),
      "the game ran past two hands",
    );
  },
);
