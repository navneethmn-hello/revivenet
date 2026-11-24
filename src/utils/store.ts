import { useEffect, useState, useCallback } from 'react';
import {
  AdminPlatformConfig,
  AppNotification,
  AuditEvent,
  ConductReport,
  DIYGuide,
  ProviderVerificationStatus,
  RepairCompletionDetails,
  RepairMessage,
  RepairOffer,
  RepairSessionEvent,
  RepairStatus,
  RepairTicket,
  SparePart,
  Technician,
} from '../types';
import { DIY_GUIDES, MOCK_PARTS_INVENTORY, MOCK_TECHNICIANS } from './repairDatabase';
import {
  seedInitialFirestoreData,
  subscribeToRepairRequests,
  createFirestoreRepairRequest,
  updateFirestoreRepairStatus,
  acceptFirestoreRepairRequestAtomic,
  completeFirestoreRepair,
  confirmCustomerFirestoreRepair,
  subscribeToSpareParts,
  addFirestoreSparePart,
  reserveFirestoreSparePartAtomic,
  releaseFirestoreSparePartAtomic,
  subscribeToVolunteerProfiles,
  registerFirestoreVolunteerProfile,
  updateFirestoreVolunteerVerification,
  loadPlatformConfigFirestore,
  savePlatformConfigFirestore,
  subscribeToNotifications,
  submitOfferFirestore,
  sendMessageFirestore,
  logAuditEventFirestore,
  submitConductReportFirestore,
  saveRepairSessionFirestore,
  apiFetch,
} from '../firebase/firestoreService';
import {
  approvePartReservation,
  computeSha256Hex,
  confirmPartCollection,
  DEFAULT_ADMIN_CONFIG,
  encodeGeohash,
  generateCanonicalPassportString,
  releasePartStock,
  reservePartStock,
  roundCoordinates500m,
} from './repairLogic';
import { useAuth } from '../firebase/authContext';

export type LoadState = 'loading' | 'loaded' | 'error';

