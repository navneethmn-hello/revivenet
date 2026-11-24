import React from 'react';
import { RepairTicket, SparePart } from '../types';
import { APPLIANCES_DATABASE } from '../utils/repairDatabase';
import {
  APPLIANCE_EMISSIONS_REFERENCE,
  calculateSpecImpactMetrics,
} from '../utils/repairLogic';
import { useAuth } from '../firebase/authContext';
import { Leaf, ShieldCheck, Info, Wrench, Package, Clock, AlertTriangle } from 'lucide-react';
import { navigateTo } from '../utils/router';

interface ImpactPageProps {
  tickets: RepairTicket[];
  parts: SparePart[];
}

export const ImpactPage: React.FC<ImpactPageProps> = ({ tickets, parts }) => {
  const { userProfile } = useAuth();

  const platformMetrics = calculateSpecImpactMetrics(tickets, {
    requireExplicitDisposalIntent: false,
    parts,
  });

  const personalTickets = userProfile
    ? tickets.filter((t) => t.ownerId === userProfile.uid || t.assignedTechId === userProfile.uid)
    : [];
  const personalMetrics = calculateSpecImpactMetrics(personalTickets, {
    requireExplicitDisposalIntent: false,
  });

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
              Sec 15 Empirical Lifecycle Impact Methodology
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter text-black">
              Platform Diversion &amp; LCA Impact Estimates
            </h1>
            <p className="text-sm sm:text-base text-neutral-700 font-medium mt-2 max-w-3xl">
              Verified repair outcomes only — customer-confirmed completions contribute to totals. Provider-reported records pending confirmation are excluded. All LCA savings and CO₂e metrics are clearly labeled estimates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('repair_new')}
            className="nb-btn h-11 px-5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl shrink-0 self-start md:self-auto"
          >
            Diagnose An Appliance
          </button>
        </div>

        {/* Platform-Wide Verified Totals (Labeled Estimate) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-[#171e19] text-white border-2 border-black rounded-2xl p-6 nb-shadow-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#b7c6c2]">
                E-Waste Diverted (Estimate)
              </span>
              <span className="px-2 py-0.5 bg-[#ffe17c] text-black text-[10px] font-extrabold rounded">
                ESTIMATE
              </span>
            </div>
            <div className="font-display font-extrabold text-4xl text-[#ffe17c] font-mono">
              {platformMetrics.ewasteDivertedKg.toFixed(1)} kg
            </div>
            <div className="text-xs text-[#b7c6c2] mt-2">
              Formula: Σ weight w_i across {platformMetrics.repairsVerified} verified repairs
            </div>
          </div>

          <div className="bg-[#ffe17c] text-black border-2 border-black rounded-2xl p-6 nb-shadow-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider">
                Customer Savings (Estimate)
              </span>
              <span className="px-2 py-0.5 bg-black text-[#ffe17c] text-[10px] font-extrabold rounded">
                ESTIMATE
              </span>
            </div>
            <div className="font-display font-extrabold text-4xl font-mono">
              ₹{platformMetrics.savingsINR.toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-black/80 font-medium mt-2">
              Formula: Σ (Replacement Price R_i − Repair Cost C_i)
            </div>
          </div>

          <div className="bg-[#b7c6c2] text-black border-2 border-black rounded-2xl p-6 nb-shadow-lg">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider">
                CO₂e Avoided (Estimate)
              </span>
              <span className="px-2 py-0.5 bg-white text-black border border-black text-[10px] font-extrabold rounded">
                ESTIMATE
              </span>
            </div>
            <div className="font-display font-extrabold text-4xl font-mono">
              {platformMetrics.co2eAvoidedKg.toFixed(1)} kg
            </div>
            <div className="text-xs text-black/80 font-medium mt-2">
              Formula: Σ (EF_i × yearsExtended / expectedLifespan)
            </div>
          </div>
        </div>

        {/* Secondary KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border-2 border-black rounded-xl p-4 nb-shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-neutral-600">
              <Package className="w-4 h-4 text-black" />
              <span>Parts Reused</span>
            </div>
            <div className="font-display text-2xl font-extrabold font-mono mt-1">
              {platformMetrics.partsReused}
            </div>
          </div>

          <div className="bg-white border-2 border-black rounded-xl p-4 nb-shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-neutral-600">
              <Clock className="w-4 h-4 text-black" />
              <span>Median Completion</span>
            </div>
            <div className="font-display text-2xl font-extrabold font-mono mt-1">
              {platformMetrics.medianDaysToCompletion} days
            </div>
          </div>

          <div className="bg-white border-2 border-black rounded-xl p-4 nb-shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-neutral-600">
              <AlertTriangle className="w-4 h-4 text-black" />
              <span>Marked Unrepairable</span>
            </div>
            <div className="font-display text-2xl font-extrabold font-mono mt-1">
              {platformMetrics.unrepairableSharePct}%
            </div>
          </div>

          <div className="bg-white border-2 border-black rounded-xl p-4 nb-shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-neutral-600">
              <ShieldCheck className="w-4 h-4 text-black" />
              <span>Pending Customer Confirm</span>
            </div>
            <div className="font-display text-2xl font-extrabold font-mono mt-1">
              {platformMetrics.providerReportedCount}
            </div>
          </div>
        </div>

        {/* Personal Impact Section when signed in */}
        {userProfile && (
          <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <h2 className="font-display font-extrabold text-xl text-black">
                Personal Impact for {userProfile.displayName} (Estimate)
              </h2>
              <span className="text-[11px] font-extrabold bg-[#ffe17c] border border-black px-2.5 py-0.5 rounded">
                Verified Only
              </span>
            </div>
            <div className="grid grid-cols-3 gap-4 text-center sm:text-left">
              <div>
                <div className="text-xs font-bold text-neutral-600">Repairs Verified</div>
                <div className="font-display font-extrabold text-2xl font-mono">
                  {personalMetrics.repairsVerified}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-neutral-600">Personal E-Waste Saved</div>
                <div className="font-display font-extrabold text-2xl font-mono">
                  {personalMetrics.ewasteDivertedKg.toFixed(1)} kg
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-neutral-600">Personal Savings</div>
                <div className="font-display font-extrabold text-2xl font-mono">
                  ₹{personalMetrics.savingsINR.toLocaleString('en-IN')}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Assumptions & Peer-Reviewed Sources Table */}
        <div className="bg-white border-2 border-black rounded-2xl overflow-hidden nb-shadow-lg">
          <div className="p-5 bg-[#ffe17c] border-b-2 border-black flex items-center justify-between">
            <div>
              <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
                <Info className="w-5 h-5" />
                <span>Impact Assumptions &amp; Empirical Sources Table</span>
              </h2>
              <p className="text-xs text-black/80 font-medium mt-0.5">
                Category reference weights w (kg), retail baseline R (₹), embodied CO₂e emission factors, and source citations.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f4f4f5] border-b-2 border-black font-extrabold uppercase text-black">
                <tr>
                  <th className="py-3 px-4">Appliance</th>
                  <th className="py-3 px-4">Ref Weight w (kg)</th>
                  <th className="py-3 px-4">Replacement R (₹)</th>
                  <th className="py-3 px-4">EF (kg CO₂e / kg)</th>
                  <th className="py-3 px-4">Lifespan (Yrs)</th>
                  <th className="py-3 px-4">Citation Source</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-black">
                {APPLIANCES_DATABASE.map((app) => {
                  const meta = APPLIANCE_EMISSIONS_REFERENCE[app.id];
                  const avgR = app.symptoms[0]?.replacementCost || 3000;
                  return (
                    <tr key={app.id} className="hover:bg-[#f4f4f5]">
                      <td className="py-3 px-4 font-extrabold text-black">{app.name}</td>
                      <td className="py-3 px-4 font-mono font-bold">{meta?.referenceWeightKg ?? app.avgWeightKg} kg</td>
                      <td className="py-3 px-4 font-mono font-bold">₹{avgR.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-4 font-mono font-bold">
                        {meta?.manufacturingEmissionsKgCO2ePerKg ?? 7.5}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold">{app.typicalLifespanYears} yrs</td>
                      <td className="py-3 px-4 text-neutral-700 font-medium">
                        {meta?.lifecycleSource || 'Global E-Waste Monitor Baseline'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
