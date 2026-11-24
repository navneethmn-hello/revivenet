import React, { useState } from 'react';
import { ApplianceCategory, ApplianceItem, SymptomDiagnostic } from '../types';
import { APPLIANCES_DATABASE, CATEGORIES_CONFIG } from '../utils/repairDatabase';
import { ApplianceIcon } from './ApplianceIcon';
import {
  Search,
  ArrowRight,
  ShieldAlert,
  BarChart2,
  CheckCircle2,
  ExternalLink,
  Layers,
  Leaf,
} from 'lucide-react';

interface RepairabilityHubProps {
  onSelectAppliance: (appliance: ApplianceItem, symptomId?: string) => void;
}

export const RepairabilityHub: React.FC<RepairabilityHubProps> = ({ onSelectAppliance }) => {
  const [selectedCategory, setSelectedCategory] = useState<ApplianceCategory | 'all'>('all');
  const [searchFilter, setSearchFilter] = useState('');

  const filteredAppliances = APPLIANCES_DATABASE.filter((app) => {
    if (selectedCategory !== 'all' && app.category !== selectedCategory) return false;
    if (!searchFilter.trim()) return true;

    const query = searchFilter.toLowerCase();
    const appMatch = app.name.toLowerCase().includes(query);
    const symptomMatch = app.symptoms.some(
      (s) =>
        s.name.toLowerCase().includes(query) ||
        s.likelyFault.toLowerCase().includes(query)
    );
    return appMatch || symptomMatch;
  });

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[80vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Hub Header */}
        <div className="mb-8">
          <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
            Public Knowledge Repository
          </div>
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter text-black">
            Repairability Database &amp; Cost-Benefit Hub
          </h1>
          <p className="text-sm sm:text-base text-neutral-700 font-medium mt-1 max-w-3xl">
            Empirical teardown data, part failure likelihoods, and lifecycle cost comparisons across 16 household appliances.
            Every item is benchmarked against new replacement costs to prevent premature disposal.
          </p>
        </div>

        {/* Filter and Search Bar */}
        <div className="bg-white border-2 border-black rounded-2xl p-4 mb-8 flex flex-col md:flex-row gap-4 items-center justify-between nb-shadow-sm">
          <div className="relative w-full md:w-96">
            <Search className="w-4 h-4 text-black absolute left-3.5 top-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search appliance or fault (e.g. 'bearing', 'coupler')..."
              className="w-full h-11 pl-10 pr-3 text-sm font-medium bg-[#f4f4f5] border-2 border-black rounded-xl focus:bg-white focus:outline-none text-black"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
            <button
              onClick={() => setSelectedCategory('all')}
              className={`px-3.5 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-[#171e19] text-[#ffe17c]'
                  : 'bg-white text-black hover:bg-[#ffe17c]'
              }`}
            >
              All Categories ({APPLIANCES_DATABASE.length})
            </button>
            {CATEGORIES_CONFIG.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                  selectedCategory === cat.id
                    ? 'bg-[#171e19] text-[#ffe17c]'
                    : 'bg-white text-black hover:bg-[#ffe17c]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Database Grid */}
        <div className="space-y-6">
          {filteredAppliances.map((app) => (
            <div
              key={app.id}
              className="bg-white border-2 border-black rounded-2xl overflow-hidden nb-shadow-sm"
            >
              {/* Appliance Header */}
              <div className="p-6 bg-[#ffe17c] border-b-2 border-black flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-xl bg-white text-black border-2 border-black flex items-center justify-center shrink-0">
                    <ApplianceIcon name={app.icon} className="w-7 h-7" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="font-display font-extrabold text-2xl text-black">{app.name}</h2>
                      <span className="text-xs text-black bg-white border border-black px-2 py-0.5 rounded-md font-mono font-bold">
                        /repair/{app.id}
                      </span>
                      {app.dangerLevel === 'lethal_hazard' && (
                        <span className="text-[11px] bg-[#171e19] text-[#ffe17c] border border-black font-extrabold px-2.5 py-0.5 rounded-md flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Lethal Voltage Hazard</span>
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-black/85 font-bold mt-1.5 flex items-center gap-2 flex-wrap">
                      <span>Category: {app.categoryLabel}</span>
                      <span>·</span>
                      <span>Avg Lifespan: {app.typicalLifespanYears} years</span>
                      <span>·</span>
                      <span>Embodied Weight: {app.avgWeightKg} kg</span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => onSelectAppliance(app)}
                  className="h-11 px-5 bg-black text-[#ffe17c] hover:bg-[#171e19] rounded-xl text-xs font-extrabold uppercase tracking-wider nb-btn flex items-center gap-1.5 shrink-0"
                >
                  <span>Launch Triage</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Documented Symptoms Table */}
              <div className="p-6">
                <div className="text-xs font-extrabold text-black uppercase tracking-wider mb-3">
                  Documented Component Failures &amp; Economic Estimates
                </div>

                <div className="divide-y-2 divide-black">
                  {app.symptoms.map((symptom) => {
                    const avgPart = Math.round((symptom.partCostMin + symptom.partCostMax) / 2);
                    const totalRepair = avgPart + symptom.laborCost;
                    const netSavings = symptom.replacementCost - totalRepair;

                    return (
                      <div
                        key={symptom.id}
                        className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-[#f4f4f5] px-3 -mx-3 rounded-xl transition-colors"
                      >
                        <div className="flex-1">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-display font-extrabold text-base text-black">
                              {symptom.name}
                            </span>
                            <span className="text-[11px] text-black bg-[#b7c6c2] border border-black px-2 py-0.5 rounded-md font-mono font-extrabold">
                              Score: {symptom.repairabilityScore}/10
                            </span>
                          </div>

                          <div className="text-xs text-neutral-700 font-medium mt-1">
                            <span className="font-bold text-black">Likely Cause:</span>{' '}
                            {symptom.likelyFault}
                          </div>

                          <div className="text-[11px] text-neutral-600 font-bold mt-0.5">
                            Parts needed: {symptom.compatiblePartNames.join(', ')}
                          </div>
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-5 shrink-0 pt-2 md:pt-0 border-t-2 md:border-t-0 border-black">
                          <div className="text-right">
                            <div className="text-[11px] font-bold uppercase text-neutral-600">Repair Cost</div>
                            <div className="text-base font-extrabold font-mono text-black">
                              ₹{totalRepair}
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="text-[11px] font-bold uppercase text-neutral-600">Savings vs New</div>
                            <div className="text-base font-extrabold font-mono text-black bg-[#ffe17c] border border-black px-2 py-0.5 rounded-md">
                              +₹{netSavings.toLocaleString('en-IN')}
                            </div>
                          </div>

                          <button
                            onClick={() => onSelectAppliance(app, symptom.id)}
                            className="h-9 px-3.5 bg-white hover:bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl nb-btn flex items-center gap-1"
                          >
                            <span>Diagnose</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}

          {filteredAppliances.length === 0 && (
            <div className="p-12 text-center bg-white border-2 border-black rounded-2xl nb-shadow-sm">
              <div className="font-display text-lg font-extrabold text-black">No matching appliances found</div>
              <div className="text-xs text-neutral-700 font-medium mt-1">
                Try searching for general terms like &quot;fan&quot;, &quot;mixer&quot;, &quot;bearing&quot;, or clear your filter.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
