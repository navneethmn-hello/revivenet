export type ApplianceCategory =
  | 'climate_airflow'
  | 'large_appliances'
  | 'kitchen_electronics'
  | 'personal_it';

export type DangerLevel = 'safe' | 'moderate' | 'lethal_hazard';
export type ProviderTier = 'volunteer' | 'independent_pro' | 'repair_cafe';

export type UserRole =
  | 'customer'
  | 'volunteer'
  | 'independent_pro'
  | 'organisation'
  | 'admin';

export type ProviderVerificationStatus =
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'suspended'
  | 'unverified';

export type DisposalIntent = 'replace' | 'discard' | 'keep_as_is' | 'not_sure';

export type CostBenefitRecommendation = 'Repair' | 'Consider' | 'Replace';

export interface SymptomDiagnostic {
  id: string;
  name: string;
  description: string;
  likelyFault: string;
  partCostMin: number;
  partCostMax: number;
  laborCost: number;
  replacementCost: number;
  carbonKgSaved: number;
  ewasteKgDiverted: number;
  repairabilityScore: number; // 1-10
  compatiblePartNames: string[];
  recommendedTier: ProviderTier;
  diyGuideId?: string;
}

export interface ApplianceItem {
  id: string;
  name: string;
  category: ApplianceCategory;
  categoryLabel: string;
  icon: string;
  dangerLevel: DangerLevel;
  dangerWarning?: string;
  diyAllowed: boolean;
  typicalLifespanYears: number;
  avgWeightKg: number;
  symptoms: SymptomDiagnostic[];
}

export interface CostSnapshot {
  partsCost: number;
  labourCost: number;
  additionalCost: number;
  totalRepairCost: number;
  replacementCost: number;
  savings: number;
  ratio: number;
  recommendation: CostBenefitRecommendation;
  deviceAgeYears?: number;
  expectedLifespanYears?: number;
  remainingLifespanYears?: number;
  repairAnyway?: boolean;
  thresholdsUsed: {
    repairMaxRatio: number;
    considerMaxRatio: number;
  };
  computedAt: string;
}

export interface CostBenefitResult {
  appliance: ApplianceItem;
  symptom: SymptomDiagnostic;
  avgPartCost: number;
  totalRepairCost: number;
  replacementCost: number;
  netSavings: number;
  percentSaved: number;
  ratio: number;
  recommendation: CostBenefitRecommendation;
  costSnapshot: CostSnapshot;
  verdict: string;
  carbonKgSaved: number;
  ewasteKgDiverted: number;
  isHighHazard: boolean;
  diyAllowed: boolean;
  recommendedTier: ProviderTier;
}

