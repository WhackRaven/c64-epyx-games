# Phase 2: Cloudflare Deployment (Pages + Workers Durable Objects)

Mit diesem Setup geht deine C64 Summer & Winter Games Website inklusive **Live-Raum-Code Multiplayer** in wenigen Minuten auf Cloudflare online.

## 1. Live-Raum Backend deployen (Cloudflare Workers + Durable Objects)

```bash
cd cloudflare
npm install
npx wrangler login
npx wrangler deploy
```

Nach dem Deploy zeigt Wrangler dir die Worker-URL, z. B.:
`https://c64-epyx-games-rooms.<dein-name>.workers.dev`

Die WebSocket-URL lautet dann entsprechend:
`wss://c64-epyx-games-rooms.<dein-name>.workers.dev`

## 2. Frontend auf Cloudflare Pages deployen

```bash
cd ..
npm install
VITE_ROOM_WS_URL="wss://c64-epyx-games-rooms.<dein-name>.workers.dev" npm run build
npx wrangler pages deploy dist --project-name c64-epyx-games
```

Alternativ kannst du die Worker-URL auch direkt per URL-Parameter testen:
`https://deine-seite.pages.dev/?server=wss://c64-epyx-games-rooms.<dein-name>.workers.dev`

## 3. Sofort lokal testen (ohne Cloudflare Account)

Solange kein `VITE_ROOM_WS_URL` gesetzt ist, nutzt die Lobby automatisch **`BroadcastChannel` (Tab-Sync)**:
Öffne die Website in **2 Browser-Tabs**, erstelle in Tab 1 einen Raum (z. B. Code `K7M4`) und tritt in Tab 2 mit genau diesem Code bei!

## 4. Später einfach erweiterbar (Freunde & Wochen-Highscores)

In `cloudflare/wrangler.toml` ist bereits der Block für **Cloudflare D1** vorbereitet, um später Freundeslisten und wöchentliche Bestenlisten hinzuzufügen.