export const INITIAL_TICKETS: RepairTicket[] = [
  {
    id: 'tkt_101',
    ticketNumber: 'REV-2026-8912',
    ownerId: 'user_priya_demo',
    consumerName: 'Priya Sundaram',
    consumerPhone: '+91 98451 90214',
    consumerAddress: 'Flat 402, Green Glen Layout, Bellandur',
    locality: 'Bellandur, Bengaluru',
    lat: 12.9279,
    lng: 77.6762,
    roundedLat: 12.9285,
    roundedLng: 77.6745,
    geohash: 'tdr1y9',
    applianceId: 'mixer_grinder',
    applianceName: 'Mixer Grinder',
    brand: 'Preethi',
    model: 'Zodiac MG-218',
    deviceAgeYears: 3,
    category: 'kitchen_electronics',
    symptomId: 'mg_burnt_smell',
    symptomName: 'Burnt smell & heavy sparking',
    likelyFault: 'Blown Armature or Worn Carbon Brushes',
    disposalIntent: 'replace',
    requestMode: 'direct',
    repairMode: 'drop_off',
    estimatedCost: 425,
    replacementCost: 3200,
    estimatedSavings: 2775,
    status: 'in_progress',
    assignedTechId: 'tech_1',
    assignedTechName: 'Ramesh Sharma',
    tier: 'independent_pro',
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 3600000).toISOString(),
    urgency: 'Standard',
    matchedSparePart: MOCK_PARTS_INVENTORY[3],
    reusedPartId: 'part_4',
    offers: [
      {
        id: 'off_101',
        providerId: 'tech_1',
        providerName: 'Ramesh Sharma',
        providerTier: 'independent_pro',
        type: 'paid',
        priceEstimate: 425,
        partsIncluded: true,
        earliestSlot: 'Today, 4:00 PM',
        message: 'OEM graphite carbon brushes stocked at Indiranagar shop.',
        status: 'accepted',
        matchScore: 94,
        rating: 4.9,
        distanceKm: 1.4,
        createdAt: new Date(Date.now() - 1.5 * 86400000).toISOString(),
      },
    ],
    messages: [
      {
        id: 'msg_101_1',
        senderId: 'user_priya_demo',
        senderName: 'Priya Sundaram',
        senderRole: 'customer',
        text: 'Sparks appeared inside the motor base while grinding dry turmeric.',
        createdAt: new Date(Date.now() - 1.8 * 86400000).toISOString(),
      },
      {
        id: 'msg_101_2',
        senderId: 'tech_1',
        senderName: 'Ramesh Sharma',
        senderRole: 'independent_pro',
        text: 'Accepted! Commutator looks salvageable, bringing fresh 5x8x18mm brushes.',
        createdAt: new Date(Date.now() - 1.4 * 86400000).toISOString(),
      },
    ],
    serviceNotes: [
      'Customer reported burning smell during grinding dry spices.',
      'Motor base disassembled. Commutator bars inspected: carbon brushes worn down to 3mm.',
      'Replacement brush pair fitted from local stock.',
    ],
    qrCertificateCode: 'REV-CERT-99014-MG',
    auditFingerprint: computeSha256Hex(
      generateCanonicalPassportString({
        certificateCode: 'REV-CERT-99014-MG',
        ticketNumber: 'REV-2026-8912',
        applianceName: 'Mixer Grinder',
        repairDate: '2026-11-02T10:15:00.000Z',
        previousRecordHash: 'GENESIS_RECORD_000',
      })
    ),
    completionDetails: {
      faultIdentified: 'Worn carbon brushes sparking against commutator',
      workPerformed: 'Disassembled motor bell, cleaned copper commutator, fitted OEM graphite brushes',
      partsReplaced: ['Mixer Carbon Brush Pair with Brass Retainer'],
      totalCost: 425,
      completedAt: '2026-11-02T10:15:00.000Z',
      technicianSignature: 'Ramesh Sharma (Verified Pro)',
    },
  },
  {
    id: 'tkt_102',
    ticketNumber: 'REV-2026-8913',
    ownerId: 'user_arjun_demo',
    consumerName: 'Arjun Mehta',
    consumerPhone: '+91 99012 33819',
    consumerAddress: '12th Main, HAL 2nd Stage, Indiranagar',
    locality: 'HAL 2nd Stage, Indiranagar',
    lat: 12.9716,
    lng: 77.6412,
    roundedLat: 12.9735,
    roundedLng: 77.643,
    geohash: 'tdr1z4',
    applianceId: 'ceiling_fan',
    applianceName: 'Ceiling Fan',
    brand: 'Crompton',
    model: 'HighSpeed 1200mm',
    deviceAgeYears: 5,
    category: 'climate_airflow',
    symptomId: 'cf_grinding_noise',
    symptomName: 'Grinding noise or squeaking',
    likelyFault: 'Worn upper ball bearing 6201z',
    disposalIntent: 'replace',
    requestMode: 'open',
    repairMode: 'drop_off',
    estimatedCost: 260,
    replacementCost: 2400,
    estimatedSavings: 2140,
    status: 'offered',
    tier: 'volunteer',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 7200000).toISOString(),
    urgency: 'Weekend Drop-off',
    matchedSparePart: MOCK_PARTS_INVENTORY[0],
    offers: [
      {
        id: 'off_102_1',
        providerId: 'tech_2',
        providerName: 'Ananya Deshmukh',
        providerTier: 'volunteer',
        type: 'free',
        priceEstimate: 50,
        partsIncluded: false,
        earliestSlot: 'Saturday, 11:00 AM',
        message: 'Happy to press in a fresh 6201z bearing for free at the weekend hub!',
        status: 'pending',
        matchScore: 92,
        rating: 4.95,
        distanceKm: 0.8,
        createdAt: new Date(Date.now() - 7200000).toISOString(),
      },
    ],
    serviceNotes: [
      'Bearing noise identified on high speed.',
      'Compatible 6201z bearing available 1.8 km away.',
    ],
    qrCertificateCode: 'REV-CERT-99015-CF',
  },
  {
    id: 'tkt_103',
    ticketNumber: 'REV-2026-8890',
    ownerId: 'user_priya_demo',
    consumerName: 'Sneha Kapoor',
    consumerPhone: '+91 97410 88201',
    consumerAddress: 'Villa 18, Palm Meadows, Whitefield',
    locality: 'Koramangala, Bengaluru',
    lat: 12.9352,
    lng: 77.6245,
    roundedLat: 12.933,
    roundedLng: 77.625,
    geohash: 'tdr1y2',
    applianceId: 'washing_machine',
    applianceName: 'Washing Machine',
    brand: 'Bosch',
    model: 'Serie 4 Front Load',
    deviceAgeYears: 4,
    category: 'large_appliances',
    symptomId: 'wm_drum_not_spinning',
    symptomName: 'Drum not spinning / Motor humming',
    likelyFault: 'Universal Poly-V drive belt snapped',
    disposalIntent: 'replace',
    requestMode: 'direct',
    repairMode: 'home_visit',
    estimatedCost: 685,
    replacementCost: 19500,
    estimatedSavings: 18815,
    status: 'completed',
    assignedTechId: 'tech_3',
    assignedTechName: 'Karthik Raja (CoolCare)',
    tier: 'independent_pro',
    createdAt: new Date(Date.now() - 6 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 4 * 86400000).toISOString(),
    urgency: 'Urgent (Within 4h)',
    matchedSparePart: MOCK_PARTS_INVENTORY[4],
    reusedPartId: 'part_5',
    serviceNotes: [
      'Back panel removed. Drive belt found severed around pulley.',
      'Installed salvaged EPDM 1240J belt, tension calibrated.',
      'Test spin cycle verified 1200 RPM without vibration.',
    ],
    qrCertificateCode: 'REV-CERT-98842-WM',
    auditFingerprint: computeSha256Hex(
      generateCanonicalPassportString({
        certificateCode: 'REV-CERT-98842-WM',
        ticketNumber: 'REV-2026-8890',
        applianceName: 'Washing Machine',
        repairDate: '2026-11-01T15:45:00.000Z',
        previousRecordHash: 'GENESIS_RECORD_000',
      })
    ),
    completionDetails: {
      faultIdentified: 'Severed universal 1240J poly-V drive belt',
      workPerformed: 'Removed back inspection shield, replaced drive belt, calibrated motor tension',
      partsReplaced: ['Universal Poly-V Washer Drive Belt (1240J)'],
      totalCost: 685,
      completedAt: '2026-11-01T15:45:00.000Z',
      technicianSignature: 'Karthik Raja (CoolCare)',
    },
    customerConfirmation: {
      confirmedAt: '2026-11-01T17:00:00.000Z',
      rating: 5,
      ratingTags: ['on time', 'explained clearly', 'fair price', 'clean repair'],
      feedback: 'Saved me almost ₹19,000! Washer runs quietly now.',
      isConfirmed: true,
      providerReported: false,
    },
  },
  {
    id: 'tkt_104',
    ticketNumber: 'REV-2026-8925',
    ownerId: 'user_priya_demo',
    consumerName: 'Priya Sundaram',
    consumerPhone: '+91 98451 90214',
    consumerAddress: 'Flat 402, Green Glen Layout, Bellandur',
    locality: 'Bellandur, Bengaluru',
    lat: 12.9279,
    lng: 77.6762,
    roundedLat: 12.9285,
    roundedLng: 77.6745,
    geohash: 'tdr1y9',
    applianceId: 'laptop',
    applianceName: 'Laptop',
    brand: 'Dell',
    model: 'Inspiron 5510',
    deviceAgeYears: 3,
    category: 'personal_it',
    symptomId: 'lp_battery_not_charging',
    symptomName: 'Battery not charging / Loose DC jack',
    likelyFault: 'Loose DC-in power harness connector',
    disposalIntent: 'discard',
    requestMode: 'open',
    repairMode: 'drop_off',
    estimatedCost: 290,
    replacementCost: 42000,
    estimatedSavings: 41710,
    status: 'submitted',
    tier: 'volunteer',
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    updatedAt: new Date(Date.now() - 1800000).toISOString(),
    urgency: 'Standard',
    matchedSparePart: MOCK_PARTS_INVENTORY[6],
    serviceNotes: ['Open broadcast sent to verified IT volunteers within 10 km.'],
    qrCertificateCode: 'REV-CERT-99025-LP',
  },
];

