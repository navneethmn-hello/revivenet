import React, { useMemo, useState } from 'react';
import {
  RepairTicket,
  SparePart,
  ApplianceCategory,
  RepairCompletionDetails,
  RepairStatus,
  Technician,
} from '../types';
import {
  Package,
  Layers,
  MapPin,
  Clock,
  CheckCircle2,
  AlertCircle,
  Plus,
  Phone,
  ShieldCheck,
  Lock,
  FileCheck,
  X,
  Upload,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { CATEGORIES_CONFIG } from '../utils/repairDatabase';
import {
  evaluateSafetyPolicy,
  getLegalNextStatuses,
  redactTicketLocationForViewer,
  validateSparePartListing,
} from '../utils/repairLogic';
import { useAuth } from '../firebase/authContext';
import { navigateTo } from '../utils/router';

interface FixerPortalProps {
  tickets: RepairTicket[];
  parts: SparePart[];
  technicians?: Technician[];
  onUpdateTicketStatus: (ticketId: string, status: RepairStatus, note?: string) => void;
  onAcceptTicketAtomic?: (
    ticketId: string,
    fixerId: string,
    fixerName: string,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  onCompleteTicket?: (
    ticketId: string,
    details: RepairCompletionDetails,
    techName?: string
  ) => Promise<boolean>;
  onMarkUnrepairable?: (ticketId: string, reason: string) => Promise<void>;
  onAddPart: (part: Omit<SparePart, 'id'>) => void;
  currentFixerId?: string;
  currentFixerName?: string;
}

export const FixerPortal: React.FC<FixerPortalProps> = ({
  tickets,
  parts,
  technicians = [],
  onUpdateTicketStatus,
  onAcceptTicketAtomic,
  onCompleteTicket,
  onMarkUnrepairable,
  onAddPart,
  currentFixerId,
  currentFixerName,
}) => {
  const { userProfile } = useAuth();
  const effectiveFixerId = currentFixerId || userProfile?.uid || 'tech_1';
  const effectiveFixerName = currentFixerName || userProfile?.displayName || 'Ramesh Sharma';
  const activeRole = userProfile?.activeRole || 'independent_pro';

  const myProviderRecord = useMemo(
    () =>
      technicians.find(
        (t) =>
          t.id === effectiveFixerId ||
          t.name.toLowerCase() === effectiveFixerName.toLowerCase()
      ),
    [technicians, effectiveFixerId, effectiveFixerName]
  );

  const isVerifiedProvider =
    activeRole === 'admin' ||
    (myProviderRecord ? myProviderRecord.verified : Boolean(userProfile?.isSimulated));
  const isElectricallyQualified =
    activeRole === 'admin' ||
    Boolean(
      myProviderRecord?.electricallyQualified ??
        (activeRole === 'independent_pro')
    );

  const [activeTab, setActiveTab] = useState<'radar' | 'kanban' | 'inventory'>('radar');
  const [skillFilter, setSkillFilter] = useState<ApplianceCategory | 'all'>('all');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Structured Repair Completion Modal State
  const [completionTicket, setCompletionTicket] = useState<RepairTicket | null>(null);
  const [faultIdentified, setFaultIdentified] = useState('');
  const [workPerformed, setWorkPerformed] = useState('');
  const [partsReplacedText, setPartsReplacedText] = useState('');
  const [actualCost, setActualCost] = useState<number>(0);
  const [completionNotes, setCompletionNotes] = useState('');
  const [afterPhotos, setAfterPhotos] = useState<string[]>([]);

  // Unrepairable Modal
  const [unrepairableTicket, setUnrepairableTicket] = useState<RepairTicket | null>(null);
  const [unrepairableReason, setUnrepairableReason] = useState('');

  // Add Part Modal State
  const [showAddPartModal, setShowAddPartModal] = useState(false);
  const [partName, setPartName] = useState('');
  const [partCode, setPartCode] = useState('');
  const [partCategory, setPartCategory] = useState<ApplianceCategory>('climate_airflow');
  const [compatibleApp, setCompatibleApp] = useState('ceiling_fan');
  const [condition, setCondition] = useState<'Brand New (Surplus)' | 'Salvaged & Tested' | 'Refurbished OEM'>(
    'Salvaged & Tested'
  );
  const [price, setPrice] = useState(60);
  const [inStockCount, setInStockCount] = useState(5);
  const [specs, setSpecs] = useState('Salvaged from working unit, cleaned & bench tested');
  const [partValidationError, setPartValidationError] = useState<string | null>(null);

  const kanbanColumns: { id: RepairStatus[]; title: string }[] = [
    { id: ['submitted', 'offered', 'triage', 'awaiting_volunteer'], title: 'Open Radar' },
    { id: ['accepted', 'scheduled', 'assigned'], title: 'Accepted / Scheduled' },
    { id: ['in_progress', 'in_repair', 'awaiting_parts'], title: 'On Workbench' },
    { id: ['awaiting_confirmation', 'completed', 'repaired', 'customer_confirmed'], title: 'Done / Confirming' },
  ];

  const handleSavePart = (e: React.FormEvent) => {
    e.preventDefault();
    setPartValidationError(null);
    if (!partName.trim()) return;

    const hvCheck = validateSparePartListing({
      partName,
      specs,
      compatibleAppliances: [compatibleApp],
    });
    if (!hvCheck.isValid) {
      setPartValidationError(hvCheck.reason || 'High-voltage components cannot be listed.');
      return;
    }

    onAddPart({
      ownerId: effectiveFixerId,
      partName: partName.trim(),
      partCode: partCode || `PRT-${Date.now().toString().slice(-4)}`,
      category: partCategory,
      compatibleAppliances: [compatibleApp],
      condition,
      price: Number(price),
      isFree: Number(price) === 0,
      sellerName: effectiveFixerName,
      sellerTier: activeRole === 'volunteer' ? 'Volunteer' : 'Technician',
      distanceKm: 0.5,
      inStockCount: Number(inStockCount),
      availableQuantity: Number(inStockCount),
      reservedQuantity: 0,
      location: userProfile?.locality || 'Indiranagar, Bengaluru',
      specs,
      status: 'available',
    });

    setShowAddPartModal(false);
    setPartName('');
    setSpecs('');
  };

  const filteredRadarTickets = tickets.filter((t) => {
    if (skillFilter !== 'all' && t.category !== skillFilter) return false;
    return true;
  });

  const handleClaimTask = async (ticket: RepairTicket) => {
    setErrorMessage(null);
    if (!isVerifiedProvider) {
      setErrorMessage('Verification pending: Admin approval is required before claiming repairs.');
      return;
    }
    const safety = evaluateSafetyPolicy(ticket.applianceId, ticket.category);
    if (safety.isLocked && !isElectricallyQualified) {
      setErrorMessage(
        `${ticket.applianceName} is a lethal-voltage hazard requiring an Electrically Qualified Independent Pro.`
      );
      return;
    }

    if (onAcceptTicketAtomic) {
      const res = await onAcceptTicketAtomic(
        ticket.id,
        effectiveFixerId,
        effectiveFixerName,
        'Claimed via Fixer Radar workbench'
      );
      if (!res.success) {
        setErrorMessage(res.error || 'This task has already been claimed by another fixer.');
      }
    } else {
      onUpdateTicketStatus(ticket.id, 'accepted', 'Claimed via Fixer Radar workbench');
    }
  };

  const handleOpenCompletionModal = (ticket: RepairTicket) => {
    setCompletionTicket(ticket);
    setFaultIdentified(ticket.likelyFault);
    setWorkPerformed('Disassembled housing, tested circuit, replaced defective component');
    setPartsReplacedText(ticket.matchedSparePart?.partName || 'Salvaged component');
    setActualCost(ticket.estimatedCost || 350);
    setCompletionNotes('Bench tested operational, electrical insulation verified.');
    setAfterPhotos([]);
  };

  const handleAfterPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5 - afterPhotos.length);
    files.forEach((f) => {
      if (f.size > 2 * 1024 * 1024) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setAfterPhotos((prev) => [...prev, reader.result as string].slice(0, 5));
        }
      };
      reader.readAsDataURL(f);
    });
  };

  const handleSubmitCompletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completionTicket) return;

    const details: RepairCompletionDetails = {
      faultIdentified: faultIdentified.trim(),
      workPerformed: workPerformed.trim(),
      partsReplaced: partsReplacedText.split(',').map((p) => p.trim()).filter(Boolean),
      totalCost: Number(actualCost),
      completedAt: new Date().toISOString(),
      afterPhotos,
      technicianSignature: effectiveFixerName,
      completionNotes,
    };

    if (onCompleteTicket) {
      await onCompleteTicket(completionTicket.id, details, effectiveFixerName);
    } else {
      onUpdateTicketStatus(completionTicket.id, 'awaiting_confirmation', completionNotes);
    }

    setCompletionTicket(null);
  };

  const handleSubmitUnrepairable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unrepairableTicket || !unrepairableReason.trim()) return;
    if (onMarkUnrepairable) {
      await onMarkUnrepairable(unrepairableTicket.id, unrepairableReason.trim());
    } else {
      onUpdateTicketStatus(unrepairableTicket.id, 'unrepairable', unrepairableReason.trim());
    }
    setUnrepairableTicket(null);
    setUnrepairableReason('');
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {!isVerifiedProvider && (
          <div className="mb-6 p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex items-center justify-between gap-3 nb-shadow-sm">
            <div className="flex items-center gap-2.5 text-xs font-extrabold text-black">
              <Lock className="w-5 h-5 shrink-0" />
              <span>
                Pending Admin Verification: You can inspect triage requests, but claiming or submitting offers requires Admin approval.
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('volunteers')}
              className="nb-btn px-3 py-1.5 bg-white text-black text-xs font-extrabold rounded-lg shrink-0"
            >
              Check Application
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="mb-6 p-4 bg-red-100 border-2 border-black rounded-xl flex items-center justify-between text-red-950 text-sm font-bold nb-shadow-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="nb-btn px-3 py-1 bg-white text-black font-extrabold text-xs rounded-lg"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-lg text-xs uppercase tracking-widest text-black font-extrabold mb-2 nb-shadow-sm">
              Fixer Operations &amp; Task Console
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tighter text-black flex items-center gap-3 flex-wrap">
              <span>Technician &amp; Volunteer Workbench</span>
              <span className="text-xs font-mono font-extrabold bg-[#171e19] text-[#ffe17c] border-2 border-black px-3 py-1 rounded-lg">
                {isElectricallyQualified ? 'HV QUALIFIED' : 'LOW-VOLTAGE TIER'}
              </span>
            </h1>
            <p className="text-sm sm:text-base text-neutral-800 mt-2 font-medium">
              Claim open requests, advance legal workflow transitions, document completions with photos, and publish salvaged parts.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setPartValidationError(null);
              setShowAddPartModal(true);
            }}
            className="nb-btn h-11 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl flex items-center gap-1.5 self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>List Salvaged Part</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2.5 border-b-2 border-black pb-4 mb-6">
          <button
            type="button"
            onClick={() => setActiveTab('radar')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all flex items-center gap-2 ${
              activeTab === 'radar'
                ? 'bg-[#ffe17c] text-black nb-shadow-sm'
                : 'bg-white text-black hover:bg-[#f4f4f5]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Repair Radar ({filteredRadarTickets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('kanban')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all flex items-center gap-2 ${
              activeTab === 'kanban'
                ? 'bg-[#b7c6c2] text-black nb-shadow-sm'
                : 'bg-white text-black hover:bg-[#f4f4f5]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Task Management Kanban ({tickets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all flex items-center gap-2 ${
              activeTab === 'inventory'
                ? 'bg-[#171e19] text-[#ffe17c] nb-shadow-sm'
                : 'bg-white text-black hover:bg-[#f4f4f5]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Parts Inventory ({parts.length})</span>
          </button>
        </div>

        {/* TAB 1: REPAIR RADAR */}
        {activeTab === 'radar' && (
          <div>
            <div className="bg-white border-2 border-black rounded-xl p-4 mb-6 flex flex-col sm:flex-row items-center justify-between gap-4 nb-shadow-sm">
              <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                <span className="text-xs font-extrabold uppercase tracking-wider text-black whitespace-nowrap">
                  Filter Skill:
                </span>
                <button
                  type="button"
                  onClick={() => setSkillFilter('all')}
                  className={`px-3 py-1.5 text-xs rounded-lg border-2 border-black font-extrabold transition-all ${
                    skillFilter === 'all' ? 'bg-[#ffe17c] text-black' : 'bg-[#f4f4f5] text-black'
                  }`}
                >
                  All Skills
                </button>
                {CATEGORIES_CONFIG.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSkillFilter(c.id)}
                    className={`px-3 py-1.5 text-xs rounded-lg border-2 border-black font-extrabold transition-all whitespace-nowrap ${
                      skillFilter === c.id ? 'bg-[#b7c6c2] text-black' : 'bg-[#f4f4f5] text-black'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>

              <div className="text-xs text-black font-mono font-extrabold bg-[#ffe17c] border-2 border-black px-3 py-1 rounded-lg">
                {filteredRadarTickets.length} Jobs in Radar
              </div>
            </div>

            <div className="space-y-4">
              {filteredRadarTickets.map((rawTicket) => {
                const ticket = redactTicketLocationForViewer(rawTicket, effectiveFixerId, activeRole);
                const safety = evaluateSafetyPolicy(ticket.applianceId, ticket.category);
                const hvLockedForMe = safety.isLocked && !isElectricallyQualified;
                const legalNext = getLegalNextStatuses(ticket.status, activeRole);

                return (
                  <div
                    key={ticket.id}
                    className="bg-white border-2 border-black rounded-xl p-6 nb-shadow-sm hover:nb-shadow-lg transition-all"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                          <span className="text-xs font-mono font-extrabold bg-[#ffe17c] border-2 border-black px-2.5 py-0.5 rounded-md text-black">
                            {ticket.ticketNumber}
                          </span>
                          <span className="text-xs font-extrabold uppercase bg-[#f4f4f5] border border-black px-2 py-0.5 rounded">
                            {ticket.status.replace('_', ' ')}
                          </span>
                          <span className="text-xs text-black font-extrabold">{ticket.urgency}</span>
                          {safety.isLocked && (
                            <span className="text-[10px] font-extrabold bg-red-100 text-red-900 border border-black px-2 py-0.5 rounded flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              HV Pro Required
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => navigateTo('repair_detail', ticket.id)}
                          className="font-display text-xl font-extrabold text-black hover:underline text-left flex items-center gap-2"
                        >
                          <span>
                            {ticket.applianceName} · {ticket.symptomName}
                          </span>
                          <ExternalLink className="w-4 h-4 shrink-0" />
                        </button>

                        <div className="text-xs sm:text-sm text-neutral-800 font-medium mt-1 mb-3">
                          <span className="font-extrabold text-black">Diagnosis:</span> {ticket.likelyFault}
                        </div>

                        <div
                          className={`text-xs text-black flex items-center gap-4 flex-wrap mb-4 border-2 border-black p-3 rounded-xl ${
                            ticket.locationRedacted ? 'bg-[#f4f4f5]' : 'bg-[#b7c6c2]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 font-bold">
                            <MapPin className="w-4 h-4 shrink-0" />
                            {ticket.consumerAddress}
                          </span>
                          <span className="flex items-center gap-1.5 font-bold">
                            {ticket.locationRedacted ? <Lock className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                            {ticket.consumerName} ({ticket.consumerPhone})
                          </span>
                          <span className="text-[10px] uppercase font-extrabold bg-[#ffe17c] border border-black px-2 py-0.5 rounded">
                            {ticket.locationRedacted ? '500m Rounded Until Accepted' : 'Exact Contact Unlocked'}
                          </span>
                        </div>

                        {ticket.matchedSparePart && (
                          <div className="p-3 bg-[#ffe17c] border-2 border-black rounded-xl flex items-start gap-3">
                            <Package className="w-4 h-4 text-black shrink-0 mt-0.5" />
                            <div className="text-xs text-black font-medium">
                              <strong>Part Match:</strong> {ticket.matchedSparePart.partName} (₹
                              {ticket.matchedSparePart.price} · {ticket.matchedSparePart.distanceKm} km away)
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Right Actions */}
                      <div className="flex md:flex-col items-center md:items-end justify-between border-t-2 md:border-t-0 pt-4 md:pt-0 border-black gap-2.5 shrink-0">
                        <div className="text-left md:text-right">
                          <div className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                            Estimated Cost
                          </div>
                          <div className="font-display text-xl font-extrabold font-mono text-black">
                            ₹{ticket.estimatedCost}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => navigateTo('repair_detail', ticket.id)}
                            className="nb-btn h-9 px-3 bg-white text-black text-xs font-extrabold rounded-lg"
                          >
                            Offer / Chat
                          </button>

                          {['submitted', 'offered', 'triage', 'awaiting_volunteer'].includes(ticket.status) && (
                            <button
                              type="button"
                              disabled={!isVerifiedProvider || hvLockedForMe}
                              onClick={() => handleClaimTask(ticket)}
                              className={`h-9 px-3.5 text-xs font-extrabold rounded-lg ${
                                !isVerifiedProvider || hvLockedForMe
                                  ? 'bg-neutral-200 text-neutral-500 border-2 border-neutral-400 cursor-not-allowed'
                                  : 'nb-btn bg-[#171e19] text-[#ffe17c]'
                              }`}
                            >
                              {hvLockedForMe ? 'HV Locked' : 'Claim Job'}
                            </button>
                          )}

                          {legalNext.includes('in_progress') && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateTicketStatus(ticket.id, 'in_progress', 'Repair started on workbench')
                              }
                              className="nb-btn h-9 px-3 bg-[#ffe17c] text-black text-xs font-extrabold rounded-lg"
                            >
                              Start Repair
                            </button>
                          )}

                          {(legalNext.includes('awaiting_confirmation') || legalNext.includes('repaired')) && (
                            <button
                              type="button"
                              onClick={() => handleOpenCompletionModal(ticket)}
                              className="nb-btn h-9 px-3 bg-[#b7c6c2] text-black text-xs font-extrabold rounded-lg flex items-center gap-1"
                            >
                              <FileCheck className="w-3.5 h-3.5" />
                              <span>Log Completion</span>
                            </button>
                          )}

                          {legalNext.includes('unrepairable') && (
                            <button
                              type="button"
                              onClick={() => setUnrepairableTicket(ticket)}
                              className="nb-btn h-9 px-3 bg-white text-black text-xs font-extrabold rounded-lg"
                            >
                              Mark Unrepairable
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: KANBAN */}
        {activeTab === 'kanban' && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {kanbanColumns.map((col) => {
              const colTickets = tickets.filter((t) => col.id.includes(t.status));
              return (
                <div
                  key={col.title}
                  className="bg-white border-2 border-black rounded-xl p-4 flex flex-col min-h-[460px] nb-shadow-sm"
                >
                  <div className="flex items-center justify-between border-b-2 border-black pb-3 mb-3">
                    <div className="font-display font-extrabold text-xs uppercase tracking-wider text-black">
                      {col.title}
                    </div>
                    <span className="font-mono text-xs text-black font-extrabold bg-[#ffe17c] border-2 border-black px-2 py-0.5 rounded-md">
                      {colTickets.length}
                    </span>
                  </div>

                  <div className="space-y-3 flex-1 overflow-y-auto">
                    {colTickets.map((t) => (
                      <div
                        key={t.id}
                        className="p-3.5 border-2 border-black rounded-xl bg-[#f4f4f5] hover:bg-white transition-colors"
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                          <span className="font-mono font-extrabold bg-[#ffe17c] border border-black px-1.5 py-0.5 rounded">
                            {t.ticketNumber}
                          </span>
                          <span>₹{t.estimatedCost}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigateTo('repair_detail', t.id)}
                          className="font-display text-sm font-extrabold text-black text-left hover:underline block mt-1"
                        >
                          {t.applianceName}
                        </button>
                        <div className="text-xs text-neutral-700 line-clamp-2 mb-2">{t.symptomName}</div>
                        <div className="text-[10px] font-extrabold uppercase text-neutral-600">
                          Status: {t.status.replace('_', ' ')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 3: INVENTORY */}
        {activeTab === 'inventory' && (
          <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#ffe17c] border-2 border-black text-black font-extrabold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Part &amp; Code</th>
                  <th className="py-3 px-4">Condition</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Stock</th>
                  <th className="py-3 px-4">Seller / Area</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-black">
                {parts.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4">
                      <div className="font-extrabold text-black">{p.partName}</div>
                      <div className="text-[11px] font-mono text-neutral-600">{p.partCode}</div>
                    </td>
                    <td className="py-3 px-4 font-bold">{p.condition}</td>
                    <td className="py-3 px-4 font-mono font-extrabold">₹{p.price}</td>
                    <td className="py-3 px-4 font-mono font-bold">{p.availableQuantity ?? p.inStockCount}</td>
                    <td className="py-3 px-4">
                      {p.sellerName} ({p.location})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Modal: List Part */}
        {showAddPartModal && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-lg overflow-hidden nb-shadow-xl">
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c]">
                <h2 className="font-display font-extrabold text-base text-black">
                  List Salvaged Spare Part (HV Safety Enforced)
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddPartModal(false)}
                  className="nb-btn w-8 h-8 rounded-lg bg-white text-black flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSavePart} className="p-6 space-y-4">
                {partValidationError && (
                  <div className="p-3 bg-red-100 border-2 border-black rounded-xl text-xs font-extrabold text-red-950">
                    {partValidationError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">Part Name</label>
                  <input
                    type="text"
                    required
                    value={partName}
                    onChange={(e) => setPartName(e.target.value)}
                    placeholder="e.g. 6201z Bearing"
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold uppercase text-black mb-1">Category</label>
                    <select
                      value={partCategory}
                      onChange={(e) => setPartCategory(e.target.value as any)}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-bold"
                    >
                      {CATEGORIES_CONFIG.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase text-black mb-1">Price (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={price}
                      onChange={(e) => setPrice(Number(e.target.value))}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-mono font-bold"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">Specs</label>
                  <input
                    type="text"
                    value={specs}
                    onChange={(e) => setSpecs(e.target.value)}
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
                  />
                </div>
                <button
                  type="submit"
                  className="nb-btn w-full h-11 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold uppercase rounded-xl"
                >
                  Publish To Inventory Exchange
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Completion with up to 5 photos */}
        {completionTicket && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-lg overflow-hidden nb-shadow-xl">
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c]">
                <div>
                  <div className="text-[10px] uppercase font-extrabold text-black">
                    {completionTicket.ticketNumber} · Transition to Awaiting Customer Confirmation
                  </div>
                  <h2 className="font-display font-extrabold text-base text-black">
                    Log Completed Repair
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCompletionTicket(null)}
                  className="nb-btn w-8 h-8 rounded-lg bg-white text-black flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitCompletion} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">
                    Fault Addressed
                  </label>
                  <input
                    type="text"
                    required
                    value={faultIdentified}
                    onChange={(e) => setFaultIdentified(e.target.value)}
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">
                    Technical Work Performed
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={workPerformed}
                    onChange={(e) => setWorkPerformed(e.target.value)}
                    className="w-full p-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-medium"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold uppercase text-black mb-1">
                      Parts Replaced
                    </label>
                    <input
                      type="text"
                      value={partsReplacedText}
                      onChange={(e) => setPartsReplacedText(e.target.value)}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase text-black mb-1">
                      Final Cost (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={actualCost}
                      onChange={(e) => setActualCost(Number(e.target.value))}
                      className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-mono font-extrabold"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">
                    After-Repair Photos (Up to 5, ≤ 2MB each)
                  </label>
                  <label className="nb-btn h-10 px-3 bg-white text-black text-xs font-extrabold rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Attach Completion Photos ({afterPhotos.length}/5)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      onChange={handleAfterPhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {afterPhotos.length > 0 && (
                    <div className="flex gap-2 mt-2 flex-wrap">
                      {afterPhotos.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt={`After repair ${i + 1}`}
                          className="w-14 h-14 object-cover rounded border-2 border-black"
                        />
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  className="nb-btn w-full h-11 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Submit Completion &amp; Notify Customer (7-Day Window)</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Mark Unrepairable */}
        {unrepairableTicket && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleSubmitUnrepairable}
              className="bg-white border-2 border-black rounded-2xl w-full max-w-md p-6 space-y-4 nb-shadow-xl"
            >
              <h3 className="font-display font-extrabold text-lg text-black">
                Mark Request Unrepairable ({unrepairableTicket.ticketNumber})
              </h3>
              <p className="text-xs text-neutral-700 font-medium">
                Document why this appliance cannot be economically or safely repaired so its working parts can be salvaged.
              </p>
              <textarea
                required
                rows={3}
                value={unrepairableReason}
                onChange={(e) => setUnrepairableReason(e.target.value)}
                placeholder="e.g. Copper stator windings burnt completely; recommend harvesting rear bearing & blades for parts exchange."
                className="w-full p-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-medium"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUnrepairableTicket(null)}
                  className="flex-1 h-10 bg-white text-black text-xs font-extrabold rounded-xl nb-btn"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 h-10 bg-black text-[#ffe17c] text-xs font-extrabold rounded-xl nb-btn"
                >
                  Confirm Unrepairable
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
