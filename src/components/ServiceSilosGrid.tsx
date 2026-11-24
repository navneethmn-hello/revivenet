import React, { useState } from 'react';
import { ApplianceCategory, ApplianceItem } from '../types';
import { CATEGORIES_CONFIG, APPLIANCES_DATABASE } from '../utils/repairDatabase';
import { ApplianceIcon } from './ApplianceIcon';
import { ShieldAlert, ArrowRight } from 'lucide-react';

interface ServiceSilosGridProps {
  onSelectAppliance: (appliance: ApplianceItem) => void;
  selectedCategory?: ApplianceCategory;
}

export const ServiceSilosGrid: React.FC<ServiceSilosGridProps> = ({
  onSelectAppliance,
  selectedCategory: initialCategory,
}) => {
  const [activeCategory, setActiveCategory] = useState<ApplianceCategory>(
    initialCategory || 'kitchen_electronics'
  );

  const currentCategoryConfig = CATEGORIES_CONFIG.find((c) => c.id === activeCategory);
  const appliancesInSilo = APPLIANCES_DATABASE.filter((a) => a.category === activeCategory);

  return (
    <section className="py-16 bg-[#ffe17c] border-y-2 border-black">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-white border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
              Feature 1 · Categorized Service Silos
            </div>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter text-black">
              Select Your Electrical Category
            </h2>
            <p className="text-sm sm:text-base text-black/80 font-medium mt-1">
              Every appliance type has a distinct diagnostic tree, safety tolerances, and specialized parts.
            </p>
          </div>
        </div>

        {/* 4 Categorized Service Silos (Tab buttons) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 mb-8">
          {CATEGORIES_CONFIG.map((silo) => {
            const isSelected = activeCategory === silo.id;
            return (
              <button
                key={silo.id}
                onClick={() => setActiveCategory(silo.id)}
                className={`p-4 text-left rounded-xl nb-btn ${
                  isSelected
                    ? 'bg-[#171e19] text-[#ffe17c]'
                    : 'bg-white text-black hover:bg-[#b7c6c2]'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div
                    className={`w-10 h-10 rounded-lg border-2 border-black flex items-center justify-center ${
                      isSelected ? 'bg-[#ffe17c] text-black' : 'bg-[#b7c6c2] text-black'
                    }`}
                  >
                    <ApplianceIcon name={silo.iconName} className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border border-black ${
                      isSelected ? 'bg-[#272727] text-[#ffe17c]' : 'bg-[#ffe17c] text-black'
                    }`}
                  >
                    {silo.countLabel}
                  </span>
                </div>
                <div className="font-display font-extrabold text-base tracking-tight leading-snug">
                  {silo.name}
                </div>
                <div
                  className={`text-xs mt-1 line-clamp-1 font-medium ${
                    isSelected ? 'text-[#b7c6c2]' : 'text-neutral-700'
                  }`}
                >
                  {silo.tagline}
                </div>
              </button>
            );
          })}
        </div>

        {/* Appliances within Selected Silo */}
        <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg">
          <div className="flex items-center justify-between border-b-2 border-black pb-4 mb-6">
            <div>
              <h3 className="font-display font-extrabold text-xl text-black flex items-center gap-2.5 flex-wrap">
                <span>{currentCategoryConfig?.name}</span>
                <span className="text-xs font-bold text-black bg-[#b7c6c2] border border-black px-2.5 py-0.5 rounded-md font-mono">
                  {appliancesInSilo.length} verified diagnostic flows
                </span>
              </h3>
              <p className="text-xs sm:text-sm text-neutral-700 font-medium mt-1">
                Tap an appliance to open its tailored symptom diagnosis and instant cost-benefit calculation.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {appliancesInSilo.map((appliance) => {
              const isHighHazard = appliance.dangerLevel === 'lethal_hazard';

              return (
                <div
                  key={appliance.id}
                  className="border-2 border-black rounded-xl p-5 flex flex-col justify-between group bg-white nb-shadow-sm hover:-translate-y-0.5 transition-transform"
                >
                  <div>
                    <div className="flex items-start justify-between mb-4">
                      {/* 16x16 icon box in #b7c6c2 that turns #ffe17c on hover */}
                      <div className="w-16 h-16 rounded-xl bg-[#b7c6c2] group-hover:bg-[#ffe17c] text-black flex items-center justify-center border-2 border-black transition-colors">
                        <ApplianceIcon name={appliance.icon} className="w-7 h-7" />
                      </div>

                      {isHighHazard ? (
                        <span className="text-[11px] font-extrabold text-black flex items-center gap-1 bg-[#ffe17c] border border-black px-2.5 py-1 rounded-md">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Pro-Only</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-black font-mono font-bold bg-[#f4f4f5] border border-black px-2 py-0.5 rounded-md">
                          {appliance.symptoms.length} symptoms
                        </span>
                      )}
                    </div>

                    <h4 className="font-display font-extrabold text-xl text-black mb-1">
                      {appliance.name}
                    </h4>

                    <div className="text-xs text-neutral-700 font-bold flex items-center gap-1.5 mb-3 flex-wrap">
                      <span>{appliance.typicalLifespanYears} yr lifespan</span>
                      <span aria-hidden="true">·</span>
                      <span>{appliance.avgWeightKg} kg avg</span>
                    </div>

                    {/* Common symptoms snippet */}
                    <div className="space-y-1.5 mb-5">
                      {appliance.symptoms.slice(0, 2).map((s) => (
                        <div
                          key={s.id}
                          className="text-xs text-neutral-800 font-medium truncate flex items-center gap-2"
                        >
                          <span className="w-1.5 h-1.5 bg-black rounded-full shrink-0" />
                          <span className="truncate">{s.name}</span>
                        </div>
                      ))}
                      {appliance.symptoms.length > 2 && (
                        <div className="text-[11px] text-neutral-600 font-bold">
                          +{appliance.symptoms.length - 2} more symptoms documented
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => onSelectAppliance(appliance)}
                    className="w-full h-11 px-4 bg-[#171e19] text-white hover:bg-[#ffe17c] hover:text-black text-xs font-extrabold uppercase tracking-wider rounded-xl nb-btn flex items-center justify-between"
                  >
                    <span>Run Diagnostic</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
