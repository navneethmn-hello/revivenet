import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  calculateCostBenefit,
  checkSafetyGating,
  matchProviders,
  findCompatibleSpareParts,
  getApplianceById,
  isValidStateTransition,
  canActorTransitionStatus,
  maskCustomerPII,
  redactTicketLocationForViewer,
  evaluateSafetyPolicy,
  calculateVerifiedEnvironmentalImpact,
  calculatePotentialEnvironmentalImpact,
  calculateSpecImpactMetrics,
  generateCanonicalPassportString,
  generateSimpleHash,
  computeSha256Hex,
  verifyPassportRecordIntegrity,
  reservePartStock,
  approvePartReservation,
  confirmPartCollection,
  releasePartStock,
  validateSparePartListing,
  matchProvidersWeighted,
  encodeGeohash,
  geohashBoundsForRadius,
  roundCoordinates2Decimals,
  roundCoordinates500m,
  computeHaversineKm,
  filterProvidersForMap,
  isWithinRadiusKm,
  getCostBenefitRecommendation,
  checkDiyQuerySafety,
  extractGroundingSources,
  sanitizeIfixitProductSlug,
  stripIfixitMarkup,
  normalizeIfixitGuideSummary,
  normalizeIfixitGuideDetail,
  extractIfixitProductJsonLd,
  isValidPartTransition,
  normalizeNominatimResults,
  createThrottledRunner,
  geohashQueryRangesForRadius,
  parseAndValidateImageDataUrl,
  isOfflineGuideSafe,
} from './repairLogic';
import { MOCK_TECHNICIANS, MOCK_PARTS_INVENTORY } from './repairDatabase';
import type { RepairTicket, SparePart } from '../types';

test('Cost-benefit calculation for Mixer Grinder + Burnt smell', () => {
  const result = calculateCostBenefit('mixer_grinder', 'mg_burnt_smell');
  assert.ok(result !== null, 'Result should exist');
  assert.equal(result.appliance.name, 'Mixer Grinder');
  assert.equal(result.symptom.name, 'Burnt smell & heavy sparking');
  assert.equal(result.avgPartCost, 225);
  assert.equal(result.totalRepairCost, 425);
  assert.equal(result.replacementCost, 3200);
  assert.equal(result.netSavings, 2775);
  assert.ok(result.verdict.includes('Repairing this saves you roughly ₹2,775'));
  assert.equal(result.isHighHazard, false);
  assert.equal(result.diyAllowed, true);
  assert.equal(result.recommendation, 'Repair'); // ratio = 425/3200 = 0.133 < 0.4
});

test('Cost-benefit engine applies 0.4 and 0.7 thresholds accurately', () => {
  assert.equal(getCostBenefitRecommendation(0.25), 'Repair');
  assert.equal(getCostBenefitRecommendation(0.39), 'Repair');
  assert.equal(getCostBenefitRecommendation(0.4), 'Consider');
  assert.equal(getCostBenefitRecommendation(0.7), 'Consider');
  assert.equal(getCostBenefitRecommendation(0.71), 'Replace');
  assert.equal(getCostBenefitRecommendation(0.75), 'Replace');
});

test('Safety gating disables DIY for lethal hazard appliances (Microwave & Geyser)', () => {
  const microwave = getApplianceById('microwave')!;
  assert.ok(microwave, 'Microwave exists');
  const mwGating = checkSafetyGating(microwave);
  assert.equal(mwGating.isLocked, true);
  assert.equal(mwGating.severity, 'lethal_hazard');

  const geyser = getApplianceById('geyser')!;
  assert.ok(geyser, 'Geyser exists');
  const geyserGating = checkSafetyGating(geyser);
  assert.equal(geyserGating.isLocked, true);
  assert.equal(geyserGating.severity, 'lethal_hazard');

  const mwResult = calculateCostBenefit('microwave', 'mw_no_heat')!;
  assert.equal(mwResult.isHighHazard, true);
  assert.equal(mwResult.diyAllowed, false);
  assert.equal(mwResult.recommendedTier, 'independent_pro');
});

