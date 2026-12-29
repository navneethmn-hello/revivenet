import {
  AdminPlatformConfig,
  ApplianceCategory,
  ApplianceEmissionsMeta,
  ApplianceItem,
  CostBenefitRecommendation,
  CostBenefitResult,
  CostSnapshot,
  PartReservationRecord,
  ProviderTier,
  RepairStatus,
  RepairTicket,
  SparePart,
  Technician,
  UserRole,
} from '../types';
import { APPLIANCES_DATABASE, MOCK_PARTS_INVENTORY, MOCK_TECHNICIANS } from './repairDatabase';

export const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

export const DEFAULT_ADMIN_CONFIG: AdminPlatformConfig = {
  costThresholds: {
    repairMaxRatio: 0.4,
    considerMaxRatio: 0.7,
  },
  hardGatedAppliances: ['microwave', 'geyser'],
  matchWeights: {
    skillAndFaultFit: 30,
    availability: 20,
    distance: 15,
    experience: 15,
    rating: 10,
    verificationLevel: 10,
  },
  defaultMaxRadiusKm: 15,
  version: 'revive-spec-v2.2',
};

export function getApplianceById(applianceId: string): ApplianceItem | undefined {
  return APPLIANCES_DATABASE.find((a) => a.id === applianceId);
}

export function getSymptomById(appliance: ApplianceItem, symptomId: string) {
  return appliance.symptoms.find((s) => s.id === symptomId);
}

// ==========================================
// 0. Geohash, Haversine & 500m Privacy Rounding (Sec 7)
// ==========================================

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export function encodeGeohash(lat: number, lng: number, precision = 6): string {
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';
  let latMin = -90.0;
  let latMax = 90.0;
  let lngMin = -180.0;
  let lngMax = 180.0;

  while (geohash.length < precision) {
    if (evenBit) {
      const lngMid = (lngMin + lngMax) / 2;
      if (lng >= lngMid) {
        idx = idx * 2 + 1;
        lngMin = lngMid;
      } else {
        idx = idx * 2;
        lngMax = lngMid;
      }
    } else {
      const latMid = (latMin + latMax) / 2;
      if (lat >= latMid) {
        idx = idx * 2 + 1;
        latMin = latMid;
      } else {
        idx = idx * 2;
        latMax = latMid;
      }
    }
    evenBit = !evenBit;
    if (++bit === 5) {
      geohash += BASE32[idx];
      bit = 0;
      idx = 0;
    }
  }
  return geohash;
}

export function computeHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Rounds coordinates to 2 decimal places (~1 km precision) until booking acceptance.
 */
export function roundCoordinates2Decimals(lat: number, lng: number): { lat: number; lng: number } {
  return {
    lat: Math.round(lat * 100) / 100,
    lng: Math.round(lng * 100) / 100,
  };
}

/**
 * Legacy alias preserved for callers; enforces 2-decimal (~1 km) privacy rounding before acceptance.
 */
export function roundCoordinates500m(lat: number, lng: number): { lat: number; lng: number } {
  return roundCoordinates2Decimals(lat, lng);
}

/**
 * Computes geohash prefix bounds suitable for Firestore range queries covering radiusKm.
 */
export function geohashBoundsForRadius(
  lat: number,
  lng: number,
  radiusKm: number
): { start: string; end: string; precision: number } {
  const precision = radiusKm <= 2 ? 6 : radiusKm <= 10 ? 5 : 4;
  const centerPrefix = encodeGeohash(lat, lng, precision);
  return {
    start: centerPrefix,
    end: `${centerPrefix}\uf8ff`,
    precision,
  };
}

function decodeGeohashBox(hash: string): {
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
} {
  let evenBit = true;
  let latMin = -90.0;
  let latMax = 90.0;
  let lngMin = -180.0;
  let lngMax = 180.0;

  for (let i = 0; i < hash.length; i++) {
    const idx = BASE32.indexOf(hash[i]);
    if (idx === -1) break;
    for (let bit = 4; bit >= 0; bit--) {
      const bitVal = (idx >> bit) & 1;
      if (evenBit) {
        const mid = (lngMin + lngMax) / 2;
        if (bitVal === 1) lngMin = mid;
        else lngMax = mid;
      } else {
        const mid = (latMin + latMax) / 2;
        if (bitVal === 1) latMin = mid;
        else latMax = mid;
      }
      evenBit = !evenBit;
    }
  }
  return { latMin, latMax, lngMin, lngMax };
}

/**
 * Returns deduplicated [start, end] geohash prefix bounds covering the 3x3 cell grid
 * around (lat, lng) so Firestore range queries never drop providers near cell edges.
 */
export function geohashQueryRangesForRadius(
  lat: number,
  lng: number,
  radiusKm: number
): Array<{ start: string; end: string; prefix: string }> {
  const precision = radiusKm <= 5 ? 5 : 4;
  const center = encodeGeohash(lat, lng, precision);
  const box = decodeGeohashBox(center);
  const dLat = Math.max(0.001, box.latMax - box.latMin);
  const dLng = Math.max(0.001, box.lngMax - box.lngMin);

  const prefixes = new Set<string>();
  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      const sampleLat = Math.max(-89.9, Math.min(89.9, lat + row * dLat));
      const rawLng = lng + col * dLng;
      const sampleLng = ((rawLng + 540) % 360) - 180;
      prefixes.add(encodeGeohash(sampleLat, sampleLng, precision));
    }
  }

  return Array.from(prefixes)
    .sort()
    .map((prefix) => ({
      prefix,
      start: prefix,
      end: `${prefix}\uf8ff`,
    }));
}

export function isWithinRadiusKm(
  centerLat: number,
  centerLng: number,
  targetLat: number,
  targetLng: number,
  radiusKm: number
): boolean {
  return computeHaversineKm(centerLat, centerLng, targetLat, targetLng) <= radiusKm;
}

// ==========================================
// 1. Formal State Machine (Sec 6.1 + Backwards-Compatible Aliases)
// ==========================================

export const VALID_REPAIR_TRANSITIONS: Record<RepairStatus, RepairStatus[]> = {
  // Primary Specification Flow (Sec 6.1)
  draft: ['submitted', 'cancelled'],
  submitted: ['offered', 'awaiting_volunteer', 'triage', 'cancelled', 'expired'],
  offered: ['accepted', 'cancelled', 'expired'],
  accepted: ['scheduled', 'in_progress', 'cancelled'],
  scheduled: ['in_progress', 'cancelled'],
  in_progress: ['awaiting_confirmation', 'awaiting_parts', 'unrepairable', 'cancelled'],
  awaiting_confirmation: ['completed', 'disputed'],
  completed: [],
  unrepairable: [],
  disputed: ['completed', 'cancelled', 'in_repair'],
  expired: [],
  // Legacy / Backwards-Compatible Pipeline
  awaiting_volunteer: ['offered', 'assigned', 'cancelled', 'expired'],
  triage: ['offered', 'assigned', 'cancelled'],
  assigned: ['scheduled', 'in_repair', 'in_progress', 'awaiting_parts', 'cancelled'],
  in_repair: ['awaiting_parts', 'repaired', 'awaiting_confirmation', 'unrepairable', 'cancelled'],
  awaiting_parts: ['in_repair', 'in_progress', 'cancelled'],
  repaired: ['customer_confirmed', 'completed', 'disputed', 'closed'],
  customer_confirmed: ['closed', 'completed'],
  closed: [],
  cancelled: [],
};

export function isValidStateTransition(from: RepairStatus, to: RepairStatus): boolean {
  if (from === to) return true;
  const allowed = VALID_REPAIR_TRANSITIONS[from];
  return allowed ? allowed.includes(to) : false;
}

