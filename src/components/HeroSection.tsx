import React, { useState } from 'react';
import { Search, ArrowRight, Zap, Wrench, CheckCircle2 } from 'lucide-react';
import { APPLIANCES_DATABASE } from '../utils/repairDatabase';
import { calculateSpecImpactMetrics } from '../utils/repairLogic';
import { ApplianceItem, RepairTicket, SparePart, SymptomDiagnostic, Technician } from '../types';

interface HeroSectionProps {
  tickets?: RepairTicket[];
  technicians?: Technician[];
  parts?: SparePart[];
  onSelectAppliance: (appliance: ApplianceItem, symptomId?: string) => void;
  onExploreCategory?: (category: string) => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  tickets = [],
  technicians = [],
  parts = [],
  onSelectAppliance,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);

  const metrics = calculateSpecImpactMetrics(tickets, {
    requireExplicitDisposalIntent: false,
    parts,
  });
  const verifiedProvidersCount = technicians.filter((t) => t.verified).length;

  interface SearchResultItem {
    app: ApplianceItem;
    symptom?: SymptomDiagnostic;
    matchType: 'appliance' | 'symptom';
  }

  const filteredResults: SearchResultItem[] =
    searchQuery.trim().length > 1
      ? APPLIANCES_DATABASE.flatMap((app): SearchResultItem[] => {
          const matchesApp = app.name.toLowerCase().includes(searchQuery.toLowerCase());
          const matchingSymptoms = app.symptoms.filter(
            (s) =>
              s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
              s.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
              s.likelyFault.toLowerCase().includes(searchQuery.toLowerCase())
          );

          if (matchesApp) {
            return [{ app, symptom: undefined, matchType: 'appliance' }];
          }

          return matchingSymptoms.map(
            (symptom): SearchResultItem => ({
              app,
              symptom,
              matchType: 'symptom',
            })
          );
        }).slice(0, 5)
      : [];

  const marqueeItems = [
    'CEILING FANS',
    'MIXER GRINDERS',
    'WASHING MACHINES',
    'REFRIGERATORS',
    'LAPTOPS & IT',
    'WATER PURIFIERS',
    'SALVAGED PARTS 2KM',
    'REPAIR CAFES',
    'ADEME LCA ESTIMATES',
  ];

  return (
    <>
      <section className="bg-nb-yellow-dots border-b-2 border-black pt-10 pb-14 sm:pt-14 sm:pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Column: Neo-Brutalist Display & Search */}
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-white border-2 border-black rounded-full text-xs font-extrabold uppercase tracking-wider text-black mb-5 nb-shadow-sm">
                <span className="w-2 h-2 rounded-full bg-[#171e19]" />
                <span>Digital Triage · Cost-Benefit &amp; Safety Engine</span>
              </div>

              <h1 className="font-display font-extrabold text-5xl sm:text-6xl xl:text-7xl tracking-tighter text-black leading-[0.96] mb-5">
                FIX YOUR <br />
                <span className="nb-text-stroke">ELECTRONICS.</span> <br />
                STOP THE WASTE.
              </h1>

              <p className="text-base sm:text-lg text-black/85 font-medium mb-7 leading-relaxed max-w-2xl">
                Diagnose broken household appliances in seconds, compare repair versus replacement costs,
                and connect with vetted local volunteers, independent pros, or salvaged spare parts.
              </p>

              {/* Prominent Search Bar */}
              <div className="relative mb-5">
                <div className="relative flex items-center bg-white border-2 border-black rounded-xl nb-shadow-sm">
                  <Search className="absolute left-4 w-5 h-5 text-black pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onFocus={() => setIsFocused(true)}
                    placeholder="Search broken item or fault (e.g. 'Mixer burnt smell', 'Fan bearing')..."
                    className="w-full h-14 pl-12 pr-32 bg-transparent focus:outline-none rounded-xl text-sm sm:text-base font-medium text-black placeholder:text-neutral-500"
                    aria-label="Search broken appliance or symptom"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (filteredResults.length > 0) {
                        onSelectAppliance(filteredResults[0].app, filteredResults[0].symptom?.id);
                      } else {
                        onSelectAppliance(APPLIANCES_DATABASE[0]);
                      }
                    }}
                    className="absolute right-2 h-10 px-4 bg-black text-[#ffe17c] hover:bg-[#171e19] rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 nb-btn"
                  >
                    <span>Triage</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isFocused && searchQuery.trim().length > 1 && (
                  <div
                    className="absolute top-full left-0 right-0 mt-2 bg-white border-2 border-black rounded-xl nb-shadow-lg z-50 overflow-hidden max-h-80 overflow-y-auto"
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    {filteredResults.length > 0 ? (
                      <div className="divide-y-2 divide-black">
                        {filteredResults.map(({ app, symptom }, idx) => (
                          <button
                            key={`${app.id}_${symptom?.id || 'app'}_${idx}`}
                            type="button"
                            onClick={() => {
                              onSelectAppliance(app, symptom?.id);
                              setIsFocused(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-4 py-3.5 text-left hover:bg-[#ffe17c] transition-colors flex items-center justify-between group"
                          >
                            <div>
                              <div className="text-sm font-extrabold text-black flex items-center gap-2">
                                <span>{app.name}</span>
                                {symptom && (
                                  <span className="text-xs font-bold text-neutral-700">
                                    · {symptom.name}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-neutral-700 font-medium mt-0.5">
                                {symptom
                                  ? `Likely fault: ${symptom.likelyFault} · Est. savings ~₹${(
                                      symptom.replacementCost - (symptom.partCostMax + symptom.laborCost)
                                    ).toLocaleString('en-IN')}`
                                  : `Category: ${app.categoryLabel} · ${app.symptoms.length} documented faults`}
                              </div>
                            </div>
                            <ArrowRight className="w-4 h-4 text-black shrink-0" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 text-center text-xs font-bold text-black">
                        No exact match found. Choose any service silo below.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Quick Popular Triage Shortcuts */}
              <div className="flex flex-wrap items-center gap-2 text-xs mb-7">
                <span className="font-extrabold uppercase tracking-wider text-black mr-1">
                  Popular Triages:
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSelectAppliance(
                      APPLIANCES_DATABASE.find((a) => a.id === 'mixer_grinder')!,
                      'mg_burnt_smell'
                    )
                  }
                  className="px-3 py-1.5 bg-white hover:bg-[#b7c6c2] rounded-lg text-black font-bold nb-btn"
                >
                  Mixer burnt smell
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectAppliance(
                      APPLIANCES_DATABASE.find((a) => a.id === 'ceiling_fan')!,
                      'cf_grinding_noise'
                    )
                  }
                  className="px-3 py-1.5 bg-white hover:bg-[#b7c6c2] rounded-lg text-black font-bold nb-btn"
                >
                  Ceiling fan bearing
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectAppliance(
                      APPLIANCES_DATABASE.find((a) => a.id === 'washing_machine')!,
                      'wm_drum_not_spinning'
                    )
                  }
                  className="px-3 py-1.5 bg-white hover:bg-[#b7c6c2] rounded-lg text-black font-bold nb-btn"
                >
                  Washer belt snap
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectAppliance(
                      APPLIANCES_DATABASE.find((a) => a.id === 'laptop')!,
                      'lp_battery_not_charging'
                    )
                  }
                  className="px-3 py-1.5 bg-white hover:bg-[#b7c6c2] rounded-lg text-black font-bold nb-btn"
                >
                  Laptop battery fail
                </button>
              </div>

              {/* CTA Group */}
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onSelectAppliance(APPLIANCES_DATABASE[0])}
                  className="px-7 py-4 bg-black text-white hover:bg-[#171e19] rounded-xl font-display font-extrabold text-base tracking-tight flex items-center gap-2 nb-btn-lg"
                >
                  <Zap className="w-4 h-4 text-[#ffe17c] fill-[#ffe17c]" />
                  <span>Start Instant Diagnosis</span>
                  <ArrowRight className="w-4 h-4 text-[#ffe17c]" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectAppliance(
                      APPLIANCES_DATABASE.find((a) => a.id === 'ceiling_fan')!,
                      'cf_grinding_noise'
                    )
                  }
                  className="px-6 py-4 bg-white text-black hover:bg-[#b7c6c2] rounded-xl font-bold text-sm flex items-center gap-2 nb-btn"
                >
                  <Wrench className="w-4 h-4" />
                  <span>Check Repair vs Replace</span>
                </button>
              </div>
            </div>

            {/* Right Column: Live Dynamic Impact Card */}
            <div className="lg:col-span-5">
              <div className="bg-white border-2 border-black rounded-2xl nb-shadow-xl overflow-hidden">
                <div className="bg-black px-4 py-3 flex items-center justify-between border-b-2 border-black">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-[#ff5f57] inline-block" />
                    <span className="w-3 h-3 rounded-full bg-[#febc2e] inline-block" />
                    <span className="w-3 h-3 rounded-full bg-[#28c840] inline-block" />
                  </div>
                  <div className="text-[11px] font-mono font-bold text-[#b7c6c2]">
                    revive.network/impact
                  </div>
                  <span className="px-2 py-0.5 bg-[#ffe17c] text-black text-[10px] font-mono font-extrabold rounded-md">
                    VERIFIED COUNTS
                  </span>
                </div>

                <div className="p-5 space-y-4 bg-white">
                  <div className="bg-[#171e19] text-white border-2 border-black rounded-xl p-4 nb-shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#b7c6c2]">
                        E-Waste Diverted (Estimate)
                      </span>
                      <span className="px-2 py-0.5 bg-[#ffe17c] text-black text-[10px] font-mono font-extrabold rounded-md">
                        VERIFIED ONLY
                      </span>
                    </div>
                    <div className="font-display font-extrabold text-3xl sm:text-4xl text-[#ffe17c] tabular-nums">
                      {metrics.ewasteDivertedKg.toFixed(1)} kg
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-1.5 items-end h-10">
                      <div className="bg-[#b7c6c2] h-5 rounded-t-sm border border-black" />
                      <div className="bg-[#b7c6c2] h-7 rounded-t-sm border border-black" />
                      <div className="bg-[#ffe17c] h-8 rounded-t-sm border border-black" />
                      <div className="bg-[#ffe17c] h-10 rounded-t-sm border border-black" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#b7c6c2] border-2 border-black rounded-xl p-3.5">
                      <div className="text-[11px] font-bold text-black uppercase tracking-wider">
                        Savings (Estimate)
                      </div>
                      <div className="font-display font-extrabold text-xl sm:text-2xl text-black mt-1 tabular-nums">
                        ₹{metrics.savingsINR.toLocaleString('en-IN')}
                      </div>
                      <div className="text-[11px] font-medium text-black/80 mt-0.5">
                        vs. new retail
                      </div>
                    </div>

                    <div className="bg-[#ffe17c] border-2 border-black rounded-xl p-3.5">
                      <div className="text-[11px] font-bold text-black uppercase tracking-wider">
                        Verified Repairs
                      </div>
                      <div className="font-display font-extrabold text-xl sm:text-2xl text-black mt-1 tabular-nums">
                        {metrics.repairsVerified}
                      </div>
                      <div className="text-[11px] font-medium text-black/80 mt-0.5">
                        {verifiedProvidersCount} vetted fixers
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#f4f4f5] border-2 border-black rounded-xl p-3 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-bold text-black">
                      <CheckCircle2 className="w-4 h-4 text-black shrink-0" />
                      <span>{metrics.co2eAvoidedKg.toFixed(1)} kg CO₂e Avoided (Estimate)</span>
                    </div>
                    <span className="font-mono text-[10px] font-extrabold bg-black text-white px-2 py-0.5 rounded-md">
                      v2.2
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="bg-[#171e19] border-b-2 border-black py-4 overflow-hidden select-none">
        <div className="animate-nb-marquee flex items-center gap-10">
          {[...marqueeItems, ...marqueeItems].map((item, idx) => (
            <div
              key={idx}
              className="flex items-center gap-10 font-display font-extrabold text-lg sm:text-xl tracking-tight text-[#b7c6c2]/50 whitespace-nowrap"
            >
              <span>{item}</span>
              <span className="w-2 h-2 bg-[#ffe17c]/50 rotate-45 inline-block" />
            </div>
          ))}
        </div>
      </div>
    </>
  );
};
