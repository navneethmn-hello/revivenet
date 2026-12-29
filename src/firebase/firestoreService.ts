import {
  collection,
  doc,
  endAt,
  getDocs,
  getDoc,
  limit,
  orderBy,
  query,
  setDoc,
  startAt,
  updateDoc,
  where,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore';
import { auth, db } from './config';
import {
  AdminPlatformConfig,
  AppNotification,
  AuditEvent,
  ConductReport,
  PartReservationRecord,
  ProviderVerificationStatus,
  RepairCompletionDetails,
  RepairMessage,
  RepairOffer,
  RepairSessionEvent,
  RepairStatus,
  RepairTicket,
  SparePart,
  Technician,
  UserRole,
} from '../types';
import { DIY_GUIDES, MOCK_PARTS_INVENTORY, MOCK_TECHNICIANS } from '../utils/repairDatabase';
import {
  computeHaversineKm,
  computeSha256Hex,
  DEFAULT_ADMIN_CONFIG,
  encodeGeohash,
  geohashQueryRangesForRadius,
  generateCanonicalPassportString,
  isValidStateTransition,
  roundCoordinates2Decimals,
} from '../utils/repairLogic';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const REPAIR_REQUESTS_COL = 'repairRequests';
export const SPARE_PARTS_COL = 'spareParts';
export const PROVIDERS_COL = 'providers';
export const VOLUNTEERS_COL = 'volunteerProfiles';
export const REPAIR_GUIDES_COL = 'repairGuides';
export const REPAIR_HISTORY_COL = 'itemRepairHistory';
export const PASSPORTS_COL = 'passports';
export const EVENTS_COL = 'events';
export const NOTIFICATIONS_COL = 'notifications';
export const CONDUCT_REPORTS_COL = 'conductReports';
export const REPAIR_SESSIONS_COL = 'repairSessions';
export const CONFIG_COL = 'config';

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  actor?: { uid?: string; role?: UserRole }
): Promise<{ ok: boolean; data: T | null; error: string | null }> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      headers['Authorization'] = `Bearer ${token}`;
    } else if (actor?.uid) {
      headers['x-revive-uid'] = actor.uid;
      if (actor.role) headers['x-revive-role'] = actor.role;
    }

    const res = await fetch(path, { ...options, headers });
    const json = await res.json();
    return json;
  } catch (err: any) {
    return {
      ok: false,
      data: null,
      error: err?.message || 'Network request failed',
    };
  }
}

