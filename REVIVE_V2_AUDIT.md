# REVIVE NETWORK V2 — TECHNICAL AUDIT & ARCHITECTURAL INVENTORY

**Date:** November 2026  
**Auditor:** Principal Software Architect & AI Systems Engineer  
**Codebase:** Revive Network (Full-Stack React + Node/Express + Firebase Firestore + Google GenAI)  
**Applet ID:** `e35fe7ed-a49d-413f-a3b3-f9f1360fc362`  
**Database:** `ai-studio-revivenetworkele-e35fe7ed-a49d-413f-a3b3-f9f1360fc362`

---

## 1. Existing Architecture Overview

Revive Network is an Urban Company-inspired, mobile-first community electrical repair triage, spare-parts exchange, and digital service passport ecosystem.

- **Frontend Runtime:** React 19 + TypeScript on Vite 8, styled with Tailwind CSS v4.
- **Backend Runtime:** Node.js with Express 4 (`server.ts`), integrating `@google/genai` (Gemini 3.8 Flash model) for structured AI diagnostic triage.
- **Database & Identity:** Firebase Firestore (`service cloud.firestore`) and Firebase Authentication with role-based profiles (`customer`, `volunteer`, `admin`).
- **State Management:** Reactive store (`src/utils/store.ts`) coupling local state with real-time Firestore listeners (`onSnapshot`) for repair requests, spare parts, and technician profiles.
- **Packaging & Delivery:** PWA support (`PWAInstallBanner.tsx`), full responsive breakpoints (mobile bottom nav, desktop sticky header), and unified modal triage wizard.

---

## 2. Source File Inventory

| Path | Purpose / Description | Lines | Status |
|---|---|---|---|
| `/server.ts` | Express server, Vite middleware, Gemini 3.8 Flash diagnosis API (`/api/gemini/diagnose`), production static file serving | 217 | Critical Defect (Node ESM `__dirname` crash in prod) |
| `/package.json` | Dependency definitions, scripts (`dev`, `build`, `start`, `lint`) | 39 | High Defect (`start` points to raw `node server.ts`) |
| `/firestore.rules` | Security rules for Firestore collections (`users`, `repairRequests`, `spareParts`, etc.) | 124 | Requires Hardening |
| `/src/App.tsx` | Main application shell, view routing, modal coordinator, navigation state | 323 | Active & Valid |
| `/src/types/index.ts` | Data models (Appliances, Symptoms, Technicians, Spare Parts, Tickets, Guides) | 138 | Needs State Machine Expansion |
| `/src/utils/store.ts` | React hook `useAppStore` wrapping Firestore listeners & local seeds | 209 | Needs Transaction Support |
| `/src/utils/repairDatabase.ts` | Curated empirical repair database across 4 service silos | 290 | Solid Baseline |
| `/src/utils/repairLogic.ts` | Pure functions for cost-benefit, safety gating, matchmaking, and parts search | 136 | Needs Weighting & Emissions Math |
| `/src/utils/repairLogic.test.ts` | Node.js native test runner suite (5 tests passing) | 88 | Passing, needs expansion |
| `/src/firebase/config.ts` | Firebase App, Auth, and Firestore initialization with error handling | 74 | Valid |
| `/src/firebase/authContext.tsx` | Auth state provider, Google Sign-In, demo persona switcher | 195 | Security Gap (Client-side role switching) |
| `/src/firebase/firestoreService.ts` | Firestore CRUD, subscriptions, seed data | 312 | Needs Atomic Transactions & Privacy Masking |
| `/src/components/Navbar.tsx` | Urban Company top bar, auth trigger, responsive navigation | 386 | Valid |
| `/src/components/HeroSection.tsx` | Landing page hero, search triage, high-level impact metrics | 148 | Valid |
| `/src/components/ServiceSilosGrid.tsx` | 4-category electrical appliance triage grid | 133 | Valid |
| `/src/components/DiagnosticWizard.tsx` | 5-step triage wizard, cost-benefit calculator, Gemini AI trigger | 832 | Needs Gating Hardening |
| `/src/components/RepairabilityHub.tsx` | Database explorer for appliances and symptoms | 237 | Valid |
| `/src/components/DIYLibrary.tsx` | Step-by-step guides with safety badges | 240 | Valid |
| `/src/components/LocalFixerMap.tsx` | Map interface with technician markers & tier filters | 215 | Valid |
| `/src/components/ConsumerLogbook.tsx` | Digital service history, QR passport modal, impact metrics | 383 | High Defect (Static 5.2kg calculation) |
| `/src/components/FixerPortal.tsx` | Fixer Radar, Kanban workbench, spare-parts inventory | 600 | Privacy Gap (Exposes phone/address pre-assignment) |
| `/src/components/SparePartsExchange.tsx` | 2km salvaged parts catalog, reservation modal | 305 | Needs Reservation Integrity |
| `/src/components/AdminConsole.tsx` | Technician verification, ticket monitoring, moderation | 235 | Valid, needs audit logs & metrics |
| `/src/components/PWAInstallBanner.tsx` | Install prompt for mobile & desktop | 70 | Valid |