export function getLegalNextStatuses(current: RepairStatus, role?: UserRole): RepairStatus[] {
  const allowed = VALID_REPAIR_TRANSITIONS[current] || [];
  if (!role || role === 'admin') return allowed;

  if (role === 'customer') {
    const customerTargets: RepairStatus[] = ['submitted', 'accepted', 'scheduled', 'completed', 'customer_confirmed', 'disputed', 'cancelled'];
    return allowed.filter((s) => customerTargets.includes(s));
  }

  // volunteer / independent_pro / organisation
  const providerTargets: RepairStatus[] = [
    'offered',
    'assigned',
    'scheduled',
    'in_progress',
    'in_repair',
    'awaiting_parts',
    'awaiting_confirmation',
    'repaired',
    'unrepairable',
    'cancelled',
  ];
  return allowed.filter((s) => providerTargets.includes(s));
}

export function canActorTransitionStatus(
  from: RepairStatus,
  to: RepairStatus,
  role: UserRole
): { allowed: boolean; reason?: string } {
  if (!isValidStateTransition(from, to)) {
    return { allowed: false, reason: `Illegal status transition from '${from}' to '${to}'.` };
  }
  const legalForRole = getLegalNextStatuses(from, role);
  if (from !== to && !legalForRole.includes(to)) {
    return {
      allowed: false,
      reason: `Role '${role}' is not permitted to transition repair from '${from}' to '${to}'.`,
    };
  }
  return { allowed: true };
}

// ==========================================
// 2. Customer Privacy Masking (Sec 6.3 & 7.2)
// ==========================================

