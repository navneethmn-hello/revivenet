# REVIVE NETWORK V2 — IMPLEMENTATION ROADMAP & ARCHITECTURAL PLAN

**Status:** APPROVED FOR EXECUTION  
**Phases:** 8 Phased Milestones  
**Target Platform:** React 19 + Node.js/Express + Firebase Firestore + Gemini 3.8 Flash  

---

## Phase 1: Production Deployment & Startup Reliability (P0)
- **Goal:** Resolve Cloud Run startup crash during deployment rollout.
- **Tasks:**
  1. Fix `__dirname` in `server.ts` using `fileURLToPath(import.meta.url)`.
  2. Bundle `server.ts` into `dist/server.js` using `esbuild` during `npm run build`.
  3. Update `package.json`:
     - `"start": "node dist/server.js"`
     - `"build": "vite build && esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server.js"`
     - Move `tsx` to `dependencies` as runtime safety measure.
  4. Test production container startup locally (`NODE_ENV=production node dist/server.js`) on dynamic port.

## Phase 2: Security & Identity Hardening (P0)
- **Goal:** Prevent unauthorized role escalation and eliminate customer PII leaks.
- **Tasks:**
  1. In `src/firebase/authContext.tsx`, sandbox demo persona switcher to explicit simulation mode with clear UI visual markers and prevent client-side privilege escalation in Firestore.
  2. In `src/components/FixerPortal.tsx` and `src/firebase/firestoreService.ts`, introduce PII masking:
     - Open triage tickets display only sanitized locality (e.g. "Indiranagar, Bengaluru") and masked phone ("+91 98XXX X0214").
     - Full street address and contact phone are unlocked ONLY for the assigned fixer after authorized assignment.
  3. Update `firestore.rules` to enforce strict ownership checks and admin email verification (`mnnavneeth@gmail.com`).

## Phase 3: Repair Lifecycle State Machine & Assignment Integrity (P0)
- **Goal:** Eliminate race conditions and duplicate task acceptance.
- **Tasks:**
  1. Expand `RepairTicket` status union in `src/types/index.ts`:
     `'submitted' | 'awaiting_volunteer' | 'assigned' | 'in_repair' | 'awaiting_parts' | 'repaired' | 'customer_confirmed' | 'cancelled' | 'disputed'`.
  2. Implement `acceptRepairRequestAtomic` using Firestore `runTransaction` to guarantee single-winner atomic assignment.
  3. Implement formal transition validator `isValidStateTransition(from, to)`.
  4. Implement structured repair completion workflow requiring work summary, parts replaced, actual cost, and customer confirmation.

## Phase 4: Independent Safety Engine & AI Diagnostic Evaluation (P1)
- **Goal:** Guarantee safety gating regardless of AI model response.
- **Tasks:**
  1. Implement deterministic `evaluateSafetyPolicy(applianceId, symptoms)` that strictly blocks DIY for lethal appliances (microwaves, geysers, open high-voltage switchgear).
  2. Harden `/api/gemini/diagnose` route with strict system instructions, timeout guard, and post-AI safety sanitization.
  3. Create `AI_DIAGNOSTIC_EVALUATION.md` containing curated benchmark cases with forbidden recommendations and expected routing.

## Phase 5: Intelligent Spare-Parts Engine & Inventory Reservations (P1)
- **Goal:** Prevent inventory corruptions and improve compatibility matching.
- **Tasks:**
  1. Expand `SparePart` model with multi-quantity tracking: `availableQuantity`, `reservedQuantity`, `specs`, `electricalRatings`.
  2. Implement atomic reservation via `reserveSparePartAtomic` with `reservationId` and `expiresAt` (e.g. 48-hour hold).
  3. Implement reservation release workflow (`releaseSparePartReservation`).
  4. Multi-attribute compatibility matching (category, form factor, voltage/current ratings).

## Phase 6: Digital Repair Passport 2.0 & Cryptographic Integrity (P1)
- **Goal:** Credible, tamper-evident digital service history.
- **Tasks:**
  1. Canonical JSON serialization of repair service certificates.
  2. SHA-256 fingerprint generation with previous-record linking (`previousHash`).
  3. Dedicated public QR verification modal & endpoint showing verification status, dates, and replaced parts without leaking private customer data.
  4. Create `DATA_INTEGRITY_SPEC.md`.

## Phase 7: Factual Environmental Impact Engine (P1)
- **Goal:** Replace static multipliers with category-specific empirical lifecycle data.
- **Tasks:**
  1. Create comprehensive reference weight dataset across all appliances (e.g. Ceiling Fan 3.8kg, Microwave 13.5kg, Washing Machine 65kg, Mixer 3.2kg).
  2. Implement lifecycle manufacturing emissions avoided factors (CO2e per kg) with transparent methodology.
  3. Separate *Potential Impact* from *Verified Completed Impact* in `ConsumerLogbook.tsx` and `HeroSection.tsx`.

## Phase 8: Admin Console 2.0, Testing & Verification (P2)
- **Goal:** Comprehensive operational dashboard and regression test suite.
- **Tasks:**
  1. Add operational analytics to `AdminConsole.tsx` (completion rate, safety blocks, parts utilization).
  2. Expand unit tests in `src/utils/repairLogic.test.ts` to cover all new pure logic (cost-benefit, safety gating, state transitions, parts reservations, passport hashes, environmental impact).
  3. Execute automated test suite and compile applet (`compile_applet`).
  4. Deliver `SECURITY_TEST_REPORT.md` and `V2_TEST_REPORT.md`.