test('Safety gating allows DIY for safe appliances (Table fan, Mixer grinder)', () => {
  const tableFan = getApplianceById('table_fan')!;
  const fanGating = checkSafetyGating(tableFan);
  assert.equal(fanGating.isLocked, false);
  assert.equal(fanGating.severity, 'safe');

  const fanResult = calculateCostBenefit('table_fan', 'tf_stuck_blade')!;
  assert.equal(fanResult.isHighHazard, false);
  assert.equal(fanResult.diyAllowed, true);
});

test('Tiered provider matchmaking filters by appliance category and distance', () => {
  const kitchenTechs = matchProviders(MOCK_TECHNICIANS, 'kitchen_electronics', 'all', 5);
  assert.ok(kitchenTechs.length >= 2, 'Should match multiple technicians');
  for (const tech of kitchenTechs) {
    assert.ok(tech.skills.includes('kitchen_electronics'));
    assert.ok(tech.distanceKm <= 5);
  }

  const volunteers = matchProviders(MOCK_TECHNICIANS, 'kitchen_electronics', 'volunteer', 5);
  assert.ok(volunteers.length > 0);
  for (const v of volunteers) {
    assert.equal(v.tier, 'volunteer');
  }
});

test('Hard-gated matching blocks volunteers & non-electrically-qualified pros for microwave/geyser', () => {
  const mwTechs = matchProvidersWeighted(MOCK_TECHNICIANS, 'kitchen_electronics', 'all', 15, 'microwave');
  assert.ok(mwTechs.length > 0);
  for (const t of mwTechs) {
    assert.equal(t.tier, 'independent_pro', 'Only independent_pro should pass hard gate');
    assert.notEqual(t.electricallyQualified, false);
  }

  // Unverified providers are filtered out
  const withUnverified = MOCK_TECHNICIANS.map((t, idx) =>
    idx === 0 ? { ...t, verified: false, verificationStatus: 'pending' as const } : t
  );
  const filtered = matchProvidersWeighted(withUnverified, 'kitchen_electronics', 'all', 15);
  assert.ok(!filtered.some((t) => t.id === MOCK_TECHNICIANS[0].id));
});

test('Spare parts inventory finds compatible parts for ceiling fan grinding symptom', () => {
  const cf = getApplianceById('ceiling_fan')!;
  const grindingSymptom = cf.symptoms.find((s) => s.id === 'cf_grinding_noise')!;
  const compatible = findCompatibleSpareParts(grindingSymptom.compatiblePartNames, 'ceiling_fan', MOCK_PARTS_INVENTORY);
  assert.ok(compatible.length > 0);
  assert.ok(compatible.some((p) => p.partCode === 'BRG-6201Z'));
});

test('Spare parts safety ban blocks high-voltage microwave capacitors and transformers', () => {
  const badCap = validateSparePartListing({
    partName: 'Microwave High Voltage Capacitor 2100V',
    specs: '1.05 uF',
    compatibleAppliances: ['microwave'],
  });
  assert.equal(badCap.isValid, false);

  const badXfmr = validateSparePartListing({
    partName: 'HV Transformer 2200V',
    specs: 'Step up magnetron supply',
    compatibleAppliances: ['microwave'],
  });
  assert.equal(badXfmr.isValid, false);

  const goodPart = validateSparePartListing({
    partName: '6201z Fan Bearing',
    specs: 'Sealed steel bearing',
    compatibleAppliances: ['ceiling_fan'],
  });
  assert.equal(goodPart.isValid, true);
});

test('State Machine & Role Guards: validates Section 6.1 and legacy transitions', () => {
  // Spec Section 6.1 transitions
  assert.equal(isValidStateTransition('draft', 'submitted'), true);
  assert.equal(isValidStateTransition('submitted', 'offered'), true);
  assert.equal(isValidStateTransition('offered', 'accepted'), true);
  assert.equal(isValidStateTransition('accepted', 'scheduled'), true);
  assert.equal(isValidStateTransition('scheduled', 'in_progress'), true);
  assert.equal(isValidStateTransition('in_progress', 'awaiting_confirmation'), true);
  assert.equal(isValidStateTransition('awaiting_confirmation', 'completed'), true);
  assert.equal(isValidStateTransition('in_progress', 'unrepairable'), true);

  // Forbidden state skipping
  assert.equal(isValidStateTransition('draft', 'completed'), false);
  assert.equal(isValidStateTransition('submitted', 'completed'), false);
  assert.equal(isValidStateTransition('completed', 'in_progress'), false);
  assert.equal(isValidStateTransition('submitted', 'closed'), false);
  assert.equal(isValidStateTransition('closed', 'in_repair'), false);
  assert.equal(isValidStateTransition('awaiting_volunteer', 'repaired'), false);
  assert.equal(isValidStateTransition('cancelled', 'assigned'), false);

  // Role guard enforcement (Section 14)
  assert.equal(canActorTransitionStatus('awaiting_confirmation', 'completed', 'volunteer').allowed, false);
  assert.equal(canActorTransitionStatus('awaiting_confirmation', 'completed', 'customer').allowed, true);
  assert.equal(canActorTransitionStatus('offered', 'accepted', 'volunteer').allowed, false);
  assert.equal(canActorTransitionStatus('offered', 'accepted', 'customer').allowed, true);
});

