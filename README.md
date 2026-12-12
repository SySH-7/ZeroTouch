# ZeroTouch

**English** | [简体中文](README.zh-CN.md)

A browser-based, hands-free target range powered by a webcam and real-time hand tracking. Explore an industrial training hall in arcade or immersive view, with mouse and keyboard as an alternative.

![ZeroTouch main menu](docs/screenshots/menu.jpg)

![ZeroTouch free range](docs/screenshots/arcade.jpg)

## Play

- **Arcade** — move the reticle with your right palm.
- **Immersive** — look around with your right palm while the reticle stays centered.
- Pinch your right thumb and middle finger to fire. Release to reset.
- Left hand gestures: thumbs up to reload, hold a fist to aim, make a V sign to switch devices, and an OK sign to inspect.
- On the menu, select **Connect camera** and allow access. Hold your right palm in a comfortable neutral position and select **Calibrate center**.
- The interface defaults to English. Select **简体中文** in the menu or Settings to switch languages.

The free range tracks shots, hits, accuracy and streaks. End a session to see a summary, or reset the statistics from the pause menu.

## Mouse and keyboard

| Input | Action |
| --- | --- |
| Mouse | Aim or look |
| Left click | Fire |
| Right click | Aim down sights |
| R | Reload |
| Q | Switch device |
| F | Inspect |
| Esc | Pause |

## Run locally

Requires Node.js 22.12 or newer and pnpm. The first run downloads the official MediaPipe hand model and verifies its SHA-256 digest.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Visit http://127.0.0.1:4176/. Camera access requires localhost or HTTPS. Hand tracking runs locally in the browser. The model, WASM files, fonts and 3D assets are served from the same site at runtime.

```sh
pnpm check
node --test tests/gesture.test.ts
pnpm build
pnpm preview
```

## Current scope

This is an early free-range prototype with two view modes and two fictional pulse devices. Camera tracking depends on lighting, distance and device performance. Timed challenges, online scores and multiplayer are outside this prototype.

The project uses TypeScript, Vite, Three.js, MediaPipe and Web Audio. See [third-party notices](THIRD_PARTY_NOTICES.md) for asset sources and licenses.