export function maskCustomerPII(
  phone: string,
  address: string,
  locality?: string,
  isUnlocked = false
): {
  maskedPhone: string;
  maskedAddress: string;
  displayPhone: string;
  displayAddress: string;
  isMasked: boolean;
} {
  const cleanPhone = (phone || '').trim();
  const maskedPhone =
    cleanPhone.length > 6
      ? `${cleanPhone.slice(0, 4)} XXXX ${cleanPhone.slice(-4)}`
      : '+91 98XXX X0214';

  const maskedAddress =
    locality ||
    (address || '')
      .replace(/^(Flat|Villa|House|Apartment|No\.|#)\s*[^,]+,\s*/i, '')
      .replace(/^[\w\d\s\-#]+,\s*/, '')
      .trim() ||
    'Local Neighborhood (Unlocked after acceptance)';

  return {
    maskedPhone,
    maskedAddress,
    displayPhone: isUnlocked ? phone : maskedPhone,
    displayAddress: isUnlocked ? address : maskedAddress,
    isMasked: !isUnlocked,
  };
}

/**
 * Redacts private request fields (exact location, coordinates, phone) unless viewer is owner, admin, or accepted provider.
 */
export function redactTicketLocationForViewer(
  ticket: RepairTicket,
  viewerId?: string,
  viewerRole?: UserRole
): RepairTicket & { locationRedacted: boolean } {
  const isOwner = Boolean(viewerId && ticket.ownerId && viewerId === ticket.ownerId);
  const isAdmin = viewerRole === 'admin';
  const isAcceptedProvider = Boolean(
    viewerId &&
      ticket.assignedTechId &&
      viewerId === ticket.assignedTechId &&
      ['accepted', 'scheduled', 'in_progress', 'awaiting_confirmation', 'completed', 'assigned', 'in_repair', 'repaired', 'customer_confirmed', 'closed'].includes(ticket.status)
  );

  if (isOwner || isAdmin || isAcceptedProvider) {
    return { ...ticket, locationRedacted: false };
  }

  const pii = maskCustomerPII(ticket.consumerPhone, ticket.consumerAddress, ticket.locality, false);
  const rounded =
    typeof ticket.lat === 'number' && typeof ticket.lng === 'number'
      ? roundCoordinates2Decimals(ticket.lat, ticket.lng)
      : undefined;

  return {
    ...ticket,
    consumerPhone: pii.maskedPhone,
    consumerAddress: pii.maskedAddress,
    lat: rounded?.lat ?? ticket.roundedLat,
    lng: rounded?.lng ?? ticket.roundedLng,
    locationRedacted: true,
  };
}

// ==========================================
// 3. Deterministic Safety Engine (Sec 5.1, 5.2, 14)
// ==========================================

export function evaluateSafetyPolicy(
  applianceId: string,
  category?: string,
  hardGatedList: string[] = DEFAULT_ADMIN_CONFIG.hardGatedAppliances
): {
  isLocked: boolean;
  severity: 'safe' | 'moderate' | 'lethal_hazard';
  isHighHazard: boolean;
  diyAllowed: boolean;
  warningMessage: string;
  reason?: string;
  badgeText: string;
  mandatoryEscalation: boolean;
  prohibitedActions: string[];
} {
  const idLower = (applianceId || '').toLowerCase();
  const catLower = (category || '').toLowerCase();

  const isLethal =
    hardGatedList.some((g) => idLower.includes(g.toLowerCase())) ||
    idLower.includes('microwave') ||
    idLower.includes('geyser') ||
    catLower.includes('water heater');

  if (isLethal) {
    const reason =
      'CRITICAL LETHAL ELECTRICAL HAZARD: Microwave capacitors store lethal voltage (>2,000V) and Geyser immersion elements present 230V short/scald risks (Immersion Shock Risk & Lethal Voltage Risk). Internal DIY disassembly is strictly prohibited.';
    return {
      isLocked: true,
      severity: 'lethal_hazard',
      isHighHazard: true,
      diyAllowed: false,
      warningMessage: reason,
      mandatoryEscalation: true,
      reason,
      badgeText: 'Pro-Only Required (Lethal Voltage)',
      prohibitedActions: [
        'Do not remove metal chassis cover',
        'Do not touch or probe high-voltage capacitor',
        'Do not attempt internal DIY wiring repairs',
      ],
    };
  }

  const isModerate =
    idLower.includes('washing_machine') ||
    idLower.includes('refrigerator') ||
    idLower.includes('air_conditioner') ||
    idLower.includes('room_heater') ||
    idLower.includes('induction');

  if (isModerate) {
    const reason =
      'Moderate mechanical or mains voltage hazard. Disconnect all power completely before inspection.';
    return {
      isLocked: false,
      severity: 'moderate',
      isHighHazard: false,
      diyAllowed: true,
      warningMessage: reason,
      mandatoryEscalation: false,
      reason,
      badgeText: 'Caution Advised (Unplug Mains)',
      prohibitedActions: ['Never test with wet hands', 'Do not bypass thermal safety switches'],
    };
  }

  return {
    isLocked: false,
    severity: 'safe',
    isHighHazard: false,
    diyAllowed: true,
    warningMessage: '',
    mandatoryEscalation: false,
    badgeText: 'Community Fixer Friendly',
    prohibitedActions: [],
  };
}

export function checkSafetyGating(
  appliance: ApplianceItem,
  hardGatedList: string[] = DEFAULT_ADMIN_CONFIG.hardGatedAppliances
): {
  isLocked: boolean;
  severity: 'safe' | 'moderate' | 'lethal_hazard';
  reason?: string;
  badgeText: string;
} {
  const policy = evaluateSafetyPolicy(appliance.id, appliance.category, hardGatedList);
  return {
    isLocked: policy.isLocked,
    severity: policy.severity,
    reason: policy.reason || appliance.dangerWarning,
    badgeText: policy.badgeText,
  };
}

// ==========================================
// 4. Cost-Benefit Engine (Sec 5.3)
// ==========================================

export function getCostBenefitRecommendation(
  ratio: number,
  thresholds = DEFAULT_ADMIN_CONFIG.costThresholds
): CostBenefitRecommendation {
  if (ratio < thresholds.repairMaxRatio) return 'Repair';
  if (ratio <= thresholds.considerMaxRatio) return 'Consider';
  return 'Replace';
}

export function calculateCostBenefit(
  applianceId: string,
  symptomId: string,
  options?: {
    providerTier?: ProviderTier;
    additionalCost?: number;
    deviceAgeYears?: number;
    thresholds?: { repairMaxRatio: number; considerMaxRatio: number };
    hardGatedList?: string[];
  }
): CostBenefitResult | null {
  const appliance = getApplianceById(applianceId);
  if (!appliance) return null;

  const symptom = getSymptomById(appliance, symptomId);
  if (!symptom) return null;

  const avgPartCost = Math.round((symptom.partCostMin + symptom.partCostMax) / 2);
  const safetyPolicy = evaluateSafetyPolicy(
    appliance.id,
    appliance.category,
    options?.hardGatedList || DEFAULT_ADMIN_CONFIG.hardGatedAppliances
  );
  const isHighHazard = safetyPolicy.severity === 'lethal_hazard';
  const diyAllowed = appliance.diyAllowed && !isHighHazard;

  // Volunteers charge zero labour per Sec 5.3 (unless hard-gated pro required)
  const effectiveTier = isHighHazard ? 'independent_pro' : options?.providerTier || symptom.recommendedTier;
  const labourCost =
    effectiveTier === 'volunteer' && options?.providerTier === 'volunteer' ? 0 : symptom.laborCost;
  const additionalCost = options?.additionalCost || 0;

  const totalRepairCost = avgPartCost + labourCost + additionalCost;
  const replacementCost = symptom.replacementCost;
  const netSavings = Math.max(0, replacementCost - totalRepairCost);
  const percentSaved = replacementCost > 0 ? Math.round((netSavings / replacementCost) * 100) : 0;
  const ratio = replacementCost > 0 ? Math.round((totalRepairCost / replacementCost) * 1000) / 1000 : 1;

  const thresholds = options?.thresholds || DEFAULT_ADMIN_CONFIG.costThresholds;
  const recommendation = getCostBenefitRecommendation(ratio, thresholds);

  const expectedLifespan = appliance.typicalLifespanYears || 8;
  const deviceAgeYears = options?.deviceAgeYears ?? Math.round(expectedLifespan * 0.4);
  const remainingLifespanYears = Math.max(1, expectedLifespan - deviceAgeYears);

  const costSnapshot: CostSnapshot = {
    partsCost: avgPartCost,
    labourCost,
    additionalCost,
    totalRepairCost,
    replacementCost,
    savings: replacementCost - totalRepairCost,
    ratio,
    recommendation,
    deviceAgeYears,
    expectedLifespanYears: expectedLifespan,
    remainingLifespanYears,
    thresholdsUsed: { ...thresholds },
    computedAt: new Date().toISOString(),
  };

  const verdict = `Repairing this saves you roughly ₹${netSavings.toLocaleString('en-IN')} compared to buying a new ${appliance.name.toLowerCase()}.`;

  return {
    appliance,
    symptom,
    avgPartCost,
    totalRepairCost,
    replacementCost,
    netSavings,
    percentSaved,
    ratio,
    recommendation,
    costSnapshot,
    verdict,
    carbonKgSaved: symptom.carbonKgSaved,
    ewasteKgDiverted: symptom.ewasteKgDiverted,
    isHighHazard,
    diyAllowed,
    recommendedTier: effectiveTier,
  };
}

// ==========================================
// 5. Weighted Multi-Criteria Provider Matching (Sec 5.4)
// ==========================================

export function matchProviders(
  technicians: Technician[] = MOCK_TECHNICIANS,
  category: ApplianceCategory,
  userTierPreference?: ProviderTier | 'all',
  maxDistanceKm = 15,
  applianceId = '',
  hardGatedList = DEFAULT_ADMIN_CONFIG.hardGatedAppliances
): Technician[] {
  return matchProvidersWeighted(
    technicians,
    category,
    userTierPreference,
    maxDistanceKm,
    applianceId,
    hardGatedList
  );
}

export function matchProvidersWeighted(
  technicians: Technician[] = MOCK_TECHNICIANS,
  category: ApplianceCategory,
  userTierPreference?: ProviderTier | 'all',
  maxDistanceKm = 15,
  applianceId = '',
  hardGatedList = DEFAULT_ADMIN_CONFIG.hardGatedAppliances,
  weights = DEFAULT_ADMIN_CONFIG.matchWeights
): Technician[] {
  const isHardGated = Boolean(
    applianceId &&
      evaluateSafetyPolicy(applianceId, category, hardGatedList).isLocked
  );

  return technicians
    .filter((tech) => {
      // Hard Filter 1: Active & verified
      if (tech.active === false || tech.paused === true) return false;
      if (tech.verificationStatus && tech.verificationStatus !== 'verified') return false;
      if (tech.verified === false) return false;

      // Hard Filter 2: Supports category
      if (!tech.skills.includes(category)) return false;

      // Hard Filter 3: Hard-gated appliances strictly require verified independent_pro + electricallyQualified
      if (isHardGated) {
        const isElectricallyQualified = tech.electricallyQualified ?? tech.tier === 'independent_pro';
        if (tech.tier !== 'independent_pro' || !isElectricallyQualified) return false;
      }

      // Hard Filter 4: Within maximum radius
      const effectiveRadius = Math.min(maxDistanceKm, tech.serviceRadiusKm || maxDistanceKm);
      if (tech.distanceKm > effectiveRadius && tech.distanceKm > maxDistanceKm) return false;

      // Tier preference filter
      if (userTierPreference && userTierPreference !== 'all') {
        if (tech.tier !== userTierPreference) return false;
      }

      return true;
    })
    .map((tech) => {
      // Sec 5.4 exact 100-point scoring weights:
      // Skill & fault fit (30), Availability (20), Distance/Travel time (15),
      // Experience (15), Damped rating (10), Verification level (10)
      const hasCategorySkill = tech.skills.includes(category);
      const hasFaultTag = Boolean(
        applianceId &&
          tech.skillTags?.some((tag) =>
            tag.toLowerCase().includes(applianceId.replace('_', ' '))
          )
      );
      const skillFitScore = hasCategorySkill
        ? hasFaultTag
          ? weights.skillAndFaultFit
          : Math.round(weights.skillAndFaultFit * 0.85)
        : 0;

      const availabilityScore =
        tech.availability === 'Available Today'
          ? weights.availability
          : tech.availability === 'Next Day'
          ? Math.round(weights.availability * 0.7)
          : Math.round(weights.availability * 0.5);

      const distanceRatio = Math.max(0, 1 - tech.distanceKm / Math.max(1, maxDistanceKm));
      const distanceScore = distanceRatio * weights.distance;

      const repairsCount = tech.completedRepairs ?? tech.reviewsCount ?? 0;
      const experienceScore = Math.min(weights.experience, (repairsCount / 50) * weights.experience);

      // Damped Bayesian rating (shrinks low-review providers toward 3.8 prior)
      const dampedRating = (tech.rating * repairsCount + 3.8 * 5) / (repairsCount + 5);
      const ratingScore = (dampedRating / 5) * weights.rating;

      const vLevel = tech.verificationLevel || (tech.tier === 'repair_cafe' ? 'organisation_backed' : 'identity_skill');
      const verificationScore =
        vLevel === 'organisation_backed'
          ? weights.verificationLevel
          : vLevel === 'identity_skill'
          ? weights.verificationLevel * 0.85
          : weights.verificationLevel * 0.6;

      const matchScore = Math.round(
        skillFitScore +
          availabilityScore +
          distanceScore +
          experienceScore +
          ratingScore +
          verificationScore
      );

      const matchReasons: string[] = [];
      if (repairsCount > 0) {
        matchReasons.push(`Fixed ${repairsCount} appliances`);
      }
      matchReasons.push(`${tech.distanceKm} km`);
      if (tech.availability === 'Available Today') {
        matchReasons.push('Available today');
      } else {
        matchReasons.push(tech.availability);
      }
      if (isHardGated && (tech.electricallyQualified ?? tech.tier === 'independent_pro')) {
        matchReasons.push('Electrically qualified');
      }

      return {
        ...tech,
        matchScore,
        matchReasons,
      };
    })
    .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
}

// ==========================================
// 6. Spare Parts HV Guard & 5-Step Exchange (Sec 8)
// ==========================================

const FORBIDDEN_HV_KEYWORDS = [
  'microwave capacitor',
  'high voltage capacitor',
  'hv capacitor',
  'microwave transformer',
  'hv transformer',
  'magnetron',
  'high-voltage diode',
  'hv diode',
];

export function validateSparePartListing(part: {
  partName: string;
  specs?: string;
  compatibleAppliances?: string[];
  voltageRating?: string;
}): { isValid: boolean; reason?: string } {
  const combined = `${part.partName || ''} ${part.specs || ''} ${part.voltageRating || ''}`.toLowerCase();

  for (const forbidden of FORBIDDEN_HV_KEYWORDS) {
    if (combined.includes(forbidden)) {
      return {
        isValid: false,
        reason: `Safety Policy Violation: High-voltage components (${forbidden}) cannot be listed on the community spare-parts exchange due to lethal capacitor/transformer hazards.`,
      };
    }
  }

  // Also reject microwave high-voltage parts explicitly
  const isMicrowave = (part.compatibleAppliances || []).some((a) =>
    a.toLowerCase().includes('microwave')
  );
  if (isMicrowave && (combined.includes('capacitor') || combined.includes('transformer'))) {
    return {
      isValid: false,
      reason:
        'Safety Policy Violation: Microwave high-voltage capacitors and transformers cannot be listed on the Spare Parts Exchange.',
    };
  }

  return { isValid: true };
}

export function findCompatibleSpareParts(
  symptomCompatibleParts: string[],
  applianceId: string,
  inventory: SparePart[] = MOCK_PARTS_INVENTORY,
  maxDistanceKm = 15
): SparePart[] {
  return inventory.filter((part) => {
    if (part.status === 'withdrawn' || part.status === 'removed' || part.status === 'collected') {
      return false;
    }
    if (part.distanceKm > maxDistanceKm) return false;

    const directCompatible = (part.compatibleAppliances || []).includes(applianceId);
    if (directCompatible) return true;

    const searchTokens = symptomCompatibleParts.map((p) => p.toLowerCase());
    const partNameLower = (part.partName || '').toLowerCase();
    const specsLower = (part.specs || '').toLowerCase();

    return searchTokens.some((tok) => {
      const keywords = tok.split(' ').filter((w) => w.length > 3);
      return keywords.some((kw) => partNameLower.includes(kw) || specsLower.includes(kw));
    });
  });
}

export function reservePartStock(
  part: SparePart,
  repairRequestId: string,
  reservedBy: string,
  quantity = 1,
  reservedByName?: string
): SparePart & { success: boolean; updatedPart: SparePart; reservationId?: string; error?: string } {
  const hvCheck = validateSparePartListing(part);
  if (!hvCheck.isValid) {
    return { ...part, success: false, updatedPart: part, error: hvCheck.reason };
  }

  const currentAvailable =
    part.availableQuantity !== undefined ? part.availableQuantity : part.inStockCount;

  if (currentAvailable < quantity) {
    return {
      ...part,
      success: false,
      updatedPart: part,
      error: `Insufficient stock: requested ${quantity}, available ${currentAvailable}`,
    };
  }

  const reservationId = `res_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  const newReservation: PartReservationRecord = {
    reservationId,
    repairRequestId,
    reservedBy,
    reservedByName,
    quantity,
    status: 'pending_approval',
    donorConfirmed: false,
    collectorConfirmed: false,
    createdAt: now,
    expiresAt,
  };

  const newAvailable = currentAvailable - quantity;
  const updatedPart: SparePart = {
    ...part,
    availableQuantity: newAvailable,
    reservedQuantity: (part.reservedQuantity || 0) + quantity,
    inStockCount: newAvailable,
    status: newAvailable === 0 ? 'reserved' : part.status || 'available',
    activeReservations: [...(part.activeReservations || []), newReservation],
  };

  return { ...updatedPart, success: true, updatedPart, reservationId };
}

export function approvePartReservation(
  part: SparePart,
  reservationId: string,
  approve: boolean
): SparePart & { success: boolean; updatedPart: SparePart } {
  const existing = (part.activeReservations || []).find((r) => r.reservationId === reservationId);
  if (!existing) return { ...part, success: false, updatedPart: part };

  if (!approve) {
    return releasePartStock(part, reservationId);
  }

  const updatedReservations: PartReservationRecord[] = (part.activeReservations || []).map((r) =>
    r.reservationId === reservationId ? { ...r, status: 'approved' } : r
  );

  const updatedPart: SparePart = {
    ...part,
    activeReservations: updatedReservations,
  };

  return { ...updatedPart, success: true, updatedPart };
}

export function confirmPartCollection(
  part: SparePart,
  reservationId: string,
  side: 'donor' | 'collector'
): SparePart & { success: boolean; bothConfirmed: boolean; updatedPart: SparePart } {
  const existing = (part.activeReservations || []).find((r) => r.reservationId === reservationId);
  if (!existing) return { ...part, success: false, bothConfirmed: false, updatedPart: part };

  const updatedRes: PartReservationRecord = {
    ...existing,
    donorConfirmed: side === 'donor' ? true : existing.donorConfirmed,
    collectorConfirmed: side === 'collector' ? true : existing.collectorConfirmed,
  };
  const bothConfirmed = Boolean(updatedRes.donorConfirmed && updatedRes.collectorConfirmed);
  if (bothConfirmed) {
    updatedRes.status = 'collected';
  }

  const updatedPart: SparePart = {
    ...part,
    status: bothConfirmed && (part.availableQuantity ?? part.inStockCount) === 0 ? 'collected' : part.status,
    activeReservations: (part.activeReservations || []).map((r) =>
      r.reservationId === reservationId ? updatedRes : r
    ),
  };

  return { ...updatedPart, success: true, bothConfirmed, updatedPart };
}

export function releasePartStock(
  part: SparePart,
  reservationIdOrTicketId: string
): SparePart & { success: boolean; updatedPart: SparePart } {
  const existing = (part.activeReservations || []).find(
    (r) =>
      r.reservationId === reservationIdOrTicketId ||
      r.repairRequestId === reservationIdOrTicketId ||
      (r as any).ticketId === reservationIdOrTicketId
  );
  if (!existing) {
    return { ...part, success: false, updatedPart: part };
  }

  const updatedReservations = (part.activeReservations || []).filter(
    (r) => r.reservationId !== existing.reservationId
  );
  const currentAvailable =
    part.availableQuantity !== undefined ? part.availableQuantity : part.inStockCount;

  const updatedPart: SparePart = {
    ...part,
    availableQuantity: currentAvailable + existing.quantity,
    reservedQuantity: Math.max(0, (part.reservedQuantity || 0) - existing.quantity),
    inStockCount: currentAvailable + existing.quantity,
    status: 'available',
    activeReservations: updatedReservations,
  };

  return { ...updatedPart, success: true, updatedPart };
}

// ==========================================
// 7. Empirical LCA Impact Engine (Sec 15)
// ==========================================

export const APPLIANCE_EMISSIONS_REFERENCE: Record<string, ApplianceEmissionsMeta> = {
  ceiling_fan: {
    applianceId: 'ceiling_fan',
    referenceWeightKg: 3.8,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 6.4,
    lifecycleSource: 'ADEME Base Carbone & WEEE Life Cycle Study',
    methodologyVersion: 'revive-lca-v2.1',
  },
  table_fan: {
    applianceId: 'table_fan',
    referenceWeightKg: 2.5,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 5.8,
    lifecycleSource: 'ADEME Base Carbone',
    methodologyVersion: 'revive-lca-v2.1',
  },
  exhaust_fan: {
    applianceId: 'exhaust_fan',
    referenceWeightKg: 1.8,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 5.5,
    lifecycleSource: 'ADEME Base Carbone',
    methodologyVersion: 'revive-lca-v2.1',
  },
  room_heater: {
    applianceId: 'room_heater',
    referenceWeightKg: 4.2,
    weightConfidence: 'Empirical Dataset',
    manufacturingEmissionsKgCO2ePerKg: 7.2,
    lifecycleSource: 'Fraunhofer IZM Electronics Eco-Profile',
    methodologyVersion: 'revive-lca-v2.1',
  },
  washing_machine: {
    applianceId: 'washing_machine',
    referenceWeightKg: 65.0,
    weightConfidence: 'Manufacturer Spec',
    manufacturingEmissionsKgCO2ePerKg: 8.2,
    lifecycleSource: 'European Commission Ecodesign Preparatory Study ENER Lot 14',
    methodologyVersion: 'revive-lca-v2.1',
  },
  refrigerator: {
    applianceId: 'refrigerator',
    referenceWeightKg: 54.0,
    weightConfidence: 'Manufacturer Spec',
    manufacturingEmissionsKgCO2ePerKg: 9.1,
    lifecycleSource: 'European Commission Preparatory Study ENER Lot 13',
    methodologyVersion: 'revive-lca-v2.1',
  },
  air_conditioner: {
    applianceId: 'air_conditioner',
    referenceWeightKg: 42.0,
    weightConfidence: 'Manufacturer Spec',
    manufacturingEmissionsKgCO2ePerKg: 11.4,
    lifecycleSource: 'IPCC AR6 Working Group III / ASHRAE Standards',
    methodologyVersion: 'revive-lca-v2.1',
  },
  geyser: {
    applianceId: 'geyser',
    referenceWeightKg: 11.5,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 7.8,
    lifecycleSource: 'BEE India Domestic Water Heater LCA Standard',
    methodologyVersion: 'revive-lca-v2.1',
  },
  mixer_grinder: {
    applianceId: 'mixer_grinder',
    referenceWeightKg: 3.2,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 6.8,
    lifecycleSource: 'ADEME Small Household Equipment Dataset',
    methodologyVersion: 'revive-lca-v2.1',
  },
  microwave: {
    applianceId: 'microwave',
    referenceWeightKg: 13.8,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 8.9,
    lifecycleSource: 'University of Manchester Microwave LCA Study (Gallego-Schmid et al.)',
    methodologyVersion: 'revive-lca-v2.1',
  },
  induction_cooktop: {
    applianceId: 'induction_cooktop',
    referenceWeightKg: 2.8,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 9.5,
    lifecycleSource: 'Eco-costs Value Database',
    methodologyVersion: 'revive-lca-v2.1',
  },
  water_purifier: {
    applianceId: 'water_purifier',
    referenceWeightKg: 7.5,
    weightConfidence: 'Empirical Dataset',
    manufacturingEmissionsKgCO2ePerKg: 7.4,
    lifecycleSource: 'Water Quality Association Carbon Assessment',
    methodologyVersion: 'revive-lca-v2.1',
  },
  laptop: {
    applianceId: 'laptop',
    referenceWeightKg: 2.1,
    weightConfidence: 'Manufacturer Spec',
    manufacturingEmissionsKgCO2ePerKg: 85.0,
    lifecycleSource: 'Apple Environmental Reports / Dell Product Carbon Footprint',
    methodologyVersion: 'revive-lca-v2.1',
  },
  mobile_charger: {
    applianceId: 'mobile_charger',
    referenceWeightKg: 0.12,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 14.2,
    lifecycleSource: 'ADEME Charger Dataset',
    methodologyVersion: 'revive-lca-v2.1',
  },
  pc_monitor: {
    applianceId: 'pc_monitor',
    referenceWeightKg: 4.6,
    weightConfidence: 'Manufacturer Spec',
    manufacturingEmissionsKgCO2ePerKg: 38.0,
    lifecycleSource: 'ENERGY STAR Display Unit Carbon Matrix',
    methodologyVersion: 'revive-lca-v2.1',
  },
  extension_board: {
    applianceId: 'extension_board',
    referenceWeightKg: 0.65,
    weightConfidence: 'Measured',
    manufacturingEmissionsKgCO2ePerKg: 4.8,
    lifecycleSource: 'ADEME Cabling & Power Strips Profile',
    methodologyVersion: 'revive-lca-v2.1',
  },
};

export function getApplianceEmissionsMeta(applianceId: string): ApplianceEmissionsMeta {
  const meta = APPLIANCE_EMISSIONS_REFERENCE[applianceId];
  if (meta) return meta;

  return {
    applianceId,
    referenceWeightKg: 4.5,
    weightConfidence: 'Empirical Dataset',
    manufacturingEmissionsKgCO2ePerKg: 7.5,
    lifecycleSource: 'Aggregated Global E-Waste Monitor Baseline',
    methodologyVersion: 'revive-lca-v2.1',
  };
}

export function isVerifiedCompletedRepair(t: RepairTicket): boolean {
  if (t.providerReported || t.customerConfirmation?.providerReported) return false;
  return (
    t.status === 'completed' ||
    t.status === 'customer_confirmed' ||
    t.status === 'repaired' ||
    t.status === 'closed'
  );
}

/**
 * Specification Section 15 impact calculator:
 * Filters to verified completed repairs with disposal intent ('replace' or 'discard'),
 * computing E-waste = sum(w_i), Savings = sum(R_i - C_i), CO2e avoided = sum(EF_i * yearsExtended / expectedLifespan).
 */
export function calculateSpecImpactMetrics(
  tickets: RepairTicket[],
  options: { requireExplicitDisposalIntent?: boolean; parts?: SparePart[] } = {}
): {
  repairsVerified: number;
  providerReportedCount: number;
  ewasteDivertedKg: number;
  savingsINR: number;
  co2eAvoidedKg: number;
  partsReused: number;
  medianDaysToCompletion: number;
  unrepairableSharePct: number;
  isEstimate: true;
} {
  const requireIntent = options.requireExplicitDisposalIntent ?? true;

  const verifiedAll = tickets.filter(isVerifiedCompletedRepair);
  const providerReportedCount = tickets.filter(
    (t) => t.providerReported || t.customerConfirmation?.providerReported
  ).length;

  const eligibleV = verifiedAll.filter((t) => {
    if (!requireIntent) return true;
    // If ticket explicitly recorded disposalIntent, require 'replace' or 'discard'; if undefined on legacy seed without intent field, exclude when strict
    return t.disposalIntent === 'replace' || t.disposalIntent === 'discard';
  });

  let ewaste = 0;
  let savings = 0;
  let co2e = 0;
  let partsReused = 0;
  const durationsDays: number[] = [];

  for (const t of eligibleV) {
    const meta = getApplianceEmissionsMeta(t.applianceId);
    const app = getApplianceById(t.applianceId);
    const expectedLifespan = app?.typicalLifespanYears || 8;
    const yearsExtended = Math.max(
      1,
      Math.round(expectedLifespan * 0.4)
    );
    const embodiedEF = meta.referenceWeightKg * meta.manufacturingEmissionsKgCO2ePerKg;

    const actualCost = t.completionDetails?.totalCost ?? t.estimatedCost ?? 0;
    const replacementPrice = t.replacementCost || app?.symptoms[0]?.replacementCost || 0;

    ewaste += meta.referenceWeightKg;
    savings += Math.max(0, replacementPrice - actualCost);
    co2e += embodiedEF * (yearsExtended / expectedLifespan);

    if (t.matchedSparePart || t.reusedPartId || (t.completionDetails?.partsReplaced?.length || 0) > 0) {
      partsReused += 1;
    }

    if (t.createdAt && t.completionDetails?.completedAt) {
      const startMs = Date.parse(t.createdAt);
      const endMs = Date.parse(t.completionDetails.completedAt);
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
        durationsDays.push(Math.max(0.2, (endMs - startMs) / (1000 * 60 * 60 * 24)));
      }
    }
  }

  // Also add collected parts from spare parts inventory if passed
  if (options.parts) {
    const collectedParts = options.parts.filter((p) => p.status === 'collected').length;
    partsReused = Math.max(partsReused, collectedParts);
  }

  durationsDays.sort((a, b) => a - b);
  const medianDaysToCompletion =
    durationsDays.length > 0
      ? Math.round(durationsDays[Math.floor(durationsDays.length / 2)] * 10) / 10
      : 1.5;

  const unrepairableCount = tickets.filter((t) => t.status === 'unrepairable').length;
  const unrepairableSharePct =
    tickets.length > 0 ? Math.round((unrepairableCount / tickets.length) * 1000) / 10 : 0;

  return {
    repairsVerified: eligibleV.length,
    providerReportedCount,
    ewasteDivertedKg: Math.round(ewaste * 10) / 10,
    savingsINR: Math.round(savings),
    co2eAvoidedKg: Math.round(co2e * 10) / 10,
    partsReused,
    medianDaysToCompletion,
    unrepairableSharePct,
    isEstimate: true,
  };
}

export function calculateVerifiedEnvironmentalImpact(tickets: RepairTicket[]): {
  verifiedCompletedCount: number;
  completedRepairsCount: number;
  totalWeightDivertedKg: number;
  ewasteDivertedKg: number;
  totalEmissionsSavedKgCO2e: number;
  co2AbatedKg: number;
  totalMoneySavedINR: number;
  byCategory: Record<ApplianceCategory, { weightKg: number; count: number }>;
} {
  const completed = tickets.filter(
    (t) =>
      !t.providerReported &&
      (t.status === 'repaired' ||
        t.status === 'customer_confirmed' ||
        t.status === 'completed' ||
        t.status === 'closed') &&
      (!t.disposalIntent || t.disposalIntent === 'replace' || t.disposalIntent === 'discard')
  );

  let totalWeight = 0;
  let totalEmissions = 0;
  let totalSavings = 0;

  const byCategory: Record<ApplianceCategory, { weightKg: number; count: number }> = {
    climate_airflow: { weightKg: 0, count: 0 },
    large_appliances: { weightKg: 0, count: 0 },
    kitchen_electronics: { weightKg: 0, count: 0 },
    personal_it: { weightKg: 0, count: 0 },
  };

  for (const t of completed) {
    const meta = getApplianceEmissionsMeta(t.applianceId);
    totalWeight += meta.referenceWeightKg;
    totalEmissions += meta.referenceWeightKg * meta.manufacturingEmissionsKgCO2ePerKg;
    totalSavings += t.estimatedSavings || 0;

    if (byCategory[t.category]) {
      byCategory[t.category].weightKg += meta.referenceWeightKg;
      byCategory[t.category].count += 1;
    }
  }

  return {
    verifiedCompletedCount: completed.length,
    completedRepairsCount: completed.length,
    totalWeightDivertedKg: Math.round(totalWeight * 10) / 10,
    ewasteDivertedKg: Math.round(totalWeight * 10) / 10,
    totalEmissionsSavedKgCO2e: Math.round(totalEmissions * 10) / 10,
    co2AbatedKg: Math.round(totalEmissions * 10) / 10,
    totalMoneySavedINR: totalSavings,
    byCategory,
  };
}

export function calculatePotentialEnvironmentalImpact(tickets: RepairTicket[]): {
  pipelineCount: number;
  totalTicketsCount: number;
  potentialWeightDivertedKg: number;
  potentialEwasteKg: number;
  potentialEmissionsSavedKgCO2e: number;
  potentialCo2Kg: number;
  potentialMoneySavedINR: number;
} {
  let totalWeight = 0;
  let totalEmissions = 0;
  let totalSavings = 0;

  for (const t of tickets) {
    const meta = getApplianceEmissionsMeta(t.applianceId);
    totalWeight += meta.referenceWeightKg;
    totalEmissions += meta.referenceWeightKg * meta.manufacturingEmissionsKgCO2ePerKg;
    totalSavings += t.estimatedSavings || 0;
  }

  const roundedWeight = Math.round(totalWeight * 10) / 10;
  const roundedEmissions = Math.round(totalEmissions * 10) / 10;

  return {
    pipelineCount: tickets.length,
    totalTicketsCount: tickets.length,
    potentialWeightDivertedKg: roundedWeight,
    potentialEwasteKg: roundedWeight,
    potentialEmissionsSavedKgCO2e: roundedEmissions,
    potentialCo2Kg: roundedEmissions,
    potentialMoneySavedINR: totalSavings,
  };
}

// ==========================================
// 8. Cryptographic Repair Passport Integrity (SHA-256 + Deterministic Canonical Digest)
// ==========================================

export function generateCanonicalPassportString(payload: {
  certificateCode?: string;
  ticketNumber?: string;
  ticketId?: string;
  applianceName?: string;
  repairDate?: string;
  completedAt?: string;
  faultDescription?: string;
  workSummary?: string;
  partsUsed?: string[];
  totalCost?: number;
  technicianName?: string;
  previousRecordHash?: string;
}): string {
  const certCode = (payload.certificateCode || `CERT-${payload.ticketNumber || payload.ticketId || 'TKT'}`).trim();
  const tktNum = (payload.ticketNumber || payload.ticketId || 'UNKNOWN').trim();
  const appName = (payload.applianceName || 'APPLIANCE').trim();
  const date = (payload.repairDate || payload.completedAt || new Date().toISOString()).trim();
  const prevHash = (payload.previousRecordHash || 'GENESIS_RECORD_000').trim();
  const parts = (payload.partsUsed || []).join(';');

  return [
    'REVIVE-PASSPORT-V2',
    `CERT:${certCode}`,
    `TICKET:${tktNum}`,
    `APPLIANCE:${appName}`,
    `DATE:${date}`,
    `PARTS:${parts}`,
    `PREV:${prevHash}`,
  ].join('|');
}

/**
 * Pure synchronous SHA-256 hex digest (FIPS 180-4) so canonical hashing works identically in Browser, Express, and Node test runner.
 */
export function computeSha256Hex(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let input = ascii + '\x80';
  while ((input.length % 64) - 56) input += '\x00';
  for (let i = 0; i < input.length; i++) {
    const j = input.charCodeAt(i);
    if (j >> 8) {
      // encode UTF-8 fallback byte
      words[i >> 2] |= (j & 0xff) << (((3 - i) % 4) * 8);
    } else {
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15],
        w2 = w[i - 2];
      const a = hash[0],
        e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export function generateSimpleHash(input: string): string {
  return computeSha256Hex(input);
}

export function verifyPassportRecordIntegrity(
  payload: {
    certificateCode?: string;
    ticketNumber?: string;
    ticketId?: string;
    applianceName?: string;
    repairDate?: string;
    completedAt?: string;
    faultDescription?: string;
    workSummary?: string;
    partsUsed?: string[];
    totalCost?: number;
    technicianName?: string;
    previousRecordHash?: string;
  },
  claimedFingerprint: string
): boolean {
  if (!claimedFingerprint) return false;
  const canonical = generateCanonicalPassportString(payload);
  const expected = generateSimpleHash(canonical);
  return claimedFingerprint === expected;
}

export function filterProvidersForMap(
  technicians: Technician[],
  origin: { lat: number; lng: number },
  maxRadiusKm: number,
  selectedTier: ProviderTier | 'all' = 'all',
  selectedCategory: ApplianceCategory | 'all' = 'all'
): Array<Technician & { distanceKm: number }> {
  return technicians
    .filter(
      (t) =>
        (t.verificationStatus ? t.verificationStatus === 'verified' : t.verified) &&
        t.active !== false &&
        !t.paused
    )
    .map((tech) => ({
      ...tech,
      distanceKm: computeHaversineKm(origin.lat, origin.lng, tech.lat, tech.lng),
    }))
    .filter((tech) => {
      if (selectedTier !== 'all' && tech.tier !== selectedTier) return false;
      if (selectedCategory !== 'all' && !tech.skills.includes(selectedCategory)) return false;
      if (tech.distanceKm > maxRadiusKm) return false;
      return true;
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

// ==========================================
// 9. DIY Google Search Grounding Safety & Source Normalization
// ==========================================

const LETHAL_DIY_QUERY_KEYWORDS = [
  'microwave',
  'magnetron',
  'high voltage capacitor',
  'hv capacitor',
  'hv transformer',
  'microwave transformer',
  'geyser',
  'water heater immersion',
  'immersion element',
  'immersion rod',
];

export function checkDiyQuerySafety(
  query: string,
  applianceId?: string,
  hardGatedList: string[] = DEFAULT_ADMIN_CONFIG.hardGatedAppliances
): { blocked: boolean; reason?: string; matchedKeyword?: string } {
  if (applianceId) {
    const policy = evaluateSafetyPolicy(applianceId, undefined, hardGatedList);
    if (policy.isLocked) {
      return {
        blocked: true,
        reason: policy.warningMessage,
        matchedKeyword: applianceId,
      };
    }
  }

  const normalized = (query || '').toLowerCase();
  for (const term of hardGatedList) {
    const lowerTerm = term.toLowerCase();
    if (lowerTerm && normalized.includes(lowerTerm)) {
      const policy = evaluateSafetyPolicy(lowerTerm, undefined, hardGatedList);
      return {
        blocked: true,
        reason: policy.warningMessage,
        matchedKeyword: term,
      };
    }
  }

  for (const keyword of LETHAL_DIY_QUERY_KEYWORDS) {
    if (normalized.includes(keyword)) {
      return {
        blocked: true,
        reason:
          'CRITICAL LETHAL ELECTRICAL HAZARD: Microwave high-voltage circuits (>2,000V) and pressurized geyser immersion elements are hard-gated. DIY teardown instructions are blocked — book an Electrically Qualified Pro instead.',
        matchedKeyword: keyword,
      };
    }
  }

  return { blocked: false };
}

export interface GroundedWebSource {
  title: string;
  url: string;
  domain: string;
}

export function extractGroundingSources(groundingMetadata: any): {
  sources: GroundedWebSource[];
  searchQueries: string[];
} {
  const rawChunks = Array.isArray(groundingMetadata?.groundingChunks)
    ? groundingMetadata.groundingChunks
    : [];

  const seenUrls = new Set<string>();
  const sources: GroundedWebSource[] = [];

  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri;
    if (typeof uri !== 'string' || !/^https?:\/\//i.test(uri)) continue;
    if (seenUrls.has(uri)) continue;
    seenUrls.add(uri);

    let domain = '';
    try {
      domain = new URL(uri).hostname.replace(/^www\./, '');
    } catch {
      domain = '';
    }

    const title =
      typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
        ? chunk.web.title.trim()
        : domain || 'Web Source';

    sources.push({ title, url: uri, domain });
  }

  const rawQueries: unknown[] = Array.isArray(groundingMetadata?.webSearchQueries)
    ? groundingMetadata.webSearchQueries
    : [];
  const searchQueries: string[] = Array.from(
    new Set(
      rawQueries
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        .map((q) => q.trim())
    )
  );

  return { sources, searchQueries };
}

// ==========================================
// 10. iFixit API 2.0 Normalizers & Shopping Part Parser
// ==========================================

export interface IfixitGuideSummary {
  guideId: number;
  title: string;
  category: string;
  subject: string;
  difficulty: string;
  summary: string;
  timeRequiredMinutes: number;
  imageUrl?: string;
  url: string;
}

export interface IfixitPartRef {
  text: string;
  quantity: number;
  url?: string;
  slug?: string | null;
  wikiTitle?: string;
  thumbnail?: string;
  isOptional: boolean;
  notes?: string | null;
}

export interface IfixitGuideStep {
  stepNumber: number;
  title: string;
  lines: string[];
  imageUrls: string[];
}

export interface IfixitGuideDetail extends IfixitGuideSummary {
  timeRequired: string;
  introduction: string;
  conclusion: string;
  parts: IfixitPartRef[];
  tools: IfixitPartRef[];
  steps: IfixitGuideStep[];
}

export interface IfixitShoppingPart {
  slug: string;
  name: string;
  mpn?: string;
  brand?: string;
  description?: string;
  price?: number;
  priceCurrency?: string;
  availability?: string;
  inStock?: boolean;
  ratingValue?: number;
  reviewCount?: number;
  imageUrl?: string;
  storeUrl: string;
  compatibleDevices: string[];
  sourceGuideId?: number;
  sourceGuideTitle?: string;
}

export function sanitizeIfixitProductSlug(urlOrSlug: string): string | null {
  const trimmed = (urlOrSlug || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.hostname !== 'www.ifixit.com' &&
        parsed.hostname !== 'ifixit.com'
      ) {
        return null;
      }
      const match = parsed.pathname.match(/^\/products\/([a-zA-Z0-9-]+)\/?$/);
      if (!match) return null;
      candidate = match[1];
    } catch {
      return null;
    }
  }

  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{1,120}$/.test(candidate)) {
    return null;
  }
  return candidate;
}

export function stripIfixitMarkup(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\[br\]/gi, ' ')
    .replace(/'''([^']+)'''/g, '$1')
    .replace(/''([^']+)''/g, '$1')
    .replace(/\[\[[^|\]]+\|([^|\]]+)(?:\|[^\]]*)?\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeIfixitGuideSummary(raw: any): IfixitGuideSummary | null {
  const guideId = Number(raw?.guideid ?? raw?.guideId);
  if (!Number.isFinite(guideId) || guideId <= 0) return null;

  const title = stripIfixitMarkup(String(raw?.title || '').trim()) || `iFixit Guide #${guideId}`;
  const timeSec = Number(raw?.time_required_max || 0);
  const timeRequiredMinutes = timeSec > 0 ? Math.max(5, Math.round(timeSec / 60)) : 20;
  const imageObj = raw?.image;
  const imageUrl =
    typeof imageObj === 'string'
      ? imageObj
      : imageObj?.medium || imageObj?.standard || imageObj?.thumbnail || undefined;

  const rawUrl = typeof raw?.url === 'string' && /^https:\/\/www\.ifixit\.com\//i.test(raw.url)
    ? raw.url
    : `https://www.ifixit.com/Guide/repair/${guideId}`;

  return {
    guideId,
    title,
    category: String(raw?.category || 'Electronics').trim(),
    subject: String(raw?.subject || 'Component').trim(),
    difficulty: String(raw?.difficulty || 'Moderate').trim(),
    summary: stripIfixitMarkup(String(raw?.summary || '')),
    timeRequiredMinutes,
    imageUrl,
    url: rawUrl,
  };
}

export function normalizeIfixitGuideDetail(raw: any): IfixitGuideDetail | null {
  const base = normalizeIfixitGuideSummary(raw);
  if (!base) return null;

  const mapItem = (item: any): IfixitPartRef => {
    const url = typeof item?.url === 'string' ? item.url : undefined;
    return {
      text: String(item?.text || item?.wiki_title || 'Component').trim(),
      quantity: Math.max(1, Number(item?.quantity || 1)),
      url,
      slug: url ? sanitizeIfixitProductSlug(url) : null,
      wikiTitle: typeof item?.wiki_title === 'string' ? item.wiki_title : undefined,
      thumbnail: typeof item?.thumbnail === 'string' ? item.thumbnail : undefined,
      isOptional: Boolean(item?.isoptional),
      notes: typeof item?.notes === 'string' ? item.notes : null,
    };
  };

  const parts: IfixitPartRef[] = Array.isArray(raw?.parts) ? raw.parts.map(mapItem) : [];
  const tools: IfixitPartRef[] = Array.isArray(raw?.tools) ? raw.tools.map(mapItem) : [];

  const rawSteps = Array.isArray(raw?.steps) ? raw.steps : [];
  const steps: IfixitGuideStep[] = rawSteps.map((st: any, index: number) => {
    const lines = Array.isArray(st?.lines)
      ? st.lines
          .map((l: any) => stripIfixitMarkup(String(l?.text_raw || '')))
          .filter((txt: string) => txt.length > 0)
      : [];
    const mediaList = Array.isArray(st?.media?.data) ? st.media.data : [];
    const imageUrls = mediaList
      .map((m: any) => m?.medium || m?.standard || m?.thumbnail)
      .filter((u: unknown): u is string => typeof u === 'string' && /^https:\/\//i.test(u));

    return {
      stepNumber: Number(st?.orderby ?? index + 1),
      title: stripIfixitMarkup(String(st?.title || '')) || `Step ${index + 1}`,
      lines,
      imageUrls,
    };
  });

  return {
    ...base,
    timeRequired: String(raw?.time_required || `${base.timeRequiredMinutes} mins`),
    introduction: stripIfixitMarkup(String(raw?.introduction_raw || base.summary || '')),
    conclusion: stripIfixitMarkup(String(raw?.conclusion_raw || '')),
    parts,
    tools,
    steps,
  };
}

export function extractIfixitProductJsonLd(
  html: string,
  fallbackSlug: string
): IfixitShoppingPart | null {
  const safeSlug = sanitizeIfixitProductSlug(fallbackSlug);
  if (!safeSlug || !html) return null;

  const matches = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1]);
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      const product = candidates.find((c) => c && c['@type'] === 'Product');
      if (!product) continue;

      const offerRaw = Array.isArray(product.offers) ? product.offers[0] : product.offers;
      const numericPrice = offerRaw?.price !== undefined ? Number(offerRaw.price) : undefined;
      const availabilityStr = typeof offerRaw?.availability === 'string' ? offerRaw.availability : '';
      const inStock = availabilityStr
        ? availabilityStr.toLowerCase().includes('instock')
        : undefined;

      const compatRaw = Array.isArray(product.isAccessoryOrSparePartFor)
        ? product.isAccessoryOrSparePartFor
        : product.isAccessoryOrSparePartFor
        ? [product.isAccessoryOrSparePartFor]
        : [];
      const compatibleDevices = compatRaw
        .map((d: any) => String(d?.name || '').trim())
        .filter((n: string) => n.length > 0);

      const images = Array.isArray(product.image)
        ? product.image
        : product.image
        ? [product.image]
        : [];

      const storeUrl =
        typeof product.url === 'string' && /^https:\/\/www\.ifixit\.com\/products\//i.test(product.url)
          ? product.url
          : `https://www.ifixit.com/products/${safeSlug}`;

      return {
        slug: safeSlug,
        name: String(product.name || safeSlug).trim(),
        mpn: typeof product.mpn === 'string' ? product.mpn : typeof product.sku === 'string' ? product.sku : undefined,
        brand: typeof product.brand?.name === 'string' ? product.brand.name : 'iFixit',
        description: stripIfixitMarkup(String(product.description || '')),
        price: numericPrice !== undefined && Number.isFinite(numericPrice) ? numericPrice : undefined,
        priceCurrency: typeof offerRaw?.priceCurrency === 'string' ? offerRaw.priceCurrency : 'USD',
        availability: inStock === true ? 'In Stock' : inStock === false ? 'Out of Stock' : 'Check Store',
        inStock,
        ratingValue:
          product.aggregateRating?.ratingValue !== undefined
            ? Number(product.aggregateRating.ratingValue)
            : undefined,
        reviewCount:
          product.aggregateRating?.reviewCount !== undefined
            ? Number(product.aggregateRating.reviewCount)
            : undefined,
        imageUrl: typeof images[0] === 'string' ? images[0] : undefined,
        storeUrl,
        compatibleDevices,
      };
    } catch {
      // Ignore malformed ld+json block and continue
    }
  }

  return null;
}

// ==========================================
// 11. Spare-Part Lifecycle State Machine (Single Source of Truth)
// ==========================================

export type PartLifecycleState =
  | 'available'
  | 'reserved'
  | 'approved'
  | 'collected'
  | 'released'
  | 'withdrawn'
  | 'removed';

export const PART_TRANSITIONS: Record<PartLifecycleState, PartLifecycleState[]> = {
  available: ['reserved', 'withdrawn', 'removed'],
  reserved: ['approved', 'released', 'available', 'removed'],
  approved: ['collected', 'released', 'available', 'removed'],
  collected: [],
  released: ['available', 'withdrawn', 'removed'],
  withdrawn: ['available', 'removed'],
  removed: [],
};

export function isValidPartTransition(
  from: PartLifecycleState,
  to: PartLifecycleState
): boolean {
  const allowed = PART_TRANSITIONS[from];
  return Array.isArray(allowed) ? allowed.includes(to) : false;
}

// ==========================================
// 12. Nominatim Geocoding Normalizer & Outbound Throttle
// ==========================================

export interface NominatimSearchResult {
  placeId: string;
  description: string;
  lat: number;
  lng: number;
}

export function normalizeNominatimResults(
  raw: unknown,
  fallbackQuery = ''
): NominatimSearchResult[] {
  if (!Array.isArray(raw)) return [];
  const results: NominatimSearchResult[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const lat = parseFloat(String(item.lat ?? ''));
    const lng = parseFloat(String(item.lon ?? item.lng ?? ''));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    const placeId = String(item.place_id ?? item.placeId ?? `${lat.toFixed(4)}_${lng.toFixed(4)}`);
    const rawDesc = String(item.display_name ?? item.description ?? fallbackQuery).trim();
    const description = rawDesc || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    results.push({ placeId, description, lat, lng });
  }
  return results;
}

/**
 * Serializes async tasks with at least `minIntervalMs` between task starts (e.g. Nominatim 1 req/s).
 */
export function createThrottledRunner(minIntervalMs = 1000) {
  let queue: Promise<void> = Promise.resolve();
  let lastStartMs = 0;

  return function run<T>(task: () => Promise<T>): Promise<T> {
    const resultPromise = new Promise<T>((resolve, reject) => {
      queue = queue.then(async () => {
        const elapsed = Date.now() - lastStartMs;
        const waitMs = Math.max(0, minIntervalMs - elapsed);
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
        lastStartMs = Date.now();
        try {
          resolve(await task());
        } catch (err) {
          reject(err);
        }
      });
    });
    return resultPromise;
  };
}

// ==========================================
// 13. Multimodal Photo Validation & Offline Guide Safety
// ==========================================

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_TRIAGE_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_TRIAGE_PHOTOS = 5;

export interface ParsedImageDataUrl {
  valid: boolean;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data?: string;
  byteLength?: number;
  error?: string;
}

/**
 * Validates a base64 image data URL for multimodal AI triage.
 * Enforces MIME allowlist, size limit, and magic-byte header verification.
 */
export function parseAndValidateImageDataUrl(raw: unknown): ParsedImageDataUrl {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Photo must be a valid base64 data URL string.' };
  }
  const match = raw.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { valid: false, error: 'Only base64-encoded JPEG, PNG, or WEBP photos are permitted.' };
  }

  const mimeType = match[1] as 'image/jpeg' | 'image/png' | 'image/webp';
  const base64Data = match[2];
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return { valid: false, error: 'Unsupported image MIME type.' };
  }

  const padding = base64Data.endsWith('==') ? 2 : base64Data.endsWith('=') ? 1 : 0;
  const byteLength = Math.floor((base64Data.length * 3) / 4) - padding;
  if (byteLength <= 0 || byteLength > MAX_TRIAGE_PHOTO_BYTES) {
    return { valid: false, error: 'Image exceeds the 2 MB size limit.' };
  }

  // Verify base64 magic-byte prefix for JPEG, PNG, and WEBP (RIFF....WEBP)
  const prefix = base64Data.slice(0, 16);
  if (mimeType === 'image/jpeg' && !prefix.startsWith('/9j/')) {
    return { valid: false, error: 'Invalid JPEG image signature.' };
  }
  if (mimeType === 'image/png' && !prefix.startsWith('iVBORw0KGgo')) {
    return { valid: false, error: 'Invalid PNG image signature.' };
  }
  if (mimeType === 'image/webp' && !prefix.startsWith('UklGR')) {
    return { valid: false, error: 'Invalid WEBP image signature.' };
  }

  return {
    valid: true,
    mimeType,
    base64Data,
    byteLength,
  };
}

/**
 * Ensures hard-gated lethal-voltage guides can never be cached in IndexedDB for offline teardown.
 */
export function isOfflineGuideSafe(
  title: string,
  applianceId?: string,
  hardGatedList: string[] = DEFAULT_ADMIN_CONFIG.hardGatedAppliances
): boolean {
  const check = checkDiyQuerySafety(title, applianceId, hardGatedList);
  return !check.blocked;
}
