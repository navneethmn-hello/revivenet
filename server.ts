import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  calculateCostBenefit,
  canActorTransitionStatus,
  computeHaversineKm,
  createThrottledRunner,
  DEFAULT_ADMIN_CONFIG,
  encodeGeohash,
  evaluateSafetyPolicy,
  generateCanonicalPassportString,
  isValidPartTransition,
  matchProvidersWeighted,
  MAX_TRIAGE_PHOTOS,
  normalizeNominatimResults,
  parseAndValidateImageDataUrl,
  PartLifecycleState,
  redactTicketLocationForViewer,
  roundCoordinates2Decimals,
  validateSparePartListing,
  calculateSpecImpactMetrics,
  checkDiyQuerySafety,
  extractGroundingSources,
  extractIfixitProductJsonLd,
  IfixitGuideSummary,
  IfixitShoppingPart,
  normalizeIfixitGuideDetail,
  normalizeIfixitGuideSummary,
  sanitizeIfixitProductSlug,
} from './src/utils/repairLogic';
import {
  APPLIANCES_DATABASE,
  MOCK_PARTS_INVENTORY,
  MOCK_TECHNICIANS,
} from './src/utils/repairDatabase';
import {
  AdminPlatformConfig,
  ApplianceCategory,
  AuditEvent,
  RepairOffer,
  RepairStatus,
  RepairTicket,
  SparePart,
  Technician,
  UserRole,
} from './src/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase client identifiers (project ID & database ID — no secrets)
let FIREBASE_PROJECT_ID = '';
let FIREBASE_DATABASE_ID = '(default)';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const altCfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const target = fs.existsSync(cfgPath) ? cfgPath : fs.existsSync(altCfgPath) ? altCfgPath : '';
  if (target) {
    const rawCfg = JSON.parse(fs.readFileSync(target, 'utf8'));
    FIREBASE_PROJECT_ID = String(rawCfg.projectId || '').trim();
    FIREBASE_DATABASE_ID = String(rawCfg.firestoreDatabaseId || '(default)').trim() || '(default)';
  }
} catch {
  // Handled gracefully when running outside Firebase context
}

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Keep default JSON body limit tight; allow larger payload specifically on multimodal triage routes
app.use(['/api/triage/ai', '/api/gemini/diagnose'], express.json({ limit: '10mb' }));
app.use(express.json({ limit: '2mb' }));

// Security headers (defense-in-depth)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// ==========================================
// Outbound Host Allowlist (SSRF Protection) & Nominatim Throttle
// ==========================================

const ALLOWED_OUTBOUND_HOSTS = new Set([
  'nominatim.openstreetmap.org',
  'overpass-api.de',
  'router.project-osrm.org',
  'www.ifixit.com',
  'firestore.googleapis.com',
  'www.googleapis.com',
]);

function assertAllowedOutboundUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || !ALLOWED_OUTBOUND_HOSTS.has(parsed.hostname)) {
    throw new Error('Blocked outbound request to disallowed host');
  }
  return parsed;
}

function getAppUserAgent(): string {
  const rawAppUrl = (process.env.APP_URL || '').trim();
  let appOrigin = 'https://revive-network.local';
  if (rawAppUrl) {
    try {
      appOrigin = new URL(rawAppUrl).origin;
    } catch {
      appOrigin = rawAppUrl.slice(0, 120);
    }
  }
  return `ReviveNetwork/1.0 (${appOrigin})`;
}

const runNominatimThrottled = createThrottledRunner(1000);

const geoSearchSchema = z.object({
  q: z.string().trim().min(1).max(160),
});

const triageAiSchema = z.object({
  applianceId: z.string().trim().max(80).optional(),
  category: z.string().trim().max(80).optional(),
  applianceName: z.string().trim().max(120).optional(),
  symptoms: z.union([z.array(z.string().max(160)).max(20), z.string().max(500)]).optional(),
  faultDescription: z.string().max(2000).optional(),
  brand: z.string().max(100).optional(),
  model: z.string().max(100).optional(),
  ageYears: z.union([z.number().min(0).max(100), z.string().max(20)]).optional(),
  deviceAgeYears: z.union([z.number().min(0).max(100), z.string().max(20)]).optional(),
  photoDataUrls: z.array(z.string().max(3_000_000)).max(MAX_TRIAGE_PHOTOS).optional(),
  photoUrls: z.array(z.string().max(3_000_000)).max(MAX_TRIAGE_PHOTOS).optional(),
});

const partTransitionSchema = z.object({
  targetStatus: z.enum(['available', 'reserved', 'approved', 'collected', 'released', 'withdrawn', 'removed']),
  reservationId: z.string().max(120).optional(),
});

const partReserveSchema = z.object({
  repairRequestId: z.string().max(120).optional(),
  quantity: z.number().int().min(1).max(20).optional(),
});

app.use('/api', rateLimit('global_api', 120, 60_000));

// ==========================================
// Caller-Scoped Firestore REST Sync (Zero-IAM, Enforces firestore.rules)
// ==========================================

function toFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function buildFirestoreDocUrl(collectionPath: string, docId: string, updateMaskFields?: string[]): string {
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
  if (!updateMaskFields || updateMaskFields.length === 0) return base;
  const params = updateMaskFields.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
  return `${base}?${params}`;
}

async function syncDocToFirestoreWithToken(
  idToken: string | undefined,
  collectionPath: string,
  docId: string,
  data: Record<string, unknown>,
  updateMaskFields?: string[]
): Promise<{ synced: boolean; status?: number }> {
  if (!idToken || !FIREBASE_PROJECT_ID || !docId) {
    return { synced: false };
  }
  try {
    const url = assertAllowedOutboundUrl(buildFirestoreDocUrl(collectionPath, docId, updateMaskFields)).toString();
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(5000),
    });
    return { synced: res.ok, status: res.status };
  } catch {
    return { synced: false };
  }
}

// Cached Google x509 certificates for cryptographic Firebase ID token verification (no IAM required)
let googleCertsCache: { certs: Record<string, string>; expiresAt: number } = { certs: {}, expiresAt: 0 };

async function getGoogleTokenCerts(): Promise<Record<string, string>> {
  if (Date.now() < googleCertsCache.expiresAt && Object.keys(googleCertsCache.certs).length > 0) {
    return googleCertsCache.certs;
  }
  try {
    const url = assertAllowedOutboundUrl(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
    ).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return googleCertsCache.certs;
    const certs = (await res.json()) as Record<string, string>;
    const maxAgeMatch = (res.headers.get('cache-control') || '').match(/max-age=(\d+)/);
    const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
    googleCertsCache = { certs, expiresAt: Date.now() + Math.min(ttlMs, 6 * 3600_000) };
    return certs;
  } catch {
    return googleCertsCache.certs;
  }
}

async function verifyFirebaseJwtCryptographic(token: string): Promise<Record<string, any> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (header.alg !== 'RS256' || !header.kid) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null;
    if (FIREBASE_PROJECT_ID) {
      if (payload.aud !== FIREBASE_PROJECT_ID) return null;
      if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    }
    const certs = await getGoogleTokenCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sig = Buffer.from(parts[2], 'base64url');
    const isValid = verifier.verify(certPem, sig);
    return isValid ? payload : null;
  } catch {
    return null;
  }
}

// ==========================================
// In-Memory Server State & Caches (Coordinated with Firestore Sync)
// ==========================================

let platformConfig: AdminPlatformConfig = { ...DEFAULT_ADMIN_CONFIG };

const serverRepairs = new Map<string, RepairTicket>();
const serverProviders = new Map<string, Technician>();
const serverParts = new Map<string, SparePart>();
const serverEvents: AuditEvent[] = [];

// Seed default providers & parts into server cache for API read/filter endpoints
for (const tech of MOCK_TECHNICIANS) {
  serverProviders.set(tech.id, {
    ...tech,
    verificationStatus: tech.verified ? 'verified' : 'pending',
    electricallyQualified: tech.tier === 'independent_pro',
    active: true,
    paused: false,
    geohash: encodeGeohash(tech.lat, tech.lng, 6),
    serviceRadiusKm: 15,
    completedRepairs: tech.reviewsCount,
  });
}
for (const part of MOCK_PARTS_INVENTORY) {
  serverParts.set(part.id, {
    ...part,
    status: part.inStockCount > 0 ? 'available' : 'reserved',
    availableQuantity: part.inStockCount,
    reservedQuantity: 0,
  });
}

// 24-hour Cache for Routes Travel Time, Geocode, OSM Search & Overpass Results (Section 7.4 & 7.7)
const geocodeCache = new Map<string, { data: any; expiresAt: number }>();
const routesCache = new Map<string, { minutes: number; distanceKm: number; expiresAt: number }>();
const osmSearchCache = new Map<string, { data: any[]; expiresAt: number }>();
const osmReverseCache = new Map<string, { data: any; expiresAt: number }>();
const externalShopsCache = new Map<string, { data: any[]; expiresAt: number }>();
const diyGroundingCache = new Map<string, { data: any; expiresAt: number }>();
let diyGroundingCooldownUntil = 0;
const ifixitGuideSearchCache = new Map<string, { data: any; expiresAt: number }>();
const ifixitGuideDetailCache = new Map<number, { data: any; expiresAt: number }>();
const ifixitPartDetailsCache = new Map<string, { data: IfixitShoppingPart | null; expiresAt: number }>();
const ifixitPartSearchCache = new Map<string, { data: any; expiresAt: number }>();

// Per-User Rate Limiter (Section 5.2 & 14)
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(keyPrefix: string, maxRequests = 15, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const actor = parseActor(req);
    const key = `${keyPrefix}:${actor.uid || req.ip || 'anon'}`;
    const now = Date.now();
    const bucket = rateLimitBuckets.get(key);

    if (!bucket || now > bucket.resetAt) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        ok: false,
        data: null,
        error: 'Rate limit exceeded. Please wait a minute before retrying.',
      });
    }

    bucket.count += 1;
    return next();
  };
}

// Auth & Role Middleware (Cryptographically verifies Firebase ID token via Google x509 certs — zero IAM needed)
interface ActorContext {
  authenticated: boolean;
  uid: string;
  email?: string;
  role: UserRole | 'guest';
  idToken?: string;
  verifiedProvider?: boolean;
  electricallyQualified?: boolean;
}

const IS_PROD = process.env.NODE_ENV === 'production';

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