export interface Technician {
  id: string;
  name: string;
  businessName?: string;
  tier: ProviderTier;
  tierLabel: string;
  rating: number;
  reviewsCount: number;
  skills: ApplianceCategory[];
  skillTags?: string[];
  tools?: string[];
  repairModes?: ('drop_off' | 'home_visit' | 'remote_guidance')[];
  distanceKm: number;
  travelTimeMinutes?: number;
  travelTimeIsApprox?: boolean;
  address: string;
  geohash?: string;
  serviceRadiusKm?: number;
  baseFee: number;
  priceRange?: { min: number; max: number };
  phone: string;
  badge?: string;
  verified: boolean;
  verificationStatus?: ProviderVerificationStatus;
  verificationLevel?: 'identity' | 'identity_skill' | 'organisation_backed';
  electricallyQualified?: boolean;
  active?: boolean;
  paused?: boolean;
  availability: 'Available Today' | 'Next Day' | 'Weekend Cafe';
  lat: number;
  lng: number;
  matchScore?: number;
  matchReasons?: string[];
  evidenceDocs?: string[];
  bio?: string;
  completedRepairs?: number;
  hoursLogged?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type SparePartStatus =
  | 'available'
  | 'reserved'
  | 'approved'
  | 'collected'
  | 'withdrawn'
  | 'removed';

export interface PartReservationRecord {
  reservationId: string;
  repairRequestId: string;
  reservedBy: string;
  reservedByName?: string;
  quantity: number;
  status: 'pending_approval' | 'approved' | 'declined' | 'collected' | 'expired';
  donorConfirmed?: boolean;
  collectorConfirmed?: boolean;
  createdAt?: string;
  expiresAt: string;
}

export interface SparePart {
  id: string;
  ownerId?: string;
  partName: string;
  partCode: string;
  category: ApplianceCategory;
  compatibleAppliances: string[];
  condition: 'Brand New (Surplus)' | 'Salvaged & Tested' | 'Refurbished OEM' | 'Untested';
  price: number;
  isFree?: boolean;
  sellerName: string;
  sellerTier: 'Shop' | 'Technician' | 'Volunteer';
  distanceKm: number;
  inStockCount: number;
  location: string;
  exactPickupAddress?: string;
  geohash?: string;
  lat?: number;
  lng?: number;
  photoUrls?: string[];
  specs: string;
  status?: SparePartStatus;
  voltageRating?: string;
  currentRating?: string;
  powerRating?: string;
  availableQuantity?: number;
  reservedQuantity?: number;
  flagged?: boolean;
  activeReservations?: PartReservationRecord[];
}

export type RepairStatus =
  | 'draft'
  | 'submitted'
  | 'offered'
  | 'accepted'
  | 'scheduled'
  | 'in_progress'
  | 'awaiting_confirmation'
  | 'completed'
  | 'unrepairable'
  | 'disputed'
  | 'cancelled'
  | 'expired'
  // Legacy / backwards-compatible statuses kept valid
  | 'awaiting_volunteer'
  | 'triage'
  | 'assigned'
  | 'in_repair'
  | 'awaiting_parts'
  | 'repaired'
  | 'customer_confirmed'
  | 'closed';

export interface RepairStatusChange {
  fromStatus: string;
  toStatus: string;
  changedBy: string;
  timestamp: string;
  note?: string;
}

export interface RepairOffer {
  id: string;
  providerId: string;
  providerName: string;
  providerTier: ProviderTier;
  type: 'free' | 'paid' | 'barter';
  priceEstimate: number;
  barterText?: string;
  partsIncluded: boolean;
  earliestSlot: string;
  message: string;
  status: 'pending' | 'accepted' | 'declined';
  matchScore: number;
  rating: number;
  distanceKm: number;
  createdAt: string;
}

export interface RepairMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  shareContact?: boolean;
  sharedPhone?: string;
  sharedEmail?: string;
  reported?: boolean;
  createdAt: string;
}

export interface RepairCompletionDetails {
  faultIdentified: string;
  workPerformed: string;
  partsReplaced: string[];
  totalCost: number;
  completedAt: string;
  beforePhotos?: string[];
  afterPhotos?: string[];
  technicianSignature?: string;
  completionNotes?: string;
  unrepairableReason?: string;
}

export interface CustomerConfirmationDetails {
  confirmedAt: string;
  rating?: number;
  ratingTags?: string[];
  feedback?: string;
  isConfirmed: boolean;
  providerReported?: boolean;
  disputeReason?: string;
}

export interface ApplianceEmissionsMeta {
  applianceId: string;
  referenceWeightKg: number;
  weightConfidence: 'Measured' | 'Empirical Dataset' | 'Manufacturer Spec';
  manufacturingEmissionsKgCO2ePerKg: number;
  lifecycleSource: string;
  methodologyVersion: string;
}

export interface DiagnosisFaultCandidate {
  name: string;
  confidence: number; // 0-1
  reasoning: string;
}

