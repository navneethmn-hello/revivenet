import React, { useEffect, useState } from 'react';
import {
  ConductReport,
  RepairCompletionDetails,
  RepairMessage,
  RepairOffer,
  RepairStatus,
  RepairTicket,
  SparePart,
  Technician,
} from '../types';
import {
  ArrowLeft,
  CheckCircle2,
  Flag,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  QrCode,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Unlock,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  getLegalNextStatuses,
  redactTicketLocationForViewer,
} from '../utils/repairLogic';
import { subscribeToSingleRepairRequest } from '../firebase/firestoreService';
import { useAuth } from '../firebase/authContext';
import { navigateTo } from '../utils/router';

interface RepairRequestDetailProps {
  requestId: string;
  tickets: RepairTicket[];
  parts: SparePart[];
  providers: Technician[];
  onAcceptOffer: (ticketId: string, offerId: string) => Promise<{ success: boolean; error?: string }>;
  onSubmitOffer: (
    ticketId: string,
    offer: Omit<RepairOffer, 'id' | 'createdAt' | 'status'>
  ) => Promise<RepairOffer>;
  onSendMessage: (
    ticketId: string,
    text: string,
    shareContact: boolean
  ) => Promise<RepairMessage | null>;
  onUpdateStatus: (ticketId: string, status: RepairStatus, note?: string) => void;
  onCompleteRepair: (
    ticketId: string,
    details: RepairCompletionDetails,
    techName?: string
  ) => Promise<boolean>;
  onMarkUnrepairable: (ticketId: string, reason: string) => Promise<void>;
  onConfirmRepair: (
    ticketId: string,
    rating: number,
    feedback: string,
    tags: string[]
  ) => Promise<boolean>;
  onDisputeRepair: (ticketId: string, reason: string) => Promise<void>;
  onReportConduct: (
    targetType: ConductReport['targetType'],
    targetId: string,
    reason: string
  ) => Promise<any>;
}

const RATING_TAGS = ['on time', 'explained clearly', 'fair price', 'clean repair'];

