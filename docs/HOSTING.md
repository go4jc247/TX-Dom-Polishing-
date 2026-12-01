# Hosting

Read this before any change to where or how the app runs. Where to host is John's decision. How to deploy on each
option (a hosting service like Render, Cloudflare Tunnel on a Raspberry Pi or one of John's machines, a server with a
reverse proxy), the settings and how to update are in the README's **Deploy** section. Prices and free-tier limits
change: check the provider's current pages before recommending one.

## Where it runs today

- **Live now:** https://tx42.joshparrott.com, run by Josh on his own machine during the rebuild, behind a Cloudflare
  Tunnel (the README's option B, default settings). Josh's site adds a gate in front of it that only lets in links
  carrying a join code (`?join=...`); that gate is part of Josh's site, not this repo. The app stays there until John
  moves it and Josh agrees to switch it off.
- **John's old setup (before the rebuild):** the page on GitHub Pages
  (https://go4jc247.github.io/TX-Dom-Polishing/), and online play through John's relay on Render,
  `wss://tn51-tx42-relay.onrender.com`. That relay only grouped phones into rooms and forwarded every message to every
  phone; one phone (the host) ran the game.

**The new app does not use the relay, and can't.** The new server runs the game itself: it deals, checks every move,
keeps each player's hand private and saves every room to disk so a restart resumes the games. Nothing in this repo
connects to the relay. Once the new server is hosted, the relay can be switched off; its Render account can host the
new server instead (README, option A).

GitHub Pages alone can't host it: Pages serves files only, with no server and no `/ws`. A Pages copy would give
single player only.

The code needs no changes for any of the README's options: the listening address (`HOST`) and where each player's
address comes from (`TX_DOM_CLIENT_ADDRESS`) are settings, and the installed app opens offline on any address, with
or without a join code. Left over from Josh's gate and harmless elsewhere: the manifest link's
`crossorigin="use-credentials"` (`src/client/web/index.html`), `/_join` passing straight to the network, and the
version check that ignores the script Cloudflare adds to pages.

## Moving it

1. Deploy on the new host (README, Deploy) and open it: the page's `<meta name="tx42-version">` should match a local
   `npm run build`.
2. To keep games in progress, stop the old server and copy its `data/` folder to the new one before starting it.
3. Share the new address. Phones that installed the app from the old address keep that old copy; they need to open
   the new address (and install it again from there).
4. Ask Josh to switch off the old one, and switch off the relay on Render.