export async function seedInitialFirestoreData(seedTickets: RepairTicket[]) {
  if (!auth.currentUser) {
    // Unauthenticated guests do not attempt unprivileged seeding writes
    return;
  }

  try {
    // Fast sentinel check avoids scanning full collections on every login
    const seedMetaRef = doc(db, CONFIG_COL, 'seed_meta');
    const seedMetaSnap = await getDoc(seedMetaRef);
    if (seedMetaSnap.exists() && seedMetaSnap.data()?.initialized === true) {
      return;
    }

    const snap = await getDocs(query(collection(db, REPAIR_REQUESTS_COL), limit(1)));
    if (snap.empty) {
      for (const t of seedTickets) {
        const coords = roundCoordinates2Decimals(t.lat || 12.9279, t.lng || 77.6762);
        await setDoc(doc(db, REPAIR_REQUESTS_COL, t.id), {
          ...t,
          consumerAddress: t.locality || 'Bellandur, Bengaluru',
          consumerPhone: '',
          roundedLat: coords.lat,
          roundedLng: coords.lng,
          geohash: encodeGeohash(coords.lat, coords.lng, 6),
          ownerId: t.ownerId || auth.currentUser.uid,
          createdAt: t.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    const partsSnap = await getDocs(query(collection(db, SPARE_PARTS_COL), limit(1)));
    if (partsSnap.empty) {
      for (const p of MOCK_PARTS_INVENTORY) {
        await setDoc(doc(db, SPARE_PARTS_COL, p.id), {
          ...p,
          partId: p.id,
          ownerId: 'tech_1',
          status: 'available',
          availability: 'available',
          availableQuantity: p.inStockCount,
          reservedQuantity: 0,
          geohash:
            typeof p.lat === 'number' && typeof p.lng === 'number'
              ? encodeGeohash(p.lat, p.lng, 6)
              : undefined,
          createdAt: new Date().toISOString(),
        });
      }
    }

    const volsSnap = await getDocs(query(collection(db, VOLUNTEERS_COL), limit(1)));
    if (volsSnap.empty) {
      for (const v of MOCK_TECHNICIANS) {
        const providerPayload = {
          ...v,
          uid: v.id,
          supportedCategories: v.skills,
          verificationStatus: 'verified',
          verified: true,
          electricallyQualified: v.tier === 'independent_pro',
          active: true,
          paused: false,
          completedRepairs: v.reviewsCount,
          averageRating: v.rating,
          geohash: encodeGeohash(v.lat, v.lng, 6),
          updatedAt: new Date().toISOString(),
        };
        await setDoc(doc(db, VOLUNTEERS_COL, v.id), providerPayload);
      }
    }

    try {
      await setDoc(seedMetaRef, { initialized: true, updatedAt: new Date().toISOString() }, { merge: true });
    } catch {
      // Non-admin accounts may not write /config/seed_meta; rules safely reject it
    }
  } catch (error) {
    console.warn('Initial Firestore seeding skipped:', error);
  }
}

export function subscribeToRepairRequests(
  callback: (tickets: RepairTicket[]) => void,
  onError?: (errMsg: string) => void,
  ownerIdFilter?: string
) {
  const colRef = collection(db, REPAIR_REQUESTS_COL);
  const q = ownerIdFilter
    ? query(colRef, where('ownerId', '==', ownerIdFilter), limit(100))
    : query(colRef, limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const tickets: RepairTicket[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        tickets.push({
          id: docSnap.id,
          ticketNumber: data.ticketNumber || `REV-${docSnap.id.slice(-4)}`,
          consumerName: data.consumerName || 'Consumer',
          consumerPhone: data.consumerPhone || '',
          consumerAddress: data.consumerAddress || data.locality || '',
          lat: data.lat,
          lng: data.lng,
          roundedLat: data.roundedLat,
          roundedLng: data.roundedLng,
          geohash: data.geohash,
          applianceId: data.applianceId || '',
          applianceName: data.applianceName || 'Household Appliance',
          brand: data.brand,
          model: data.model,
          deviceAgeYears: data.deviceAgeYears,
          category: data.category || 'kitchen_electronics',
          symptomId: data.symptomId || '',
          symptomName: data.symptomName || 'Fault',
          likelyFault: data.likelyFault || 'Hardware defect',
          faultDescription: data.faultDescription,
          disposalIntent: data.disposalIntent || 'replace',
          requestMode: data.requestMode || 'open',
          repairMode: data.repairMode || 'drop_off',
          estimatedCost: data.estimatedCost || 0,
          replacementCost: data.replacementCost || 0,
          estimatedSavings: data.estimatedSavings || 0,
          costSnapshot: data.costSnapshot,
          aiDiagnosis: data.aiDiagnosis,
          status: data.status || 'submitted',
          statusHistory: data.statusHistory || [],
          offers: data.offers || [],
          messages: data.messages || [],
          assignedTechId: data.assignedTechId || data.assignedVolunteerId,
          assignedTechName: data.assignedTechName,
          tier: data.tier || 'independent_pro',
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt,
          photoUrl: data.photoUrl,
          photoUrls: data.photoUrls || [],
          urgency: data.urgency || 'Standard',
          matchedSparePart: data.matchedSparePart,
          reusedPartId: data.reusedPartId,
          serviceNotes: data.serviceNotes || [],
          qrCertificateCode: data.qrCertificateCode || `REV-CERT-${docSnap.id.slice(-6)}`,
          auditFingerprint: data.auditFingerprint,
          previousRecordHash: data.previousRecordHash,
          ownerId: data.ownerId,
          locality: data.locality,
          completionDetails: data.completionDetails,
          customerConfirmation: data.customerConfirmation,
          providerReported: data.providerReported,
        });
      });

      if (ownerIdFilter) {
        callback(tickets.filter((t) => t.ownerId === ownerIdFilter));
      } else {
        callback(tickets);
      }
    },
    (error) => {
      console.warn('Firestore repairRequests listener error:', error?.message || error);
      if (onError) onError(error?.message || 'Failed to load repair requests');
    }
  );
}

export function subscribeToSingleRepairRequest(
  requestId: string,
  canReadPrivate: boolean,
  onTicket: (ticket: RepairTicket | null) => void,
  onOffers: (offers: RepairOffer[]) => void,
  onMessages: (messages: RepairMessage[]) => void,
  onPrivate: (priv: { exactAddress?: string; consumerPhone?: string; exactLat?: number; exactLng?: number } | null) => void
) {
  const ticketRef = doc(db, REPAIR_REQUESTS_COL, requestId);
  const unsubTicket = onSnapshot(
    ticketRef,
    (snap) => {
      if (!snap.exists()) {
        onTicket(null);
        return;
      }
      onTicket({ id: snap.id, ...(snap.data() as Omit<RepairTicket, 'id'>) });
    },
    (err) => console.warn('Single ticket listener warning:', err?.message)
  );

  let unsubOffers = () => {};
  let unsubMsgs = () => {};
  let unsubPrivate = () => {};

  if (auth.currentUser) {
    unsubOffers = onSnapshot(
      collection(db, REPAIR_REQUESTS_COL, requestId, 'offers'),
      (snap) => {
        const list: RepairOffer[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<RepairOffer, 'id'>) }));
        onOffers(list);
      },
      () => {}
    );

    if (canReadPrivate) {
      unsubMsgs = onSnapshot(
        collection(db, REPAIR_REQUESTS_COL, requestId, 'messages'),
        (snap) => {
          const msgs: RepairMessage[] = [];
          snap.forEach((d) => msgs.push({ id: d.id, ...(d.data() as Omit<RepairMessage, 'id'>) }));
          msgs.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
          onMessages(msgs);
        },
        () => {}
      );

      unsubPrivate = onSnapshot(
        doc(db, REPAIR_REQUESTS_COL, requestId, 'private', 'contact'),
        (snap) => {
          onPrivate(snap.exists() ? (snap.data() as any) : null);
        },
        () => {}
      );
    }
  }

  return () => {
    unsubTicket();
    unsubOffers();
    unsubMsgs();
    unsubPrivate();
  };
}