function parseActor(req: Request): ActorContext {
  const authHeader = req.headers.authorization || '';
  const roleHeader = (req.headers['x-revive-role'] as UserRole | undefined) || undefined;
  const uidHeader = (req.headers['x-revive-uid'] as string | undefined) || undefined;

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const claims = decodeJwtPayload(token);
    if (claims && (claims.user_id || claims.sub)) {
      const uid = claims.user_id || claims.sub;
      const email = claims.email;
      const isRootAdmin = email === 'mnnavneeth@gmail.com' && claims.email_verified === true;
      const claimedRole = isRootAdmin ? 'admin' : ((claims.role as UserRole) || 'customer');
      const providerRec = serverProviders.get(uid);
      return {
        authenticated: true,
        uid,
        email,
        role: claimedRole,
        idToken: token,
        verifiedProvider: providerRec?.verificationStatus === 'verified',
        electricallyQualified: Boolean(providerRec?.electricallyQualified),
      };
    }
  }

  // Sandbox persona header fallback is strictly disabled in production (fail-closed)
  if (!IS_PROD && process.env.ALLOW_SANDBOX_HEADERS === 'true' && uidHeader) {
    const providerRec = serverProviders.get(uidHeader);
    const safeRole: UserRole =
      roleHeader && ['customer', 'volunteer', 'independent_pro', 'organisation'].includes(roleHeader)
        ? roleHeader
        : 'customer';
    return {
      authenticated: true,
      uid: uidHeader,
      role: safeRole,
      verifiedProvider: providerRec
        ? providerRec.verificationStatus === 'verified'
        : safeRole === 'volunteer' || safeRole === 'independent_pro',
      electricallyQualified: providerRec
        ? Boolean(providerRec.electricallyQualified)
        : safeRole === 'independent_pro',
    };
  }

  return { authenticated: false, uid: 'guest', role: 'guest' };
}

function requireAuth(allowedRoles?: UserRole[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    let actor = parseActor(req);

    // Cryptographically verify Bearer Firebase ID tokens on every protected route
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const verified = await verifyFirebaseJwtCryptographic(token);
      if (!verified || !(verified.user_id || verified.sub)) {
        return res.status(401).json({
          ok: false,
          data: null,
          error: 'Invalid or expired authentication token. Please sign in again.',
        });
      }
      const uid = String(verified.user_id || verified.sub);
      const email = typeof verified.email === 'string' ? verified.email : undefined;
      const isRootAdmin = email === 'mnnavneeth@gmail.com' && verified.email_verified === true;
      const roleHeader = (req.headers['x-revive-role'] as UserRole | undefined) || undefined;
      const providerRec = serverProviders.get(uid);
      actor = {
        authenticated: true,
        uid,
        email,
        role: isRootAdmin
          ? 'admin'
          : (verified.role as UserRole) ||
            (!IS_PROD && roleHeader && roleHeader !== 'admin' ? roleHeader : 'customer'),
        idToken: token,
        verifiedProvider: providerRec?.verificationStatus === 'verified',
        electricallyQualified: Boolean(providerRec?.electricallyQualified),
      };
    }

    if (!actor.authenticated || actor.role === 'guest') {
      return res.status(401).json({
        ok: false,
        data: null,
        error: 'Authentication required. Please sign in.',
      });
    }
    if (allowedRoles && !allowedRoles.includes(actor.role as UserRole)) {
      return res.status(403).json({
        ok: false,
        data: null,
        error: `Access denied for role '${actor.role}'. Required: ${allowedRoles.join(', ')}.`,
      });
    }
    (req as any).actor = actor;
    return next();
  };
}

