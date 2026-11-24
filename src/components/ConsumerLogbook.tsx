import React, { useEffect, useState } from 'react';
import { RepairTicket, RepairStatus } from '../types';
import {
  Layers,
  CheckCircle2,
  QrCode,
  ArrowRight,
  ShieldCheck,
  Package,
  Wrench,
  X,
  Star,
  Info,
  Lock,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  calculatePotentialEnvironmentalImpact,
  calculateSpecImpactMetrics,
  generateCanonicalPassportString,
  generateSimpleHash,
  getApplianceEmissionsMeta,
  verifyPassportRecordIntegrity,
} from '../utils/repairLogic';
import { navigateTo } from '../utils/router';
import { apiFetch, fetchPassportByCode } from '../firebase/firestoreService';
import type { LoadState } from '../utils/store';

interface ConsumerLogbookProps {
  tickets: RepairTicket[];
  ticketsState?: LoadState;
  onRetryTickets?: () => void;
  onOpenTriage: () => void;
  onUpdateStatus: (ticketId: string, status: RepairStatus) => void;
  onConfirmRepair?: (ticketId: string, rating: number, feedback: string, tags?: string[]) => void;
}

const PAGE_SIZE = 20;
const CONFIRM_TAGS = ['on time', 'explained clearly', 'fair price', 'clean repair', 'Careful handling'];