test('Geohash accuracy & exact location hidden before acceptance', () => {
  const lat = 12.9716;
  const lng = 77.6412;
  const gh = encodeGeohash(lat, lng, 6);
  assert.equal(gh.length, 6);

  const rounded = roundCoordinates2Decimals(lat, lng);
  assert.equal(rounded.lat, 12.97);
  assert.equal(rounded.lng, 77.64);
  assert.deepEqual(roundCoordinates500m(lat, lng), rounded);
  const offsetKm = computeHaversineKm(lat, lng, rounded.lat, rounded.lng);
  assert.ok(offsetKm <= 1.2, `Expected 2-decimal rounded coordinate within 1.2 km, got ${offsetKm}`);
  const bounds = geohashBoundsForRadius(lat, lng, 5);
  assert.ok(bounds.end > bounds.start);
  assert.equal(bounds.precision, 5);
  assert.equal(isWithinRadiusKm(lat, lng, 12.978, 77.645, 2), true);
  assert.equal(isWithinRadiusKm(lat, lng, 13.2, 77.9, 5), false);

  const sampleTicket: RepairTicket = {
    id: 'tkt_privacy',
    ticketNumber: 'REV-2026-9001',
    ownerId: 'cust_1',
    consumerName: 'Priya Sundaram',
    consumerPhone: '+91 98450 12345',
    consumerAddress: 'Flat 402, Green Glen Layout, Bellandur, Bengaluru',
    locality: 'Bellandur, Bengaluru',
    lat: 12.9279,
    lng: 77.6762,
    applianceId: 'ceiling_fan',
    applianceName: 'Ceiling Fan',
    category: 'climate_airflow',
    symptomId: 'cf_grinding_noise',
    symptomName: 'Grinding noise',
    likelyFault: 'Bearing wear',
    estimatedCost: 260,
    replacementCost: 2400,
    estimatedSavings: 2140,
    tier: 'volunteer',
    status: 'submitted',
    assignedTechId: 'tech_2',
    urgency: 'Standard',
    createdAt: '2026-11-01',
  };

  // Before acceptance, even a matched provider only sees redacted address & rounded location
  const forProviderBeforeAccept = redactTicketLocationForViewer(sampleTicket, 'tech_2', 'volunteer');
  assert.equal(forProviderBeforeAccept.locationRedacted, true);
  assert.ok(!forProviderBeforeAccept.consumerAddress.includes('Flat 402'));
  assert.ok(forProviderBeforeAccept.consumerPhone.includes('XXXX'));

  // After acceptance, accepted provider sees exact address
  const acceptedTicket: RepairTicket = { ...sampleTicket, status: 'accepted' };
  const forProviderAfterAccept = redactTicketLocationForViewer(acceptedTicket, 'tech_2', 'volunteer');
  assert.equal(forProviderAfterAccept.locationRedacted, false);
  assert.equal(forProviderAfterAccept.consumerAddress, sampleTicket.consumerAddress);
  assert.equal(forProviderAfterAccept.consumerPhone, sampleTicket.consumerPhone);

  // Unrelated provider never sees exact address
  const forOtherProvider = redactTicketLocationForViewer(acceptedTicket, 'tech_other', 'volunteer');
  assert.equal(forOtherProvider.locationRedacted, true);

  // Direct maskCustomerPII check
  const masked = maskCustomerPII('+91 98450 12345', 'Flat 402, Green Glen Layout, Bellandur, Bengaluru', 'Bellandur, Bengaluru', false);
  assert.equal(masked.isMasked, true);
  assert.equal(masked.displayAddress, 'Bellandur, Bengaluru');
});