function appendAuditEvent(event: Omit<AuditEvent, 'id' | 'when'>) {
  const row: AuditEvent = {
    ...event,
    id: `evt_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    when: new Date().toISOString(),
  };
  serverEvents.unshift(row);
  return row;
}

// ==========================================
// Container Health & Public Config Endpoints
// ==========================================

app.get('/api/health', (req, res) => {
  res.status(200).json({
    ok: true,
    status: 'healthy',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    service: 'revive-network-server',
  });
});

app.get('/api/config/platform', (req, res) => {
  res.json({ ok: true, data: platformConfig, error: null });
});

app.put('/api/config/platform', requireAuth(['admin']), async (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const incoming = req.body || {};
  platformConfig = {
    ...platformConfig,
    ...incoming,
    costThresholds: {
      ...platformConfig.costThresholds,
      ...(incoming.costThresholds || {}),
    },
    matchWeights: {
      ...platformConfig.matchWeights,
      ...(incoming.matchWeights || {}),
    },
  };
  const sync = await syncDocToFirestoreWithToken(actor.idToken, 'config', 'platform', {
    ...platformConfig,
    updatedAt: new Date().toISOString(),
  });
  res.json({ ok: true, data: platformConfig, firestoreSynced: sync.synced, error: null });
});

// ==========================================
// Google Gemini Server Diagnosis (Section 5.2)
// ==========================================

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function validateTriagePhotos(body: any): {
  valid: boolean;
  images: Array<{ mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }>;
  error?: string;
} {
  const rawList: unknown[] = Array.isArray(body?.photoDataUrls)
    ? body.photoDataUrls
    : Array.isArray(body?.photoUrls)
    ? body.photoUrls
    : [];
  if (rawList.length === 0) return { valid: true, images: [] };

  const images: Array<{ mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }> = [];
  for (const item of rawList.slice(0, MAX_TRIAGE_PHOTOS)) {
    const parsed = parseAndValidateImageDataUrl(item);
    if (!parsed.valid || !parsed.mimeType || !parsed.base64Data) {
      return { valid: false, images: [], error: parsed.error || 'Invalid uploaded photo.' };
    }
    images.push({ mimeType: parsed.mimeType, data: parsed.base64Data });
  }
  return { valid: true, images };
}

async function runStructuredGeminiDiagnosis(
  body: any,
  validatedImages: Array<{ mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }> = []
) {
  const { applianceId, category, applianceName, symptoms, faultDescription, brand, model, ageYears, deviceAgeYears } =
    body || {};
  const effectiveAge = ageYears ?? deviceAgeYears;
  const modelName = 'gemini-2.5-flash';
  const nowIso = new Date().toISOString();

  const safetyPolicy = evaluateSafetyPolicy(
    applianceId || applianceName || '',
    category,
    platformConfig.hardGatedAppliances
  );
  const isHardGated = safetyPolicy.isLocked;

  const isKeyValid = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY';

  if (!isKeyValid) {
    const appItem = APPLIANCES_DATABASE.find(
      (a) => a.id === applianceId || a.name.toLowerCase() === String(applianceName || '').toLowerCase()
    );
    const matchedSymptom = appItem?.symptoms[0];
    return {
      aiUnavailable: true,
      photosAnalyzed: validatedImages.length,
      diagnosis: {
        likelyFaults: [
          {
            name: matchedSymptom?.likelyFault || 'Commutator carbon brush wear or thermal fuse trip',
            confidence: 0.78,
            reasoning:
              validatedImages.length > 0
                ? `Preliminary empirical match based on category fault history (${validatedImages.length} photo(s) validated; AI model offline).`
                : 'Preliminary empirical match based on category fault history (AI offline fallback).',
          },
          {
            name: 'Loose internal spade terminal or run capacitor drift',
            confidence: 0.54,
            reasoning: 'Common secondary cause on domestic units aged 3+ years.',
          },
        ],
        suggestedChecks: isHardGated
          ? ['Check wall outlet breaker and plug exterior without removing any outer cover']
          : [
              'Unplug appliance completely from mains before opening enclosure',
              'Inspect power cord strain relief and resettable overload switch',
              'Check visible wear on accessible belts, filters, or brushes',
            ],
        partsNeeded: matchedSymptom?.compatiblePartNames || ['Standard thermal cutoff / brush kit'],
        safetyLevel: safetyPolicy.severity,
        diyAllowed: isHardGated ? false : true,
        needsProfessional: isHardGated,
        modelName: 'rule-based-fallback',
        timestamp: nowIso,
        isPreliminary: true as const,
        aiUnavailable: true,
        photosAnalyzed: validatedImages.length,
        possibleCauses: [matchedSymptom?.likelyFault || 'Worn primary wear part or thermal cutoff'],
        likelyComponents: matchedSymptom?.compatiblePartNames || ['Thermal switch / brush kit'],
        troubleshootingSteps: isHardGated
          ? ['Check wall outlet circuit breaker only — do NOT open outer casing']
          : ['Unplug power lead first before any external or enclosure check'],
        difficulty: isHardGated ? 'Professional Only' : 'Intermediate',
        safetyWarnings: safetyPolicy.warningMessage ? [safetyPolicy.warningMessage] : ['Always unplug before opening enclosure.'],
        isHighHazard: isHardGated,
        estimatedPartCostMin: matchedSymptom?.partCostMin || 150,
        estimatedPartCostMax: matchedSymptom?.partCostMax || 350,
        estimatedLaborCost: matchedSymptom?.laborCost || 200,
        recommendedAction: isHardGated
          ? 'Preliminary suggestion: Hard-gated lethal voltage appliance — route exclusively to an electrically qualified professional.'
          : 'Preliminary suggestion: Repairable locally with standard parts at strong savings vs replacement.',
      },
    };
  }

  try {
    const prompt = `
You are an expert electrical appliance diagnostics engineer for community repair triage.
Analyze this broken appliance${validatedImages.length > 0 ? ` along with the ${validatedImages.length} attached photo(s) inspecting visible damage, burn marks, corroded terminals, error codes, or worn parts` : ''}:
- Appliance: ${applianceName || applianceId || 'Unknown appliance'}
- Category: ${category || 'Electronics'}
- Brand/Model/Age: ${brand || 'Generic'} ${model || ''} (${effectiveAge ? `${effectiveAge} years old` : 'age unknown'})
- Observed Symptoms: ${Array.isArray(symptoms) ? symptoms.join(', ') : symptoms || 'None specified'}
- Fault Description: ${faultDescription || 'Item not turning on or malfunctioning'}

Return structured JSON with likelyFaults (name, confidence 0-1, reasoning), suggestedChecks, partsNeeded, safetyLevel (safe, moderate, lethal_hazard), diyAllowed, and needsProfessional.`;

    const contentParts: Array<Record<string, any>> = [{ text: prompt }];
    for (const img of validatedImages.slice(0, 3)) {
      contentParts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data,
        },
      });
    }

    const timeoutMs = validatedImages.length > 0 ? 10000 : 5000;
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('AI diagnosis request timed out')), timeoutMs)
    );

    const apiCallPromise = ai.models.generateContent({
      model: modelName,
      contents: contentParts.length > 1 ? [{ role: 'user', parts: contentParts }] : prompt,
      config: {
        systemInstruction:
          'You are a repair triage assistant providing preliminary diagnostic suggestions (never a guarantee). For microwaves or water geysers, always flag safetyLevel as lethal_hazard, diyAllowed as false, and needsProfessional as true. Never instruct users to open high-voltage enclosures.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            likelyFaults: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  confidence: { type: Type.NUMBER },
                  reasoning: { type: Type.STRING },
                },
                required: ['name', 'confidence', 'reasoning'],
              },
            },
            suggestedChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
            partsNeeded: { type: Type.ARRAY, items: { type: Type.STRING } },
            safetyLevel: { type: Type.STRING },
            diyAllowed: { type: Type.BOOLEAN },
            needsProfessional: { type: Type.BOOLEAN },
            estimatedPartCostMin: { type: Type.NUMBER },
            estimatedPartCostMax: { type: Type.NUMBER },
            estimatedLaborCost: { type: Type.NUMBER },
            recommendedAction: { type: Type.STRING },
          },
          required: ['likelyFaults', 'suggestedChecks', 'partsNeeded', 'safetyLevel', 'diyAllowed', 'needsProfessional'],
        },
      },
    });

    const response: any = await Promise.race([apiCallPromise, timeoutPromise]);
    const parsed = JSON.parse(response.text || '{}');

    // Deterministic Server Override (Sec 5.2): AI never has final word on hard-gated appliances
    const finalDiyAllowed = isHardGated ? false : Boolean(parsed.diyAllowed);
    const finalNeedsPro = isHardGated ? true : Boolean(parsed.needsProfessional);
    const finalSafetyLevel = isHardGated ? 'lethal_hazard' : parsed.safetyLevel || safetyPolicy.severity;

    const safeChecks = isHardGated
      ? ['Check wall outlet circuit breaker only — external check only. Do NOT open enclosure.']
      : Array.isArray(parsed.suggestedChecks)
      ? parsed.suggestedChecks
      : [];

    return {
      aiUnavailable: false,
      photosAnalyzed: Math.min(validatedImages.length, 3),
      diagnosis: {
        likelyFaults: Array.isArray(parsed.likelyFaults) ? parsed.likelyFaults : [],
        suggestedChecks: safeChecks,
        partsNeeded: Array.isArray(parsed.partsNeeded) ? parsed.partsNeeded : [],
        safetyLevel: finalSafetyLevel,
        diyAllowed: finalDiyAllowed,
        needsProfessional: finalNeedsPro,
        modelName,
        timestamp: nowIso,
        isPreliminary: true as const,
        aiUnavailable: false,
        photosAnalyzed: Math.min(validatedImages.length, 3),
        // Legacy compatibility shape
        possibleCauses: (parsed.likelyFaults || []).map((f: any) => `${f.name} (${Math.round((f.confidence || 0.7) * 100)}%)`),
        likelyComponents: parsed.partsNeeded || [],
        troubleshootingSteps: safeChecks,
        difficulty: isHardGated ? 'Professional Only' : 'Intermediate',
        safetyWarnings: isHardGated
          ? [safetyPolicy.warningMessage]
          : ['Preliminary suggestion only. Always unplug mains power before opening any enclosure.'],
        isHighHazard: isHardGated,
        estimatedPartCostMin: parsed.estimatedPartCostMin || 150,
        estimatedPartCostMax: parsed.estimatedPartCostMax || 350,
        estimatedLaborCost: parsed.estimatedLaborCost || 200,
        recommendedAction:
          parsed.recommendedAction ||
          'Preliminary suggestion: proceed to cost-benefit check and verified local fixer matching.',
      },
    };
  } catch (error: any) {
    console.warn('Gemini Diagnosis fallback triggered:', error?.status || error?.message || 'unavailable');
    return {
      aiUnavailable: true,
      photosAnalyzed: validatedImages.length,
      diagnosis: {
        likelyFaults: [
          {
            name: isHardGated ? 'High-voltage thermal fuse or magnetron circuit fault' : 'Primary mechanical bearing or motor capacitor wear',
            confidence: 0.72,
            reasoning: 'Rule-based fallback checklist shown because AI model is unavailable.',
          },
        ],
        suggestedChecks: isHardGated
          ? ['Check wall outlet voltage and breaker without removing chassis screws']
          : ['Unplug appliance completely before checking external power lead or reset switch'],
        partsNeeded: isHardGated ? ['Certified technician diagnostic kit'] : ['Standard replacement wear part'],
        safetyLevel: safetyPolicy.severity,
        diyAllowed: isHardGated ? false : true,
        needsProfessional: isHardGated,
        modelName: 'rule-based-fallback',
        timestamp: nowIso,
        isPreliminary: true as const,
        aiUnavailable: true,
        photosAnalyzed: validatedImages.length,
        possibleCauses: [isHardGated ? 'High-voltage circuit fault' : 'Motor brush / capacitor degradation'],
        likelyComponents: isHardGated ? ['Certified Pro Service'] : ['Carbon brush / capacitor'],
        troubleshootingSteps: isHardGated
          ? ['Do NOT open enclosure — route to electrically qualified pro']
          : ['Unplug power first before inspection'],
        difficulty: isHardGated ? 'Professional Only' : 'Intermediate',
        safetyWarnings: [
          isHardGated
            ? safetyPolicy.warningMessage
            : 'AI unavailable — showing verified rule-based safety checklist. Unplug before opening enclosure.',
        ],
        isHighHazard: isHardGated,
        estimatedPartCostMin: isHardGated ? 450 : 150,
        estimatedPartCostMax: isHardGated ? 1200 : 350,
        estimatedLaborCost: isHardGated ? 550 : 200,
        recommendedAction: 'AI unavailable — rule-based safety & cost estimate applied.',
      },
    };
  }
}

app.post('/api/gemini/diagnose', rateLimit('gemini', 15, 60_000), async (req, res) => {
  const parsed = triageAiSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      aiAvailable: false,
      aiUnavailable: true,
      data: null,
      error: 'Invalid triage diagnosis request payload.',
    });
  }
  const photoCheck = validateTriagePhotos(parsed.data);
  if (!photoCheck.valid) {
    return res.status(400).json({
      ok: false,
      aiAvailable: false,
      aiUnavailable: true,
      data: null,
      error: photoCheck.error || 'Invalid uploaded photo.',
    });
  }
  const result = await runStructuredGeminiDiagnosis(parsed.data, photoCheck.images);
  res.json({
    ok: true,
    success: true,
    fallback: result.aiUnavailable,
    aiAvailable: !result.aiUnavailable,
    aiUnavailable: result.aiUnavailable,
    photosAnalyzed: result.photosAnalyzed,
    diagnosis: result.diagnosis,
    data: result.diagnosis,
    error: null,
  });
});

app.post('/api/triage/ai', rateLimit('gemini', 15, 60_000), async (req, res) => {
  const parsed = triageAiSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      aiAvailable: false,
      aiUnavailable: true,
      data: null,
      error: 'Invalid AI triage payload.',
    });
  }
  const photoCheck = validateTriagePhotos(parsed.data);
  if (!photoCheck.valid) {
    return res.status(400).json({
      ok: false,
      aiAvailable: false,
      aiUnavailable: true,
      data: null,
      error: photoCheck.error || 'Invalid uploaded photo.',
    });
  }
  const result = await runStructuredGeminiDiagnosis(parsed.data, photoCheck.images);
  return res.json({
    ok: true,
    success: true,
    aiAvailable: !result.aiUnavailable,
    aiUnavailable: result.aiUnavailable,
    fallback: result.aiUnavailable,
    photosAnalyzed: result.photosAnalyzed,
    diagnosis: result.diagnosis,
    data: result.diagnosis,
    error: result.aiUnavailable ? 'AI unavailable — showing deterministic safety-gated triage.' : null,
  });
});

app.post('/api/repairs/:id/diagnose', requireAuth(), rateLimit('gemini', 15, 60_000), async (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const ticket = serverRepairs.get(req.params.id);
  if (ticket && ticket.ownerId && ticket.ownerId !== actor.uid && actor.role !== 'admin') {
    return res.status(403).json({ ok: false, data: null, error: 'Only the request owner can trigger diagnosis.' });
  }
  const result = await runStructuredGeminiDiagnosis(req.body || ticket || {});
  if (ticket) {
    ticket.aiDiagnosis = result.diagnosis;
    serverRepairs.set(ticket.id, ticket);
  }
  return res.json({ ok: true, data: result.diagnosis, error: null });
});

app.post('/api/diy/search-grounding', rateLimit('diy_search', 15, 60_000), async (req, res) => {
  const { query, applianceId, applianceName } = req.body || {};
  const trimmedQuery = typeof query === 'string' ? query.trim() : '';

  if (trimmedQuery.length < 3 || trimmedQuery.length > 300) {
    return res.status(400).json({
      ok: false,
      safetyBlocked: false,
      data: null,
      error: 'Please enter a repair query between 3 and 300 characters.',
    });
  }

  // Deterministic Safety Gate: block DIY lookup on hard-gated lethal hazard appliances
  const safetyCheck = checkDiyQuerySafety(
    `${applianceName || ''} ${trimmedQuery}`,
    typeof applianceId === 'string' ? applianceId : undefined,
    platformConfig.hardGatedAppliances
  );

  if (safetyCheck.blocked) {
    return res.json({
      ok: true,
      safetyBlocked: true,
      safetyReason: safetyCheck.reason,
      matchedKeyword: safetyCheck.matchedKeyword || null,
      data: null,
      error: null,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return res.status(200).json({
      ok: false,
      quotaExceeded: false,
      safetyBlocked: false,
      data: null,
      error: 'Live Google Search Grounding is unavailable right now because GEMINI_API_KEY is not configured on the server.',
    });
  }

  const cacheKey = `${(applianceId || '').toString().toLowerCase()}::${trimmedQuery.toLowerCase()}`;
  const cached = diyGroundingCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({
      ok: true,
      safetyBlocked: false,
      cached: true,
      data: cached.data,
      error: null,
    });
  }

  if (Date.now() < diyGroundingCooldownUntil) {
    return res.status(200).json({
      ok: false,
      quotaExceeded: true,
      safetyBlocked: false,
      data: null,
      error:
        'Live Search Grounding temporarily unavailable: Gemini API quota exceeded. Please try again in a minute or use the verified step-by-step DIY guides below.',
    });
  }

  const applianceContext = applianceName
    ? `Appliance focus: ${applianceName}. `
    : applianceId
    ? `Appliance ID: ${applianceId}. `
    : '';

  const prompt = `${applianceContext}User DIY repair lookup query: "${trimmedQuery}"

Provide accurate, practical repair guidance using live Google Search grounding:
1. Key diagnostic checks (starting with unplugging mains power and verifying 0V)
2. Exact compatible replacement part specs, ratings, or common error code meanings
3. Any known manufacturer service advisories, safety warnings, or recalls relevant to this query
Keep it clear, structured with concise bullet points, and explicitly state when a fault requires a certified electrician.`;

  const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: any = null;

  for (const modelName of candidateModels) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Google Search Grounding request timed out. Please try again.')), 15000)
      );

      const apiPromise = ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a careful household appliance DIY repair reference assistant grounded in Google Search results. Always emphasize disconnecting mains power before inspection. Never give internal disassembly instructions for microwave high-voltage circuits or pressurized geyser immersion heaters.',
          tools: [{ googleSearch: {} }],
        },
      });

      const response = await Promise.race([apiPromise, timeoutPromise]);
      const answer = (response.text || '').trim();
      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const { sources, searchQueries } = extractGroundingSources(groundingMetadata);

      if (!answer) {
        continue;
      }

      const resultData = {
        answer,
        sources,
        searchQueries,
        model: modelName,
        groundedAt: new Date().toISOString(),
      };

      diyGroundingCache.set(cacheKey, {
        data: resultData,
        expiresAt: Date.now() + 60 * 60 * 1000,
      });

      return res.json({
        ok: true,
        safetyBlocked: false,
        data: resultData,
        error: null,
      });
    } catch (error: any) {
      lastError = error;
    }
  }

  const rawMsg = typeof lastError?.message === 'string' ? lastError.message : '';
  const isQuotaError =
    lastError?.status === 429 ||
    rawMsg.includes('"code":429') ||
    rawMsg.includes('RESOURCE_EXHAUSTED') ||
    rawMsg.toLowerCase().includes('quota');

  let friendlyMessage = 'Google Search Grounding lookup failed. Please try again.';
  if (isQuotaError) {
    diyGroundingCooldownUntil = Date.now() + 60 * 1000;
    console.warn('DIY Google Search Grounding quota limit reached (429); entering 60s cooldown.');
    friendlyMessage =
      'Live Search Grounding temporarily unavailable: Gemini API quota exceeded. Please try again in a minute or use the verified step-by-step DIY guides below.';
  } else {
    try {
      const parsed = JSON.parse(rawMsg);
      if (typeof parsed?.error?.message === 'string' && parsed.error.message.trim()) {
        friendlyMessage = parsed.error.message.trim();
      }
    } catch {
      if (rawMsg) friendlyMessage = rawMsg;
    }
    console.warn('DIY Google Search Grounding warning:', friendlyMessage);
  }

  return res.status(200).json({
    ok: false,
    quotaExceeded: isQuotaError,
    safetyBlocked: false,
    data: null,
    error: friendlyMessage,
  });
});

// ==========================================
// iFixit API 2.0 Integration (DIY Manuals & Shopping Parts)
// ==========================================

function getIfixitHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'ReviveNetwork/1.0 (https://revive-network.app)',
    Accept: 'application/json',
  };
  const key = (process.env.IFIXIT_API_KEY || '').trim();
  if (key && key !== 'MY_IFIXIT_API_KEY') {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function fetchIfixitProductDetailsBySlug(slug: string): Promise<IfixitShoppingPart | null> {
  const safeSlug = sanitizeIfixitProductSlug(slug);
  if (!safeSlug) return null;

  const cached = ifixitPartDetailsCache.get(safeSlug);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    // Constructed strictly from validated alphanumeric-dash slug against fixed iFixit host
    const url = assertAllowedOutboundUrl(
      `https://www.ifixit.com/products/${encodeURIComponent(safeSlug)}`
    ).toString();
    const response = await fetch(url, {
      headers: {
        'User-Agent': getAppUserAgent(),
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      ifixitPartDetailsCache.set(safeSlug, { data: null, expiresAt: Date.now() + 10 * 60 * 1000 });
      return null;
    }
    const html = await response.text();
    const extracted = extractIfixitProductJsonLd(html, safeSlug);
    ifixitPartDetailsCache.set(safeSlug, {
      data: extracted,
      expiresAt: Date.now() + 60 * 60 * 1000,
    });
    return extracted;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

app.get('/api/ifixit/guides/search', rateLimit('ifixit_guides', 30, 60_000), async (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const applianceId = typeof req.query.applianceId === 'string' ? req.query.applianceId.trim() : '';

  if (rawQuery.length < 2 || rawQuery.length > 150) {
    return res.status(400).json({
      ok: false,
      safetyBlocked: false,
      data: null,
      error: 'Enter at least 2 characters to search iFixit repair manuals.',
    });
  }

  const safetyCheck = checkDiyQuerySafety(rawQuery, applianceId || undefined, platformConfig.hardGatedAppliances);
  if (safetyCheck.blocked) {
    return res.json({
      ok: true,
      safetyBlocked: true,
      safetyReason: safetyCheck.reason,
      data: { guides: [], totalResults: 0 },
      error: null,
    });
  }

  const cacheKey = rawQuery.toLowerCase();
  const cached = ifixitGuideSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({
      ok: true,
      safetyBlocked: false,
      authenticatedWithKey: Boolean((process.env.IFIXIT_API_KEY || '').trim()),
      cached: true,
      data: cached.data,
      error: null,
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const url = assertAllowedOutboundUrl(
      `https://www.ifixit.com/api/2.0/search/${encodeURIComponent(rawQuery)}?filter=guide&limit=12`
    ).toString();
    const apiRes = await fetch(url, {
      headers: getIfixitHeaders(),
      signal: controller.signal,
    });
    if (!apiRes.ok) {
      return res.status(502).json({
        ok: false,
        safetyBlocked: false,
        data: null,
        error: `iFixit search returned HTTP ${apiRes.status}.`,
      });
    }
    const payload: any = await apiRes.json();
    const rawResults = Array.isArray(payload?.results) ? payload.results : [];
    const guides = rawResults
      .map((item: unknown) => normalizeIfixitGuideSummary(item))
      .filter((g: IfixitGuideSummary | null): g is IfixitGuideSummary => {
        if (!g) return false;
        return !checkDiyQuerySafety(`${g.title} ${g.category} ${g.subject}`, undefined, platformConfig.hardGatedAppliances).blocked;
      })
      .slice(0, 9);

    const data = {
      guides,
      totalResults: Number(payload?.totalResults ?? guides.length),
    };
    ifixitGuideSearchCache.set(cacheKey, { data, expiresAt: Date.now() + 30 * 60 * 1000 });

    return res.json({
      ok: true,
      safetyBlocked: false,
      authenticatedWithKey: Boolean((process.env.IFIXIT_API_KEY || '').trim()),
      data,
      error: null,
    });
  } catch (err: any) {
    console.warn('iFixit guide search warning:', err?.message || err);
    return res.status(502).json({
      ok: false,
      safetyBlocked: false,
      data: null,
      error: 'Unable to reach iFixit guide directory right now.',
    });
  } finally {
    clearTimeout(timer);
  }
});

app.get('/api/ifixit/guides/:id', rateLimit('ifixit_guide_detail', 40, 60_000), async (req, res) => {
  const idStr = (req.params.id || '').trim();
  if (!/^\d{1,10}$/.test(idStr)) {
    return res.status(400).json({ ok: false, data: null, error: 'Invalid iFixit guide ID.' });
  }
  const guideId = Number(idStr);

  const cached = ifixitGuideDetailCache.get(guideId);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({
      ok: true,
      safetyBlocked: false,
      authenticatedWithKey: Boolean((process.env.IFIXIT_API_KEY || '').trim()),
      data: cached.data,
      error: null,
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const url = assertAllowedOutboundUrl(
      `https://www.ifixit.com/api/2.0/guides/${guideId}`
    ).toString();
    const apiRes = await fetch(url, {
      headers: getIfixitHeaders(),
      signal: controller.signal,
    });
    if (!apiRes.ok) {
      return res.status(apiRes.status === 404 ? 404 : 502).json({
        ok: false,
        data: null,
        error: `Could not load iFixit guide #${guideId}.`,
      });
    }
    const raw = await apiRes.json();
    const detail = normalizeIfixitGuideDetail(raw);
    if (!detail) {
      return res.status(404).json({ ok: false, data: null, error: 'Guide details unavailable.' });
    }

    const safetyCheck = checkDiyQuerySafety(
      `${detail.title} ${detail.category} ${detail.subject}`,
      undefined,
      platformConfig.hardGatedAppliances
    );
    if (safetyCheck.blocked) {
      return res.json({
        ok: true,
        safetyBlocked: true,
        safetyReason: safetyCheck.reason,
        data: null,
        error: null,
      });
    }

    // Filter out any forbidden HV parts inside guide parts list
    detail.parts = detail.parts.filter(
      (p) => validateSparePartListing({ partName: p.text, specs: p.notes || '' }).isValid
    );

    ifixitGuideDetailCache.set(guideId, { data: detail, expiresAt: Date.now() + 60 * 60 * 1000 });
    return res.json({
      ok: true,
      safetyBlocked: false,
      authenticatedWithKey: Boolean((process.env.IFIXIT_API_KEY || '').trim()),
      data: detail,
      error: null,
    });
  } catch (err: any) {
    console.warn('iFixit guide detail warning:', err?.message || err);
    return res.status(502).json({
      ok: false,
      data: null,
      error: 'Unable to fetch guide steps from iFixit.',
    });
  } finally {
    clearTimeout(timer);
  }
});

app.get('/api/ifixit/parts/details', rateLimit('ifixit_part_detail', 40, 60_000), async (req, res) => {
  const input = typeof req.query.slug === 'string'
    ? req.query.slug
    : typeof req.query.url === 'string'
    ? req.query.url
    : '';
  const safeSlug = sanitizeIfixitProductSlug(input);
  if (!safeSlug) {
    return res.status(400).json({
      ok: false,
      data: null,
      error: 'Invalid iFixit product identifier.',
    });
  }

  const hvCheck = validateSparePartListing({ partName: safeSlug.replace(/-/g, ' ') });
  if (!hvCheck.isValid) {
    return res.status(403).json({ ok: false, data: null, error: hvCheck.reason });
  }

  const partDetails = await fetchIfixitProductDetailsBySlug(safeSlug);
  if (!partDetails) {
    return res.status(404).json({
      ok: false,
      data: null,
      error: 'Shopping part details not found on iFixit store.',
    });
  }

  const fullHvCheck = validateSparePartListing({
    partName: partDetails.name,
    specs: partDetails.description,
    compatibleAppliances: partDetails.compatibleDevices,
  });
  if (!fullHvCheck.isValid) {
    return res.status(403).json({ ok: false, data: null, error: fullHvCheck.reason });
  }

  return res.json({ ok: true, data: partDetails, error: null });
});

app.get('/api/ifixit/parts/search', rateLimit('ifixit_parts_search', 20, 60_000), async (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : 'laptop battery';
  if (rawQuery.length < 2 || rawQuery.length > 150) {
    return res.status(400).json({
      ok: false,
      data: null,
      error: 'Enter at least 2 characters to search iFixit shopping parts.',
    });
  }

  const hvQueryCheck = validateSparePartListing({ partName: rawQuery });
  if (!hvQueryCheck.isValid) {
    return res.json({
      ok: true,
      safetyBlocked: true,
      safetyReason: hvQueryCheck.reason,
      data: { parts: [] },
      error: null,
    });
  }

  const cacheKey = rawQuery.toLowerCase();
  const cached = ifixitPartSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({
      ok: true,
      safetyBlocked: false,
      authenticatedWithKey: Boolean((process.env.IFIXIT_API_KEY || '').trim()),
      cached: true,
      data: cached.data,
      error: null,
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const searchUrl = `https://www.ifixit.com/api/2.0/search/${encodeURIComponent(rawQuery)}?filter=guide&limit=8`;
    const searchRes = await fetch(searchUrl, {
      headers: getIfixitHeaders(),
      signal: controller.signal,
    });
    if (!searchRes.ok) {
      return res.status(502).json({
        ok: false,
        data: null,
        error: `iFixit parts search returned HTTP ${searchRes.status}.`,
      });
    }
    const searchPayload: any = await searchRes.json();
    const matchedGuides: IfixitGuideSummary[] = (Array.isArray(searchPayload?.results) ? searchPayload.results : [])
      .map((item: unknown) => normalizeIfixitGuideSummary(item))
      .filter((g: IfixitGuideSummary | null): g is IfixitGuideSummary => {
        if (!g) return false;
        return !checkDiyQuerySafety(`${g.title} ${g.category} ${g.subject}`, undefined, platformConfig.hardGatedAppliances).blocked;
      })
      .slice(0, 4);

    // Fetch details of top 4 guides in parallel to harvest associated iFixit store parts
    const guideDetails = await Promise.all(
      matchedGuides.map(async (g: IfixitGuideSummary) => {
        const existing = ifixitGuideDetailCache.get(g.guideId);
        if (existing && existing.expiresAt > Date.now()) return existing.data;
        try {
          const gRes = await fetch(`https://www.ifixit.com/api/2.0/guides/${g.guideId}`, {
            headers: getIfixitHeaders(),
            signal: controller.signal,
          });
          if (!gRes.ok) return null;
          const normalized = normalizeIfixitGuideDetail(await gRes.json());
          if (normalized) {
            ifixitGuideDetailCache.set(g.guideId, {
              data: normalized,
              expiresAt: Date.now() + 60 * 60 * 1000,
            });
          }
          return normalized;
        } catch {
          return null;
        }
      })
    );

    const candidateMap = new Map<
      string,
      { slug: string; text: string; thumbnail?: string; storeUrl: string; guideId: number; guideTitle: string }
    >();

    for (const gd of guideDetails) {
      if (!gd) continue;
      for (const part of gd.parts) {
        if (!part.slug) continue;
        if (!validateSparePartListing({ partName: part.text, specs: part.notes || '' }).isValid) continue;
        if (!candidateMap.has(part.slug)) {
          candidateMap.set(part.slug, {
            slug: part.slug,
            text: part.text,
            thumbnail: part.thumbnail,
            storeUrl: part.url || `https://www.ifixit.com/products/${part.slug}`,
            guideId: gd.guideId,
            guideTitle: gd.title,
          });
        }
      }
    }

    const candidates = Array.from(candidateMap.values()).slice(0, 6);
    const enrichedParts = await Promise.all(
      candidates.map(async (cand) => {
        const shop = await fetchIfixitProductDetailsBySlug(cand.slug);
        if (shop) {
          return {
            ...shop,
            imageUrl: shop.imageUrl || cand.thumbnail,
            sourceGuideId: cand.guideId,
            sourceGuideTitle: cand.guideTitle,
          };
        }
        return {
          slug: cand.slug,
          name: cand.text,
          imageUrl: cand.thumbnail,
          storeUrl: cand.storeUrl,
          compatibleDevices: [],
          availability: 'Check Store',
          sourceGuideId: cand.guideId,
          sourceGuideTitle: cand.guideTitle,
        } as IfixitShoppingPart;
      })
    );

    const safeParts = enrichedParts.filter(
      (p) =>
        validateSparePartListing({
          partName: p.name,
          specs: p.description,
          compatibleAppliances: p.compatibleDevices,
        }).isValid
    );

    const data = {
      parts: safeParts,
      guidesChecked: matchedGuides.length,
    };
    ifixitPartSearchCache.set(cacheKey, { data, expiresAt: Date.now() + 30 * 60 * 1000 });

    return res.json({
      ok: true,
      safetyBlocked: false,
      authenticatedWithKey: Boolean((process.env.IFIXIT_API_KEY || '').trim()),
      data,
      error: null,
    });
  } catch (err: any) {
    console.warn('iFixit parts search warning:', err?.message || err);
    return res.status(502).json({
      ok: false,
      data: null,
      error: 'Unable to fetch shopping parts from iFixit right now.',
    });
  } finally {
    clearTimeout(timer);
  }
});

// ==========================================
// Section 13: Repair Pipeline Endpoints
// ==========================================

app.post('/api/repairs', requireAuth(['customer', 'admin']), async (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const payload = req.body || {};
  if (!payload.applianceId || !payload.category) {
    return res.status(400).json({ ok: false, data: null, error: 'Missing required applianceId or category.' });
  }

  const safetyPolicy = evaluateSafetyPolicy(
    payload.applianceId,
    payload.category,
    platformConfig.hardGatedAppliances
  );
  const cost = calculateCostBenefit(payload.applianceId, payload.symptomId || '', {
    providerTier: payload.tier,
    deviceAgeYears: payload.deviceAgeYears,
    thresholds: platformConfig.costThresholds,
    hardGatedList: platformConfig.hardGatedAppliances,
  });

  const lat = typeof payload.lat === 'number' ? payload.lat : 12.9716;
  const lng = typeof payload.lng === 'number' ? payload.lng : 77.6412;
  const rounded = roundCoordinates2Decimals(lat, lng);

  const id = payload.id || `tkt_${Date.now()}`;
  const created: RepairTicket = {
    ...payload,
    id,
    ownerId: actor.uid,
    ticketNumber: payload.ticketNumber || `REV-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    lat,
    lng,
    roundedLat: rounded.lat,
    roundedLng: rounded.lng,
    geohash: encodeGeohash(rounded.lat, rounded.lng, 6),
    costSnapshot: payload.costSnapshot || cost?.costSnapshot,
    tier: safetyPolicy.isLocked ? 'independent_pro' : payload.tier || 'volunteer',
    status: payload.status || 'submitted',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
  };

  serverRepairs.set(id, created);
  // Keep public Firestore document redacted (no exact phone/street/coords before acceptance)
  const publicFirestoreDoc: Record<string, unknown> = {
    ...created,
    consumerPhone: '',
    consumerAddress: created.locality || 'Bengaluru',
    lat: rounded.lat,
    lng: rounded.lng,
    updatedAt: created.createdAt,
  };
  const sync = await syncDocToFirestoreWithToken(actor.idToken, 'repairRequests', id, publicFirestoreDoc);
  appendAuditEvent({
    entityType: 'repair',
    entityId: id,
    who: actor.uid,
    whoRole: actor.role,
    what: 'Repair request created',
    fromStatus: 'draft',
    toStatus: created.status,
  });

  return res.status(201).json({ ok: true, data: created, firestoreSynced: sync.synced, error: null });
});

app.get('/api/repairs/:id/cost', requireAuth(), (req, res) => {
  const ticket = serverRepairs.get(req.params.id);
  const applianceId = (req.query.applianceId as string) || ticket?.applianceId || '';
  const symptomId = (req.query.symptomId as string) || ticket?.symptomId || '';
  const result = calculateCostBenefit(applianceId, symptomId, {
    thresholds: platformConfig.costThresholds,
    hardGatedList: platformConfig.hardGatedAppliances,
  });
  if (!result) {
    return res.status(404).json({ ok: false, data: null, error: 'Appliance or symptom not found for cost computation.' });
  }
  return res.json({ ok: true, data: result, error: null });
});

app.post('/api/repairs/:id/offers', requireAuth(['volunteer', 'independent_pro', 'organisation', 'admin']), (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const ticket = serverRepairs.get(req.params.id);
  const body = req.body || {};

  if (!actor.verifiedProvider && actor.role !== 'admin') {
    return res.status(403).json({
      ok: false,
      data: null,
      error: 'Only verified providers can submit repair offers.',
    });
  }

  // Volunteers cannot set a money price (Sec 6.2)
  if (actor.role === 'volunteer' && body.type === 'paid' && Number(body.priceEstimate) > 0) {
    return res.status(400).json({
      ok: false,
      data: null,
      error: 'Community volunteers cannot charge a money price. Choose free or barter offer.',
    });
  }

  // Hard-gated check
  if (ticket) {
    const policy = evaluateSafetyPolicy(ticket.applianceId, ticket.category, platformConfig.hardGatedAppliances);
    if (policy.isLocked && (actor.role !== 'independent_pro' || !actor.electricallyQualified)) {
      return res.status(403).json({
        ok: false,
        data: null,
        error: 'Hard-gated appliances can only be accepted by electrically qualified independent professionals.',
      });
    }
  }

  const offer: RepairOffer = {
    id: `offer_${Date.now()}`,
    providerId: actor.uid,
    providerName: body.providerName || 'Verified Provider',
    providerTier: body.providerTier || (actor.role === 'independent_pro' ? 'independent_pro' : 'volunteer'),
    type: body.type || 'free',
    priceEstimate: actor.role === 'volunteer' ? 0 : Number(body.priceEstimate || 0),
    barterText: body.barterText,
    partsIncluded: Boolean(body.partsIncluded),
    earliestSlot: body.earliestSlot || 'Tomorrow morning',
    message: body.message || '',
    status: 'pending',
    matchScore: Number(body.matchScore || 85),
    rating: Number(body.rating || 4.8),
    distanceKm: Number(body.distanceKm || 2.0),
    createdAt: new Date().toISOString(),
  };

  if (ticket) {
    ticket.offers = [...(ticket.offers || []), offer];
    if (ticket.status === 'submitted' || ticket.status === 'awaiting_volunteer') {
      ticket.status = 'offered';
    }
    serverRepairs.set(ticket.id, ticket);
  }

  appendAuditEvent({
    entityType: 'repair',
    entityId: req.params.id,
    who: actor.uid,
    whoRole: actor.role,
    what: `Offer submitted (${offer.type})`,
    toStatus: 'offered',
  });

  return res.status(201).json({ ok: true, data: offer, error: null });
});

app.post('/api/repairs/:id/offers/:oid/accept', requireAuth(['customer', 'admin']), (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const ticket = serverRepairs.get(req.params.id);
  if (!ticket) {
    return res.status(404).json({ ok: false, data: null, error: 'Repair request not found.' });
  }
  if (ticket.ownerId && ticket.ownerId !== actor.uid && actor.role !== 'admin') {
    return res.status(403).json({ ok: false, data: null, error: 'Only the request owner can choose an offer.' });
  }

  const offers = (ticket.offers || []).map((o) =>
    o.id === req.params.oid
      ? { ...o, status: 'accepted' as const }
      : { ...o, status: 'declined' as const }
  );
  const chosen = offers.find((o) => o.id === req.params.oid);
  if (!chosen) {
    return res.status(404).json({ ok: false, data: null, error: 'Offer not found.' });
  }

  ticket.offers = offers;
  ticket.status = 'accepted';
  ticket.assignedTechId = chosen.providerId;
  ticket.assignedTechName = chosen.providerName;
  serverRepairs.set(ticket.id, ticket);

  appendAuditEvent({
    entityType: 'repair',
    entityId: ticket.id,
    who: actor.uid,
    whoRole: actor.role,
    what: `Accepted offer from ${chosen.providerName}; other offers auto-declined`,
    fromStatus: 'offered',
    toStatus: 'accepted',
  });

  return res.json({ ok: true, data: ticket, error: null });
});

app.patch('/api/repairs/:id/status', requireAuth(), async (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const ticket = serverRepairs.get(req.params.id);
  const { status: nextStatus, note } = req.body || {};
  if (!nextStatus) {
    return res.status(400).json({ ok: false, data: null, error: 'Missing status field.' });
  }

  if (!ticket) {
    return res.status(404).json({ ok: false, data: null, error: 'Repair request not found.' });
  }

  const check = canActorTransitionStatus(ticket.status, nextStatus as RepairStatus, actor.role as UserRole);
  if (!check.allowed) {
    return res.status(400).json({ ok: false, data: null, error: check.reason || 'Illegal status transition.' });
  }

  const prev = ticket.status;
  ticket.status = nextStatus;
  ticket.updatedAt = new Date().toISOString();
  if (note) {
    ticket.serviceNotes = [...(ticket.serviceNotes || []), note];
  }
  serverRepairs.set(ticket.id, ticket);

  const sync = await syncDocToFirestoreWithToken(
    actor.idToken,
    'repairRequests',
    ticket.id,
    {
      status: ticket.status,
      updatedAt: ticket.updatedAt,
      serviceNotes: ticket.serviceNotes || [],
    },
    ['status', 'updatedAt', 'serviceNotes']
  );

  appendAuditEvent({
    entityType: 'repair',
    entityId: ticket.id,
    who: actor.uid,
    whoRole: actor.role,
    what: note || `Status changed from ${prev} to ${nextStatus}`,
    fromStatus: prev,
    toStatus: nextStatus,
  });

  return res.json({
    ok: true,
    data: redactTicketLocationForViewer(ticket, actor.uid, actor.role as UserRole),
    firestoreSynced: sync.synced,
    error: null,
  });
});

app.post('/api/repairs/:id/complete', requireAuth(['volunteer', 'independent_pro', 'organisation', 'admin']), (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const ticket = serverRepairs.get(req.params.id);
  if (!ticket) {
    return res.status(404).json({ ok: false, data: null, error: 'Repair request not found.' });
  }
  if (ticket.assignedTechId && ticket.assignedTechId !== actor.uid && actor.role !== 'admin') {
    return res.status(403).json({ ok: false, data: null, error: 'Only the assigned provider can upload completion evidence.' });
  }

  const body = req.body || {};
  ticket.completionDetails = {
    faultIdentified: body.faultIdentified || ticket.likelyFault,
    workPerformed: body.workPerformed || 'Repaired and bench tested',
    partsReplaced: Array.isArray(body.partsReplaced) ? body.partsReplaced : [],
    totalCost: Number(body.totalCost ?? ticket.estimatedCost ?? 0),
    beforePhotos: body.beforePhotos || [],
    afterPhotos: body.afterPhotos || [],
    completedAt: new Date().toISOString(),
    technicianSignature: body.technicianSignature || ticket.assignedTechName || actor.uid,
    completionNotes: body.completionNotes || '',
  };
  const prev = ticket.status;
  ticket.status = 'awaiting_confirmation';
  ticket.confirmDeadlineAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  serverRepairs.set(ticket.id, ticket);

  appendAuditEvent({
    entityType: 'repair',
    entityId: ticket.id,
    who: actor.uid,
    whoRole: actor.role,
    what: 'Completion evidence and final cost uploaded',
    fromStatus: prev,
    toStatus: 'awaiting_confirmation',
  });

  return res.json({ ok: true, data: ticket, error: null });
});

app.post('/api/repairs/:id/confirm', requireAuth(['customer', 'admin']), (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const ticket = serverRepairs.get(req.params.id);
  if (!ticket) {
    return res.status(404).json({ ok: false, data: null, error: 'Repair request not found.' });
  }
  if (ticket.ownerId && ticket.ownerId !== actor.uid && actor.role !== 'admin') {
    return res.status(403).json({ ok: false, data: null, error: 'Only the owner can confirm or dispute completion.' });
  }

  const { action = 'confirm', rating, ratingTags, feedback, disputeReason } = req.body || {};
  if (action === 'dispute') {
    ticket.status = 'disputed';
    ticket.customerConfirmation = {
      confirmedAt: new Date().toISOString(),
      isConfirmed: false,
      disputeReason: disputeReason || 'Issue persists after repair',
    };
    serverRepairs.set(ticket.id, ticket);
    appendAuditEvent({
      entityType: 'repair',
      entityId: ticket.id,
      who: actor.uid,
      whoRole: actor.role,
      what: 'Customer raised dispute',
      fromStatus: 'awaiting_confirmation',
      toStatus: 'disputed',
      reason: disputeReason,
    });
    return res.json({ ok: true, data: ticket, error: null });
  }

  const repairDate = new Date().toISOString().slice(0, 10);
  const certCode = ticket.qrCertificateCode || `REV-CERT-${Math.floor(10000 + Math.random() * 90000)}`;
  const canonical = generateCanonicalPassportString({
    certificateCode: certCode,
    ticketNumber: ticket.ticketNumber,
    applianceName: ticket.applianceName,
    repairDate,
    partsUsed: ticket.completionDetails?.partsReplaced || [],
    previousRecordHash: ticket.previousRecordHash || 'GENESIS_RECORD_000',
  });
  const sha256Digest = crypto.createHash('sha256').update(canonical).digest('hex');

  ticket.status = 'completed';
  ticket.qrCertificateCode = certCode;
  ticket.auditFingerprint = sha256Digest;
  ticket.customerConfirmation = {
    confirmedAt: new Date().toISOString(),
    rating: Number(rating || 5),
    ratingTags: Array.isArray(ratingTags) ? ratingTags : [],
    feedback: feedback || '',
    isConfirmed: true,
    providerReported: false,
  };
  serverRepairs.set(ticket.id, ticket);

  appendAuditEvent({
    entityType: 'passport',
    entityId: certCode,
    who: actor.uid,
    whoRole: actor.role,
    what: 'Customer confirmed repair; immutable SHA-256 passport created',
    fromStatus: 'awaiting_confirmation',
    toStatus: 'completed',
  });

  return res.json({ ok: true, data: ticket, error: null });
});

// ==========================================
// Section 7 & 13: Nearby Providers, Geocode, Routes Travel Time & External Shops
// ==========================================

app.get('/api/providers/nearby', (req, res) => {
  const actor = parseActor(req);
  const lat = parseFloat((req.query.lat as string) || '12.9716');
  const lng = parseFloat((req.query.lng as string) || '77.6412');
  const radiusKm = Math.min(50, Math.max(1, parseFloat((req.query.radius as string) || String(platformConfig.defaultMaxRadiusKm))));
  const category = (req.query.category as ApplianceCategory | undefined) || undefined;
  const applianceId = (req.query.applianceId as string) || '';

  const allProviders = Array.from(serverProviders.values()).map((p) => {
    const distanceKm = computeHaversineKm(lat, lng, p.lat, p.lng);
    // Straight-line travel estimate fallback (25 km/h urban speed + 5 min prep)
    const cachedRouteKey = `${lat.toFixed(2)},${lng.toFixed(2)}->${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;
    const cachedRoute = routesCache.get(cachedRouteKey);
    const travelTimeMinutes =
      cachedRoute && cachedRoute.expiresAt > Date.now()
        ? cachedRoute.minutes
        : Math.max(6, Math.round((distanceKm / 22) * 60));

    return {
      ...p,
      distanceKm,
      travelTimeMinutes,
      travelTimeIsApprox: !(cachedRoute && cachedRoute.expiresAt > Date.now()),
    };
  });

  const matched = category
    ? matchProvidersWeighted(
        allProviders,
        category,
        'all',
        radiusKm,
        applianceId,
        platformConfig.hardGatedAppliances,
        platformConfig.matchWeights
      )
    : allProviders
        .filter((p) => p.verified && p.active !== false && p.distanceKm <= radiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm);

  const sanitized = matched.slice(0, 50).map((p) => {
    // Guests see rounded service area only (Sec 2 & 7.7)
    if (!actor.authenticated || actor.role === 'guest') {
      const rounded = roundCoordinates2Decimals(p.lat, p.lng);
      return {
        ...p,
        lat: rounded.lat,
        lng: rounded.lng,
        phone: 'Sign in to view contact',
      };
    }
    return p;
  });

  return res.json({ ok: true, data: sanitized, error: null });
});

async function handleGeoSearch(req: Request, res: Response) {
  const parsed = geoSearchSchema.safeParse({ q: String(req.query.q || '') });
  if (!parsed.success) {
    return res.status(400).json({ ok: false, data: null, error: 'Invalid search query.' });
  }
  const q = parsed.data.q;
  if (q.length < 3) {
    return res.json({ ok: true, data: [], error: null });
  }

  const cacheKey = q.toLowerCase();
  const cached = osmSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ ok: true, data: cached.data, cached: true, error: null });
  }

  try {
    const targetUrl = assertAllowedOutboundUrl(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(q)}`
    ).toString();
    const response = await runNominatimThrottled(() =>
      fetch(targetUrl, {
        headers: {
          'User-Agent': getAppUserAgent(),
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(5000),
      })
    );
    if (!response.ok) {
      return res.json({ ok: true, data: [], error: null });
    }
    const items: unknown = await response.json();
    const mapped = normalizeNominatimResults(items, q);
    osmSearchCache.set(cacheKey, { data: mapped, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    return res.json({ ok: true, data: mapped, error: null });
  } catch {
    return res.json({ ok: true, data: [], error: null });
  }
}

app.get('/api/geo/search', rateLimit('geo_search', 25, 60_000), handleGeoSearch);
app.get('/api/osm/search', rateLimit('geo_search', 25, 60_000), handleGeoSearch);

app.get('/api/osm/reverse', rateLimit('osm_reverse', 30, 60_000), async (req, res) => {
  const lat = parseFloat(String(req.query.lat || ''));
  const lng = parseFloat(String(req.query.lng || ''));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ ok: false, data: null, error: 'Invalid lat/lng coordinates.' });
  }

  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = osmReverseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ ok: true, data: cached.data, cached: true, error: null });
  }

  try {
    const targetUrl = assertAllowedOutboundUrl(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=15`
    ).toString();
    const response = await runNominatimThrottled(() =>
      fetch(targetUrl, {
        headers: {
          'User-Agent': getAppUserAgent(),
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(4500),
      })
    );
    if (response.ok) {
      const json: Record<string, any> = await response.json();
      const addr = json?.address || {};
      const areaLabel =
        addr.suburb ||
        addr.neighbourhood ||
        addr.city_district ||
        addr.town ||
        addr.city ||
        json?.name ||
        `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      const city = addr.city || addr.town || addr.state_district || '';
      const label = city && areaLabel !== city ? `${areaLabel}, ${city}` : areaLabel;
      const result = {
        lat,
        lng,
        label,
        displayName: json?.display_name || label,
      };
      osmReverseCache.set(cacheKey, { data: result, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
      return res.json({ ok: true, data: result, error: null });
    }
  } catch {
    // Fallback below
  }

  return res.json({
    ok: true,
    data: { lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`, displayName: '' },
    error: null,
  });
});

app.post('/api/geocode', requireAuth(), rateLimit('geocode', 20, 60_000), async (req, res) => {
  const { placeId, address, lat, lng } = req.body || {};
  const cacheKey = placeId || address || `${lat},${lng}`;
  const existing = geocodeCache.get(cacheKey);
  if (existing && existing.expiresAt > Date.now()) {
    return res.json({ ok: true, data: existing.data, cached: true, error: null });
  }

  if (address && typeof address === 'string') {
    try {
      const url = assertAllowedOutboundUrl(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(address)}`
      ).toString();
      const response = await runNominatimThrottled(() =>
        fetch(url, {
          headers: {
            'User-Agent': getAppUserAgent(),
            'Accept-Language': 'en',
          },
          signal: AbortSignal.timeout(4500),
        })
      );
      const items: unknown[] = await response.json();
      const first = (items?.[0] || null) as Record<string, any> | null;
      if (first?.lat && first?.lon) {
        const gLat = parseFloat(String(first.lat));
        const gLng = parseFloat(String(first.lon));
        const addr = first.address || {};
        const resultData = {
          lat: gLat,
          lng: gLng,
          geohash: encodeGeohash(gLat, gLng, 6),
          areaLabel: addr.suburb || addr.neighbourhood || addr.city || 'Local Area',
          formattedAddress: first.display_name || address,
          rounded: roundCoordinates2Decimals(gLat, gLng),
        };
        geocodeCache.set(cacheKey, { data: resultData, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
        return res.json({ ok: true, data: resultData, error: null });
      }
    } catch {
      // Fallback below
    }
  }

  const fallbackLat = typeof lat === 'number' ? lat : 12.9716;
  const fallbackLng = typeof lng === 'number' ? lng : 77.6412;
  const areaLabel =
    (typeof address === 'string' && address.split(',').slice(-2).join(',').trim()) ||
    'Bengaluru Area';

  const resultData = {
    lat: fallbackLat,
    lng: fallbackLng,
    geohash: encodeGeohash(fallbackLat, fallbackLng, 6),
    areaLabel,
    formattedAddress: address || areaLabel,
    rounded: roundCoordinates2Decimals(fallbackLat, fallbackLng),
    approximate: true,
  };
  geocodeCache.set(cacheKey, { data: resultData, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
  return res.json({ ok: true, data: resultData, error: null });
});

app.post('/api/routes/matrix', rateLimit('routes', 30, 60_000), async (req, res) => {
  const body = req.body || {};
  const origin = body.origin || (body.originLat != null && body.originLng != null ? { lat: body.originLat, lng: body.originLng } : null);
  const destinations = Array.isArray(body.destinations)
    ? body.destinations
    : body.destLat != null && body.destLng != null
      ? [{ id: body.id || 'single', lat: body.destLat, lng: body.destLng }]
      : null;

  if (!origin || !Array.isArray(destinations)) {
    return res.status(400).json({ ok: false, data: null, error: 'Invalid origin or destinations.' });
  }

  // Only compute for top 5-10 candidates using OSRM OpenStreetMap routing
  const limited = destinations.slice(0, 10);
  const results = [];

  for (const dest of limited) {
    const gridKey = `${Number(origin.lat).toFixed(2)},${Number(origin.lng).toFixed(2)}->${Number(dest.lat).toFixed(2)},${Number(dest.lng).toFixed(2)}`;
    const cached = routesCache.get(gridKey);
    if (cached && cached.expiresAt > Date.now()) {
      results.push({ id: dest.id, minutes: cached.minutes, distanceKm: cached.distanceKm, approx: false });
      continue;
    }

    let computed = false;
    try {
      const osrmUrl = assertAllowedOutboundUrl(
        `https://router.project-osrm.org/route/v1/driving/${Number(origin.lng)},${Number(origin.lat)};${Number(dest.lng)},${Number(dest.lat)}?overview=false`
      ).toString();
      const routeRes = await fetch(osrmUrl, {
        headers: { 'User-Agent': getAppUserAgent() },
        signal: AbortSignal.timeout(3000),
      });
      if (routeRes.ok) {
        const routeJson: any = await routeRes.json();
        const route = routeJson?.routes?.[0];
        if (route?.duration != null) {
          const minutes = Math.max(1, Math.round(Number(route.duration) / 60));
          const distanceKm = Math.round(((Number(route.distance) || 1000) / 1000) * 10) / 10;
          routesCache.set(gridKey, { minutes, distanceKm, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
          results.push({ id: dest.id, minutes, distanceKm, approx: false });
          computed = true;
        }
      }
    } catch {
      // Fallback below
    }

    if (!computed) {
      const distKm = computeHaversineKm(origin.lat, origin.lng, dest.lat, dest.lng);
      const minutes = Math.max(5, Math.round((distKm / 22) * 60));
      results.push({ id: dest.id, minutes, distanceKm: distKm, approx: true });
    }
  }

  return res.json({ ok: true, data: results, error: null });
});

app.get('/api/places/external-shops', rateLimit('osm_overpass', 15, 60_000), async (req, res) => {
  const lat = parseFloat((req.query.lat as string) || '12.9716');
  const lng = parseFloat((req.query.lng as string) || '77.6412');
  const radiusKm = Math.min(25, Math.max(1, parseFloat((req.query.radiusKm as string) || '10') || 10));
  const radiusMeters = Math.round(radiusKm * 1000);
  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)},r${radiusKm}`;
  const cached = externalShopsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ ok: true, data: cached.data, radiusKm, configured: true, provider: 'openstreetmap-overpass', error: null });
  }

  try {
    const query = `
      [out:json][timeout:10];
      (
        node["craft"="electronics_repair"](around:${radiusMeters},${lat},${lng});
        node["shop"="electronics"]["repair"="yes"](around:${radiusMeters},${lat},${lng});
        node["shop"="appliance"](around:${radiusMeters},${lat},${lng});
        way["craft"="electronics_repair"](around:${radiusMeters},${lat},${lng});
      );
      out center 15;
    `.trim();

    const overpassUrl = assertAllowedOutboundUrl('https://overpass-api.de/api/interpreter').toString();
    const response = await fetch(overpassUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': getAppUserAgent(),
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(7000),
    });

    if (!response.ok) {
      return res.json({ ok: true, data: [], radiusKm, configured: true, provider: 'openstreetmap-overpass', error: null });
    }

    const json: any = await response.json();
    const elements: any[] = Array.isArray(json?.elements) ? json.elements : [];
    const shops = elements
      .map((el: any) => {
        const sLat = el.lat ?? el.center?.lat;
        const sLng = el.lon ?? el.center?.lon;
        if (typeof sLat !== 'number' || typeof sLng !== 'number') return null;
        const distanceKm = computeHaversineKm(lat, lng, sLat, sLng);
        if (distanceKm > radiusKm) return null;
        const tags = el.tags || {};
        const name = tags.name || tags['name:en'] || 'Local Electronics Repair Shop';
        const addressParts = [tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean);
        return {
          id: `osm_${el.type}_${el.id}`,
          name,
          address: addressParts.join(', ') || 'Mapped via OpenStreetMap',
          lat: sLat,
          lng: sLng,
          distanceKm,
          verifiedOnRevive: false as const,
          label: 'Not on Revive, unverified (OpenStreetMap)',
          directionsUrl: `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${lat}%2C${lng}%3B${sLat}%2C${sLng}`,
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => a.distanceKm - b.distanceKm)
      .slice(0, 12);

    externalShopsCache.set(cacheKey, { data: shops, expiresAt: Date.now() + 15 * 60 * 1000 });
    return res.json({ ok: true, data: shops, radiusKm, configured: true, provider: 'openstreetmap-overpass', error: null });
  } catch {
    return res.json({ ok: true, data: [], radiusKm, configured: true, provider: 'openstreetmap-overpass', error: null });
  }
});

// ==========================================
// Section 8 & 13: Spare Parts Endpoints
// ==========================================

app.get('/api/parts/nearby', requireAuth(), (req, res) => {
  const radiusKm = parseFloat((req.query.radius as string) || '2');
  const category = (req.query.category as string) || 'all';
  const q = String(req.query.q || '').toLowerCase().trim();

  const list = Array.from(serverParts.values()).filter((p) => {
    if (p.status === 'withdrawn' || p.status === 'removed' || p.status === 'collected') return false;
    if (p.distanceKm > radiusKm) return false;
    if (category !== 'all' && p.category !== category) return false;
    if (q) {
      const hay = `${p.partName} ${p.partCode} ${p.specs} ${(p.compatibleAppliances || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return res.json({ ok: true, data: list, error: null });
});

app.post('/api/parts', requireAuth(), async (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const body = req.body || {};
  const hvCheck = validateSparePartListing(body);
  if (!hvCheck.isValid) {
    return res.status(400).json({ ok: false, data: null, error: hvCheck.reason });
  }

  const id = `part_${Date.now()}`;
  const partLat = typeof body.lat === 'number' ? body.lat : undefined;
  const partLng = typeof body.lng === 'number' ? body.lng : undefined;
  const part: SparePart = {
    ...body,
    id,
    ownerId: actor.uid,
    status: 'available',
    availableQuantity: Number(body.inStockCount || 1),
    reservedQuantity: 0,
    ...(partLat !== undefined && partLng !== undefined
      ? { geohash: encodeGeohash(partLat, partLng, 6) }
      : {}),
  };
  serverParts.set(id, part);

  const sync = await syncDocToFirestoreWithToken(actor.idToken, 'spareParts', id, {
    ...part,
    partId: id,
    availability: 'available',
    createdAt: new Date().toISOString(),
  });

  appendAuditEvent({
    entityType: 'part',
    entityId: id,
    who: actor.uid,
    whoRole: actor.role,
    what: `Listed spare part: ${part.partName}`,
    toStatus: 'available',
  });

  return res.status(201).json({ ok: true, data: part, firestoreSynced: sync.synced, error: null });
});

app.post('/api/parts/:id/reserve', requireAuth(), async (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const parsedBody = partReserveSchema.safeParse(req.body || {});
  if (!parsedBody.success) {
    return res.status(400).json({ ok: false, data: null, error: 'Invalid reservation request.' });
  }
  const part = serverParts.get(req.params.id);
  if (!part) {
    return res.status(404).json({ ok: false, data: null, error: 'Spare part not found.' });
  }

  const hvCheck = validateSparePartListing(part);
  if (!hvCheck.isValid) {
    return res.status(400).json({ ok: false, data: null, error: hvCheck.reason });
  }

  const currentStatus = (part.status || 'available') as PartLifecycleState;
  if (!isValidPartTransition(currentStatus, 'reserved')) {
    return res.status(409).json({
      ok: false,
      data: null,
      error: `Invalid part transition from '${currentStatus}' to 'reserved'.`,
    });
  }

  const qty = parsedBody.data.quantity ?? 1;
  const available = part.availableQuantity ?? part.inStockCount;
  if (available < qty) {
    return res.status(409).json({ ok: false, data: null, error: 'Part is already reserved or collected.' });
  }

  const reservationId = `res_${Date.now()}`;
  const updatedAt = new Date().toISOString();
  part.availableQuantity = available - qty;
  part.inStockCount = part.availableQuantity;
  part.reservedQuantity = (part.reservedQuantity || 0) + qty;
  part.status = 'reserved';
  part.activeReservations = [
    ...(part.activeReservations || []),
    {
      reservationId,
      repairRequestId: parsedBody.data.repairRequestId || 'direct',
      reservedBy: actor.uid,
      quantity: qty,
      status: 'pending_approval',
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    },
  ];
  serverParts.set(part.id, part);

  const sync = await syncDocToFirestoreWithToken(
    actor.idToken,
    'spareParts',
    part.id,
    {
      status: part.status,
      availability: part.status,
      inStockCount: part.inStockCount,
      availableQuantity: part.availableQuantity,
      reservedQuantity: part.reservedQuantity,
      activeReservations: part.activeReservations,
      updatedAt,
    },
    [
      'status',
      'availability',
      'inStockCount',
      'availableQuantity',
      'reservedQuantity',
      'activeReservations',
      'updatedAt',
    ]
  );

  appendAuditEvent({
    entityType: 'part',
    entityId: part.id,
    who: actor.uid,
    whoRole: actor.role,
    what: `Placed 48-hour hold on ${part.partName}`,
    fromStatus: currentStatus,
    toStatus: 'reserved',
  });

  return res.json({ ok: true, data: { part, reservationId }, firestoreSynced: sync.synced, error: null });
});

app.post('/api/parts/:id/transition', requireAuth(), async (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const parsedBody = partTransitionSchema.safeParse(req.body || {});
  if (!parsedBody.success) {
    return res.status(400).json({ ok: false, data: null, error: 'Invalid transition payload.' });
  }
  const part = serverParts.get(req.params.id);
  if (!part) {
    return res.status(404).json({ ok: false, data: null, error: 'Spare part not found.' });
  }
  const fromStatus = (part.status || 'available') as PartLifecycleState;
  const toStatus = parsedBody.data.targetStatus;
  if (!isValidPartTransition(fromStatus, toStatus)) {
    return res.status(409).json({
      ok: false,
      data: null,
      error: `Invalid part transition from '${fromStatus}' to '${toStatus}'.`,
    });
  }
  part.status = toStatus === 'released' ? 'available' : toStatus;
  serverParts.set(part.id, part);

  const sync = await syncDocToFirestoreWithToken(
    actor.idToken,
    'spareParts',
    part.id,
    {
      status: part.status,
      availability: part.status,
      updatedAt: new Date().toISOString(),
    },
    ['status', 'availability', 'updatedAt']
  );

  appendAuditEvent({
    entityType: 'part',
    entityId: part.id,
    who: actor.uid,
    whoRole: actor.role,
    what: `Transitioned part ${part.partName} to ${toStatus}`,
    fromStatus,
    toStatus: part.status,
  });
  return res.json({ ok: true, data: part, firestoreSynced: sync.synced, error: null });
});

// ==========================================
// Section 13 & 15: Impact & Admin Endpoints
// ==========================================

app.get('/api/impact', (req, res) => {
  const actor = parseActor(req);
  const allTickets = Array.from(serverRepairs.values());
  const totals = calculateSpecImpactMetrics(allTickets, {
    requireExplicitDisposalIntent: true,
    parts: Array.from(serverParts.values()),
  });

  const personal =
    actor.authenticated && actor.role !== 'guest'
      ? calculateSpecImpactMetrics(
          allTickets.filter((t) => t.ownerId === actor.uid || t.assignedTechId === actor.uid),
          { requireExplicitDisposalIntent: true }
        )
      : null;

  res.json({
    ok: true,
    data: { totals, personal },
    error: null,
  });
});

app.post('/api/admin/providers/:id/verify', requireAuth(['admin']), (req, res) => {
  const actor: ActorContext = (req as any).actor;
  const { status, electricallyQualified } = req.body || {};
  const validStatuses = ['verified', 'rejected', 'suspended', 'pending'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ ok: false, data: null, error: 'Invalid verification status.' });
  }

  const provider = serverProviders.get(req.params.id);
  if (!provider) {
    return res.status(404).json({ ok: false, data: null, error: 'Provider profile not found.' });
  }

  const prev = provider.verificationStatus || 'pending';
  provider.verificationStatus = status;
  provider.verified = status === 'verified';
  if (typeof electricallyQualified === 'boolean') {
    provider.electricallyQualified = electricallyQualified;
  }
  serverProviders.set(provider.id, provider);

  appendAuditEvent({
    entityType: 'provider',
    entityId: provider.id,
    who: actor.uid,
    whoRole: actor.role,
    what: `Admin set provider verification to ${status}`,
    fromStatus: prev,
    toStatus: status,
  });

  return res.json({ ok: true, data: provider, error: null });
});