export async function createFirestoreRepairRequest(
  ticket: Omit<RepairTicket, 'id' | 'ticketNumber' | 'createdAt'>,
  ownerId: string
): Promise<RepairTicket> {
  const newId = `tkt_${Date.now()}`;
  const ticketNumber = `REV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
  const qrCertificateCode = `REV-CERT-${Math.floor(10000 + Math.random() * 90000)}-${ticket.category.slice(0, 2).toUpperCase()}`;

  const locality =
    ticket.locality ||
    ticket.consumerAddress?.split(',').slice(-2).join(',').trim() ||
    'Bengaluru';
  const rounded = roundCoordinates2Decimals(ticket.lat || 12.9716, ticket.lng || 77.5946);
  const now = new Date().toISOString();

  // Keep parent document free of exact street address & phone before offer acceptance
  const publicPayload: RepairTicket = {
    ...ticket,
    id: newId,
    ticketNumber,
    ownerId,
    consumerPhone: '',
    consumerAddress: locality,
    roundedLat: rounded.lat,
    roundedLng: rounded.lng,
    geohash: encodeGeohash(rounded.lat, rounded.lng, 6),
    status: ticket.status || 'submitted',
    statusHistory: [
      {
        fromStatus: 'draft',
        toStatus: ticket.status || 'submitted',
        changedBy: ownerId,
        timestamp: now,
        note: 'Initial triage request created',
      },
    ],
    createdAt: now,
    updatedAt: now,
    qrCertificateCode,
    locality,
    serviceNotes: [`Ticket registered on Revive Network. Initial triage: ${ticket.likelyFault}`],
  };

  if (auth.currentUser) {
    try {
      await setDoc(doc(db, REPAIR_REQUESTS_COL, newId), publicPayload);
      await setDoc(doc(db, REPAIR_REQUESTS_COL, newId, 'private', 'contact'), {
        exactAddress: ticket.consumerAddress || locality,
        exactLat: ticket.lat || rounded.lat,
        exactLng: ticket.lng || rounded.lng,
        consumerPhone: ticket.consumerPhone || '',
        updatedAt: now,
      });
    } catch (error) {
      console.warn('Could not persist repair request to Firestore:', error);
    }
  }

  return {
    ...publicPayload,
    consumerAddress: ticket.consumerAddress || locality,
    consumerPhone: ticket.consumerPhone || '',
  };
}

export async function acceptFirestoreRepairRequestAtomic(
  ticketId: string,
  fixerId: string,
  fixerName: string,
  note = 'Task accepted by verified provider'
): Promise<{ success: boolean; error?: string; ticket?: RepairTicket }> {
  if (!auth.currentUser) {
    return { success: true };
  }

  const docRef = doc(db, REPAIR_REQUESTS_COL, ticketId);

  try {
    return await runTransaction(db, async (transaction) => {
      const docSnap = await transaction.get(docRef);
      if (!docSnap.exists()) {
        throw new Error('Repair request does not exist');
      }

      const currentData = docSnap.data() as RepairTicket;
      const isAvailable =
        currentData.status === 'triage' ||
        currentData.status === 'awaiting_volunteer' ||
        currentData.status === 'submitted' ||
        currentData.status === 'offered';

      if (!isAvailable || (currentData.assignedTechId && currentData.assignedTechId !== fixerId)) {
        throw new Error(
          `This task has already been claimed by ${currentData.assignedTechName || 'another provider'}.`
        );
      }

      const now = new Date().toISOString();
      const existingNotes = currentData.serviceNotes || [];
      const updatedNotes = [...existingNotes, `[${new Date().toLocaleTimeString()}] ${note} (${fixerName})`];
      const history = currentData.statusHistory || [];

      const updatePayload: Partial<RepairTicket> = {
        status: 'accepted',
        assignedTechId: fixerId,
        assignedTechName: fixerName,
        serviceNotes: updatedNotes,
        statusHistory: [
          ...history,
          {
            fromStatus: currentData.status,
            toStatus: 'accepted',
            changedBy: fixerId,
            timestamp: now,
            note,
          },
        ],
        updatedAt: now,
      };

      transaction.update(docRef, updatePayload);
      return {
        success: true,
        ticket: { ...currentData, ...updatePayload },
      };
    });
  } catch (err: any) {
    console.warn('Atomic acceptance fallback:', err?.message);
    return {
      success: false,
      error: err.message || 'Failed to accept task',
    };
  }
}

export async function updateFirestoreRepairStatus(
  ticketId: string,
  newStatus: RepairStatus,
  note?: string,
  ticket?: RepairTicket,
  actorId = 'system'
) {
  if (!auth.currentUser) return;

  try {
    const docRef = doc(db, REPAIR_REQUESTS_COL, ticketId);
    const existingSnap = await getDoc(docRef);
    const existingData = existingSnap.exists() ? (existingSnap.data() as RepairTicket) : ticket;

    if (existingData?.status && !isValidStateTransition(existingData.status, newStatus)) {
      console.warn(`Disallowed status transition from ${existingData.status} to ${newStatus}`);
      return;
    }

    const now = new Date().toISOString();
    const notes = existingData?.serviceNotes ? [...existingData.serviceNotes] : [];
    if (note) notes.push(`[${new Date().toLocaleTimeString()}] ${note}`);
    const history = existingData?.statusHistory || [];

    await updateDoc(docRef, {
      status: newStatus,
      serviceNotes: notes,
      statusHistory: [
        ...history,
        {
          fromStatus: existingData?.status || 'unknown',
          toStatus: newStatus,
          changedBy: actorId,
          timestamp: now,
          note,
        },
      ],
      updatedAt: now,
    });
  } catch (error) {
    console.warn('Failed updating repair status in Firestore:', error);
  }
}

export async function completeFirestoreRepair(
  ticketId: string,
  details: RepairCompletionDetails,
  technicianName = 'Ramesh Sharma'
): Promise<boolean> {
  if (!auth.currentUser) return true;

  try {
    const docRef = doc(db, REPAIR_REQUESTS_COL, ticketId);
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) return false;

    const data = existingSnap.data() as RepairTicket;
    const certCode = data.qrCertificateCode || `REV-CERT-${ticketId.slice(-6)}`;
    const repairDate = details.completedAt || new Date().toISOString();

    const canonical = generateCanonicalPassportString({
      certificateCode: certCode,
      ticketNumber: data.ticketNumber,
      applianceName: data.applianceName,
      repairDate,
      previousRecordHash: data.previousRecordHash || 'GENESIS_RECORD_000',
    });
    const auditFingerprint = computeSha256Hex(canonical);

    const notes = data.serviceNotes ? [...data.serviceNotes] : [];
    notes.push(
      `[Completion Logged] ${details.workPerformed}. Parts: ${details.partsReplaced.join(', ') || 'Cleaned/Serviced'}. Total: ₹${details.totalCost}`
    );

    await updateDoc(docRef, {
      status: 'awaiting_confirmation',
      completionDetails: details,
      auditFingerprint,
      serviceNotes: notes,
      providerReported: true,
      updatedAt: new Date().toISOString(),
    });

    return true;
  } catch (error) {
    console.warn('Firestore completion error:', error);
    return false;
  }
}

export async function confirmCustomerFirestoreRepair(
  ticketId: string,
  rating: number,
  feedback: string,
  ratingTags: string[] = []
): Promise<boolean> {
  if (!auth.currentUser) return true;

  try {
    const docRef = doc(db, REPAIR_REQUESTS_COL, ticketId);
    const snap = await getDoc(docRef);
    const data = snap.exists() ? (snap.data() as RepairTicket) : null;
    const now = new Date().toISOString();

    await updateDoc(docRef, {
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
    });

    if (data) {
      const certCode = data.qrCertificateCode || `REV-CERT-${ticketId.slice(-6)}`;
      const repairDate = data.completionDetails?.completedAt || now;
      const canonical = generateCanonicalPassportString({
        certificateCode: certCode,
        ticketNumber: data.ticketNumber,
        applianceName: data.applianceName,
        repairDate,
        previousRecordHash: data.previousRecordHash || 'GENESIS_RECORD_000',
      });
      const auditFingerprint = computeSha256Hex(canonical);
      const historyId = `pass_${Date.now()}`;

      const passportDoc = {
        recordId: historyId,
        repairRequestId: ticketId,
        ticketNumber: data.ticketNumber,
        applianceName: data.applianceName,
        ownerId: data.ownerId || auth.currentUser.uid,
        repairDate,
        faultDescription: data.completionDetails?.faultIdentified || data.symptomName,
        workPerformed: data.completionDetails?.workPerformed || 'Verified repair completion',
        replacedComponents: data.completionDetails?.partsReplaced || [],
        repairCost: data.completionDetails?.totalCost ?? data.estimatedCost,
        replacementCost: data.replacementCost,
        moneySaved: Math.max(0, data.replacementCost - (data.completionDetails?.totalCost ?? data.estimatedCost)),
        technicianName: data.assignedTechName || 'Verified Fixer',
        qrCertificateCode: certCode,
        auditFingerprint,
        verifiedByCustomer: true,
        createdAt: now,
      };

      await Promise.all([
        setDoc(doc(db, REPAIR_HISTORY_COL, historyId), passportDoc),
        setDoc(doc(db, PASSPORTS_COL, certCode), passportDoc),
      ]);
    }
    return true;
  } catch (e) {
    console.warn('Customer confirmation error:', e);
    return false;
  }
}

export function subscribeToSpareParts(
  callback: (parts: SparePart[]) => void,
  onError?: (errMsg: string) => void
) {
  const q = query(collection(db, SPARE_PARTS_COL), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const parts: SparePart[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        parts.push({
          id: docSnap.id,
          ownerId: data.ownerId,
          partName: data.partName || 'Spare Part',
          partCode: data.partCode || 'PRT-GEN',
          category: data.category || 'kitchen_electronics',
          compatibleAppliances: data.compatibleAppliances || [],
          condition: data.condition || 'Salvaged & Tested',
          price: data.price || 0,
          isFree: data.isFree ?? data.price === 0,
          sellerName: data.sellerName || 'Community Workshop',
          sellerTier: data.sellerTier || 'Technician',
          distanceKm: data.distanceKm || 1.0,
          inStockCount: data.inStockCount ?? 1,
          location: data.location || 'Local',
          exactPickupAddress: data.exactPickupAddress,
          geohash: data.geohash,
          lat: data.lat,
          lng: data.lng,
          specs: data.specs || '',
          status: data.status || 'available',
          availableQuantity: data.availableQuantity ?? data.inStockCount ?? 1,
          reservedQuantity: data.reservedQuantity || 0,
          flagged: data.flagged || false,
          activeReservations: data.activeReservations || [],
        });
      });
      callback(parts);
    },
    (error) => {
      console.warn('Firestore spareParts listener error:', error?.message);
      if (onError) onError(error?.message || 'Failed to load spare parts');
    }
  );
}

export async function addFirestoreSparePart(part: Omit<SparePart, 'id'>, ownerId: string) {
  const newId = `part_${Date.now()}`;
  const rounded =
    typeof part.lat === 'number' && typeof part.lng === 'number'
      ? roundCoordinates2Decimals(part.lat, part.lng)
      : null;
  const payload = {
    ...part,
    partId: newId,
    ownerId,
    status: 'available',
    availability: 'available',
    availableQuantity: part.inStockCount,
    reservedQuantity: 0,
    ...(rounded ? { geohash: encodeGeohash(rounded.lat, rounded.lng, 6) } : {}),
    createdAt: new Date().toISOString(),
  };

  if (auth.currentUser) {
    try {
      await setDoc(doc(db, SPARE_PARTS_COL, newId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${SPARE_PARTS_COL}/${newId}`);
    }
  }
  return { ...payload, id: newId } as SparePart;
}

