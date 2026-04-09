# 2P Flappy MVP

Simple two-player online Flappy-style game for mobile browsers.

## Features
- Tap to flap
- Two-player room code matchmaking
- Shared seeded obstacle timeline
- Live score sync
- Winner/lose/draw result
- 5 bird colors: red, blue, green, yellow, purple

## Local Run
1. Install Node.js 18+.
2. Install dependencies:
   - `npm install`
3. Start server:
   - `npm start`
4. Open:
   - `http://localhost:8080`

## Mobile Test (Same Network)
1. Start server on your machine.
2. Ensure both phones are on the same network.
3. Open `http://<your-computer-ip>:8080` on both phones.
4. On phone A, create room. On phone B, join with room code.

## Play On Separate Networks (Internet)
1. Deploy the app to a public URL (Render/Fly/Railway).
2. Open the deployed URL on your phone.
3. Tap `Play with Friend` to create a room.
4. Copy and share the invite link shown in the lobby.
5. Friend opens the invite link and taps `Join Room`.
6. Host taps `Start Match` once both players are in the room.

## Deploy
- Frontend is served by the same Node process in `server/index.js`.
- Deploy this repo to any Node host (Render/Fly/Railway).
- Start command: `npm start`
- Set `PORT` env var if your host requires it.
