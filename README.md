# DAY TO DAY – QR Laundry Price List

A Vite + React + TypeScript app for the DAY TO DAY laundry business. Customer data is shared through a Vercel serverless API that publishes catalogue changes to the GitHub repository.

## Features

- Customer-facing, mobile-responsive price list.
- Customer URL suitable for a visiting-card QR code: `https://YOUR-DOMAIN/#/prices`
- Admin URL: `https://YOUR-DOMAIN/#/admin`
- Default admin login: `admin` / `D2D`
- Add, edit and delete services.
- Add, edit and delete items.
- Add, edit and delete item prices.
- Local draft persistence using browser `localStorage`.
- Automatic cross-browser catalogue sync through the Vercel API and GitHub.
- Export/import catalogue JSON.
- QR code generation in the admin dashboard.
- No database; a Vercel serverless function uses GitHub as the shared catalogue store.

## Enable shared catalogue sync on Vercel

The admin keeps a local draft and automatically syncs edits to `public/catalog.json` in GitHub after a short pause. Other customer pages read the shared catalogue and refresh every 20 seconds. The GitHub commit also triggers the normal Vercel deployment when the project is connected to this repository.

To enable shared sync, configure these environment variables in the Vercel project and redeploy:

- `GITHUB_TOKEN`: a fine-grained GitHub token scoped to this repository with **Contents: Read and write** permission. Keep it only in Vercel server-side environment settings; never add it to a `VITE_` variable.
- `GITHUB_REPOSITORY`: optional; defaults to `surya3665/D2D`.
- `GITHUB_BRANCH`: optional; defaults to `main`.
- `ADMIN_PASSWORD`: optional; defaults to `D2D` and must match the current admin password.

Without `GITHUB_TOKEN`, the site continues to show the bundled catalogue and the admin sync status explains that shared sync is not configured. The QR URL stays unchanged.

Export/import remains available for backups or manual recovery.

## Local setup

Requirements: Node.js 20.19+ or 22.12+ recommended.

```bash
npm install
npm run dev
```

Open the local Vite URL shown in the terminal.

## Production build

```bash
npm run build
npm run preview
```

The production files are created in `dist/`.

## Vercel deployment

1. Import the GitHub repository into Vercel.
2. Build command: `npm run build`; output directory: `dist`.
3. Add the environment variables above and redeploy.
4. Open `https://YOUR-SITE.vercel.app/#/admin` and log in.
5. Generate the customer QR code from Admin Overview. Use `https://YOUR-SITE.vercel.app/#/prices` as the QR destination.

## Security warning

The requested default username/password are hard-coded in the frontend. Anyone who inspects the downloaded JavaScript can discover them. This is only a convenience gate to keep casual visitors out of the admin screen; it is **not secure authentication**. The GitHub token remains server-side in Vercel, but protect the admin password and do not use this setup for sensitive information.

## Source price data

The initial catalogue was transcribed from the uploaded workbook:
- Clothing Price List: 15 items, with Wash, D.C. / Dry Cleaning, Starch and Wash & Starch columns.
- Household Price List: 7 items with amount/rate.
- Prices and item names are initialized as supplied in that workbook.