---

## 3. Existing Functionality Verification

- **Pure Logic Unit Tests:** Verified passing 5/5 subtests (`npx tsx --test src/utils/repairLogic.test.ts`).
- **Frontend Vite Build:** Verified passing cleanly with `npm run build` (`dist/` created in 1.06s).
- **Triage & Cost-Benefit:** Functional across all 4 categories.
- **Safety Gating:** Lethal hazard appliances (Microwaves, Geysers) correctly flag `isHighHazard: true` and lock DIY mode.
- **AI Diagnostics:** Integration with `@google/genai` on `/api/gemini/diagnose` with timeout guard (3500ms) and empirical fallback.

---

## 4. Comprehensive Audit Findings

### Finding 1: Cloud Run Container Rollout Crash (CRITICAL)
- **Code Evidence:** `package.json` line 8: `"start": "node server.ts"`; `server.ts` line 205: `path.resolve(__dirname, 'dist')`.
- **Impact:** Node.js native execution fails in ES module mode (`"type": "module"`) because `__dirname` is not defined, causing `ReferenceError: __dirname is not defined` on boot in production (`NODE_ENV=production`), immediately failing Cloud Run deployment health checks.
- **Recommended Correction:** Replace `__dirname` with `fileURLToPath(import.meta.url)`. Add an `esbuild` server bundle step in `npm run build` (`esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server.js`) and configure `"start": "node dist/server.js"`.
- **Files Affected:** `/server.ts`, `/package.json`.
- **Regression Tests:** Container startup test in production mode (`NODE_ENV=production`).

### Finding 2: Client-Controlled Role Switching & Privilege Escalation (CRITICAL)
- **Code Evidence:** `src/firebase/authContext.tsx` lines 118-177 (`signInWithDemoUser` and `updateRole`).
- **Impact:** Any user can simulate the `'admin'` or `'volunteer'` persona in React state or update the Firestore user document without backend privilege verification.
- **Recommended Correction:** Restrict demo persona switching to development mode with explicit simulation badges. Enforce server-side role verification in Firestore security rules (`isAdmin()` checked against designated admin email `mnnavneeth@gmail.com` or server-controlled admin collection). Block client-side `role` mutations in `firestore.rules`.
- **Files Affected:** `/src/firebase/authContext.tsx`, `/firestore.rules`.
- **Regression Tests:** Security rule tests for role tampering.