export interface StructuredAIDiagnosis {
  likelyFaults: DiagnosisFaultCandidate[];
  suggestedChecks: string[];
  partsNeeded: string[];
  safetyLevel: DangerLevel;
  diyAllowed: boolean;
  needsProfessional: boolean;
  modelName: string;
  timestamp: string;
  isPreliminary: true;
  aiUnavailable?: boolean;
  // Backwards compatibility helpers
  possibleCauses?: string[];
  likelyComponents?: string[];
  troubleshootingSteps?: string[];
  difficulty?: string;
  safetyWarnings?: string[];
  recommendedAction?: string;
}

export interface RepairTicket {
  id: string;
  ticketNumber: string;
  consumerName: string;
  consumerPhone: string;
  consumerAddress: string;
  lat?: number;
  lng?: number;
  geohash?: string;
  roundedLat?: number;
  roundedLng?: number;
  applianceId: string;
  applianceName: string;
  brand?: string;
  model?: string;
  deviceAgeYears?: number;
  category: ApplianceCategory;
  symptomId: string;
  symptomName: string;
  likelyFault: string;
  faultDescription?: string;
  disposalIntent?: DisposalIntent;
  requestMode?: 'direct' | 'open';
  repairMode?: 'drop_off' | 'home_visit' | 'remote_guidance';
  estimatedCost: number;
  replacementCost: number;
  estimatedSavings: number;
  costSnapshot?: CostSnapshot;
  aiDiagnosis?: StructuredAIDiagnosis;
  status: RepairStatus;
  statusHistory?: RepairStatusChange[];
  offers?: RepairOffer[];
  messages?: RepairMessage[];
  completionDetails?: RepairCompletionDetails;
  customerConfirmation?: CustomerConfirmationDetails;
  assignedTechId?: string;
  assignedTechName?: string;
  tier: ProviderTier;
  createdAt: string;
  updatedAt?: string;
  expiresAt?: string;
  confirmDeadlineAt?: string;
  photoUrl?: string;
  photoUrls?: string[];
  urgency: 'Standard' | 'Urgent (Within 4h)' | 'Weekend Drop-off';
  matchedSparePart?: SparePart;
  reusedPartId?: string;
  serviceNotes?: string[];
  qrCertificateCode?: string;
  auditFingerprint?: string;
  previousRecordHash?: string;
  ownerId?: string;
  locality?: string;
  providerReported?: boolean;
}

export interface DIYGuide {
  id: string;
  applianceId: string;
  applianceName: string;
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced (Pro Only)';
  durationMinutes: number;
  toolsNeeded: string[];
  partsNeeded: string[];
  dangerLevel: DangerLevel;
  opensMainsEnclosure?: boolean;
  safetyAdvisory?: string;
  steps: {
    stepNumber: number;
    title: string;
    instruction: string;
    proTip?: string;
  }[];
}

export interface AuditEvent {
  id: string;
  entityType: 'repair' | 'part' | 'provider' | 'passport' | 'report';
  entityId: string;
  who: string;
  whoRole: string;
  what: string;
  fromStatus?: string;
  toStatus?: string;
  when: string;
  reason?: string;
}

export interface AppNotification {
  id: string;
  uid: string;
  type:
    | 'new_match'
    | 'new_offer'
    | 'offer_accepted'
    | 'status_change'
    | 'new_message'
    | 'part_reservation'
    | 'verification_result'
    | 'dispute_update'
    | 'confirmation_reminder';
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt: string;
}

export interface ConductReport {
  id: string;
  targetType: 'message' | 'part' | 'provider' | 'ticket';
  targetId: string;
  reportedBy: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface RepairSessionEvent {
  id: string;
  organisationName: string;
  title: string;
  date: string;
  locality: string;
  capacity: number;
  categories: ApplianceCategory[];
}

export interface AdminPlatformConfig {
  costThresholds: {
    repairMaxRatio: number;
    considerMaxRatio: number;
  };
  hardGatedAppliances: string[];
  matchWeights: {
    skillAndFaultFit: number;
    availability: number;
    distance: number;
    experience: number;
    rating: number;
    verificationLevel: number;
  };
  defaultMaxRadiusKm: number;
  version: string;
}
