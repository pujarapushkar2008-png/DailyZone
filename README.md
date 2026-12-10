# DailyZone

A compact, tactile Beige & Burgundy personal to-do, daily-habits, insights, and focus PWA built with vanilla HTML, CSS, JavaScript, and a locally bundled Three.js (`r160`) 3D engine.

## File Structure

- `index.html` — 4-tab shell (`Today`, `Habits`, `Tasks`, `Insights`), tab-bar menu, quick-add live-preview sheet, and settings modal
- `styles.css` — **Beige & Burgundy** light theme + **Wine Noir** dark theme, animated mesh gradient, frosted glass, liquid tab blob, 3D specular card tilt, and flip animations
- `app.js` — `localStorage` persistence, task & habit CRUD, repeating tasks, morning habit auto-reset, swipe gestures, and `BroadcastChannel('dailyzone')` sync
- `js/three.min.js` — Local Three.js r160 bundle (zero CDN runtime dependency)
- `js/three-scene.js` — Hero 3D glass cluster, Habits glowing flame icosahedron, Insights rotating streak coin, WebGL fallback, and `High / Low / Off` quality control
- `js/background.js` — Floating particle & parallax canvas
- `js/motion.js` — Staggered entrance choreography, scroll-linked hero collapse, magnetic buttons, ripples, and View Transitions helper
- `pomodoro.html`, `pomodoro.css`, `pomodoro.js` — Always-dark **Wine Noir** pop-up focus timer synced via `BroadcastChannel('dailyzone')`
- `manifest.json`, `sw.js`, `icons/` — Standalone PWA manifest and `dailyzone-v2` offline service worker

## Running & Installing on Windows

1. Serve the folder over localhost (e.g. `http://localhost:8080/`).
2. In **Microsoft Edge** or **Google Chrome**, click the **Install DailyZone** icon in the address bar (or **Apps → Install DailyZone**).
3. Launch as a compact `400×650` standalone desktop window.