test('Deterministic Safety Policy: identifies lethal hazard appliances with strict DIY blocking', () => {
  const microwavePolicy = evaluateSafetyPolicy('microwave');
  assert.equal(microwavePolicy.isHighHazard, true);
  assert.equal(microwavePolicy.diyAllowed, false);
  assert.equal(microwavePolicy.severity, 'lethal_hazard');

  const geyserPolicy = evaluateSafetyPolicy('geyser');
  assert.equal(geyserPolicy.isHighHazard, true);
  assert.equal(geyserPolicy.diyAllowed, false);
  assert.equal(geyserPolicy.severity, 'lethal_hazard');

  const fanPolicy = evaluateSafetyPolicy('ceiling_fan');
  assert.equal(fanPolicy.isHighHazard, false);
  assert.equal(fanPolicy.diyAllowed, true);
  assert.equal(fanPolicy.severity, 'safe');
});

test('Empirical LCA & Section 15 Disposal-Intent Verified Impact Calculation', () => {
  const mockTickets: RepairTicket[] = [
    {
      id: 'ticket-1',
      ticketNumber: 'REV-2026-0001',
      applianceId: 'washing_machine',
      applianceName: 'Washing Machine',
      category: 'large_appliances',
      symptomId: 'wm_drain_error',
      symptomName: 'OE Drain Error',
      likelyFault: 'Blocked drain filter',
      estimatedCost: 200,
      replacementCost: 18000,
      estimatedSavings: 17800,
      tier: 'independent_pro',
      status: 'customer_confirmed',
      disposalIntent: 'replace',
      urgency: 'Standard',
      createdAt: '2026-11-01',
      consumerName: 'Asha K.',
      consumerPhone: '+91 98450 12345',
      consumerAddress: 'Indiranagar',
    },
    {
      id: 'ticket-2',
      ticketNumber: 'REV-2026-0002',
      applianceId: 'ceiling_fan',
      applianceName: 'Ceiling Fan',
      category: 'climate_airflow',
      symptomId: 'cf_humming',
      symptomName: 'Humming sound',
      likelyFault: 'Worn capacitor',
      estimatedCost: 80,
      replacementCost: 2400,
      estimatedSavings: 2320,
      tier: 'volunteer',
      status: 'repaired',
      disposalIntent: 'keep_as_is', // Must be EXCLUDED from Sec 15 waste-diverted totals!
      urgency: 'Weekend Drop-off',
      createdAt: '2026-11-01',
      consumerName: 'Rohan M.',
      consumerPhone: '+91 98765 43210',
      consumerAddress: 'Koramangala',
    },
    {
      id: 'ticket-3',
      ticketNumber: 'REV-2026-0003',
      applianceId: 'refrigerator',
      applianceName: 'Refrigerator',
      category: 'large_appliances',
      symptomId: 'fr_not_cooling',
      symptomName: 'Compressor click',
      likelyFault: 'Starter relay faulty',
      estimatedCost: 350,
      replacementCost: 22000,
      estimatedSavings: 21650,
      tier: 'independent_pro',
      status: 'completed',
      disposalIntent: 'discard',
      providerReported: true, // Auto-closed without customer confirm -> EXCLUDED from verified totals!
      urgency: 'Urgent (Within 4h)',
      createdAt: '2026-11-01',
      consumerName: 'Deepak S.',
      consumerPhone: '+91 98111 22233',
      consumerAddress: 'Whitefield',
    },
  ];

  // Legacy function filters out keep_as_is and providerReported
  const verified = calculateVerifiedEnvironmentalImpact(mockTickets);
  assert.equal(verified.completedRepairsCount, 1);
  assert.equal(verified.ewasteDivertedKg, 65);

  // Section 15 metric check
  const specImpact = calculateSpecImpactMetrics(mockTickets, { requireExplicitDisposalIntent: true });
  assert.equal(specImpact.repairsVerified, 1);
  assert.equal(specImpact.providerReportedCount, 1);
  assert.equal(specImpact.ewasteDivertedKg, 65);
  assert.equal(specImpact.savingsINR, 17800);

  const potential = calculatePotentialEnvironmentalImpact(mockTickets);
  assert.equal(potential.totalTicketsCount, 3);
  assert.ok(potential.potentialEwasteKg > verified.ewasteDivertedKg);
});