### Finding 3: Fixer Radar Exposes Private Customer PII Pre-Assignment (HIGH)
- **Code Evidence:** `src/components/FixerPortal.tsx` and `src/firebase/firestoreService.ts` lines 117-118 (`consumerPhone`, `consumerAddress`).
- **Impact:** Unassigned open triage tickets on Fixer Radar broadcast complete residential street addresses and phone numbers to all users before any technician is assigned.
- **Recommended Correction:** Mask customer PII on unassigned tickets (showing only neighborhood/locality, e.g., "Indiranagar, Bengaluru" and masked phone "+91 98XXX X0214"). Only reveal full address and contact details to the specifically assigned fixer after atomic job acceptance.
- **Files Affected:** `/src/components/FixerPortal.tsx`, `/src/firebase/firestoreService.ts`, `/src/types/index.ts`.
- **Regression Tests:** PII masking unit tests and UI privacy verification.

### Finding 4: Race Conditions in Fixer Task Acceptance (HIGH)
- **Code Evidence:** `src/firebase/firestoreService.ts` lines 187-205 (`updateFirestoreRepairStatus`).
- **Impact:** Direct `updateDoc` without transaction locking allows two fixers to accept the same ticket concurrently, resulting in conflicting assignments.
- **Recommended Correction:** Implement atomic Firestore `runTransaction` to verify ticket availability (`status === 'triage' || status === 'awaiting_volunteer'`), assign the technician, and append an assignment audit record.
- **Files Affected:** `/src/firebase/firestoreService.ts`, `/src/utils/store.ts`.
- **Regression Tests:** Concurrent acceptance simulation unit tests.

### Finding 5: Incomplete Repair Lifecycle State Machine (HIGH)
- **Code Evidence:** `src/types/index.ts` line 108 defines only `'triage' | 'assigned' | 'in_repair' | 'repaired' | 'closed'`, while `firestoreService.ts` introduces `'awaiting_volunteer'` and `'completed'`.
- **Impact:** Irregular state transitions (e.g. directly jumping from triage to repaired) without verification or completion notes.
- **Recommended Correction:** Formalize full state machine:
  `submitted` → `awaiting_volunteer` → `assigned` → `in_repair` → `awaiting_parts` → `repaired` → `customer_confirmed` / `closed` / `cancelled`. Enforce valid transitions through transition guard functions.
- **Files Affected:** `/src/types/index.ts`, `/src/utils/repairLogic.ts`, `/src/firebase/firestoreService.ts`.
- **Regression Tests:** State machine transition validation tests.

### Finding 6: Spare-Parts Reservation Destructive Stock Decrement (HIGH)
- **Code Evidence:** `src/firebase/firestoreService.ts` lines 300-310 (`reserveFirestoreSparePart` hardcodes `inStockCount: 0`).
- **Impact:** Hardcoding `inStockCount: 0` wipes out multi-quantity inventory. There is no reservation ID, expiration timer, or reservation cancellation release.
- **Recommended Correction:** Introduce structured inventory reservation with `availableQuantity`, `reservedQuantity`, `reservationId`, `expiresAt`, `repairRequestId`. Decrement stock atomically via Firestore transaction and provide auto-expiration/release logic.
- **Files Affected:** `/src/types/index.ts`, `/src/firebase/firestoreService.ts`, `/src/components/SparePartsExchange.tsx`.
- **Regression Tests:** Inventory reservation and expiration tests.

### Finding 7: Dual-Layer Safety Gating for AI Diagnostics (HIGH)
- **Code Evidence:** `src/components/DiagnosticWizard.tsx` lines 90-112 renders AI output directly; `server.ts` fallback checks only basic string contains.
- **Impact:** If an AI model hallucinates DIY instructions for a microwave magnetron or high-voltage capacitor, users could be exposed to lethal shocks.
- **Recommended Correction:** Deterministic safety gating engine executing both pre-prompt and post-response on backend and frontend. High-hazard appliances (Microwave, Water Geyser) strictly strip DIY instructions, force professional escalation badges, and display lethal voltage advisories.
- **Files Affected:** `/server.ts`, `/src/utils/repairLogic.ts`, `/src/components/DiagnosticWizard.tsx`.
- **Regression Tests:** Diagnostic evaluation test suite for high-risk appliances.