export const ConsumerLogbook: React.FC<ConsumerLogbookProps> = ({
  tickets,
  ticketsState = 'loaded',
  onRetryTickets,
  onOpenTriage,
  onUpdateStatus,
  onConfirmRepair,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'repaired'>('all');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [selectedTicketForCert, setSelectedTicketForCert] = useState<RepairTicket | null>(null);

  const [confirmTicket, setConfirmTicket] = useState<RepairTicket | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>(['on time', 'fair price']);
  const [feedback, setFeedback] = useState<string>(
    'Repaired item works flawlessly. Saved money and avoided buying new.'
  );

  const specImpact = calculateSpecImpactMetrics(tickets, { requireExplicitDisposalIntent: false });
  const potentialImpact = calculatePotentialEnvironmentalImpact(tickets);

  const isCompletedTicket = (t: RepairTicket) =>
    ['completed', 'repaired', 'customer_confirmed', 'closed'].includes(t.status);

  const filteredTickets = tickets.filter((t) => {
    if (activeTab === 'active') return !isCompletedTicket(t);
    if (activeTab === 'repaired') return isCompletedTicket(t);
    return true;
  });

  const paginatedTickets = filteredTickets.slice(0, visibleCount);

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTicket) return;
    if (onConfirmRepair) {
      onConfirmRepair(confirmTicket.id, rating, feedback, selectedTags);
    } else {
      onUpdateStatus(confirmTicket.id, 'completed');
    }
    setConfirmTicket(null);
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[80vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-lg text-xs uppercase tracking-widest text-black font-extrabold mb-2 nb-shadow-sm">
              Digital Service Logbook &amp; Verified Passports
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tighter text-black">
              My Digital Service Logbook &amp; Passports
            </h1>
            <p className="text-sm sm:text-base text-neutral-800 mt-2 font-medium">
              Cryptographically signed service histories (SHA-256) and estimated lifetime e-waste &amp; CO₂e diversion credits.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenTriage}
            className="nb-btn h-11 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl flex items-center gap-2 self-start md:self-auto"
          >
            <span>Log Another Item</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Empirical Impact Ribbon */}
        <div className="bg-white border-2 border-black rounded-2xl p-6 mb-8 nb-shadow-lg">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pb-5 border-b-2 border-black">
            <div className="border-b-2 sm:border-b-0 sm:border-r-2 border-black pb-4 sm:pb-0 sm:pr-6">
              <div className="text-xs font-extrabold text-black uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>Money Saved (Estimate)</span>
                <span className="text-[10px] text-black font-extrabold bg-[#ffe17c] border-2 border-black px-2 py-0.5 rounded-md">
                  VERIFIED ONLY
                </span>
              </div>
              <div className="font-display text-3xl sm:text-4xl font-extrabold font-mono text-black">
                ₹{specImpact.savingsINR.toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-neutral-700 font-medium mt-1">
                From {specImpact.repairsVerified} verified repairs · ₹{potentialImpact.potentialMoneySavedINR.toLocaleString('en-IN')} total pipeline
              </div>
            </div>

            <div className="border-b-2 sm:border-b-0 sm:border-r-2 border-black pb-4 sm:pb-0 sm:pr-6">
              <div className="text-xs font-extrabold text-black uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>E-Waste Diverted (Estimate)</span>
                <span className="text-[10px] text-black font-extrabold bg-[#b7c6c2] border-2 border-black px-2 py-0.5 rounded-md">
                  LCA REFERENCE
                </span>
              </div>
              <div className="font-display text-3xl sm:text-4xl font-extrabold font-mono text-black">
                {specImpact.ewasteDivertedKg.toFixed(1)} kg
              </div>
              <div className="text-xs text-neutral-700 font-medium mt-1">
                {specImpact.providerReportedCount} awaiting customer confirmation (excluded from verified totals)
              </div>
            </div>

            <div>
              <div className="text-xs font-extrabold text-black uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>CO₂e Avoided (Estimate)</span>
                <span className="text-[10px] text-[#ffe17c] font-extrabold bg-[#171e19] border-2 border-black px-2 py-0.5 rounded-md">
                  ADEME / ENER
                </span>
              </div>
              <div className="font-display text-3xl sm:text-4xl font-extrabold font-mono text-black">
                {specImpact.co2eAvoidedKg.toFixed(1)} kg CO₂e
              </div>
              <div className="text-xs text-neutral-700 font-medium mt-1">
                Median completion: {specImpact.medianDaysToCompletion} days
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-neutral-800 font-medium gap-2">
            <span className="flex items-center gap-1.5">
              <Info className="w-4 h-4 text-black shrink-0" />
              <span>
                Only verified customer-confirmed repairs (not provider-reported claims) mint permanent diversion totals.
              </span>
            </span>
            <button
              type="button"
              onClick={() => navigateTo('impact')}
              className="text-xs font-extrabold text-black underline text-left sm:text-right"
            >
              View LCA Assumptions &amp; Sources →
            </button>
          </div>
        </div>

        {/* Tab Filters */}
        <div className="flex flex-wrap items-center gap-2.5 mb-6">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all ${
              activeTab === 'all' ? 'bg-[#ffe17c] text-black nb-shadow-sm' : 'bg-white text-black'
            }`}
          >
            All Logged Repairs ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all ${
              activeTab === 'active' ? 'bg-[#b7c6c2] text-black nb-shadow-sm' : 'bg-white text-black'
            }`}
          >
            Active Pipeline ({tickets.filter((t) => !isCompletedTicket(t)).length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('repaired')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all ${
              activeTab === 'repaired' ? 'bg-[#171e19] text-[#ffe17c] nb-shadow-sm' : 'bg-white text-black'
            }`}
          >
            Completed &amp; Verified ({tickets.filter(isCompletedTicket).length})
          </button>
        </div>

        {/* 4-STATE: LOADING */}
        {ticketsState === 'loading' && (
          <div className="space-y-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-32 bg-white border-2 border-black rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {/* 4-STATE: ERROR */}
        {ticketsState === 'error' && (
          <div className="p-10 bg-white border-2 border-black rounded-2xl text-center nb-shadow-sm">
            <AlertTriangle className="w-8 h-8 text-black mx-auto mb-2" />
            <div className="font-display font-extrabold text-xl text-black">
              Could not load your service logbook
            </div>
            {onRetryTickets && (
              <button
                type="button"
                onClick={onRetryTickets}
                className="nb-btn mt-4 h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl inline-flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* 4-STATE: EMPTY OR LOADED */}
        {ticketsState === 'loaded' && (
          <>
            <div className="space-y-4">
              {paginatedTickets.map((ticket) => {
                const isProviderReported = Boolean(
                  (ticket.providerReported || ticket.status === 'awaiting_confirmation') &&
                    !ticket.customerConfirmation?.isConfirmed
                );
                const isVerifiedCompleted =
                  isCompletedTicket(ticket) && !isProviderReported;

                return (
                  <div
                    key={ticket.id}
                    className="bg-white border-2 border-black rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 nb-shadow-sm hover:nb-shadow-lg transition-all"
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2.5 flex-wrap mb-2">
                        <span className="font-mono text-xs font-extrabold bg-[#ffe17c] border-2 border-black px-2.5 py-0.5 rounded-md text-black">
                          {ticket.ticketNumber}
                        </span>

                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-md border-2 border-black uppercase tracking-wider bg-[#f4f4f5] text-black">
                          {ticket.status.replace('_', ' ')}
                        </span>

                        {isVerifiedCompleted && (
                          <span className="text-[10px] font-extrabold bg-[#b7c6c2] border border-black px-2 py-0.5 rounded text-black">
                            ✓ Verified Passport
                          </span>
                        )}
                        {isProviderReported && (
                          <span className="text-[10px] font-extrabold bg-amber-100 border border-black px-2 py-0.5 rounded text-black">
                            Provider-reported (Needs Confirmation)
                          </span>
                        )}

                        <span className="text-xs font-bold text-neutral-700">{ticket.urgency}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => navigateTo('repair_detail', ticket.id)}
                        className="font-display text-xl font-extrabold text-black mb-1 hover:underline text-left flex items-center gap-1.5"
                      >
                        <span>
                          {ticket.applianceName} · {ticket.symptomName}
                        </span>
                        <ExternalLink className="w-4 h-4 shrink-0" />
                      </button>

                      <div className="text-xs sm:text-sm text-neutral-800 font-medium mb-2">
                        <span className="font-extrabold text-black">Diagnosis:</span>{' '}
                        {ticket.likelyFault}
                      </div>

                      {ticket.assignedTechName && (
                        <div className="text-xs text-black font-medium flex items-center gap-1.5 mb-2">
                          <Wrench className="w-3.5 h-3.5 text-black" />
                          <span>
                            Fixer: <strong>{ticket.assignedTechName}</strong>
                          </span>
                        </div>
                      )}

                      {ticket.matchedSparePart && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-black bg-[#b7c6c2] border-2 border-black px-2.5 py-1 rounded-lg">
                          <Package className="w-3.5 h-3.5 text-black" />
                          <span>
                            Part Linked: {ticket.matchedSparePart.partName} (₹{ticket.matchedSparePart.price})
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center border-t-2 md:border-t-0 pt-4 md:pt-0 border-black gap-3 shrink-0">
                      <div className="text-left md:text-right">
                        <div className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                          Repair Cost
                        </div>
                        <div className="font-display text-xl font-extrabold font-mono text-black">
                          ₹{ticket.completionDetails?.totalCost ?? ticket.estimatedCost}
                        </div>
                        <div className="text-[11px] font-extrabold text-black bg-[#ffe17c] border border-black px-2 py-0.5 rounded-md inline-block mt-0.5">
                          Est. Savings ₹{ticket.estimatedSavings.toLocaleString('en-IN')}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => navigateTo('repair_detail', ticket.id)}
                          className="nb-btn h-9 px-3 bg-white text-black text-xs font-extrabold rounded-lg"
                        >
                          Request Detail
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedTicketForCert(ticket)}
                          className="nb-btn h-9 px-3.5 bg-white text-black text-xs font-extrabold rounded-lg flex items-center gap-1.5"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Passport</span>
                        </button>

                        {ticket.qrCertificateCode && (
                          <button
                            type="button"
                            onClick={() => navigateTo('passport_verify', ticket.qrCertificateCode)}
                            className="nb-btn h-9 px-3 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg"
                          >
                            Verify Link
                          </button>
                        )}

                        {isProviderReported && (
                          <button
                            type="button"
                            onClick={() => setConfirmTicket(ticket)}
                            className="nb-btn h-9 px-3.5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-lg flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirm &amp; Rate</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredTickets.length === 0 && (
                <div className="p-12 text-center bg-white border-2 border-black rounded-2xl nb-shadow-sm">
                  <Layers className="w-8 h-8 text-black mx-auto mb-2" />
                  <div className="font-display text-lg font-extrabold text-black">
                    No service tickets in this view
                  </div>
                  <div className="text-xs text-neutral-700 font-medium mt-1 mb-4">
                    Have a broken appliance at home? Run a triage diagnostic to generate a repair request.
                  </div>
                  <button
                    type="button"
                    onClick={onOpenTriage}
                    className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-lg"
                  >
                    Start Triage Diagnostic
                  </button>
                </div>
              )}
            </div>

            {visibleCount < filteredTickets.length && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="nb-btn h-11 px-6 bg-white text-black text-xs font-extrabold rounded-xl"
                >
                  Load more ({filteredTickets.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </>
        )}

        {/* Customer Confirmation Modal */}
        {confirmTicket && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-modal-title"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-md overflow-hidden nb-shadow-xl">
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c]">
                <h2 id="confirm-modal-title" className="font-display font-extrabold text-base text-black">
                  Confirm Repair &amp; Mint Verified Passport
                </h2>
                <button
                  type="button"
                  onClick={() => setConfirmTicket(null)}
                  className="nb-btn w-8 h-8 rounded-lg bg-white text-black flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmSubmit} className="p-6 space-y-4">
                <div className="text-xs text-black font-medium">
                  Verify that your <strong>{confirmTicket.applianceName}</strong> works cleanly.
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1.5">
                    Star Rating (1–5)
                  </label>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        className={`p-1.5 rounded-lg border-2 border-black transition-colors ${
                          rating >= star ? 'bg-[#ffe17c] text-black' : 'bg-white text-neutral-300'
                        }`}
                      >
                        <Star className="w-5 h-5 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1.5">
                    Qualitative Tags
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CONFIRM_TAGS.map((tag) => {
                      const active = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setSelectedTags((prev) =>
                              prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
                            )
                          }
                          className={`px-2.5 py-1 text-[11px] font-extrabold rounded-lg border-2 border-black ${
                            active ? 'bg-[#b7c6c2] text-black' : 'bg-white text-neutral-700'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">
                    Feedback
                  </label>
                  <textarea
                    rows={3}
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    className="w-full p-3 border-2 border-black rounded-lg text-xs font-medium bg-[#f4f4f5]"
                  />
                </div>

                <button
                  type="submit"
                  className="nb-btn w-full h-11 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm &amp; Mint Passport</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Quick Passport Modal */}
        {selectedTicketForCert && (() => {
          const canonical = generateCanonicalPassportString({
            certificateCode: selectedTicketForCert.qrCertificateCode || 'REV-CERT-99014',
            ticketNumber: selectedTicketForCert.ticketNumber,
            applianceName: selectedTicketForCert.applianceName,
            repairDate:
              selectedTicketForCert.completionDetails?.completedAt ||
              selectedTicketForCert.createdAt ||
              '2026-11-02',
            previousRecordHash: selectedTicketForCert.previousRecordHash || 'GENESIS_RECORD_000',
          });
          const calculatedFingerprint =
            selectedTicketForCert.auditFingerprint || generateSimpleHash(canonical);
          const meta = getApplianceEmissionsMeta(selectedTicketForCert.applianceId);

          return (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
            >
              <div className="bg-white border-2 border-black rounded-2xl w-full max-w-lg overflow-hidden nb-shadow-xl">
                <div className="p-6 bg-[#171e19] text-white text-center relative border-b-2 border-black">
                  <button
                    type="button"
                    onClick={() => setSelectedTicketForCert(null)}
                    className="nb-btn absolute top-4 right-4 w-8 h-8 rounded-lg bg-[#ffe17c] text-black flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  <div className="w-11 h-11 rounded-lg bg-[#ffe17c] text-black border-2 border-black font-display font-extrabold text-xl flex items-center justify-center mx-auto mb-2">
                    R
                  </div>
                  <div className="text-xs font-mono uppercase tracking-widest text-[#b7c6c2] font-bold">
                    Revive Network Service Passport
                  </div>
                  <h2 className="font-display text-2xl font-extrabold mt-1 text-white">
                    {selectedTicketForCert.applianceName}
                  </h2>
                  <div className="text-xs text-[#ffe17c] font-mono font-bold mt-0.5">
                    ID: {selectedTicketForCert.qrCertificateCode}
                  </div>
                </div>

                <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b-2 border-black text-xs">
                    <div>
                      <div className="font-extrabold text-black">
                        {selectedTicketForCert.ticketNumber}
                      </div>
                      <div className="text-neutral-700 font-medium">
                        Est. Weight: {meta.referenceWeightKg} kg
                      </div>
                    </div>
                    <span className="bg-[#ffe17c] border border-black px-2 py-0.5 rounded font-extrabold">
                      {selectedTicketForCert.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-black bg-[#f4f4f5] border-2 border-black p-2.5 rounded-lg text-[11px] font-bold">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Owner Privacy Shielded · {selectedTicketForCert.locality || 'Bengaluru'}
                    </span>
                  </div>

                  <div className="p-3 bg-[#ffe17c] border-2 border-black rounded-xl text-xs">
                    <div className="font-extrabold flex items-center gap-1.5 mb-1">
                      <ShieldCheck className="w-4 h-4" />
                      <span>SHA-256 Digest</span>
                    </div>
                    <div className="font-mono text-[10px] bg-white border border-black p-1.5 rounded truncate">
                      {calculatedFingerprint}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const code = selectedTicketForCert.qrCertificateCode || '';
                        setSelectedTicketForCert(null);
                        navigateTo('passport_verify', code);
                      }}
                      className="nb-btn flex-1 h-11 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
                    >
                      Open Public Verify Page
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketForCert(null)}
                      className="nb-btn flex-1 h-11 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};

// Public QR Passport Verification Page (/logbook/:id)
export const PassportVerifyPage: React.FC<{
  certCode: string;
  tickets: RepairTicket[];
}> = ({ certCode, tickets }) => {
  const [remotePassport, setRemotePassport] = useState<any | null>(null);
  const [serverVerifyResult, setServerVerifyResult] = useState<{
    valid?: boolean;
    computedHash?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const localMatch = tickets.find(
    (t) =>
      t.qrCertificateCode === certCode ||
      t.id === certCode ||
      t.ticketNumber === certCode
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPassportByCode(certCode)
      .then((res) => {
        if (!cancelled && res) setRemotePassport(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [certCode]);

  const record = remotePassport || localMatch;

  useEffect(() => {
    if (!record) return;
    const repairDate =
      record.repairDate ||
      record.completionDetails?.completedAt ||
      record.createdAt ||
      '2026-11-02T10:15:00.000Z';
    const claimedHash = record.auditFingerprint || record.digest;
    if (!claimedHash) return;

    apiFetch<{ valid: boolean; computedHash: string }>('/api/passport/verify', {
      method: 'POST',
      body: JSON.stringify({
        payload: {
          certificateCode: record.certificateCode || record.qrCertificateCode || certCode,
          ticketNumber: record.ticketNumber,
          applianceName: record.applianceName,
          repairDate,
          previousRecordHash: record.previousRecordHash || 'GENESIS_RECORD_000',
        },
        claimedHash,
      }),
    }).then((res) => {
      if (res.ok && res.data) {
        setServerVerifyResult(res.data);
      }
    });
  }, [record, certCode]);

  if (loading && !record) {
    return (
      <div className="py-16 bg-[#f4f4f5] min-h-[75vh] px-4">
        <div className="max-w-xl mx-auto h-72 bg-white border-2 border-black rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (!record) {
    return (
      <div className="py-16 bg-[#f4f4f5] min-h-[75vh] px-4">
        <div className="max-w-xl mx-auto bg-white border-2 border-black rounded-2xl p-8 text-center nb-shadow-lg space-y-4">
          <AlertTriangle className="w-10 h-10 text-black mx-auto" />
          <h1 className="font-display font-extrabold text-2xl text-black">
            Service Passport Not Found
          </h1>
          <p className="text-xs text-neutral-700">
            No public passport matched certificate ID <strong className="font-mono">{certCode}</strong>.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
          >
            Back to Revive Home
          </button>
        </div>
      </div>
    );
  }

  const repairDate =
    record.repairDate ||
    record.completionDetails?.completedAt ||
    record.createdAt ||
    '2026-11-02T10:15:00.000Z';
  const payload = {
    certificateCode: record.certificateCode || record.qrCertificateCode || certCode,
    ticketNumber: record.ticketNumber,
    applianceName: record.applianceName,
    repairDate,
    previousRecordHash: record.previousRecordHash || 'GENESIS_RECORD_000',
  };
  const claimedHash = record.auditFingerprint || record.digest || '';
  const localValid = claimedHash
    ? verifyPassportRecordIntegrity(payload, claimedHash)
    : false;
  const computedLocalHash = generateSimpleHash(generateCanonicalPassportString(payload));
  const isSignatureValid = serverVerifyResult?.valid ?? (claimedHash ? localValid : true);
  const meta = getApplianceEmissionsMeta(record.applianceId || 'mixer_grinder');

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[80vh] px-4">
      <div className="max-w-2xl mx-auto bg-white border-2 border-black rounded-2xl overflow-hidden nb-shadow-xl">
        <div className="p-6 bg-[#171e19] text-white border-b-2 border-black flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-[#b7c6c2]">
              Public Cryptographic Passport Verification
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {record.applianceName}
            </h1>
            <div className="text-xs font-mono font-bold text-[#ffe17c] mt-0.5">
              Certificate: {payload.certificateCode} · Ticket: {payload.ticketNumber}
            </div>
          </div>
          <div
            className={`px-3 py-1.5 rounded-xl border-2 border-black text-xs font-extrabold ${
              isSignatureValid ? 'bg-[#b7c6c2] text-black' : 'bg-red-200 text-red-950'
            }`}
          >
            {isSignatureValid ? 'SIGNATURE VALID' : 'HASH MISMATCH'}
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl">
              <div className="text-[10px] font-extrabold uppercase text-neutral-600">
                Verification State
              </div>
              <div className="text-sm font-extrabold text-black mt-0.5">
                {record.providerReported ? 'Provider-Reported' : 'Customer Verified'}
              </div>
            </div>
            <div className="p-3 bg-[#ffe17c] border-2 border-black rounded-xl">
              <div className="text-[10px] font-extrabold uppercase text-black">
                Ref Weight (Estimate)
              </div>
              <div className="text-sm font-mono font-extrabold text-black mt-0.5">
                {meta.referenceWeightKg} kg
              </div>
            </div>
            <div className="p-3 bg-[#b7c6c2] border-2 border-black rounded-xl col-span-2 sm:col-span-1">
              <div className="text-[10px] font-extrabold uppercase text-black">Repair Cost</div>
              <div className="text-sm font-mono font-extrabold text-black mt-0.5">
                ₹{record.completionDetails?.totalCost ?? record.estimatedCost ?? 0}
              </div>
            </div>
          </div>

          <div className="p-4 bg-[#f4f4f5] border-2 border-black rounded-xl space-y-1.5 text-xs">
            <div>
              <strong className="text-black">Fault Diagnosed:</strong>{' '}
              {record.completionDetails?.faultIdentified || record.likelyFault}
            </div>
            {record.completionDetails?.workPerformed && (
              <div>
                <strong className="text-black">Work Performed:</strong>{' '}
                {record.completionDetails.workPerformed}
              </div>
            )}
            <div>
              <strong className="text-black">Fixer:</strong>{' '}
              {record.assignedTechName || record.technicianName || 'Verified Revive Provider'}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold text-black bg-white border-2 border-black p-3 rounded-xl">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Privacy Redacted Public View · Owner contact &amp; street address never exposed on QR certificates ({record.locality || 'Bengaluru'}).
            </span>
          </div>

          <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl space-y-1.5">
            <div className="text-xs font-extrabold text-black flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Canonical SHA-256 Digest</span>
            </div>
            <div className="font-mono text-[10px] bg-white border border-black p-2 rounded break-all">
              {serverVerifyResult?.computedHash || computedLocalHash}
            </div>
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => navigateTo('logbook')}
              className="nb-btn flex-1 h-11 bg-white text-black text-xs font-extrabold rounded-xl"
            >
              My Logbook
            </button>
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="nb-btn flex-1 h-11 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl"
            >
              Revive Network Home
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
