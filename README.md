# Revive Network — Electronics Repair & Triage

A mobile-first right-to-repair and digital triage platform connecting broken household electronics with vetted local technicians, community repair cafes, salvaged spare parts, and safety-gated DIY manuals to intercept e-waste before it reaches landfills.

---

## Key Features

- **Smart Repair Diagnostic & Cost-Benefit Triage (`/` & `DiagnosticWizard`)**
  - Evaluates appliance symptoms, calculates repair-vs-replacement cost ratios (`Repair` / `Consider` / `Replace`), and estimates e-waste and embodied CO2e savings.
  - Supports multimodal AI fault triage via server-side Gemini integration (`/api/triage/ai`).
- **Deterministic High-Voltage Safety Gating**
  - Hard-locks lethal-hazard appliances (`microwave`, `geyser`) away from DIY teardowns and volunteer repairers, routing them strictly to verified `independent_pro` technicians with electrical qualification.
  - Enforces a **Mandatory Unplug-First Safety Check** (`Unplugged & Verified 0V`) before revealing DIY instructions, and blocks high-voltage components (microwave capacitors, transformers, magnetrons) from spare-parts listings.
- **OpenStreetMap Local Fixer Map (`/map`, `/fixers`)**
  - Interactive Leaflet + OpenStreetMap directory with server-proxied Nominatim geocoding (`GET /api/geo/search`, 1 req/sec throttle, 24-hour cache, `APP_URL`-derived `User-Agent`), radius filtering (`5 km`, `10 km`, `25 km`), tier filters, and coordinates rounded to 2 decimal places (~1 km) until booking acceptance.
- **DIY Knowledge Base & iFixit API 2.0 Integration (`/diy`)**
  - Curated step-by-step guides with safety advisories alongside live **iFixit API 2.0** repair manual search (`/api/ifixit/guides/search`, `/api/ifixit/guides/:id`), tool/part lookups, and Google Search Grounding for part specs and safety bulletins.
- **Spare Parts Exchange & iFixit Shopping Catalog (`/parts`)**
  - **Community Salvaged Exchange:** 5-step atomic part reservation lifecycle (`available` -> `reserved` -> `approved` -> dual donor/collector confirmation -> `collected` or `released`) backed by Firestore and Express APIs.
  - **iFixit Shopping Parts Catalog:** Real-time lookup (`/api/ifixit/parts/search`, `/api/ifixit/parts/details`) surfacing MPN/SKUs, USD pricing, stock status, ratings, compatible devices, and direct iFixit Store links.
- **Role-Based Dashboards, Cryptographic Passports & Impact LCA (`/dashboard`, `/logbook`, `/impact`, `/admin`)**
  - Supports `customer`, `volunteer`, `independent_pro`, `organisation`, and `admin` roles via Firebase Authentication (plus quick sandbox test personas).
  - Generates SHA-256 tamper-evident Digital Repair Passports and computes empirical Life Cycle Assessment (LCA) e-waste and CO2e metrics.
- **PWA Offline Support**
  - Installable Progressive Web App (`manifest.webmanifest`, `sw.js`, `offline.html`, icons) with cache-first static assets/public DIY guides and network-first API handling.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Motion, Leaflet (OpenStreetMap)
- **Backend:** Express (`server.ts`) with rate limiting, deterministic safety policies, SSRF-safe API proxies, and Vite middleware in development
- **Database & Auth:** Firebase Authentication & Cloud Firestore (`firebase-blueprint.json`, `firestore.rules`)
- **External APIs:** iFixit API 2.0, Google Gemini API (`@google/genai`), OpenStreetMap / Nominatim

---

## Project Structure

```text
├── server.ts                  # Express server, API routes, safety gates, iFixit & Gemini proxies
├── index.html                 # App entry point & Neo-Brutalist fonts
├── firebase-blueprint.json    # Firestore data model specification
├── firestore.rules            # Firestore security rules
├── metadata.json              # Applet capabilities & metadata
├── .env.example               # Environment variable template
├── public/                    # Static assets & PWA manifest/service worker
└── src/
    ├── App.tsx                # Client router, layout & route guards
    ├── index.css              # Tailwind CSS v4 & Neo-Brutalist design tokens
    ├── firebase/              # Firebase initialization, Auth context & Firestore sync
    ├── types/                 # Shared TypeScript interfaces (tickets, parts, providers, roles)
    ├── utils/
    │   ├── repairLogic.ts     # Pure triage, safety policy, geohash, SHA-256 & iFixit normalizers
    │   ├── repairLogic.test.ts# Node test suite covering core business & safety logic
    │   ├── repairDatabase.ts  # Appliance catalog, LCA emissions & seed datasets
    │   ├── store.ts           # State synchronization & persistence helpers
    │   └── router.ts          # History-based navigation helpers
    └── components/            # Modular UI views (Hero, DiagnosticWizard, DIYLibrary,
                               # LocalFixerMap, SparePartsExchange, VolunteerNetwork,
                               # ConsumerLogbook, FixerPortal, AdminConsole, ImpactPage, etc.)
```

---

## Environment Variables

Configure secrets via AI Studio **Settings -> Secrets** (or a local `.env` ignored by Git; never commit real keys). See `.env.example` for the full list:

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (AI features) | Server-side Gemini diagnostics & DIY search grounding |
| `IFIXIT_API_KEY` | Recommended | Authenticated `Authorization: Bearer` requests to iFixit API 2.0 |
| `APP_URL` | Runtime-injected | Base application URL for Nominatim `User-Agent` & server links |
| `VITE_ENABLE_SANDBOX` | Optional (`false`) | Set to `true` to enable Quick Test Personas in production builds |
| `VITE_FIREBASE_*` | Optional | Client-safe Firebase web configuration keys |

---

## Getting Started & Scripts

```bash
# Install dependencies
npm install

# Start development server (Express + Vite on port 3000)
npm run dev

# Run TypeScript type checking
npm run lint

# Run unit tests (node:test via tsx)
npm test

# Production build (client bundle + server bundle)
npm run build

# Run built production server
npm start
```

---

## Additional Documentation

- `DATA_INTEGRITY_SPEC.md` — Data validation, privacy redaction, and passport integrity guarantees
- `AI_DIAGNOSTIC_EVALUATION.md` — AI triage evaluation notes
- `REVIVE_V2_AUDIT.md` & `REVIVE_V2_ROADMAP.md` — Architecture audit and roadmap
- `SECURITY_TEST_REPORT.md` & `V2_TEST_REPORT.md` — Security and verification reports