const INITIAL_PROVIDERS: Technician[] = [
  ...MOCK_TECHNICIANS.map((t) => ({
    ...t,
    verificationStatus: 'verified' as ProviderVerificationStatus,
    electricallyQualified: t.tier === 'independent_pro',
    active: true,
    paused: false,
    serviceRadiusKm: 15,
    repairModes: (t.tier === 'repair_cafe'
      ? ['drop_off']
      : ['drop_off', 'home_visit', 'remote_guidance']) as ('drop_off' | 'home_visit' | 'remote_guidance')[],
    geohash: encodeGeohash(t.lat, t.lng, 6),
    completedRepairs: t.reviewsCount,
    createdAt: '2026-10-01T10:00:00.000Z',
  })),
  {
    id: 'tech_pending_1',
    name: 'Meera Krishnan',
    businessName: 'Koramangala Weekend Soldering Crew',
    tier: 'volunteer',
    tierLabel: 'Community Volunteer / Hobbyist',
    rating: 5.0,
    reviewsCount: 0,
    skills: ['personal_it', 'climate_airflow'],
    skillTags: ['Multimeter Diagnostics', 'DC Jack Soldering', 'Fan Bearings'],
    tools: ['Temperature-controlled soldering iron', 'Digital multimeter'],
    repairModes: ['drop_off', 'remote_guidance'],
    distanceKm: 1.7,
    address: '6th Block, Koramangala, Bengaluru',
    geohash: encodeGeohash(12.9385, 77.621, 6),
    serviceRadiusKm: 10,
    baseFee: 0,
    phone: '+91 98801 44210',
    badge: 'Pending Verification',
    verified: false,
    verificationStatus: 'pending',
    verificationLevel: 'identity_skill',
    electricallyQualified: false,
    active: true,
    paused: false,
    availability: 'Weekend Cafe',
    lat: 12.9385,
    lng: 77.621,
    evidenceDocs: ['Govt ID Verified (Masked)', 'MakerSpace Workshop Certificate'],
    completedRepairs: 0,
    createdAt: '2026-11-15T09:30:00.000Z',
  },
];