test('Cryptographic Service Passport: matches standard FIPS SHA-256 and detects tampering', () => {
  const canonicalStr = generateCanonicalPassportString({
    certificateCode: 'REV-CERT-99014-MG',
    ticketNumber: 't-1001',
    applianceName: 'Ceiling Fan',
    repairDate: '2026-11-02',
    previousRecordHash: 'GENESIS_RECORD_000',
  });

  const digest1 = generateSimpleHash(canonicalStr);
  const digest2 = computeSha256Hex(canonicalStr);
  const nodeSha256 = crypto.createHash('sha256').update(canonicalStr).digest('hex');

  assert.equal(digest1, digest2);
  assert.equal(digest1, nodeSha256);
  assert.equal(digest1.length, 64);

  assert.equal(
    verifyPassportRecordIntegrity(
      {
        certificateCode: 'REV-CERT-99014-MG',
        ticketNumber: 't-1001',
        applianceName: 'Ceiling Fan',
        repairDate: '2026-11-02',
        previousRecordHash: 'GENESIS_RECORD_000',
      },
      digest1
    ),
    true
  );

  // Tamper check
  assert.equal(
    verifyPassportRecordIntegrity(
      {
        certificateCode: 'REV-CERT-99014-MG',
        ticketNumber: 't-1001',
        applianceName: 'Washing Machine', // Altered!
        repairDate: '2026-11-02',
        previousRecordHash: 'GENESIS_RECORD_000',
      },
      digest1
    ),
    false
  );
});

test('Spare Parts 5-step Exchange: reserves, donor approves, dual confirms collect, or releases', () => {
  const initialPart: SparePart = {
    id: 'p-1',
    partName: '2.5 MFD Capacitor',
    partCode: 'CAP-25MFD',
    category: 'climate_airflow',
    compatibleAppliances: ['ceiling_fan'],
    price: 60,
    sellerName: 'Indiranagar Electric',
    sellerTier: 'Shop',
    distanceKm: 1.2,
    location: 'Indiranagar',
    specs: '2.5 MFD 440VAC',
    inStockCount: 1,
    availableQuantity: 1,
    reservedQuantity: 0,
    condition: 'Salvaged & Tested',
  };

  const reserved = reservePartStock(initialPart, 'ticket-101', 'volunteer-1', 1);
  assert.equal(reserved.success, true);
  assert.equal(reserved.availableQuantity, 0);
  assert.equal(reserved.status, 'reserved');

  const resId = reserved.reservationId!;
  const approved = approvePartReservation(reserved.updatedPart, resId, true);
  assert.equal(approved.success, true);
  assert.equal(approved.updatedPart.activeReservations![0].status, 'approved');

  const donorDone = confirmPartCollection(approved.updatedPart, resId, 'donor');
  assert.equal(donorDone.bothConfirmed, false);

  const bothDone = confirmPartCollection(donorDone.updatedPart, resId, 'collector');
  assert.equal(bothDone.bothConfirmed, true);
  assert.equal(bothDone.updatedPart.status, 'collected');

  const released = releasePartStock(reserved.updatedPart, 'ticket-101');
  assert.equal(released.availableQuantity, 1);
  assert.equal(released.status, 'available');
});

test('Weighted Provider Matchmaking: returns score + reason chips in descending order', () => {
  const ranked = matchProvidersWeighted(MOCK_TECHNICIANS, 'climate_airflow', 'all', 15);
  assert.ok(ranked.length > 0);
  for (const match of ranked) {
    assert.ok((match.matchScore || 0) > 0);
    assert.ok(Array.isArray(match.matchReasons) && match.matchReasons.length > 0);
    assert.ok(match.skills.includes('climate_airflow'));
  }
  for (let i = 0; i < ranked.length - 1; i++) {
    assert.ok((ranked[i].matchScore || 0) >= (ranked[i + 1].matchScore || 0));
  }
});

