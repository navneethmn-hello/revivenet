import React, { useMemo, useState } from 'react';
import {
  ApplianceCategory,
  ConductReport,
  RepairSessionEvent,
  RepairTicket,
  SparePart,
  Technician,
} from '../types';
import { useAuth } from '../firebase/authContext';
import { navigateTo } from '../utils/router';
import { CATEGORIES_CONFIG } from '../utils/repairDatabase';
import { calculateSpecImpactMetrics } from '../utils/repairLogic';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Package,
  Plus,
  ShieldCheck,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';

interface DashboardViewProps {
  tickets: RepairTicket[];
  parts: SparePart[];
  technicians: Technician[];
  conductReports: ConductReport[];
  repairSessions: RepairSessionEvent[];
  onCreateRepairSession: (session: Omit<RepairSessionEvent, 'id'>) => Promise<RepairSessionEvent>;
  onOpenTriage: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  tickets,
  parts,
  technicians,
  conductReports,
  repairSessions,
  onCreateRepairSession,
  onOpenTriage,
}) => {
  const { userProfile } = useAuth();
  const role = userProfile?.activeRole || 'customer';

  // Organisation "Post a repair session" form state
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [sessTitle, setSessTitle] = useState('');
  const [sessDate, setSessDate] = useState('');
  const [sessLocality, setSessLocality] = useState(userProfile?.locality || 'HSR Layout, Bengaluru');
  const [sessCapacity, setSessCapacity] = useState(20);
  const [sessCategories, setSessCategories] = useState<ApplianceCategory[]>([
    'climate_airflow',
    'kitchen_electronics',
  ]);
  const [sessSuccess, setSessSuccess] = useState<string | null>(null);

  const myTickets = useMemo(() => {
    if (!userProfile) return [];
    if (role === 'customer') {
      return tickets.filter((t) => t.ownerId === userProfile.uid || userProfile.isSimulated);
    }
    return tickets.filter(
      (t) =>
        t.assignedTechId === userProfile.uid ||
        ['submitted', 'offered', 'awaiting_volunteer', 'triage'].includes(t.status)
    );
  }, [tickets, userProfile, role]);

  const urgentItems = useMemo(() => {
    const list: Array<{ label: string; cta: string; target: string; paramId?: string }> = [];
    if (role === 'customer') {
      tickets
        .filter((t) => t.status === 'awaiting_confirmation' || t.status === 'repaired')
        .filter((t) => !t.customerConfirmation?.isConfirmed)
        .forEach((t) =>
          list.push({
            label: `Confirm repair completion on ${t.applianceName} (${t.ticketNumber})`,
            cta: 'Confirm Now',
            target: 'repair_detail',
            paramId: t.id,
          })
        );
      tickets
        .filter((t) => t.status === 'offered' && (t.offers || []).some((o) => o.status === 'pending'))
        .forEach((t) =>
          list.push({
            label: `Review ${t.offers?.length || 1} provider offer(s) for ${t.applianceName}`,
            cta: 'Compare Offers',
            target: 'repair_detail',
            paramId: t.id,
          })
        );
    } else if (role === 'admin') {
      const pendingProv = technicians.filter((t) => !t.verified || t.verificationStatus === 'pending').length;
      const openRep = conductReports.filter((r) => r.status === 'open').length;
      if (pendingProv > 0) {
        list.push({
          label: `${pendingProv} provider credential application(s) waiting in oldest-first queue`,
          cta: 'Review Queue',
          target: 'admin',
        });
      }
      if (openRep > 0) {
        list.push({
          label: `${openRep} open safety / conduct report(s) requiring moderation`,
          cta: 'Moderate Reports',
          target: 'admin',
        });
      }
    } else {
      const awaitingHoldApproval = parts.filter((p) =>
        (p.activeReservations || []).some((r) => r.status === 'pending_approval')
      ).length;
      if (awaitingHoldApproval > 0) {
        list.push({
          label: `${awaitingHoldApproval} spare part reservation hold(s) need donor approval`,
          cta: 'Review Parts',
          target: 'parts',
        });
      }
      const openCount = tickets.filter((t) =>
        ['submitted', 'offered', 'awaiting_volunteer'].includes(t.status)
      ).length;
      if (openCount > 0) {
        list.push({
          label: `${openCount} local appliance repair request(s) ready for offers`,
          cta: 'Open Fixer Radar',
          target: 'fixer_portal',
        });
      }
    }
    return list;
  }, [role, tickets, technicians, conductReports, parts]);

  const metrics = calculateSpecImpactMetrics(tickets, {
    requireExplicitDisposalIntent: false,
    parts,
  });

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessTitle.trim() || !sessDate.trim()) return;
    await onCreateRepairSession({
      organisationName: userProfile?.displayName || 'Community Repair Cafe',
      title: sessTitle.trim(),
      date: sessDate.trim(),
      locality: sessLocality.trim(),
      capacity: Number(sessCapacity),
      categories: sessCategories,
    });
    setSessTitle('');
    setSessDate('');
    setShowSessionForm(false);
    setSessSuccess('Community repair session published to public schedule.');
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
              Unified Role Dashboard · Active: {role.replace('_', ' ')}
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter text-black">
              Welcome back, {userProfile?.displayName?.split(' ')[0] || 'Member'}
            </h1>
            <p className="text-sm text-neutral-700 font-medium mt-1">
              Manage repairs, offers, parts holds, verification status, and community events from one cockpit.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenTriage}
              className="nb-btn h-11 px-4 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl flex items-center gap-1.5"
            >
              <Zap className="w-4 h-4" />
              <span>Start New Triage</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('settings')}
              className="nb-btn h-11 px-4 bg-white text-black text-xs font-extrabold rounded-xl"
            >
              Settings
            </button>
          </div>
        </div>

        {/* "Needs your action" Banner */}
        {urgentItems.length > 0 && (
          <div className="bg-[#ffe17c] border-2 border-black rounded-2xl p-5 nb-shadow-lg space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-black">
              <AlertCircle className="w-4 h-4" />
              <span>Needs Your Action ({urgentItems.length})</span>
            </div>
            <div className="space-y-2">
              {urgentItems.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-white border-2 border-black rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <span className="text-xs font-bold text-black">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => navigateTo(item.target, item.paramId)}
                    className="nb-btn h-9 px-3.5 bg-black text-[#ffe17c] text-xs font-extrabold rounded-lg flex items-center gap-1.5 shrink-0"
                  >
                    <span>{item.cta}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border-2 border-black rounded-2xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold uppercase text-neutral-600">
              Active Pipeline
            </div>
            <div className="font-display font-extrabold text-3xl font-mono text-black mt-1">
              {myTickets.length}
            </div>
          </div>
          <div className="bg-white border-2 border-black rounded-2xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold uppercase text-neutral-600">
              Verified Repairs (Est.)
            </div>
            <div className="font-display font-extrabold text-3xl font-mono text-black mt-1">
              {metrics.repairsVerified}
            </div>
          </div>
          <div className="bg-[#b7c6c2] border-2 border-black rounded-2xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold uppercase text-black">
              Parts Reused
            </div>
            <div className="font-display font-extrabold text-3xl font-mono text-black mt-1">
              {metrics.partsReused}
            </div>
          </div>
          <div className="bg-[#ffe17c] border-2 border-black rounded-2xl p-5 nb-shadow-sm">
            <div className="text-xs font-extrabold uppercase text-black">
              Est. Savings Total
            </div>
            <div className="font-display font-extrabold text-3xl font-mono text-black mt-1">
              ₹{metrics.savingsINR.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Role Panel: Organisation (NGO / Repair Cafe) */}
        {role === 'organisation' && (
          <div className="space-y-6">
            {sessSuccess && (
              <div className="p-3 bg-[#b7c6c2] border-2 border-black rounded-xl text-xs font-extrabold flex items-center justify-between">
                <span>{sessSuccess}</span>
                <button type="button" onClick={() => setSessSuccess(null)} className="underline">
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Session Calendar + Create Form */}
              <div className="lg:col-span-2 bg-white border-2 border-black rounded-2xl p-6 nb-shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
                      <Calendar className="w-5 h-5" />
                      <span>Community Repair Session Calendar</span>
                    </h2>
                    <p className="text-xs text-neutral-700 font-medium">
                      Host weekend pop-ups and publish intake capacity for household walk-ins.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSessionForm(!showSessionForm)}
                    className="nb-btn h-10 px-4 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Post a repair session</span>
                  </button>
                </div>

                {showSessionForm && (
                  <form
                    onSubmit={handleCreateSession}
                    className="p-4 bg-[#f4f4f5] border-2 border-black rounded-xl space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={sessTitle}
                        onChange={(e) => setSessTitle(e.target.value)}
                        placeholder="Event title (e.g. Indiranagar Fan & Toaster Cafe)"
                        className="h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-bold"
                      />
                      <input
                        type="text"
                        required
                        value={sessDate}
                        onChange={(e) => setSessDate(e.target.value)}
                        placeholder="Date & Time (e.g. Dec 5 · 10 AM - 3 PM)"
                        className="h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-bold"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={sessLocality}
                        onChange={(e) => setSessLocality(e.target.value)}
                        placeholder="Venue / Locality"
                        className="h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-bold"
                      />
                      <input
                        type="number"
                        min={5}
                        max={200}
                        value={sessCapacity}
                        onChange={(e) => setSessCapacity(Number(e.target.value))}
                        placeholder="Capacity"
                        className="h-10 px-3 bg-white border-2 border-black rounded-lg text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CATEGORIES_CONFIG.map((c) => {
                        const active = sessCategories.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setSessCategories((prev) =>
                                prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                              )
                            }
                            className={`px-2.5 py-1 text-[11px] font-extrabold rounded border-2 border-black ${
                              active ? 'bg-[#ffe17c]' : 'bg-white'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="submit"
                      className="nb-btn h-10 px-4 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg"
                    >
                      Publish Session Event
                    </button>
                  </form>
                )}

                <div className="space-y-3">
                  {repairSessions.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-4 border-2 border-black rounded-xl bg-[#f4f4f5] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-display font-extrabold text-base text-black">
                          {ev.title}
                        </div>
                        <div className="text-xs font-bold text-neutral-700 mt-0.5">
                          {ev.date} · {ev.locality}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-extrabold bg-[#ffe17c] border border-black px-2.5 py-1 rounded">
                        Capacity: {ev.capacity}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Team Roster & Bulk Parts */}
              <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-sm space-y-4">
                <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
                  <Users className="w-5 h-5" />
                  <span>Volunteer Team Roster</span>
                </h2>
                <div className="space-y-2.5">
                  {technicians.filter((t) => t.verified).slice(0, 4).map((t) => (
                    <div key={t.id} className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs">
                      <div className="font-extrabold text-black">{t.name}</div>
                      <div className="text-neutral-700 font-medium">{t.tierLabel} · {t.availability}</div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('parts')}
                  className="nb-btn w-full h-10 bg-[#b7c6c2] text-black text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Package className="w-4 h-4" />
                  <span>Manage Org Bulk Parts ({parts.length})</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* General Repairs / Requests List */}
        <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-extrabold text-xl text-black">
              {role === 'customer' ? 'My Recent Appliance Repairs' : 'Assigned & Nearby Repair Pipeline'}
            </h2>
            <button
              type="button"
              onClick={() => navigateTo(role === 'customer' ? 'logbook' : 'fixer_portal')}
              className="text-xs font-extrabold underline text-black"
            >
              View Full List →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myTickets.slice(0, 6).map((t) => (
              <div
                key={t.id}
                className="p-4 border-2 border-black rounded-xl bg-[#f4f4f5] flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-[11px] font-extrabold bg-[#ffe17c] border border-black px-2 py-0.5 rounded">
                      {t.ticketNumber}
                    </span>
                    <span className="text-[11px] font-extrabold uppercase bg-white border border-black px-2 py-0.5 rounded">
                      {t.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="font-display font-extrabold text-base text-black">
                    {t.applianceName} · {t.symptomName}
                  </div>
                  <div className="text-xs text-neutral-700 font-medium">
                    Est. Cost: ₹{t.estimatedCost}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('repair_detail', t.id)}
                  className="nb-btn h-9 px-3 bg-black text-[#ffe17c] text-xs font-extrabold rounded-lg shrink-0"
                >
                  Open
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