const INITIAL_PARTS: SparePart[] = MOCK_PARTS_INVENTORY.map((p, idx) => ({
  ...p,
  ownerId: idx === 3 ? 'tech_1' : idx === 6 ? 'tech_2' : 'tech_1',
  status: 'available',
  isFree: p.price === 0,
  lat: 12.9352 + idx * 0.006,
  lng: 77.6245 + idx * 0.005,
  geohash: encodeGeohash(12.9352 + idx * 0.006, 77.6245 + idx * 0.005, 6),
  availableQuantity: p.inStockCount,
  reservedQuantity: 0,
  activeReservations: [],
}));

const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif_1',
    uid: 'user_priya_demo',
    type: 'status_change',
    title: 'Mixer Grinder repair in progress',
    body: 'Ramesh Sharma fitted new OEM carbon brushes for ticket REV-2026-8912.',
    link: '/repair/tkt_101',
    read: false,
    createdAt: new Date(Date.now() - 3600000).toISOString(),
  },
  {
    id: 'notif_2',
    uid: 'user_priya_demo',
    type: 'new_offer',
    title: 'New volunteer offer received',
    body: 'Ananya Deshmukh offered free bearing replacement for Ceiling Fan (REV-2026-8913).',
    link: '/repair/tkt_102',
    read: false,
    createdAt: new Date(Date.now() - 7200000).toISOString(),
  },
];