test('Map Radius Filter: dynamically limits visible technicians across 5km, 10km, and 25km', () => {
  const indiranagar = { lat: 12.9716, lng: 77.6412 };
  const within2Km = filterProvidersForMap(MOCK_TECHNICIANS, indiranagar, 2);
  const within5Km = filterProvidersForMap(MOCK_TECHNICIANS, indiranagar, 5);
  const within10Km = filterProvidersForMap(MOCK_TECHNICIANS, indiranagar, 10);
  const within25Km = filterProvidersForMap(MOCK_TECHNICIANS, indiranagar, 25);

  assert.equal(within2Km.length, 2);
  assert.equal(within5Km.length, 3);
  assert.equal(within10Km.length, 5);
  assert.equal(within25Km.length, 5);
  assert.ok(within5Km.every((t) => t.distanceKm <= 5));
  assert.ok(within10Km.every((t) => t.distanceKm <= 10));

  // Verify ascending distance sorting
  for (let i = 0; i < within10Km.length - 1; i++) {
    assert.ok(within10Km[i].distanceKm <= within10Km[i + 1].distanceKm);
  }
});

test('DIY Search Grounding: blocks lethal-hazard queries and extracts unique web citations', () => {
  const blockedMicrowave = checkDiyQuerySafety('how to discharge microwave capacitor');
  assert.equal(blockedMicrowave.blocked, true);
  assert.ok(blockedMicrowave.reason && blockedMicrowave.reason.length > 0);

  const blockedApplianceId = checkDiyQuerySafety('thermostat reset steps', 'geyser');
  assert.equal(blockedApplianceId.blocked, true);

  const allowedFan = checkDiyQuerySafety('ceiling fan 2.5uF capacitor wiring safety', 'ceiling_fan');
  assert.equal(allowedFan.blocked, false);

  const parsed = extractGroundingSources({
    webSearchQueries: ['ceiling fan 2.5uF capacitor wiring', 'ceiling fan 2.5uF capacitor wiring'],
    groundingChunks: [
      { web: { uri: 'https://www.electrical-manuals.example/fan-cap', title: 'Fan Capacitor Guide' } },
      { web: { uri: 'https://www.electrical-manuals.example/fan-cap', title: 'Duplicate URL' } },
      { web: { uri: 'javascript:alert(1)', title: 'Bad Scheme' } },
      { web: { uri: 'https://repair.org/guides/ceiling-fan', title: 'Repair.org Wiring Advisory' } },
    ],
  });

  assert.equal(parsed.searchQueries.length, 1);
  assert.equal(parsed.sources.length, 2);
  assert.equal(parsed.sources[0].domain, 'electrical-manuals.example');
  assert.equal(parsed.sources[1].title, 'Repair.org Wiring Advisory');
});

