# Leftover Express: how to run it

A React + Vite website. Main app: `src/main.jsx`. Styling: `src/style.css`. Hindi text: `src/i18n.js`.

## Run on your laptop
1. Install Node.js 20 or newer (https://nodejs.org).
2. Open a terminal in this folder (the one with `package.json`).
3. `npm install`
4. `npm run dev`
5. Open the address it prints (usually http://localhost:5173).

## Production build
- `npm run build` creates the `dist/` folder.
- `npm run preview` serves that build locally to check it.

## Deploy on Vercel
Push this folder to a GitHub repo, then "Add New Project" in Vercel and pick the repo.
Vercel detects Vite automatically: build command `npm run build`, output folder `dist`. No environment variables or API keys are needed.

## What it uses
- React 19, Vite
- Leaflet with OpenStreetMap tiles (free, no key)
- lucide-react for icons
- qrcode for the guest-pass QR code
- localStorage for saving data in the browser (the "Reset demo data" link in the footer clears it)

## Demo walk-through
1. Module 01: log a batch (for example Shahi Paneer, 6 boxes). Switch 14°C / 24°C / 36°C and watch the countdown change.
   To see the safety lock, log Veg Pulao "ready 1 h 30 min ago" and pick 36°C.
2. Module 02: pick a route A to D, claim a box. The pass shows a unique 4-digit Gate OTP and a QR code.
3. Module 03: type the OTP. The delivery turns Verified, the meal counts update, and the certificate unlocks.
4. Enter the host and wedding names, open the certificate, and use Print / Save as PDF (A4 landscape).

## Standout features
- **Smart route match**: tap where the guest is headed. Leftover Express suggests the corridor that is on their way, needs meals most, and has the shortest estimated detour.
- **Tonight's meal requests**: each collection point sets how many meals it can use. Route cards and the board show what is still needed.
- **Declared contents**: dairy, nuts, wheat, no onion/garlic tags travel with every box to the pass and the shelter list.
- **Hindi / English guest pass** and a **Speak OTP** voice readout (browser speech, no API).
- **Live Rescue Board** (Module 04): a big-screen view for the venue gate with live countdowns, route needs and the latest activity. Has a Fullscreen button.
- **Chain of custody**: a timestamped log of every batch, pass, diversion and verified handover, with Download CSV and Copy CSV.

## Home, assistant and language
- **Home** opens with an illustration, "How it works", live totals and a **Functions panel** of tiles for every tool.
- **Ask assistant** (green button, bottom right): a built-in, offline, rule-based helper. No AI service or API key.
  It understands English and Hindi commands and actually performs them. Demo lines:
  `add 5 boxes of paneer` · `set summer` · `is the food safe` · `Vijay Nagar needs 20` · `which route for Garha` ·
  `claim a box for Ravi` · `verify 1234` · `how many meals` · `open board` · `Hindi`
  Hindi: `मदद` · `5 डिब्बे पनीर जोड़ो` · `कितने भोजन` · `गढ़ा के लिए रूट` · `English`
- **EN / हिं switch** in the header changes the whole app (and the guest pass) between English and Hindi.
  Place names and the formal certificate stay in English.

## Honest labelling
Handling-time windows (for example Shahi Paneer 4.5 h / 3 h / 2 h at 14 / 24 / 36°C) are prototype demonstration values,
not FSSAI limits and not proof that food is safe. Map coordinates are approximate, and travel times, distances and detours
are prototype estimates, not live navigation.
