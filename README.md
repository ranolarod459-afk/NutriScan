# NutriScan

NutriScan is a client-only nutrition label calculator. It supports camera/photo OCR with PaddleOCR.js, manual entry, selectable food-science calculations, and optional Open Food Facts comparisons.

## Run locally

```sh
npm install
npm run dev
```

For a production build and local preview:

```sh
npm run build
npm run preview
```

Camera access and PWA installation require HTTPS in production. `localhost` is treated as a secure context for development.

## Deploy to Vercel

Import `ranolarod459-afk/NutriScan` in Vercel and deploy with the included `vercel.json`. It configures `npm ci`, the production build, the `dist` output folder, SPA route fallback, immutable asset caching, and an update-friendly service worker cache policy. No server environment variables or API keys are required.

After deployment, use the browser's install prompt where supported. On iOS, open the site in Safari and choose **Share → Add to Home Screen**.

## Features

- PP-OCRv5 mobile detection and recognition run in the browser. Images are not uploaded. OCR suggestions always open in an editable review step.
- The service worker caches the application shell, built assets, and PaddleOCR model requests after first use. Calculations continue offline; Open Food Facts verification requires connectivity.
- Product mode searches Open Food Facts by product name or barcode. Results are a reference comparison, not a pass/fail assessment. Verification attempts are limited to 10 per rolling minute per browser profile and are shared across its tabs; separate devices sharing a public IP are not coordinated.
- The top menu contains About and Download pages. The download page uses the browser install prompt when available and provides device-specific manual install steps.
- Calculation scopes are independent functions in `src/lib/computations.ts`; each returns values and the steps used to derive them.
- The responsive UI follows the supplied NutriScan Stitch design tokens and screen references.

## Validation

```sh
npm test
npm run build
```