test('iFixit API 2.0: sanitizes product slugs (SSRF defense) and strips wiki markup', () => {
  assert.equal(sanitizeIfixitProductSlug('IF145-307-4'), 'IF145-307-4');
  assert.equal(
    sanitizeIfixitProductSlug('https://www.ifixit.com/products/IF145-307-4/'),
    'IF145-307-4'
  );
  assert.equal(
    sanitizeIfixitProductSlug('https://ifixit.com/products/spudger-123'),
    'spudger-123'
  );

  // SSRF / path traversal / external host rejection
  assert.equal(sanitizeIfixitProductSlug('https://evil.example.com/products/IF145-307-4'), null);
  assert.equal(sanitizeIfixitProductSlug('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(sanitizeIfixitProductSlug('../../etc/passwd'), null);
  assert.equal(sanitizeIfixitProductSlug(''), null);

  const cleaned = stripIfixitMarkup(
    "Remove the '''two''' [[guide:123|Phillips #0]] screws [br] and **gently** pry."
  );
  assert.equal(cleaned, 'Remove the two Phillips #0 screws and gently pry.');
});

test('iFixit API 2.0: normalizes guide summaries, step details, and Product JSON-LD', () => {
  const summary = normalizeIfixitGuideSummary({
    guideid: 159084,
    title: "HP Laptop [[Battery]] Replacement",
    category: 'HP Laptop',
    subject: 'Battery',
    difficulty: 'Easy',
    summary: 'Replace the worn battery safely.[br]Power off first.',
    time_required_max: 900,
    image: { medium: 'https://guide-images.cdn.ifixit.com/igi/test.medium' },
    url: 'https://www.ifixit.com/Guide/HP+Laptop+Battery+Replacement/159084',
  });
  assert.ok(summary);
  assert.equal(summary.guideId, 159084);
  assert.equal(summary.title, 'HP Laptop Battery Replacement');
  assert.equal(summary.timeRequiredMinutes, 15);
  assert.equal(summary.imageUrl, 'https://guide-images.cdn.ifixit.com/igi/test.medium');

  const detail = normalizeIfixitGuideDetail({
    guideid: 159084,
    title: 'HP Laptop Battery Replacement',
    time_required: '15 minutes',
    introduction_raw: "Power down '''completely'''.",
    conclusion_raw: 'Calibrate battery.',
    parts: [
      {
        text: 'HP HT03XL Battery',
        quantity: 1,
        url: 'https://www.ifixit.com/products/hp-ht03xl-battery',
        isoptional: false,
      },
    ],
    tools: [
      {
        text: 'Spudger',
        quantity: 1,
        url: 'https://www.ifixit.com/products/spudger',
        isoptional: false,
      },
    ],
    steps: [
      {
        orderby: 1,
        title: 'Remove back cover',
        lines: [{ text_raw: 'Unscrew **eight** fasteners.' }],
        media: { data: [{ medium: 'https://guide-images.cdn.ifixit.com/igi/step1.medium' }] },
      },
    ],
  });
  assert.ok(detail);
  assert.equal(detail.parts.length, 1);
  assert.equal(detail.parts[0].slug, 'hp-ht03xl-battery');
  assert.equal(detail.tools[0].slug, 'spudger');
  assert.equal(detail.steps[0].lines[0], 'Unscrew eight fasteners.');
  assert.equal(detail.steps[0].imageUrls.length, 1);

  const sampleHtml = `
    <html><head>
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Product",
        "name": "HP HT03XL Battery",
        "mpn": "IF290-112-1",
        "brand": { "@type": "Brand", "name": "iFixit" },
        "description": "Replacement **lithium-ion** laptop battery.",
        "image": ["https://cdn.ifixit.com/part.jpg"],
        "isAccessoryOrSparePartFor": [{ "name": "HP Pavilion 15" }, { "name": "HP 250 G7" }],
        "aggregateRating": { "ratingValue": 4.8, "reviewCount": 42 },
        "offers": {
          "price": "44.99",
          "priceCurrency": "USD",
          "availability": "https://schema.org/InStock"
        }
      }
      </script>
    </head></html>
  `;
  const part = extractIfixitProductJsonLd(sampleHtml, 'hp-ht03xl-battery');
  assert.ok(part);
  assert.equal(part.slug, 'hp-ht03xl-battery');
  assert.equal(part.mpn, 'IF290-112-1');
  assert.equal(part.price, 44.99);
  assert.equal(part.priceCurrency, 'USD');
  assert.equal(part.inStock, true);
  assert.equal(part.availability, 'In Stock');
  assert.equal(part.ratingValue, 4.8);
  assert.equal(part.reviewCount, 42);
  assert.deepEqual(part.compatibleDevices, ['HP Pavilion 15', 'HP 250 G7']);
  assert.equal(part.description, 'Replacement lithium-ion laptop battery.');
});

test('Part lifecycle state machine accepts valid transitions and rejects invalid ones', () => {
  // Valid transitions
  assert.equal(isValidPartTransition('available', 'reserved'), true);
  assert.equal(isValidPartTransition('available', 'withdrawn'), true);
  assert.equal(isValidPartTransition('reserved', 'approved'), true);
  assert.equal(isValidPartTransition('reserved', 'released'), true);
  assert.equal(isValidPartTransition('approved', 'collected'), true);
  assert.equal(isValidPartTransition('approved', 'released'), true);
  assert.equal(isValidPartTransition('released', 'available'), true);

  // Invalid transitions
  assert.equal(isValidPartTransition('available', 'collected'), false);
  assert.equal(isValidPartTransition('available', 'approved'), false);
  assert.equal(isValidPartTransition('reserved', 'collected'), false);
  assert.equal(isValidPartTransition('collected', 'available'), false);
  assert.equal(isValidPartTransition('collected', 'released'), false);
  assert.equal(isValidPartTransition('removed', 'available'), false);
});

test('Nominatim normalization filters invalid entries and throttle enforces minimum spacing', async () => {
  const normalized = normalizeNominatimResults(
    [
      { place_id: 101, display_name: 'Indiranagar, Bengaluru, India', lat: '12.9716', lon: '77.6412' },
      { place_id: 102, display_name: 'Invalid lat', lat: '999', lon: '77.6' },
      { place_id: 103, display_name: 'Missing coords' },
      null,
    ],
    'Indiranagar'
  );
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].placeId, '101');
  assert.equal(normalized[0].lat, 12.9716);
  assert.equal(normalized[0].lng, 77.6412);
  assert.equal(normalizeNominatimResults({ not: 'array' }).length, 0);

  const runThrottled = createThrottledRunner(40);
  const timestamps: number[] = [];
  await Promise.all([
    runThrottled(async () => { timestamps.push(Date.now()); return 1; }),
    runThrottled(async () => { timestamps.push(Date.now()); return 2; }),
    runThrottled(async () => { timestamps.push(Date.now()); return 3; }),
  ]);
  assert.equal(timestamps.length, 3);
  assert.ok(timestamps[1] - timestamps[0] >= 30, `Expected >=30ms gap, got ${timestamps[1] - timestamps[0]}ms`);
  assert.ok(timestamps[2] - timestamps[1] >= 30, `Expected >=30ms gap, got ${timestamps[2] - timestamps[1]}ms`);
});