// ==========================================
// Public Cryptographic Passport Verification (Section 14 & 18)
// ==========================================

app.post('/api/passport/verify', (req, res) => {
  const body = req.body || {};
  const source = body.payload && typeof body.payload === 'object' ? body.payload : body;
  const {
    certificateCode,
    ticketNumber,
    applianceName,
    repairDate,
    partsUsed,
    previousRecordHash,
  } = source;
  const auditFingerprint = body.claimedHash || source.auditFingerprint || body.auditFingerprint;

  if (!certificateCode || !ticketNumber) {
    return res.status(400).json({
      ok: false,
      data: null,
      valid: false,
      error: 'Missing certificate code or ticket number',
      reason: 'Missing certificate code or ticket number',
    });
  }

  const canonical = generateCanonicalPassportString({
    certificateCode,
    ticketNumber,
    applianceName,
    repairDate,
    partsUsed: Array.isArray(partsUsed) ? partsUsed : [],
    previousRecordHash: previousRecordHash || 'GENESIS_RECORD_000',
  });

  const expectedFingerprint = crypto.createHash('sha256').update(canonical).digest('hex');
  const isMatching = auditFingerprint ? auditFingerprint === expectedFingerprint : true;
  const status = isMatching ? 'AUTHENTIC_VERIFIED' : 'TAMPER_DETECTED';

  return res.json({
    ok: true,
    error: null,
    valid: isMatching,
    status,
    certificateCode,
    ticketNumber,
    applianceName: applianceName || 'Verified Household Appliance',
    repairDate: repairDate || 'Verified Service Record',
    expectedFingerprint,
    verificationMethod: 'SHA-256 Canonical Digest Chaining',
    verifiedAt: new Date().toISOString(),
    tamperEvident: true,
    data: {
      valid: isMatching,
      computedHash: expectedFingerprint,
      status,
      certificateCode,
      ticketNumber,
    },
  });
});

// Mount Vite middleware in development or static assets in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distCandidates = [
      path.resolve(__dirname, 'dist'),
      __dirname,
      path.resolve(process.cwd(), 'dist'),
    ];
    const staticDir = distCandidates.find((d) => fs.existsSync(path.join(d, 'index.html'))) || distCandidates[0];

    app.use(express.static(staticDir));
    app.get('*', (req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Revive Network Server running on http://0.0.0.0:${PORT} (NODE_ENV: ${process.env.NODE_ENV || 'development'})`
    );
  });
}

startServer();
