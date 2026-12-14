# Pelagic Grove Farm Logbook

Offline-first, mobile-friendly multi-farm crop tracking, harvest/sales/capital analytics, buyer receivables (*Buku Piutang*), QR plot labels, and real-time SQLite + WebSocket sync.

## Install on Your Phone (PWA)

Open the live HTTPS web app on your phone:

- **Live Web App**: https://ladju.github.io/farm-logbook/
- **Android (Chrome / Edge)**: Tap the **"Pasang Aplikasi / Install App"** banner (or open **Settings ⚙️ → Pasang Aplikasi di HP**, or Chrome menu `⋮` → **Install app**).
- **iPhone / iPad (Safari)**: Tap **Share** (`⎋`) → **Add to Home Screen** → **Add**.

Once installed, Pelagic Grove opens full-screen from your home screen and stores all farm records offline in IndexedDB.

## Key Features

- **Dual Field Tracking**: Interactive Plot Grid Map, Crop Batch Lifecycle Kanban, and Today Action Queue (*Hari Ini*) with rain-aware spray/feed advisory.
- **Enter-Once Field Operations**: Bulk multi-plot fertilization with automatic stock warehouse deduction and cost logging, field harvest units (kg / peti / karung / ikat), duplicate-harvest guard, and voice notes.
- **Financial & Profit Analytics**: Harvest/Sales/Capital recovery simulator (excluding `stock`/`loss` from realized revenue), ranked batch profitability & actual HPP/kg leaderboard, date-range & search filters, WhatsApp daily recap, CSV export, and expense receipt photo previews.
- **Buyer Receivables (*Buku Piutang*)**: Track credit sales, due dates, overdue alerts, partial payments, and 1-tap settlement (`✓ Lunas`).
- **Role Safety & Localization**: Full Bahasa Indonesia & English UI with locale-aware dates, IDR/USD currency switching, Field Worker vs. Owner modes, and 4-digit Owner PIN lock.
- **Farm, Batch & Preset Management**: Create/edit/delete farm sectors, edit crop batches with crop-rotation history advisories, and customize local crop presets (*Cabai Rawit*, *Bawang Merah*, *Kangkung Darat*, *Melon Golden*, etc.).
- **Printable QR Plot Labels & Fast Scanner**: Deep-linked QR labels for field beds and quick plot code lookup.
- **Offline-First PWA & Real-Time Sync**: IndexedDB mutation outbox with per-item sync status badges, WebSocket multi-device sync, transactional row-level SQLite persistence (`node:sqlite`), disk photo storage (`data/uploads/`), and build-time PWA precache manifest.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, `React.lazy` code splitting, Phosphor Icons, IndexedDB, Service Worker PWA
- **Backend**: Node.js 22+ (`node:sqlite` + `ws`), shared HTTP/WS runtime (`server/apiHandler.ts`), standalone production server (`server/prodServer.ts`)

## Getting Started

Requires **Node.js 22+** (uses native `node:sqlite` and TypeScript stripping).

```bash
npm install
```

### Development

Starts Vite with the integrated SQLite + WebSocket middleware:

```bash
npm run dev
```

### Production Build & Standalone Server

Build the client bundle (including `dist/precache-manifest.json`) and launch the standalone Node server:

```bash
npm run build
npm start
```

Optional environment variables for `npm start`:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4173` | HTTP/WebSocket listen port |
| `HOST` | `0.0.0.0` | Bind address |
| `PELAGIC_API_TOKEN` | _(unset)_ | Optional bearer/query token required for `/api/*` and `/ws-sync` |

### Lint & Typecheck

```bash
npm run lint
npm run build
```
