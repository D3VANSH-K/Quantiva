# Quantiva

Inventory, sales tracking, and demand forecasting for small shops — running entirely in the browser with zero server to maintain.

**Live site:** [quantiva-app.pages.dev](https://quantiva-app.pages.dev) · [Privacy Policy](https://quantiva-app.pages.dev/privacy) · [Terms of Service](https://quantiva-app.pages.dev/terms)

## Highlights

- **No server required:** Works offline-first using IndexedDB and optional Google Drive sync (`manifest.json` + append-only `slips/` log + `savepoints/` snapshots so multiple teammates can work without overwriting each other's changes).
- **Google Sign-In, onboarding & demo:** Click **Try demo** to explore real retail sales immediately, or sign in with Google to upload your own CSV, explore the sample shop, start an empty shop, or join a shared shop via invite link/code (also available anytime from the account menu and **Settings → Data**).
- **Role-based team access & preview:** Shop owners invite Managers or Staff by Google email directly inside **Settings → Team**, automatically sharing the Drive folder and generating an invite link. Demo mode includes an **Owner / Manager / Staff** role preview and calm, dismissible inline tips.
- **Flexible Overview timeline:** Switch between **By day**, **By week**, **By month**, and **By year** with a custom start/end date picker, month/year dropdown navigation, and granularity-aware range limits.
- **Safe editing, Undo & Save Points:** Edit your display name and optional phone in **Settings → General**, undo your own mistaken sales within 15 minutes (restoring stock automatically), copy a formatted reorder list in one click for WhatsApp/email, and create or restore named Save Points anytime (auto-created before imports).
- **In-browser demand forecasting:** Forecast **whole-shop totals** (~87–89% accuracy on 7–30 day unseen hold-out weeks in the demo dataset), **categories** (~81–84%), **customers**, or **individual products** (~49–58% with 80% range bands) across **units or revenue**, **7 / 14 / 30 days, 12 weeks, or 12 months**, viewed **by day, week, month, or year**. User-uploaded shops run live rolling backtests on their own sales history instead of borrowing demo accuracy, and dormant products (no sales in 6 weeks) are treated honestly as zero. Stress-tested against 9 adversarial & impossible cases (`ml/stress_test.py`: dead zero products, <91-day cold start, freak 5,000× spikes, discontinued cliff drops, negative/NaN/Inf inputs, pure random noise, extreme anomalies, zero false positives on median orders, and strict zero future leakage — **9 / 9 passed**).
- **Built-in Assistant & optional Gemini:** Handles greetings, questions, reorder lists, forecasts, and SQL-style filtering with zero API key needed. Optionally connect your own Gemini key (`gemini-2.0-flash`, stored only on your device) for smoother phrasing with strict number verification. Per-user chat history stays locally in the browser.
- **Calm, accessible UI:** Light and dark themes, SVG layer patterns so colour is never the only cue, keyboard shortcuts (`Ctrl+K` / `/`), phone bottom dock, and print-ready receipts & reports.

## Run locally

Requires Node.js 22+ (CI runs on Node 24):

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

> **Note on `ml/` scripts:** Pre-exported model parameters (`src/data/forecast-model.json`, matching `ml/quantiva_model.json`) and stress-test results (`ml/stress_test_results.json`) are already committed, so Python is not needed to run or deploy Quantiva. Re-running `ml/stress_test.py` requires `numpy`; the training/export scripts (`ml/experiment*.py`, `ml/export_models.py`, `ml/build_sample_json.py`) also expect `pandas`/`scikit-learn` and the local Online Retail II CSVs.

## Deployment & Google Sign-In

Quantiva is deployed on **Cloudflare Pages** at [quantiva-app.pages.dev](https://quantiva-app.pages.dev). GitHub Actions (`.github/workflows/deploy.yml`) runs `npm ci`, `npm test`, and `npm run build` on every push to `main` and pull request.

To deploy your own copy with Google Sign-In and shared Drive shops:

1. Create a free OAuth 2.0 **Web application** Client ID in Google Cloud Console with the Google Drive API enabled and the `drive.file` scope configured.
2. Add your hosted URL (and `http://localhost:5173`) to **Authorized JavaScript origins**, and point your OAuth consent screen at `/privacy` and `/terms` (served from `public/privacy.html` and `public/terms.html`).
3. Set `VITE_GOOGLE_CLIENT_ID` in your hosting provider's build environment variables (and GitHub Actions Variables) and redeploy.

## Credits

Built by [Devansh Khare](https://github.com/D3VANSH-K) under the [MIT License](LICENSE).

Demo shop sales come from [Online Retail II](https://doi.org/10.24432/C5CG6D) (Chen, 2012, CC BY 4.0); stock counts and buying costs in the demo shop are estimated. Font: [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute.