test('geohashQueryRangesForRadius returns sorted deduplicated neighbor cell bounds covering center', () => {
  const lat = 12.9716;
  const lng = 77.6412;
  const ranges = geohashQueryRangesForRadius(lat, lng, 10);
  assert.ok(ranges.length >= 1 && ranges.length <= 9, `Expected 1..9 cells, got ${ranges.length}`);
  const centerPrefix = encodeGeohash(lat, lng, ranges[0].prefix.length);
  assert.ok(
    ranges.some((r) => r.prefix === centerPrefix),
    `Expected center prefix ${centerPrefix} in ${ranges.map((r) => r.prefix).join(',')}`
  );
  const seen = new Set<string>();
  for (let i = 0; i < ranges.length; i++) {
    assert.ok(ranges[i].end > ranges[i].start);
    assert.ok(!seen.has(ranges[i].prefix), 'Prefixes must be deduplicated');
    seen.add(ranges[i].prefix);
    if (i > 0) {
      assert.ok(ranges[i - 1].start <= ranges[i].start, 'Ranges should be sorted by start');
    }
  }
});

test('parseAndValidateImageDataUrl enforces MIME allowlist, magic bytes, and size limits', () => {
  // Valid 1x1 PNG
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const pngResult = parseAndValidateImageDataUrl(validPng);
  assert.equal(pngResult.valid, true);
  assert.equal(pngResult.mimeType, 'image/png');
  assert.ok((pngResult.byteLength || 0) > 0);

  // Valid JPEG prefix
  const validJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==';
  assert.equal(parseAndValidateImageDataUrl(validJpeg).valid, true);

  // Valid WEBP prefix
  const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  assert.equal(parseAndValidateImageDataUrl(validWebp).valid, true);

  // Reject SVG / HTML / wrong MIME
  assert.equal(parseAndValidateImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=').valid, false);
  // Reject spoofed magic bytes (claiming PNG with non-PNG bytes)
  assert.equal(parseAndValidateImageDataUrl('data:image/png;base64,aGVsbG8gd29ybGQ=').valid, false);
  // Reject malformed strings
  assert.equal(parseAndValidateImageDataUrl('https://example.com/photo.png').valid, false);
  // Reject oversized > 2 MB payload
  const hugePayload = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(3_000_000);
  assert.equal(parseAndValidateImageDataUrl(hugePayload).valid, false);
});

test('isOfflineGuideSafe blocks lethal-voltage appliances and allows safe DIY guides', () => {
  assert.equal(isOfflineGuideSafe('Microwave Magnetron Replacement', 'microwave'), false);
  assert.equal(isOfflineGuideSafe('Geyser Immersion Heater Repair', 'geyser'), false);
  assert.equal(isOfflineGuideSafe('Discharging HV Capacitor safely'), false);
  assert.equal(isOfflineGuideSafe('Ceiling Fan 2.5uF Capacitor Swap', 'ceiling_fan'), true);
  assert.equal(isOfflineGuideSafe('HP Laptop Battery Replacement'), true);
});