export async function reserveFirestoreSparePartAtomic(
  partId: string,
  repairRequestId: string,
  reservedBy: string,
  quantity = 1
): Promise<{ success: boolean; reservationId?: string; error?: string }> {
  if (!auth.currentUser) {
    return {
      success: true,
      reservationId: `res_${Date.now()}_demo`,
    };
  }

  const docRef = doc(db, SPARE_PARTS_COL, partId);

  try {
    return await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(docRef);
      if (!snap.exists()) {
        throw new Error('Spare part does not exist in inventory');
      }

      const partData = snap.data() as SparePart;
      const currentAvailable =
        partData.availableQuantity !== undefined ? partData.availableQuantity : partData.inStockCount;

      if (currentAvailable < quantity) {
        throw new Error(`Only ${currentAvailable} units available in stock`);
      }

      const reservationId = `res_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

      const newReservation: PartReservationRecord = {
        reservationId,
        repairRequestId,
        reservedBy,
        quantity,
        status: 'pending_approval',
        createdAt: now,
        expiresAt,
      };

      const newAvailable = currentAvailable - quantity;
      const newReserved = (partData.reservedQuantity || 0) + quantity;

      transaction.update(docRef, {
        availableQuantity: newAvailable,
        reservedQuantity: newReserved,
        inStockCount: newAvailable,
        status: newAvailable === 0 ? 'reserved' : 'available',
        activeReservations: [...(partData.activeReservations || []), newReservation],
        updatedAt: now,
      });

      return { success: true, reservationId };
    });
  } catch (e: any) {
    console.warn('Reservation error:', e);
    return { success: false, error: e.message || 'Failed to reserve part' };
  }
}

export async function releaseFirestoreSparePartAtomic(
  partId: string,
  reservationId: string
): Promise<{ success: boolean; error?: string }> {
  if (!auth.currentUser) return { success: true };

  const docRef = doc(db, SPARE_PARTS_COL, partId);

  try {
    return await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(docRef);
      if (!snap.exists()) throw new Error('Part not found');

      const partData = snap.data() as SparePart;
      const reservations = partData.activeReservations || [];
      const reservation = reservations.find((r) => r.reservationId === reservationId);
      if (!reservation) return { success: true };

      const updatedReservations = reservations.filter((r) => r.reservationId !== reservationId);
      const currentAvailable =
        partData.availableQuantity !== undefined ? partData.availableQuantity : partData.inStockCount;
      const newAvailable = currentAvailable + reservation.quantity;
      const newReserved = Math.max(0, (partData.reservedQuantity || 0) - reservation.quantity);

      transaction.update(docRef, {
        availableQuantity: newAvailable,
        reservedQuantity: newReserved,
        inStockCount: newAvailable,
        status: 'available',
        activeReservations: updatedReservations,
        updatedAt: new Date().toISOString(),
      });

      return { success: true };
    });
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to release reservation' };
  }
}

function mapVolunteerDocToTechnician(docSnapId: string, data: Record<string, any>): Technician {
  return {
    id: docSnapId,
    name: data.name || 'Volunteer Fixer',
    businessName: data.businessName || '',
    tier: data.tier || 'volunteer',
    tierLabel:
      data.tierLabel ||
      (data.tier === 'volunteer'
        ? 'Community Volunteer / Hobbyist'
        : data.tier === 'repair_cafe'
        ? 'NGO / Community Repair Cafe'
        : 'Independent Local Pro'),
    rating: typeof data.rating === 'number' ? data.rating : 5.0,
    reviewsCount: typeof data.reviewsCount === 'number' ? data.reviewsCount : 1,
    skills: data.skills || data.supportedCategories || ['climate_airflow', 'kitchen_electronics'],
    skillTags: data.skillTags || [],
    tools: data.tools || [],
    repairModes: data.repairModes || ['drop_off', 'home_visit'],
    distanceKm: typeof data.distanceKm === 'number' ? data.distanceKm : 1.5,
    address: data.address || 'Bengaluru',
    geohash: data.geohash,
    serviceRadiusKm: data.serviceRadiusKm || 15,
    baseFee: typeof data.baseFee === 'number' ? data.baseFee : 0,
    phone: data.phone || '',
    badge: data.badge || (data.tier === 'volunteer' ? 'Free / Barter Labor' : 'Certified Pro'),
    verified: data.verified ?? data.verificationStatus === 'verified',
    verificationStatus: data.verificationStatus || (data.verified ? 'verified' : 'pending'),
    verificationLevel: data.verificationLevel || 'identity_skill',
    electricallyQualified: Boolean(data.electricallyQualified ?? data.tier === 'independent_pro'),
    active: data.active ?? true,
    paused: Boolean(data.paused),
    availability: data.availability || 'Available Today',
    lat: typeof data.lat === 'number' ? data.lat : 12.9716,
    lng: typeof data.lng === 'number' ? data.lng : 77.6412,
    evidenceDocs: data.evidenceDocs || [],
    completedRepairs: data.completedRepairs ?? data.reviewsCount ?? 0,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function subscribeToVolunteerProfiles(
  callback: (volunteers: Technician[]) => void,
  onError?: (errMsg: string) => void
) {
  const q = query(collection(db, VOLUNTEERS_COL), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const volunteers: Technician[] = [];
      snapshot.forEach((docSnap) => {
        volunteers.push(mapVolunteerDocToTechnician(docSnap.id, docSnap.data()));
      });
      callback(volunteers);
    },
    (error) => {
      console.warn('Firestore volunteerProfiles listener error:', error?.message);
      if (onError) onError(error?.message || 'Failed to load providers');
    }
  );
}

/**
 * Live geohash-bounded Firestore subscription for map views.
 * Queries only the 3x3 geohash cells covering (lat, lng, radiusKm) with per-cell limits,
 * merges matching providers in memory, and filters accurately via haversine distance.
 */
export function subscribeToProvidersInBounds(
  lat: number,
  lng: number,
  radiusKm: number,
  callback: (providers: Array<Technician & { distanceKm: number }>, meta: { cellCount: number; docCount: number }) => void,
  onError?: (errMsg: string) => void
): () => void {
  const ranges = geohashQueryRangesForRadius(lat, lng, radiusKm);
  const bucketMap = new Map<string, Map<string, Technician>>();
  const unsubs: Array<() => void> = [];

  const emitMerged = () => {
    const merged = new Map<string, Technician>();
    bucketMap.forEach((cellDocs) => {
      cellDocs.forEach((tech, id) => {
        merged.set(id, tech);
      });
    });

    const filtered = Array.from(merged.values())
      .map((tech) => ({
        ...tech,
        distanceKm: computeHaversineKm(lat, lng, tech.lat, tech.lng),
      }))
      .filter((tech) => tech.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    callback(filtered, { cellCount: ranges.length, docCount: merged.size });
  };

  ranges.forEach((range) => {
    const q = query(
      collection(db, VOLUNTEERS_COL),
      orderBy('geohash'),
      startAt(range.start),
      endAt(range.end),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const cellDocs = new Map<string, Technician>();
        snapshot.forEach((docSnap) => {
          cellDocs.set(docSnap.id, mapVolunteerDocToTechnician(docSnap.id, docSnap.data()));
        });
        bucketMap.set(range.prefix, cellDocs);
        emitMerged();
      },
      (error) => {
        console.warn(`Firestore geohash cell ${range.prefix} listener warning:`, error?.message);
        if (onError) onError(error?.message || 'Unable to query nearby map providers');
      }
    );
    unsubs.push(unsub);
  });

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export async function registerFirestoreVolunteerProfile(
  profile: Omit<Technician, 'id'>,
  userId?: string
): Promise<Technician> {
  const newId = userId || `vol_${Date.now()}`;
  const now = new Date().toISOString();
  // Spec Section 6.7: All new provider applications enter verificationStatus: 'pending' and verified: false
  const payload = {
    ...profile,
    id: newId,
    uid: newId,
    verificationStatus: 'pending' as ProviderVerificationStatus,
    verified: false,
    electricallyQualified: false,
    active: true,
    paused: false,
    completedRepairs: 0,
    rating: 5.0,
    reviewsCount: 0,
    geohash: encodeGeohash(profile.lat, profile.lng, 6),
    createdAt: now,
    updatedAt: now,
  };

  if (auth.currentUser) {
    try {
      await setDoc(doc(db, VOLUNTEERS_COL, newId), payload);
    } catch (error) {
      console.warn('Could not persist volunteer profile to Firestore:', error);
    }
  }
  return payload;
}

export async function updateFirestoreVolunteerVerification(
  techId: string,
  status: ProviderVerificationStatus,
  electricallyQualified?: boolean
) {
  if (!auth.currentUser) return;

  try {
    const docRef = doc(db, VOLUNTEERS_COL, techId);
    const updates: Record<string, any> = {
      verificationStatus: status,
      verified: status === 'verified',
      active: status !== 'suspended' && status !== 'rejected',
      updatedAt: new Date().toISOString(),
    };
    if (typeof electricallyQualified === 'boolean') {
      updates.electricallyQualified = electricallyQualified;
    }
    await updateDoc(docRef, updates);
  } catch (error) {
    console.warn('Failed updating provider verification in Firestore:', error);
  }
}

export async function loadPlatformConfigFirestore(): Promise<AdminPlatformConfig> {
  try {
    const snap = await getDoc(doc(db, CONFIG_COL, 'platform'));
    if (snap.exists()) {
      return { ...DEFAULT_ADMIN_CONFIG, ...(snap.data() as Partial<AdminPlatformConfig>) };
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_ADMIN_CONFIG;
}

export async function savePlatformConfigFirestore(cfg: AdminPlatformConfig) {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, CONFIG_COL, 'platform'), { ...cfg, updatedAt: new Date().toISOString() }, { merge: true });
  } catch (err) {
    console.warn('Failed saving platform config:', err);
  }
}

export async function pushNotificationFirestore(uid: string, notif: Omit<AppNotification, 'id' | 'uid' | 'read' | 'createdAt'>) {
  if (!auth.currentUser || !uid) return;
  const id = `notif_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  try {
    await setDoc(doc(db, NOTIFICATIONS_COL, uid, 'items', id), {
      ...notif,
      id,
      uid,
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Ignore notification write errors if rules prevent cross-user write in sandbox
  }
}

export function subscribeToNotifications(uid: string, callback: (items: AppNotification[]) => void) {
  if (!auth.currentUser || !uid) {
    return () => {};
  }
  const q = query(collection(db, NOTIFICATIONS_COL, uid, 'items'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: AppNotification[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callback(list);
    },
    () => {}
  );
}

export async function submitOfferFirestore(requestId: string, offer: RepairOffer) {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, REPAIR_REQUESTS_COL, requestId, 'offers', offer.id), offer);
  } catch (err) {
    console.warn('Could not save offer to Firestore:', err);
  }
}

export async function sendMessageFirestore(requestId: string, msg: RepairMessage) {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, REPAIR_REQUESTS_COL, requestId, 'messages', msg.id), msg);
  } catch (err) {
    console.warn('Could not save message to Firestore:', err);
  }
}

export async function logAuditEventFirestore(event: AuditEvent) {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, EVENTS_COL, event.id), {
      ...event,
      actorId: auth.currentUser.uid,
    });
  } catch {
    // Best-effort audit logging
  }
}

export async function submitConductReportFirestore(report: ConductReport) {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, CONDUCT_REPORTS_COL, report.id), {
      ...report,
      reporterId: auth.currentUser.uid,
    });
  } catch (err) {
    console.warn('Could not submit conduct report:', err);
  }
}

export async function saveRepairSessionFirestore(session: RepairSessionEvent) {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, REPAIR_SESSIONS_COL, session.id), session);
  } catch (err) {
    console.warn('Could not save repair session:', err);
  }
}

export async function fetchPassportByCode(certCode: string) {
  try {
    const snap = await getDoc(doc(db, PASSPORTS_COL, certCode));
    if (snap.exists()) return snap.data();
  } catch {
    // Fallback handled in store
  }
  return null;
}

export { DIY_GUIDES };