const INITIAL_REPORTS: ConductReport[] = [
  {
    id: 'rep_1',
    targetType: 'part',
    targetId: 'part_demo_flagged',
    reportedBy: 'user_arjun_demo',
    reason: 'Suspected unlisted microwave high-voltage transformer offered as surplus coil.',
    status: 'open',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
];

const INITIAL_SESSIONS: RepairSessionEvent[] = [
  {
    id: 'sess_1',
    organisationName: 'GreenEarth Repair Cafe (NGO)',
    title: 'Saturday Small Kitchen & Fan Repair Pop-up',
    date: '2026-11-28 · 10:00 AM – 4:00 PM',
    locality: 'Civic Hall, HSR Layout Sector 1',
    capacity: 25,
    categories: ['climate_airflow', 'kitchen_electronics', 'personal_it'],
  },
];

export function useAppStore() {
  const { userProfile, currentUser } = useAuth();
  const [tickets, setTickets] = useState<RepairTicket[]>(INITIAL_TICKETS);
  const [parts, setParts] = useState<SparePart[]>(INITIAL_PARTS);
  const [technicians, setTechnicians] = useState<Technician[]>(INITIAL_PROVIDERS);
  const [diyGuides] = useState<DIYGuide[]>(DIY_GUIDES);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [conductReports, setConductReports] = useState<ConductReport[]>(INITIAL_REPORTS);
  const [repairSessions, setRepairSessions] = useState<RepairSessionEvent[]>(INITIAL_SESSIONS);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [platformConfig, setPlatformConfig] = useState<AdminPlatformConfig>(DEFAULT_ADMIN_CONFIG);

  const [ticketsState, setTicketsState] = useState<LoadState>('loaded');
  const [partsState, setPartsState] = useState<LoadState>('loaded');
  const [providersState, setProvidersState] = useState<LoadState>('loaded');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isFirestoreConnected, setIsFirestoreConnected] = useState(false);

  const loadRemoteData = useCallback(() => {
    setLoadError(null);

    if (currentUser) {
      seedInitialFirestoreData(INITIAL_TICKETS);
    }

    loadPlatformConfigFirestore().then((cfg) => setPlatformConfig(cfg));

    const unsubTickets = subscribeToRepairRequests(
      (liveTickets) => {
        if (liveTickets && liveTickets.length > 0) {
          setTickets(liveTickets);
          setIsFirestoreConnected(true);
        }
        setTicketsState('loaded');
      },
      (err) => {
        console.warn('Tickets subscription notice:', err);
        setTicketsState('loaded');
      }
    );

    const unsubParts = subscribeToSpareParts(
      (liveParts) => {
        if (liveParts && liveParts.length > 0) {
          setParts(liveParts);
        }
        setPartsState('loaded');
      },
      (err) => {
        console.warn('Parts subscription notice:', err);
        setPartsState('loaded');
      }
    );

    const unsubVolunteers = subscribeToVolunteerProfiles(
      (liveVolunteers) => {
        if (liveVolunteers && liveVolunteers.length > 0) {
          setTechnicians(liveVolunteers);
        }
        setProvidersState('loaded');
      },
      (err) => {
        console.warn('Providers subscription notice:', err);
        setProvidersState('loaded');
      }
    );

    let unsubNotifs = () => {};
    if (userProfile?.uid && currentUser) {
      unsubNotifs = subscribeToNotifications(userProfile.uid, (items) => {
        if (items.length > 0) setNotifications(items);
      });
    }

    return () => {
      unsubTickets();
      unsubParts();
      unsubVolunteers();
      unsubNotifs();
    };
  }, [currentUser, userProfile?.uid]);

  useEffect(() => {
    const cleanup = loadRemoteData();
    return cleanup;
  }, [loadRemoteData]);

  const recordAudit = (evt: Omit<AuditEvent, 'id' | 'when'>) => {
    const full: AuditEvent = {
      ...evt,
      id: `evt_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      when: new Date().toISOString(),
    };
    setAuditEvents((prev) => [full, ...prev]);
    logAuditEventFirestore(full);
  };

  const pushLocalNotification = (notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => {
    const full: AppNotification = {
      ...notif,
      id: `notif_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      read: false,
      createdAt: new Date().toISOString(),
    };
    setNotifications((prev) => [full, ...prev]);
  };

  const addTicket = async (ticket: Omit<RepairTicket, 'id' | 'ticketNumber' | 'createdAt'>) => {
    const ownerId = ticket.ownerId || userProfile?.uid || 'user_priya_demo';
    const created = await createFirestoreRepairRequest(ticket, ownerId);
    setTickets((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);

    apiFetch(
      '/api/repairs',
      { method: 'POST', body: JSON.stringify(created) },
      { uid: ownerId, role: userProfile?.activeRole || 'customer' }
    ).catch(() => {});

    recordAudit({
      entityType: 'repair',
      entityId: created.id,
      who: ownerId,
      whoRole: userProfile?.activeRole || 'customer',
      what: 'created_repair_request',
      toStatus: created.status,
    });

    pushLocalNotification({
      uid: ownerId,
      type: 'status_change',
      title: `Request ${created.ticketNumber} submitted`,
      body: `${created.applianceName} triage logged and shared with verified local fixers.`,
      link: `/repair/${created.id}`,
    });

    return created;
  };

  const updateTicketStatus = async (ticketId: string, status: RepairStatus, note?: string) => {
    const target = tickets.find((t) => t.id === ticketId);
    const actorUid = userProfile?.uid || 'system';
    const now = new Date().toISOString();

    setTickets((prev) =>
      prev.map((t) => {
        if (t.id === ticketId) {
          const notes = t.serviceNotes ? [...t.serviceNotes] : [];
          if (note) notes.push(note);
          const statusHistory = [
            ...(t.statusHistory || []),
            { fromStatus: t.status, toStatus: status, changedBy: actorUid, timestamp: now, note },
          ];
          return { ...t, status, serviceNotes: notes, statusHistory, updatedAt: now };
        }
        return t;
      })
    );

    await updateFirestoreRepairStatus(ticketId, status, note, target, actorUid);

    recordAudit({
      entityType: 'repair',
      entityId: ticketId,
      who: actorUid,
      whoRole: userProfile?.activeRole || 'customer',
      what: 'status_changed',
      fromStatus: target?.status,
      toStatus: status,
      reason: note,
    });
  };

  const submitOffer = async (ticketId: string, offer: Omit<RepairOffer, 'id' | 'createdAt' | 'status'>) => {
    const fullOffer: RepairOffer = {
      ...offer,
      id: `off_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    setTickets((prev) =>
      prev.map((t) => {
        if (t.id !== ticketId) return t;
        const nextStatus: RepairStatus =
          t.status === 'submitted' || t.status === 'awaiting_volunteer' ? 'offered' : t.status;
        return {
          ...t,
          status: nextStatus,
          offers: [fullOffer, ...(t.offers || [])],
          updatedAt: new Date().toISOString(),
        };
      })
    );

    await submitOfferFirestore(ticketId, fullOffer);
    await updateFirestoreRepairStatus(ticketId, 'offered', `Offer received from ${offer.providerName}`, undefined, offer.providerId);

    const target = tickets.find((t) => t.id === ticketId);
    if (target?.ownerId) {
      pushLocalNotification({
        uid: target.ownerId,
        type: 'new_offer',
        title: `New offer on ${target.ticketNumber}`,
        body: `${offer.providerName} offered ${offer.type === 'free' ? 'Free Repair' : `₹${offer.priceEstimate}`}.`,
        link: `/repair/${ticketId}`,
      });
    }
    return fullOffer;
  };

  const acceptOffer = async (ticketId: string, offerId: string) => {
    const target = tickets.find((t) => t.id === ticketId);
    const chosen = target?.offers?.find((o) => o.id === offerId);
    if (!target || !chosen) return { success: false, error: 'Offer not found' };

    const now = new Date().toISOString();
    setTickets((prev) =>
      prev.map((t) => {
        if (t.id !== ticketId) return t;
        return {
          ...t,
          status: 'accepted',
          assignedTechId: chosen.providerId,
          assignedTechName: chosen.providerName,
          offers: (t.offers || []).map((o) => ({
            ...o,
            status: o.id === offerId ? 'accepted' : 'declined',
          })),
          serviceNotes: [...(t.serviceNotes || []), `Accepted offer from ${chosen.providerName}`],
          updatedAt: now,
        };
      })
    );

    await acceptFirestoreRepairRequestAtomic(
      ticketId,
      chosen.providerId,
      chosen.providerName,
      `Customer accepted offer (${chosen.type})`
    );

    pushLocalNotification({
      uid: chosen.providerId,
      type: 'offer_accepted',
      title: `Offer accepted for ${target.ticketNumber}`,
      body: `Exact location and coordination chat unlocked for ${target.applianceName}.`,
      link: `/repair/${ticketId}`,
    });

    return { success: true };
  };

  const sendMessage = async (
    ticketId: string,
    text: string,
    shareContact = false
  ): Promise<RepairMessage | null> => {
    if (!userProfile || !text.trim()) return null;
    const msg: RepairMessage = {
      id: `msg_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      senderId: userProfile.uid,
      senderName: userProfile.displayName,
      senderRole: userProfile.activeRole,
      text: text.trim(),
      shareContact,
      sharedPhone: shareContact ? userProfile.phone : undefined,
      sharedEmail: shareContact ? userProfile.email : undefined,
      createdAt: new Date().toISOString(),
    };

    setTickets((prev) =>
      prev.map((t) => (t.id === ticketId ? { ...t, messages: [...(t.messages || []), msg] } : t))
    );
    await sendMessageFirestore(ticketId, msg);
    return msg;
  };

  const acceptTicketAtomic = async (
    ticketId: string,
    fixerId: string,
    fixerName: string,
    note?: string
  ): Promise<{ success: boolean; error?: string }> => {
    setTickets((prev) =>
      prev.map((t) => {
        if (t.id === ticketId) {
          const notes = t.serviceNotes ? [...t.serviceNotes] : [];
          if (note) notes.push(note);
          return {
            ...t,
            status: 'accepted',
            assignedTechId: fixerId,
            assignedTechName: fixerName,
            serviceNotes: notes,
          };
        }
        return t;
      })
    );

    const result = await acceptFirestoreRepairRequestAtomic(ticketId, fixerId, fixerName, note);
    if (!result.success) {
      return { success: false, error: result.error };
    }
    return { success: true };
  };

  const completeTicket = async (
    ticketId: string,
    details: RepairCompletionDetails,
    techName = 'Ramesh Sharma'
  ): Promise<boolean> => {
    const target = tickets.find((t) => t.id === ticketId);
    const certCode = target?.qrCertificateCode || `REV-CERT-${ticketId.slice(-6)}`;
    const canonical = generateCanonicalPassportString({
      certificateCode: certCode,
      ticketNumber: target?.ticketNumber || 'REV-2026',
      applianceName: target?.applianceName || 'Appliance',
      repairDate: details.completedAt,
      previousRecordHash: target?.previousRecordHash || 'GENESIS_RECORD_000',
    });
    const auditFingerprint = computeSha256Hex(canonical);

    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              status: 'awaiting_confirmation',
              completionDetails: details,
              auditFingerprint,
              providerReported: true,
              updatedAt: new Date().toISOString(),
            }
          : t
      )
    );

    if (target?.ownerId) {
      pushLocalNotification({
        uid: target.ownerId,
        type: 'confirmation_reminder',
        title: `Confirm repair completion (${target.ticketNumber})`,
        body: `${techName} logged repair completion. Please confirm within 7 days to mint your verified passport.`,
        link: `/repair/${ticketId}`,
      });
    }

    return completeFirestoreRepair(ticketId, details, techName);
  };

  const markUnrepairable = async (ticketId: string, reason: string) => {
    await updateTicketStatus(ticketId, 'unrepairable', `Marked unrepairable: ${reason}`);
  };

  const confirmCustomerTicket = async (
    ticketId: string,
    rating: number,
    feedback: string,
    ratingTags: string[] = []
  ): Promise<boolean> => {
    const now = new Date().toISOString();
    const target = tickets.find((t) => t.id === ticketId);

    setTickets((prev) =>
      prev.map((t) => {
        if (t.id === ticketId) {
          return {
            ...t,
            status: 'completed',
            providerReported: false,
            customerConfirmation: {
              confirmedAt: now,
              rating,
              ratingTags,
              feedback,
              isConfirmed: true,
              providerReported: false,
            },
            updatedAt: now,
          };
        }
        return t;
      })
    );

    if (target?.assignedTechId) {
      setTechnicians((prev) =>
        prev.map((tech) => {
          if (tech.id !== target.assignedTechId) return tech;
          const nextCount = tech.reviewsCount + 1;
          const nextRating =
            Math.round(((tech.rating * tech.reviewsCount + rating) / nextCount) * 100) / 100;
          return {
            ...tech,
            reviewsCount: nextCount,
            completedRepairs: (tech.completedRepairs ?? tech.reviewsCount) + 1,
            rating: nextRating,
          };
        })
      );
    }

    recordAudit({
      entityType: 'passport',
      entityId: target?.qrCertificateCode || ticketId,
      who: userProfile?.uid || 'customer',
      whoRole: 'customer',
      what: 'customer_confirmed_and_minted_passport',
      toStatus: 'completed',
    });

    return confirmCustomerFirestoreRepair(ticketId, rating, feedback, ratingTags);
  };

  const disputeTicket = async (ticketId: string, reason: string) => {
    const now = new Date().toISOString();
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              status: 'disputed',
              customerConfirmation: {
                confirmedAt: now,
                isConfirmed: false,
                disputeReason: reason,
              },
              serviceNotes: [...(t.serviceNotes || []), `DISPUTED: ${reason}`],
            }
          : t
      )
    );
    await updateFirestoreRepairStatus(ticketId, 'disputed', reason, undefined, userProfile?.uid);
  };

  const addSparePart = async (part: Omit<SparePart, 'id'>) => {
    const ownerId = userProfile?.uid || 'tech_1';
    const created = await addFirestoreSparePart(part, ownerId);
    setParts((prev) => [created, ...prev]);
    return created;
  };

  const reservePart = async (
    partId: string,
    repairRequestId = 'tkt_direct',
    reservedBy = userProfile?.uid || 'user_priya_demo',
    quantity = 1
  ): Promise<{ success: boolean; error?: string; reservationId?: string }> => {
    const targetPart = parts.find((p) => p.id === partId);
    if (!targetPart) return { success: false, error: 'Part not found' };

    const localResult = reservePartStock(targetPart, repairRequestId, reservedBy, quantity);
    if (!localResult.success) {
      return { success: false, error: localResult.error };
    }

    setParts((prev) => prev.map((p) => (p.id === partId ? localResult.updatedPart : p)));

    const firestoreResult = await reserveFirestoreSparePartAtomic(
      partId,
      repairRequestId,
      reservedBy,
      quantity
    );
    if (targetPart.ownerId) {
      pushLocalNotification({
        uid: targetPart.ownerId,
        type: 'part_reservation',
        title: `Part reservation: ${targetPart.partName}`,
        body: `Requested by ${userProfile?.displayName || 'Community Member'}. Approve hold to share pickup address.`,
        link: '/parts',
      });
    }
    return { ...firestoreResult, reservationId: localResult.reservationId };
  };

  const approveReservation = (partId: string, reservationId: string, approve: boolean) => {
    setParts((prev) =>
      prev.map((p) => (p.id === partId ? approvePartReservation(p, reservationId, approve) : p))
    );
  };

  const confirmCollection = (
    partId: string,
    reservationId: string,
    actorRole: 'donor' | 'collector'
  ) => {
    setParts((prev) =>
      prev.map((p) => (p.id === partId ? confirmPartCollection(p, reservationId, actorRole) : p))
    );
  };

  const releasePart = async (partId: string, reservationId: string) => {
    const targetPart = parts.find((p) => p.id === partId);
    if (!targetPart) return { success: false };

    const localResult = releasePartStock(targetPart, reservationId);
    setParts((prev) => prev.map((p) => (p.id === partId ? localResult.updatedPart : p)));

    await releaseFirestoreSparePartAtomic(partId, reservationId);
    return { success: true };
  };

  const addVolunteerProfile = async (profile: Omit<Technician, 'id'>, userId?: string) => {
    const created = await registerFirestoreVolunteerProfile(profile, userId || userProfile?.uid);
    setTechnicians((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
    recordAudit({
      entityType: 'provider',
      entityId: created.id,
      who: userProfile?.uid || created.id,
      whoRole: 'applicant',
      what: 'provider_application_submitted',
      toStatus: 'pending',
    });
    return created;
  };

  const verifyProviderDecision = async (
    techId: string,
    status: ProviderVerificationStatus,
    electricallyQualified?: boolean
  ) => {
    setTechnicians((prev) =>
      prev.map((t) =>
        t.id === techId
          ? {
              ...t,
              verificationStatus: status,
              verified: status === 'verified',
              active: status !== 'suspended' && status !== 'rejected',
              electricallyQualified:
                typeof electricallyQualified === 'boolean'
                  ? electricallyQualified
                  : t.electricallyQualified,
              badge: status === 'verified' ? t.badge?.replace('Pending Verification', 'Verified Provider') : status.toUpperCase(),
            }
          : t
      )
    );
    await updateFirestoreVolunteerVerification(techId, status, electricallyQualified);
    recordAudit({
      entityType: 'provider',
      entityId: techId,
      who: userProfile?.uid || 'admin',
      whoRole: 'admin',
      what: `provider_${status}`,
      toStatus: status,
    });
  };

  const toggleVolunteerVerification = async (techId: string, currentVerified: boolean) => {
    await verifyProviderDecision(techId, currentVerified ? 'pending' : 'verified');
  };

  const reportConduct = async (
    targetType: ConductReport['targetType'],
    targetId: string,
    reason: string
  ) => {
    const rep: ConductReport = {
      id: `rep_${Date.now()}`,
      targetType,
      targetId,
      reportedBy: userProfile?.uid || 'anonymous',
      reason,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    setConductReports((prev) => [rep, ...prev]);
    await submitConductReportFirestore(rep);
    return rep;
  };

  const resolveConductReport = (reportId: string, status: 'resolved' | 'dismissed') => {
    setConductReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
  };

  const createRepairSession = async (session: Omit<RepairSessionEvent, 'id'>) => {
    const full: RepairSessionEvent = { ...session, id: `sess_${Date.now()}` };
    setRepairSessions((prev) => [full, ...prev]);
    await saveRepairSessionFirestore(full);
    return full;
  };

  const markNotificationRead = (notifId: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === notifId ? { ...n, read: true } : n)));
  };

  const updatePlatformConfig = async (next: AdminPlatformConfig) => {
    setPlatformConfig(next);
    await savePlatformConfigFirestore(next);
  };

  return {
    tickets,
    parts,
    technicians,
    diyGuides,
    notifications,
    conductReports,
    repairSessions,
    auditEvents,
    platformConfig,
    ticketsState,
    partsState,
    providersState,
    loadError,
    isFirestoreConnected,
    retryLoad: loadRemoteData,
    addTicket,
    updateTicketStatus,
    submitOffer,
    acceptOffer,
    sendMessage,
    acceptTicketAtomic,
    completeTicket,
    markUnrepairable,
    confirmCustomerTicket,
    disputeTicket,
    addSparePart,
    reservePart,
    approveReservation,
    confirmCollection,
    releasePart,
    addVolunteerProfile,
    verifyProviderDecision,
    toggleVolunteerVerification,
    reportConduct,
    resolveConductReport,
    createRepairSession,
    markNotificationRead,
    updatePlatformConfig,
  };
}
