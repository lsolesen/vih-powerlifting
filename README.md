# VIH Powerlifting Live (v2)

Ren, modulær Vanilla HTML/CSS/JS styrkeløft-webapp til Vejle Idrætshøjskole med `/css/` og `/js/` struktur.

## Kør lokalt med Vite
```bash
npm install
npm run dev
```
(Eller blot `npx vite --host` direkte i mappen — der er **nul runtime npm-afhængigheder**, så mappen kan også lægges direkte på GitHub Pages uden build-step, hvis du vil!)

## Mappestruktur
- `index.html`
- `css/style.css`
- `js/app.js` – Router, genvejstaster og ren 4-punkts topmenu (`Styrepult`, `Løftere & Import`, `Skærme`, `Indstillinger`)
- `js/store.js` & `js/sync.js` – State, `localStorage`, `BroadcastChannel` og Firebase Realtime DB
- `js/lib/qrcode.js` – Offline SVG QR-kode-generator uden eksterne pakker
- `js/logic/` – `formulas.js` (DOTS, IPF GL, Wilks), `plates.js` (SVG stang), `order.js` (IPF rækkefølge), `importer.js` (VIH Excel/Sheets copy-paste)
- `js/views/` – Alle skærmmoduler inkl. `screensHubView.js`