### Finding 8: Digital Service Passport Lacks Cryptographic Tamper-Evidence (HIGH)
- **Code Evidence:** `src/components/ConsumerLogbook.tsx` lines 270-320 displays an ad-hoc certificate code without canonical payload serialization, hash chaining, or server-side signature verification.
- **Impact:** Anyone could fabricate a certificate code without proof of authenticity.
- **Recommended Correction:** Implement canonical record serialization, SHA-256 fingerprinting with previous-record linking, HMAC integrity digest, and a dedicated public QR verification route/modal that checks cryptographic validity without leaking customer PII.
- **Files Affected:** `/src/utils/repairLogic.ts`, `/src/components/ConsumerLogbook.tsx`, `/server.ts`.
- **Regression Tests:** Passport hash and tamper-detection unit tests.

### Finding 9: Fixed Multiplier for Environmental Impact Calculations (MEDIUM)
- **Code Evidence:** `src/components/ConsumerLogbook.tsx` lines 35-36 (`tickets.length * 5.2` kg e-waste and `tickets.length * 18.4` kg CO2e).
- **Impact:** A broken phone charger (0.1 kg) is counted as saving 5.2 kg of e-waste and 18.4 kg CO2e, undermining the academic and environmental credibility of the platform.
- **Recommended Correction:** Category and appliance-specific reference weights (e.g. Fan 3.8 kg, Mixer Grinder 3.2 kg, Washing Machine 65 kg, Charger 0.15 kg) and peer-reviewed lifecycle carbon factors. Separate *Estimated Potential* from *Verified Confirmed* impact.
- **Files Affected:** `/src/utils/repairDatabase.ts`, `/src/utils/repairLogic.ts`, `/src/components/ConsumerLogbook.tsx`, `/src/components/HeroSection.tsx`.
- **Regression Tests:** Environmental impact calculation unit tests.

### Finding 10: Provider Matchmaking Lacks Multi-Criteria Weighting (MEDIUM)
- **Code Evidence:** `src/utils/repairLogic.ts` lines 78-107 sorts exclusively by raw distance.
- **Impact:** Nearest unverified volunteer is ranked above a highly rated, certified specialist for complex faults.
- **Recommended Correction:** Configurable multi-criteria matching algorithm: Skill compatibility (30%), Fault match (25%), Specialization (15%), Availability (15%), Verification (10%), Distance (5%).
- **Files Affected:** `/src/utils/repairLogic.ts`, `/src/components/DiagnosticWizard.tsx`, `/src/components/LocalFixerMap.tsx`.
- **Regression Tests:** Matchmaking ranking unit tests.

---

## 5. Prioritized Roadmap Summary

- **Phase 1: Deployment & Startup Fix (P0 - Immediate)**: Fix `server.ts` ESM `__dirname`, configure `esbuild` server bundle, fix `package.json` `start` script, verify Cloud Run container boot.
- **Phase 2: Security & Identity Hardening (P0)**: Protect customer PII on Fixer Radar, enforce server-side admin validation, restrict demo personas.
- **Phase 3: Repair Lifecycle & Transaction Integrity (P0)**: Implement atomic assignment transaction, formal state machine, and completion verification.
- **Phase 4: Independent Safety Engine & AI Diagnostic Evaluation (P1)**: Deterministic safety policies, curated evaluation test suite, hardened Gemini Flash prompts.
- **Phase 5: Intelligent Spare-Parts Engine (P1)**: Multi-attribute compatibility matching, atomic stock reservation with expiration/release.
- **Phase 6: Digital Repair Passport 2.0 (P1)**: Canonical serialization, SHA-256 fingerprint linking, public QR verification without PII leakage.
- **Phase 7: Factual Environmental Impact Engine (P1)**: Category-specific weight dataset, lifecycle carbon factors, separate potential vs verified metrics.
- **Phase 8: Admin Console 2.0 & Testing (P2)**: Operational KPI dashboard, automated unit & integration test suite expansion, build compilation.