export const RepairRequestDetail: React.FC<RepairRequestDetailProps> = ({
  requestId,
  tickets,
  parts,
  providers,
  onAcceptOffer,
  onSubmitOffer,
  onSendMessage,
  onUpdateStatus,
  onCompleteRepair,
  onMarkUnrepairable,
  onConfirmRepair,
  onDisputeRepair,
  onReportConduct,
}) => {
  const { userProfile } = useAuth();
  const storeTicket = tickets.find((t) => t.id === requestId) || null;
  const [liveTicket, setLiveTicket] = useState<RepairTicket | null>(null);
  const [liveOffers, setLiveOffers] = useState<RepairOffer[] | null>(null);
  const [liveMessages, setLiveMessages] = useState<RepairMessage[] | null>(null);
  const [privateInfo, setPrivateInfo] = useState<{
    exactAddress?: string;
    consumerPhone?: string;
  } | null>(null);

  const ticket = liveTicket || storeTicket;
  const offers = liveOffers && liveOffers.length > 0 ? liveOffers : ticket?.offers || [];
  const messages = liveMessages && liveMessages.length > 0 ? liveMessages : ticket?.messages || [];

  const activeRole = userProfile?.activeRole || 'customer';
  const isOwner = Boolean(userProfile && ticket?.ownerId === userProfile.uid);
  const isAssignedProvider = Boolean(userProfile && ticket?.assignedTechId === userProfile.uid);
  const isAdmin = activeRole === 'admin';
  const canReadPrivate = isOwner || isAssignedProvider || isAdmin;
  const isProviderUser =
    activeRole === 'volunteer' || activeRole === 'independent_pro' || activeRole === 'organisation';

  // Form states
  const [msgText, setMsgText] = useState('');
  const [shareContact, setShareContact] = useState(false);

  const [offerType, setOfferType] = useState<'free' | 'paid' | 'barter'>(
    activeRole === 'volunteer' ? 'free' : 'paid'
  );
  const [offerPrice, setOfferPrice] = useState(ticket?.estimatedCost || 350);
  const [offerSlot, setOfferSlot] = useState('Tomorrow, 11:00 AM');
  const [offerMsg, setOfferMsg] = useState('Ready to inspect and bring compatible spares.');

  // Completion / Confirmation / Dispute states
  const [showCompleteForm, setShowCompleteForm] = useState(false);
  const [workPerformed, setWorkPerformed] = useState('');
  const [partsReplaced, setPartsReplaced] = useState('');
  const [finalCost, setFinalCost] = useState(ticket?.estimatedCost || 350);
  const [unrepairableReason, setUnrepairableReason] = useState('');
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>(['on time', 'fair price']);
  const [feedback, setFeedback] = useState('Repaired cleanly and verified on load test.');
  const [disputeReason, setDisputeReason] = useState('');
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToSingleRepairRequest(
      requestId,
      canReadPrivate,
      (t) => {
        if (t) setLiveTicket(t);
      },
      (o) => setLiveOffers(o),
      (m) => setLiveMessages(m),
      (priv) => setPrivateInfo(priv)
    );
    return () => unsub();
  }, [requestId, canReadPrivate]);

  if (!ticket) {
    return (
      <div className="py-16 px-4 max-w-3xl mx-auto text-center">
        <div className="bg-white border-2 border-black rounded-2xl p-10 nb-shadow-lg">
          <h1 className="font-display font-extrabold text-2xl text-black mb-2">
            Repair Request Not Found
          </h1>
          <p className="text-xs text-neutral-700 font-medium mb-6">
            The request ID <code>{requestId}</code> does not exist or has been removed.
          </p>
          <button
            onClick={() => navigateTo('/dashboard')}
            className="nb-btn px-5 py-2.5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const redacted = redactTicketLocationForViewer(
    {
      ...ticket,
      consumerAddress: privateInfo?.exactAddress || ticket.consumerAddress,
      consumerPhone: privateInfo?.consumerPhone || ticket.consumerPhone,
    },
    userProfile?.uid || 'guest',
    activeRole
  );

  const myProviderProfile = providers.find((p) => p.id === userProfile?.uid);
  const isVerifiedProvider = myProviderProfile
    ? myProviderProfile.verificationStatus === 'verified' || myProviderProfile.verified
    : false;
  const legalNextStatuses = getLegalNextStatuses(ticket.status, activeRole);

  const nearbyMatchingParts = parts
    .filter((p) => p.compatibleAppliances.includes(ticket.applianceId) || p.category === ticket.category)
    .slice(0, 3);

  const handleOfferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    await onSubmitOffer(ticket.id, {
      providerId: userProfile.uid,
      providerName: userProfile.displayName,
      providerTier:
        activeRole === 'independent_pro'
          ? 'independent_pro'
          : activeRole === 'organisation'
          ? 'repair_cafe'
          : 'volunteer',
      type: offerType,
      priceEstimate: offerType === 'free' ? 0 : Number(offerPrice),
      partsIncluded: false,
      earliestSlot: offerSlot,
      message: offerMsg,
      matchScore: 91,
      rating: myProviderProfile?.rating || 4.9,
      distanceKm: myProviderProfile?.distanceKm || 1.8,
    });
    setBanner('Offer submitted to customer!');
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim()) return;
    await onSendMessage(ticket.id, msgText, shareContact);
    setMsgText('');
  };

  return (
    <div className="py-10 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => navigateTo('/logbook')}
            className="nb-btn px-3.5 py-2 bg-white text-xs font-extrabold rounded-xl flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Logbook</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-extrabold bg-[#ffe17c] border-2 border-black px-3 py-1 rounded-lg">
              {ticket.ticketNumber}
            </span>
            <span className="font-mono text-xs font-extrabold bg-[#171e19] text-[#ffe17c] border-2 border-black px-3 py-1 rounded-lg uppercase">
              {ticket.status.replace('_', ' ')}
            </span>
          </div>
        </div>

        {banner && (
          <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl text-xs font-extrabold flex justify-between items-center nb-shadow-sm">
            <span>{banner}</span>
            <button onClick={() => setBanner(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 Cols: Request Summary, Offers, Thread */}
          <div className="lg:col-span-7 space-y-6">
            {/* Summary Card */}
            <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg space-y-4">
              <div>
                <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-black">
                  {ticket.applianceName} · {ticket.symptomName}
                </h1>
                <p className="text-xs sm:text-sm text-neutral-700 font-medium mt-1">
                  {ticket.brand ? `${ticket.brand} ${ticket.model || ''} · ` : ''}
                  Suspected fault: <strong className="text-black">{ticket.likelyFault}</strong>
                </p>
              </div>

              {/* Location Privacy Shield */}
              <div
                className={`p-4 border-2 border-black rounded-xl flex items-start justify-between gap-3 ${
                  redacted.locationRedacted ? 'bg-[#f4f4f5]' : 'bg-[#b7c6c2]'
                }`}
              >
                <div className="space-y-1 text-xs">
                  <div className="font-extrabold text-black flex items-center gap-1.5">
                    {redacted.locationRedacted ? (
                      <Lock className="w-4 h-4 shrink-0" />
                    ) : (
                      <Unlock className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {redacted.locationRedacted
                        ? 'Privacy-Masked Neighborhood (~500m radius)'
                        : 'Exact Pickup Address & Phone Unlocked'}
                    </span>
                  </div>
                  <div className="font-bold text-black flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{redacted.consumerAddress}</span>
                  </div>
                  {redacted.consumerPhone && (
                    <div className="font-mono font-bold text-black flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>{redacted.consumerPhone}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Cost Snapshot */}
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl">
                  <div className="font-bold text-neutral-700 uppercase">Est. Repair</div>
                  <div className="font-display text-lg font-extrabold font-mono">
                    ₹{ticket.estimatedCost}
                  </div>
                </div>
                <div className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl">
                  <div className="font-bold text-neutral-700 uppercase">New Retail</div>
                  <div className="font-display text-lg font-extrabold font-mono text-neutral-600 line-through">
                    ₹{ticket.replacementCost}
                  </div>
                </div>
                <div className="p-3 bg-[#ffe17c] border-2 border-black rounded-xl">
                  <div className="font-bold text-black uppercase">Est. Savings</div>
                  <div className="font-display text-lg font-extrabold font-mono text-black">
                    ₹{ticket.estimatedSavings}
                  </div>
                </div>
              </div>

              {ticket.aiDiagnosis && (
                <div className="p-4 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-extrabold">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" /> Preliminary AI Diagnosis
                    </span>
                    <span className="font-mono text-[10px] bg-white border border-black px-2 py-0.5 rounded">
                      {ticket.aiDiagnosis.modelName}
                    </span>
                  </div>
                  {ticket.aiDiagnosis.likelyFaults?.map((f, i) => (
                    <div key={i} className="text-neutral-800">
                      • <strong>{f.name}</strong> ({Math.round(f.confidence * 100)}%) — {f.reasoning}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Offers Comparison Table */}
            <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-extrabold text-xl text-black">
                  Provider Offers ({offers.length})
                </h2>
                {ticket.assignedTechName && (
                  <span className="px-2.5 py-1 bg-[#b7c6c2] border border-black rounded-lg text-xs font-extrabold">
                    Assigned: {ticket.assignedTechName}
                  </span>
                )}
              </div>

              {offers.length > 0 ? (
                <div className="space-y-3">
                  {offers.map((offer) => (
                    <div
                      key={offer.id}
                      className={`p-4 border-2 border-black rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        offer.status === 'accepted'
                          ? 'bg-[#b7c6c2]'
                          : offer.status === 'declined'
                          ? 'bg-[#f4f4f5] opacity-65'
                          : 'bg-white'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-extrabold text-base text-black">
                            {offer.providerName}
                          </span>
                          <span className="px-2 py-0.5 bg-[#ffe17c] border border-black rounded font-mono text-[10px] font-extrabold uppercase">
                            {offer.type}
                          </span>
                          <span className="text-xs font-bold flex items-center gap-0.5">
                            <Star className="w-3.5 h-3.5 fill-[#ffbc2e] text-black" />
                            {offer.rating}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-800 font-medium">{offer.message}</div>
                        <div className="text-[11px] font-bold text-neutral-700">
                          Earliest slot: {offer.earliestSlot} · {offer.distanceKm} km away
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="font-display font-extrabold text-lg font-mono">
                            {offer.type === 'free' ? 'FREE' : `₹${offer.priceEstimate}`}
                          </div>
                          <div className="text-[10px] uppercase font-mono font-bold">
                            {offer.status}
                          </div>
                        </div>

                        {isOwner && offer.status === 'pending' && !ticket.assignedTechId && (
                          <button
                            onClick={async () => {
                              const res = await onAcceptOffer(ticket.id, offer.id);
                              if (res.success) {
                                setBanner(`Offer from ${offer.providerName} accepted! Exact location unlocked.`);
                              }
                            }}
                            className="nb-btn px-3.5 py-2 bg-black text-[#ffe17c] text-xs font-extrabold rounded-xl"
                          >
                            Accept Offer
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs font-bold text-neutral-600 border-2 border-dashed border-black rounded-xl bg-[#f4f4f5]">
                  No provider offers submitted yet.
                </div>
              )}

              {/* Provider Submit Offer Form */}
              {isProviderUser && !ticket.assignedTechId && (
                <form
                  onSubmit={handleOfferSubmit}
                  className="p-4 bg-[#ffe17c]/40 border-2 border-black rounded-xl space-y-3"
                >
                  <div className="font-display font-extrabold text-sm text-black">
                    Submit Offer on This Request
                  </div>
                  {!isVerifiedProvider && (
                    <div className="text-xs font-bold text-red-700 bg-white border border-red-600 p-2 rounded-lg">
                      Account verification is pending — verified status is required before providers can accept jobs.
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={offerType}
                      onChange={(e) => setOfferType(e.target.value as any)}
                      className="h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-bold"
                    >
                      <option value="free">Free (Community)</option>
                      <option value="paid">Paid Estimate</option>
                      <option value="barter">Barter / Swap</option>
                    </select>
                    <input
                      type="number"
                      disabled={offerType === 'free'}
                      value={offerPrice}
                      onChange={(e) => setOfferPrice(Number(e.target.value))}
                      placeholder="Estimate ₹"
                      className="h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-mono font-bold disabled:opacity-50"
                    />
                    <input
                      type="text"
                      value={offerSlot}
                      onChange={(e) => setOfferSlot(e.target.value)}
                      placeholder="Earliest slot"
                      className="h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-medium"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={offerMsg}
                      onChange={(e) => setOfferMsg(e.target.value)}
                      placeholder="Message to customer..."
                      className="flex-1 h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-medium"
                    />
                    <button
                      type="submit"
                      disabled={!isVerifiedProvider}
                      className="nb-btn px-4 h-10 bg-black text-[#ffe17c] text-xs font-extrabold rounded-lg disabled:opacity-50"
                    >
                      Send Offer
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Coordination Thread */}
            {canReadPrivate && (
              <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg space-y-4">
                <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
                  <MessageSquare className="w-5 h-5" />
                  <span>Coordination Thread ({messages.length})</span>
                </h2>

                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className="p-3.5 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-black">
                          {m.senderName}{' '}
                          <span className="font-mono text-[10px] bg-white border border-black px-1.5 py-0.5 rounded ml-1">
                            {m.senderRole}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await onReportConduct('message', m.id, 'Reported from repair thread');
                            setBanner('Message flagged for Admin moderation.');
                          }}
                          className="text-[11px] font-bold text-neutral-600 hover:text-black flex items-center gap-1"
                        >
                          <Flag className="w-3 h-3" /> Report
                        </button>
                      </div>
                      <p className="text-black font-medium">{m.text}</p>
                      {m.shareContact && (m.sharedPhone || m.sharedEmail) && (
                        <div className="text-[11px] font-mono font-bold bg-[#ffe17c] border border-black px-2 py-1 rounded">
                          Shared Contact: {m.sharedPhone} {m.sharedEmail}
                        </div>
                      )}
                    </div>
                  ))}
                  {messages.length === 0 && (
                    <div className="text-xs text-neutral-600 font-medium text-center py-4">
                      Start coordinating pickup time and spare parts here.
                    </div>
                  )}
                </div>

                <form onSubmit={handleSendChat} className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={msgText}
                      onChange={(e) => setMsgText(e.target.value)}
                      placeholder="Write a coordination message..."
                      className="flex-1 h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-medium"
                    />
                    <button
                      type="submit"
                      className="nb-btn px-4 h-10 bg-black text-[#ffe17c] text-xs font-extrabold rounded-xl flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-bold text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shareContact}
                      onChange={(e) => setShareContact(e.target.checked)}
                      className="accent-black"
                    />
                    <span>Share my phone &amp; email explicitly in this message (hidden otherwise)</span>
                  </label>
                </form>
              </div>
            )}
          </div>

          {/* Right 5 Cols: Actions, Status Timeline, Matched Parts, Customer Confirm */}
          <div className="lg:col-span-5 space-y-6">
            {/* Workflow Actions */}
            <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg space-y-4">
              <h2 className="font-display font-extrabold text-lg text-black flex items-center gap-2">
                <Wrench className="w-4 h-4" />
                <span>Workflow Actions</span>
              </h2>

              {legalNextStatuses.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {legalNextStatuses
                    .filter((s) => s !== 'awaiting_confirmation' && s !== 'repaired' && s !== 'unrepairable')
                    .map((nextSt) => (
                      <button
                        key={nextSt}
                        onClick={() => onUpdateStatus(ticket.id, nextSt, `Transitioned to ${nextSt}`)}
                        className="nb-btn px-3.5 py-2 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl uppercase"
                      >
                        Mark {nextSt.replace('_', ' ')}
                      </button>
                    ))}
                </div>
              )}

              {(isAssignedProvider || isAdmin) &&
                ['accepted', 'scheduled', 'in_progress', 'assigned', 'in_repair'].includes(ticket.status) && (
                  <div className="space-y-3 pt-2 border-t-2 border-black">
                    <button
                      type="button"
                      onClick={() => setShowCompleteForm((v) => !v)}
                      className="nb-btn w-full h-11 bg-black text-[#ffe17c] text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Log Completion Evidence</span>
                    </button>

                    {showCompleteForm && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          await onCompleteRepair(
                            ticket.id,
                            {
                              faultIdentified: ticket.likelyFault,
                              workPerformed,
                              partsReplaced: partsReplaced
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                              totalCost: Number(finalCost),
                              completedAt: new Date().toISOString(),
                              technicianSignature: userProfile?.displayName,
                            },
                            userProfile?.displayName
                          );
                          setShowCompleteForm(false);
                          setBanner('Completion logged! Customer has 7 days to confirm & rate.');
                        }}
                        className="p-4 bg-[#f4f4f5] border-2 border-black rounded-xl space-y-2.5 text-xs"
                      >
                        <input
                          type="text"
                          required
                          value={workPerformed}
                          onChange={(e) => setWorkPerformed(e.target.value)}
                          placeholder="Work performed..."
                          className="w-full h-9 px-2.5 bg-white border-2 border-black rounded-lg"
                        />
                        <input
                          type="text"
                          value={partsReplaced}
                          onChange={(e) => setPartsReplaced(e.target.value)}
                          placeholder="Parts replaced (comma-separated)"
                          className="w-full h-9 px-2.5 bg-white border-2 border-black rounded-lg"
                        />
                        <input
                          type="number"
                          required
                          value={finalCost}
                          onChange={(e) => setFinalCost(Number(e.target.value))}
                          placeholder="Final total cost ₹"
                          className="w-full h-9 px-2.5 bg-white border-2 border-black rounded-lg font-mono font-bold"
                        />
                        <button
                          type="submit"
                          className="nb-btn w-full h-9 bg-[#b7c6c2] text-black font-extrabold rounded-lg"
                        >
                          Submit Completion
                        </button>
                      </form>
                    )}

                    {/* Mark Unrepairable */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={unrepairableReason}
                        onChange={(e) => setUnrepairableReason(e.target.value)}
                        placeholder="If unrepairable, enter reason..."
                        className="flex-1 h-9 px-2.5 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        disabled={!unrepairableReason.trim()}
                        onClick={() => onMarkUnrepairable(ticket.id, unrepairableReason)}
                        className="px-3 h-9 bg-white border-2 border-black rounded-lg text-xs font-extrabold disabled:opacity-50"
                      >
                        Unrepairable
                      </button>
                    </div>
                  </div>
                )}

              {/* Customer Confirmation & Dispute */}
              {isOwner && (ticket.status === 'awaiting_confirmation' || ticket.status === 'repaired') && (
                <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl space-y-3">
                  <div className="font-display font-extrabold text-sm text-black">
                    Confirm Completion (7-Day Window)
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setRating(s)}
                        className={`p-1 rounded border border-black ${rating >= s ? 'bg-black text-[#ffe17c]' : 'bg-white'}`}
                      >
                        <Star className="w-4 h-4 fill-current" />
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {RATING_TAGS.map((tag) => {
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
                          className={`px-2 py-0.5 text-[11px] font-bold rounded border border-black ${
                            active ? 'bg-black text-[#ffe17c]' : 'bg-white text-black'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={2}
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    className="w-full p-2 bg-white border-2 border-black rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await onConfirmRepair(ticket.id, rating, feedback, selectedTags);
                      setBanner('Verified Digital Service Passport minted!');
                    }}
                    className="nb-btn w-full h-10 bg-black text-[#ffe17c] text-xs font-extrabold rounded-xl"
                  >
                    Confirm &amp; Mint Service Passport
                  </button>

                  <div className="pt-2 border-t border-black/20 flex gap-2">
                    <input
                      type="text"
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Issue? Describe dispute..."
                      className="flex-1 h-8 px-2 bg-white border border-black rounded text-xs"
                    />
                    <button
                      type="button"
                      disabled={!disputeReason.trim()}
                      onClick={() => onDisputeRepair(ticket.id, disputeReason)}
                      className="px-2.5 h-8 bg-white border border-black rounded text-xs font-bold flex items-center gap-1 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Dispute
                    </button>
                  </div>
                </div>
              )}

              {ticket.qrCertificateCode && (
                <button
                  onClick={() => navigateTo(`/logbook/${encodeURIComponent(ticket.qrCertificateCode!)}`)}
                  className="w-full h-10 bg-[#b7c6c2] border-2 border-black rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 nb-btn"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Open Verifiable Service Passport</span>
                </button>
              )}
            </div>

            {/* Matched Spare Parts */}
            <div className="bg-white border-2 border-black rounded-2xl p-5 nb-shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-extrabold text-sm uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-4 h-4" /> Compatible Local Parts
                </h3>
                <button
                  onClick={() => navigateTo('/parts')}
                  className="text-xs font-extrabold underline"
                >
                  Browse all
                </button>
              </div>
              {nearbyMatchingParts.map((p) => (
                <div key={p.id} className="p-3 bg-[#f4f4f5] border border-black rounded-xl text-xs flex justify-between items-center">
                  <div>
                    <div className="font-extrabold text-black">{p.partName}</div>
                    <div className="text-neutral-700">{p.location} ({p.distanceKm} km)</div>
                  </div>
                  <span className="font-mono font-extrabold">₹{p.price}</span>
                </div>
              ))}
            </div>

            {/* Audit Notes Timeline */}
            <div className="bg-white border-2 border-black rounded-2xl p-5 nb-shadow-sm space-y-2.5">
              <h3 className="font-display font-extrabold text-sm uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> Activity Timeline
              </h3>
              <div className="space-y-2 text-xs">
                {(ticket.serviceNotes || []).map((note, idx) => (
                  <div key={idx} className="p-2.5 bg-[#f4f4f5] border border-black/20 rounded-lg font-medium">
                    {note}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
