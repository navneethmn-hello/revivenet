import React, { useMemo, useState } from 'react';
import {
  AdminPlatformConfig,
  ConductReport,
  ProviderVerificationStatus,
  RepairTicket,
  SparePart,
  Technician,
} from '../types';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Settings,
  Flag,
  TrendingUp,
  Clock,
  ExternalLink,
} from 'lucide-react';
import { DEFAULT_ADMIN_CONFIG } from '../utils/repairLogic';
import { navigateTo } from '../utils/router';

interface AdminConsoleProps {
  technicians: Technician[];
  tickets: RepairTicket[];
  parts: SparePart[];
  conductReports?: ConductReport[];
  platformConfig?: AdminPlatformConfig;
  onVerifyProviderDecision?: (
    techId: string,
    status: ProviderVerificationStatus,
    electricallyQualified?: boolean
  ) => void;
  onResolveConductReport?: (reportId: string, status: 'resolved' | 'dismissed') => void;
  onSavePlatformConfig?: (cfg: AdminPlatformConfig) => Promise<void> | void;
}

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  technicians,
  tickets,
  parts,
  conductReports = [],
  platformConfig = DEFAULT_ADMIN_CONFIG,
  onVerifyProviderDecision,
  onResolveConductReport,
  onSavePlatformConfig,
}) => {
  const [activeTab, setActiveTab] = useState<'volunteers' | 'moderation' | 'funnel' | 'config'>('volunteers');
  const [hvToggleMap, setHvToggleMap] = useState<Record<string, boolean>>({});
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Config Editor state
  const [repairMaxRatio, setRepairMaxRatio] = useState(platformConfig.costThresholds.repairMaxRatio);
  const [considerMaxRatio, setConsiderMaxRatio] = useState(platformConfig.costThresholds.considerMaxRatio);
  const [hardGatedText, setHardGatedText] = useState(platformConfig.hardGatedAppliances.join(', '));
  const [defaultRadius, setDefaultRadius] = useState(platformConfig.defaultMaxRadiusKm);
  const [weights, setWeights] = useState({ ...platformConfig.matchWeights });

  // Sec 6.7: Oldest-first queue sorting (pending applications first sorted oldest createdAt -> newest)
  const orderedProviders = useMemo(() => {
    return [...technicians].sort((a, b) => {
      const aPending = a.verificationStatus === 'pending' || !a.verified ? 0 : 1;
      const bPending = b.verificationStatus === 'pending' || !b.verified ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  }, [technicians]);

  const pendingCount = technicians.filter((t) => !t.verified || t.verificationStatus === 'pending').length;
  const openReportsCount = conductReports.filter((r) => r.status === 'open').length;

  // Sec 15 Conversion Funnel counts
  const funnelMetrics = useMemo(() => {
    const total = tickets.length || 1;
    const offeredOrBeyond = tickets.filter((t) =>
      ['offered', 'accepted', 'scheduled', 'in_progress', 'awaiting_confirmation', 'completed', 'assigned', 'in_repair', 'repaired', 'customer_confirmed', 'closed'].includes(t.status)
    ).length;
    const acceptedOrBeyond = tickets.filter((t) =>
      ['accepted', 'scheduled', 'in_progress', 'awaiting_confirmation', 'completed', 'assigned', 'in_repair', 'repaired', 'customer_confirmed', 'closed'].includes(t.status)
    ).length;
    const completedVerified = tickets.filter(
      (t) =>
        ['completed', 'repaired', 'customer_confirmed', 'closed'].includes(t.status) &&
        !t.providerReported
    ).length;
    return {
      submitted: tickets.length,
      offeredOrBeyond,
      acceptedOrBeyond,
      completedVerified,
      completionRatePct: Math.round((completedVerified / total) * 100),
    };
  }, [tickets]);

  const weightSum =
    weights.skillAndFaultFit +
    weights.availability +
    weights.distance +
    weights.experience +
    weights.rating +
    weights.verificationLevel;

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (weightSum !== 100) {
      setStatusToast(`Match weights must total 100 (currently ${weightSum}).`);
      return;
    }
    const nextConfig: AdminPlatformConfig = {
      costThresholds: {
        repairMaxRatio: Number(repairMaxRatio),
        considerMaxRatio: Number(considerMaxRatio),
      },
      hardGatedAppliances: hardGatedText
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean),
      matchWeights: { ...weights },
      defaultMaxRadiusKm: Number(defaultRadius),
      version: platformConfig.version,
    };
    await onSavePlatformConfig?.(nextConfig);
    setStatusToast('Platform policy, safety gates, and matching weights updated.');
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-lg text-xs uppercase tracking-widest text-black font-extrabold mb-2 nb-shadow-sm">
              Platform Administration &amp; Governance
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tighter text-black flex items-center gap-3 flex-wrap">
              <span>Admin Operations Console</span>
              <span className="text-xs bg-[#171e19] text-[#ffe17c] border-2 border-black px-3 py-1 rounded-lg font-mono font-extrabold">
                ADMIN VERIFIED
              </span>
            </h1>
            <p className="text-sm sm:text-base text-neutral-800 mt-2 font-medium">
              Approve providers oldest-first, resolve conduct reports, inspect the repair funnel, and configure safety/cost rules.
            </p>
          </div>
        </div>

        {statusToast && (
          <div className="mb-6 p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex items-center justify-between text-xs font-extrabold text-black nb-shadow-sm">
            <span>{statusToast}</span>
            <button type="button" onClick={() => setStatusToast(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Ribbons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white border-2 border-black rounded-xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold text-black uppercase">Pending Verification</div>
            <div className="font-display text-3xl font-extrabold font-mono text-black mt-1">
              {pendingCount}
            </div>
            <div className="text-[11px] bg-[#ffe17c] border border-black px-2 py-0.5 rounded inline-block font-extrabold mt-1">
              Oldest-first queue
            </div>
          </div>

          <div className="bg-white border-2 border-black rounded-xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold text-black uppercase">Open Conduct Reports</div>
            <div className="font-display text-3xl font-extrabold font-mono text-black mt-1">
              {openReportsCount}
            </div>
            <div className="text-[11px] text-neutral-700 font-bold mt-1">Moderation queue</div>
          </div>

          <div className="bg-white border-2 border-black rounded-xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold text-black uppercase">Verified Completion Rate</div>
            <div className="font-display text-3xl font-extrabold font-mono text-black mt-1">
              {funnelMetrics.completionRatePct}%
            </div>
            <div className="text-[11px] text-neutral-700 font-bold mt-1">
              {funnelMetrics.completedVerified} / {funnelMetrics.submitted} tickets
            </div>
          </div>

          <div className="bg-[#ffe17c] border-2 border-black rounded-xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold text-black uppercase">Safety Hard-Gates</div>
            <div className="font-display text-3xl font-extrabold font-mono text-black mt-1">
              {platformConfig.hardGatedAppliances.length} Locked
            </div>
            <div className="text-[11px] text-black font-bold mt-1">
              {platformConfig.hardGatedAppliances.join(', ')}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2.5 mb-6 border-b-2 border-black pb-4">
          <button
            type="button"
            onClick={() => setActiveTab('volunteers')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all flex items-center gap-2 ${
              activeTab === 'volunteers' ? 'bg-[#ffe17c] text-black nb-shadow-sm' : 'bg-white text-black'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Provider Queue ({technicians.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('moderation')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all flex items-center gap-2 ${
              activeTab === 'moderation' ? 'bg-[#b7c6c2] text-black nb-shadow-sm' : 'bg-white text-black'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Moderation Reports ({openReportsCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('funnel')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all flex items-center gap-2 ${
              activeTab === 'funnel' ? 'bg-[#171e19] text-[#ffe17c] nb-shadow-sm' : 'bg-white text-black'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Conversion Funnel ({tickets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`px-4 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all flex items-center gap-2 ${
              activeTab === 'config' ? 'bg-[#ffe17c] text-black nb-shadow-sm' : 'bg-white text-black'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Safety &amp; Cost Config</span>
          </button>
        </div>

        {/* TAB 1: PROVIDER VERIFICATION QUEUE (Oldest-First) */}
        {activeTab === 'volunteers' && (
          <div className="bg-white border-2 border-black rounded-2xl overflow-hidden nb-shadow-lg">
            <div className="p-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c]">
              <div className="text-xs font-extrabold uppercase tracking-wider text-black flex items-center gap-2">
                <Clock className="w-4 h-4" />
                <span>Provider Applications &amp; Credentials (Sorted Pending Oldest-First)</span>
              </div>
            </div>

            <div className="divide-y-2 divide-black">
              {orderedProviders.map((tech) => {
                const hvChecked =
                  hvToggleMap[tech.id] ?? Boolean(tech.electricallyQualified);
                const status = tech.verificationStatus || (tech.verified ? 'verified' : 'pending');

                return (
                  <div
                    key={tech.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f4f4f5]"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display font-extrabold text-base text-black">
                          {tech.name}
                        </span>
                        <span className="text-xs font-bold text-neutral-700">
                          · {tech.tierLabel}
                        </span>
                        <span
                          className={`text-[10px] border border-black px-2 py-0.5 rounded-md font-extrabold uppercase ${
                            status === 'verified'
                              ? 'bg-[#b7c6c2] text-black'
                              : status === 'pending'
                              ? 'bg-[#ffe17c] text-black'
                              : 'bg-red-100 text-red-950'
                          }`}
                        >
                          {status}
                        </span>
                      </div>

                      <div className="text-xs text-neutral-800 font-medium mt-1">
                        {tech.businessName && `${tech.businessName} · `}
                        {tech.address} · {tech.phone}
                      </div>

                      {tech.evidenceDocs && tech.evidenceDocs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {tech.evidenceDocs.map((d, i) => (
                            <span
                              key={i}
                              className="text-[10px] font-mono font-bold bg-[#f4f4f5] border border-black px-2 py-0.5 rounded"
                            >
                              {d}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="flex items-center gap-1.5 text-xs font-bold bg-white border-2 border-black px-2.5 py-1.5 rounded-lg cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hvChecked}
                          onChange={(e) =>
                            setHvToggleMap((prev) => ({
                              ...prev,
                              [tech.id]: e.target.checked,
                            }))
                          }
                          className="accent-black"
                        />
                        <span>Electrically Qualified</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => onVerifyProviderDecision?.(tech.id, 'verified', hvChecked)}
                        className="nb-btn h-9 px-3 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onVerifyProviderDecision?.(tech.id, 'rejected', false)}
                        className="nb-btn h-9 px-3 bg-white text-black text-xs font-extrabold rounded-lg"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => onVerifyProviderDecision?.(tech.id, 'suspended', false)}
                        className="nb-btn h-9 px-3 bg-red-100 text-red-950 text-xs font-extrabold rounded-lg"
                      >
                        Suspend
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: MODERATION & CONDUCT REPORTS */}
        {activeTab === 'moderation' && (
          <div className="space-y-6">
            <div className="bg-white border-2 border-black rounded-2xl overflow-hidden nb-shadow-lg">
              <div className="p-4 border-b-2 border-black bg-[#b7c6c2] text-xs font-extrabold uppercase tracking-wider text-black">
                Conduct &amp; Safety Reports Queue
              </div>
              {conductReports.length === 0 ? (
                <div className="p-8 text-center text-xs font-bold text-neutral-700">
                  No conduct reports in queue.
                </div>
              ) : (
                <div className="divide-y-2 divide-black">
                  {conductReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="text-xs space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-extrabold bg-[#ffe17c] border border-black px-2 py-0.5 rounded uppercase">
                            {rep.targetType}
                          </span>
                          <span className="font-mono text-neutral-600">{rep.targetId}</span>
                          <span className="font-extrabold uppercase bg-[#f4f4f5] border border-black px-2 py-0.5 rounded">
                            {rep.status}
                          </span>
                        </div>
                        <div className="font-bold text-black text-sm">{rep.reason}</div>
                        <div className="text-neutral-600">
                          Reported by {rep.reportedBy} · {new Date(rep.createdAt).toLocaleString()}
                        </div>
                      </div>

                      {rep.status === 'open' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => onResolveConductReport?.(rep.id, 'resolved')}
                            className="nb-btn h-9 px-3 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg"
                          >
                            Resolve &amp; Take Action
                          </button>
                          <button
                            type="button"
                            onClick={() => onResolveConductReport?.(rep.id, 'dismissed')}
                            className="nb-btn h-9 px-3 bg-white text-black text-xs font-extrabold rounded-lg"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border-2 border-black rounded-2xl p-5 nb-shadow-sm">
              <div className="font-display font-extrabold text-lg text-black mb-2">
                Active Spare Parts Listings Audit ({parts.length})
              </div>
              <div className="text-xs text-neutral-700 font-medium">
                All listings passed automatic high-voltage capacitor/magnetron screening before publication.
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CONVERSION FUNNEL & REQUESTS */}
        {activeTab === 'funnel' && (
          <div className="space-y-6">
            <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg">
              <h2 className="font-display font-extrabold text-xl text-black mb-4">
                Repair Conversion Funnel
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: '1. Submitted Requests', val: funnelMetrics.submitted, bg: 'bg-[#f4f4f5]' },
                  { label: '2. Offered / Triaged', val: funnelMetrics.offeredOrBeyond, bg: 'bg-[#ffe17c]' },
                  { label: '3. Accepted / In Progress', val: funnelMetrics.acceptedOrBeyond, bg: 'bg-[#b7c6c2]' },
                  { label: '4. Customer Verified', val: funnelMetrics.completedVerified, bg: 'bg-[#171e19] text-[#ffe17c]' },
                ].map((stage) => (
                  <div
                    key={stage.label}
                    className={`p-4 border-2 border-black rounded-xl ${stage.bg}`}
                  >
                    <div className="text-xs font-extrabold uppercase">{stage.label}</div>
                    <div className="font-display font-extrabold text-3xl font-mono mt-1">
                      {stage.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border-2 border-black rounded-2xl overflow-hidden nb-shadow-lg">
              <div className="p-4 border-b-2 border-black bg-[#b7c6c2] text-xs font-extrabold uppercase tracking-wider text-black">
                All Platform Requests ({tickets.length})
              </div>
              <div className="divide-y-2 divide-black text-xs">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f4f4f5]"
                  >
                    <div>
                      <span className="font-mono font-extrabold bg-[#ffe17c] border border-black px-2 py-0.5 rounded text-black">
                        {t.ticketNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigateTo('repair_detail', t.id)}
                        className="font-display font-extrabold text-base text-black hover:underline flex items-center gap-1.5 mt-1"
                      >
                        <span>
                          {t.applianceName} · {t.symptomName}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <div className="text-neutral-700 font-medium">
                        {t.consumerName} · {t.locality || t.consumerAddress}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono font-extrabold text-base">₹{t.estimatedCost}</span>
                      <span className="px-2.5 py-1 bg-[#f4f4f5] border-2 border-black rounded-lg uppercase font-mono font-extrabold">
                        {t.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: SAFETY & COST CONFIG */}
        {activeTab === 'config' && (
          <form
            onSubmit={handleSaveConfig}
            className="bg-white border-2 border-black rounded-2xl p-6 space-y-6 nb-shadow-lg"
          >
            <div>
              <h2 className="font-display font-extrabold text-xl text-black">
                Safety Gates, Cost Thresholds &amp; Matching Weights
              </h2>
              <p className="text-xs text-neutral-700 font-medium mt-1">
                Policy changes apply across triage cost-benefit recommendations and weighted provider matching.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-extrabold uppercase text-black mb-1">
                  Repair Max Cost Ratio (default 0.40)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min={0.1}
                  max={0.9}
                  value={repairMaxRatio}
                  onChange={(e) => setRepairMaxRatio(Number(e.target.value))}
                  className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-black mb-1">
                  Consider Max Cost Ratio (default 0.70)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min={0.2}
                  max={0.95}
                  value={considerMaxRatio}
                  onChange={(e) => setConsiderMaxRatio(Number(e.target.value))}
                  className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-black mb-1">
                  Default Max Radius (km)
                </label>
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={defaultRadius}
                  onChange={(e) => setDefaultRadius(Number(e.target.value))}
                  className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg font-mono font-bold text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase text-black mb-1">
                Hard-Gated Appliance IDs (Comma-separated)
              </label>
              <input
                type="text"
                value={hardGatedText}
                onChange={(e) => setHardGatedText(e.target.value)}
                className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg font-mono font-bold text-xs"
              />
            </div>

            <div className="p-4 bg-[#f4f4f5] border-2 border-black rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-black">
                  Provider Matching Weights (Must Sum to 100)
                </span>
                <span
                  className={`font-mono text-xs font-extrabold px-2 py-0.5 rounded border border-black ${
                    weightSum === 100 ? 'bg-[#b7c6c2]' : 'bg-red-200'
                  }`}
                >
                  Total: {weightSum}/100
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                {[
                  { key: 'skillAndFaultFit' as const, label: 'Skill & Fault Fit' },
                  { key: 'availability' as const, label: 'Availability' },
                  { key: 'distance' as const, label: 'Distance' },
                  { key: 'experience' as const, label: 'Experience' },
                  { key: 'rating' as const, label: 'Bayesian Rating' },
                  { key: 'verificationLevel' as const, label: 'Verification Level' },
                ].map((w) => (
                  <div key={w.key}>
                    <label className="block font-bold text-neutral-700 mb-1">{w.label}</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={weights[w.key]}
                      onChange={(e) =>
                        setWeights((prev) => ({
                          ...prev,
                          [w.key]: Number(e.target.value),
                        }))
                      }
                      className="w-full h-9 px-2 bg-white border-2 border-black rounded font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="nb-btn h-11 px-6 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold uppercase tracking-wider rounded-xl"
            >
              Save Platform Policy
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
