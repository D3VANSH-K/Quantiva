# Quantiva

Inventory, sales tracking, and demand forecasting for small shops — running entirely in the browser with zero server to maintain.

**Live site:** [quantiva-app.pages.dev](https://quantiva-app.pages.dev)

## Highlights

- **No server required:** Works offline-first using IndexedDB and optional Google Drive sync (`slips/` append-only log + `savepoints/` snapshots so multiple teammates can work without overwriting each other's changes).
- **Google Sign-In & instant demo:** Click **Try demo** to explore real retail sales immediately, or sign in with Google to create or join a shared shop folder.
- **Role-based team access:** Shop owners invite Managers or Staff by Google email directly inside **Settings → Team**, automatically sharing the Drive folder and generating an invite link.
- **Save Points:** Create named snapshots anytime (and automatically before imports) and restore any earlier state safely.
- **In-browser demand forecasting:** Forecast **whole-shop totals** (~87–89% accuracy on 7–30 day unseen hold-out weeks), **categories** (~81–84%), **customers**, or **individual products** (~49–58% with 80% range bands) across **units or revenue**, **7 / 14 / 30 days, 12 weeks, or 12 months**, viewed **by day, week, month, or year**. Stress-tested against 9 adversarial & impossible cases (`ml/stress_test.py`: dead zero products, <91-day cold start, freak 5,000× spikes, discontinued cliff drops, negative/NaN/Inf inputs, pure random noise, extreme anomalies, zero false positives on median orders, and strict zero future leakage — **9 / 9 passed**).
- **Built-in Assistant & optional Gemini:** Handles greetings, questions, reorder lists, forecasts, and SQL-style filtering with zero API key needed. Optionally connect your own Gemini key (stored only on your device) for smoother phrasing. Per-user chat history stays locally in the browser.
- **Calm, accessible UI:** Light and dark themes, SVG layer patterns so colour is never the only cue, keyboard shortcuts (`Ctrl+K` / `/`), phone bottom dock, and print-ready receipts & reports.

## Run locally

Requires Node.js 22+:

```bash
npm ci
npm run dev
```

Run checks:

```bash
npm test
npm run lint
npm run build
```

## Optional: Turn on Google Sign-In & Drive sync

Quantiva runs completely free on static hosting (Cloudflare Pages, Vercel, or GitHub Pages). To enable Google Sign-In and shared Drive shops:

1. Create a free OAuth 2.0 **Web application** Client ID in Google Cloud Console with the Google Drive API enabled.
2. Add your hosted URL (and `http://localhost:5173`) to **Authorized JavaScript origins**.
3. Set `VITE_GOOGLE_CLIENT_ID` in your hosting provider's build environment variables (or GitHub Actions Variables) and redeploy.

## Credits

Built by [Devansh Khare](https://github.com/D3VANSH-K) under the [MIT License](LICENSE).

Demo shop sales come from [Online Retail II](https://doi.org/10.24432/C5CG6D) (Chen, 2012, CC BY 4.0); stock counts and buying costs in the demo shop are estimated. Font: [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute.
