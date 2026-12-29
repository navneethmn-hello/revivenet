import React from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Package,
  Radio,
  ShieldCheck,
  Star,
  UserCheck,
} from 'lucide-react';
import type { AdminPlatformConfig, ProviderTier, SparePart, Technician } from '../../types';

interface StepProviderMatchProps {
  requestMode: 'direct' | 'open';
  selectedTier: ProviderTier | 'all';
  selectedTech: Technician | null;
  matchedTechs: Technician[];
  matchedParts: SparePart[];
  platformConfig: AdminPlatformConfig;
  submitError: string | null;
  submitting: boolean;
  onBack: () => void;
  onRequestModeChange: (mode: 'direct' | 'open') => void;
  onTierChange: (tier: ProviderTier | 'all') => void;
  onSelectTech: (tech: Technician) => void;
  onSubmit: () => void;
}

export const StepProviderMatch: React.FC<StepProviderMatchProps> = ({
  requestMode,
  selectedTier,
  selectedTech,
  matchedTechs,
  matchedParts,
  platformConfig,
  submitError,
  submitting,
  onBack,
  onRequestModeChange,
  onTierChange,
  onSelectTech,
  onSubmit,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="nb-btn min-h-[44px] px-3.5 py-2 bg-white text-xs text-black flex items-center gap-1.5 font-extrabold rounded-lg"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <span className="text-xs font-mono font-extrabold bg-[#f4f4f5] border-2 border-black px-2.5 py-1 rounded-lg">
          Step 4: Provider Routing
        </span>
      </div>

      {/* Direct vs Open Broadcast Switch */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1.5 bg-[#f4f4f5] border-2 border-black rounded-xl">
        <button
          type="button"
          onClick={() => onRequestModeChange('direct')}
          className={`min-h-[44px] p-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 ${
            requestMode === 'direct' ? 'bg-black text-[#ffe17c]' : 'text-black'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>Direct Request to Provider</span>
        </button>
        <button
          type="button"
          onClick={() => onRequestModeChange('open')}
          className={`min-h-[44px] p-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 ${
            requestMode === 'open' ? 'bg-black text-[#ffe17c]' : 'text-black'
          }`}
        >
          <Radio className="w-4 h-4" />
          <span>Open Broadcast (Receive Offers)</span>
        </button>
      </div>

      {/* Tier Filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(['all', 'volunteer', 'independent_pro', 'repair_cafe'] as const).map((tier) => (
          <button
            key={tier}
            type="button"
            onClick={() => onTierChange(tier)}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-extrabold rounded-lg border-2 border-black whitespace-nowrap ${
              selectedTier === tier ? 'bg-[#ffe17c] text-black' : 'bg-white text-black'
            }`}
          >
            {tier === 'all'
              ? 'All Tiers'
              : tier === 'volunteer'
              ? 'Volunteers (Free)'
              : tier === 'independent_pro'
              ? 'Local Pros'
              : 'Repair Cafes'}
          </button>
        ))}
      </div>

      {/* Top 5 Ranked Matches */}
      <div className="space-y-2.5">
        {matchedTechs.map((tech) => {
          const isChosen =
            requestMode === 'direct' &&
            (selectedTech?.id === tech.id || (!selectedTech && matchedTechs[0]?.id === tech.id));

          return (
            <button
              key={tech.id}
              type="button"
              onClick={() => onSelectTech(tech)}
              className={`w-full text-left p-4 border-2 border-black rounded-xl transition-colors ${
                isChosen ? 'bg-[#ffe17c] nb-shadow-sm' : 'bg-white hover:bg-[#f4f4f5]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-display font-extrabold text-base text-black">
                      {tech.name}
                    </span>
                    <span className="px-2 py-0.5 bg-[#171e19] text-[#ffe17c] text-[10px] font-mono font-extrabold rounded">
                      {tech.matchScore || 85}% Match
                    </span>
                    {tech.verified && (
                      <span className="px-1.5 py-0.5 bg-[#b7c6c2] border border-black text-[10px] font-extrabold rounded flex items-center gap-0.5">
                        <ShieldCheck className="w-3 h-3" /> Verified
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-neutral-700 font-bold mt-1 flex items-center gap-2 flex-wrap">
                    <span className="flex items-center">
                      <Star className="w-3.5 h-3.5 fill-[#ffbc2e] text-black mr-0.5" />
                      {tech.rating} ({tech.reviewsCount})
                    </span>
                    <span>·</span>
                    <span>{tech.distanceKm} km away</span>
                    <span>·</span>
                    <span>{tech.baseFee === 0 ? 'Free / Barter' : `₹${tech.baseFee} base`}</span>
                  </div>
                  {tech.matchReasons && tech.matchReasons.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {tech.matchReasons.map((reason, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 bg-white border border-black rounded text-[10px] font-bold text-black"
                        >
                          {reason}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </button>
          );
        })}

        {matchedTechs.length === 0 && (
          <div className="p-6 text-center text-xs font-bold border-2 border-dashed border-black rounded-xl bg-[#f4f4f5]">
            No providers match all strict safety/tier filters within{' '}
            {platformConfig.defaultMaxRadiusKm} km. Try Open Broadcast!
          </div>
        )}
      </div>

      {matchedParts.length > 0 && (
        <div className="p-3.5 bg-[#b7c6c2] border-2 border-black rounded-xl flex items-center justify-between text-xs font-bold">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 shrink-0" />
            <span>
              Spare part matched: <strong>{matchedParts[0].partName}</strong> (₹
              {matchedParts[0].price})
            </span>
          </div>
          <span className="font-mono font-extrabold">{matchedParts[0].distanceKm} km</span>
        </div>
      )}

      {submitError && (
        <div className="p-3 bg-[#ffe17c] border-2 border-black rounded-xl text-xs font-extrabold text-black flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      <button
        type="button"
        onClick={onSubmit}
        disabled={submitting}
        className="nb-btn w-full h-12 bg-[#171e19] text-[#ffe17c] font-extrabold text-sm rounded-xl flex items-center justify-center gap-2 disabled:opacity-60"
      >
        <span>
          {submitting
            ? 'Publishing Request...'
            : requestMode === 'direct'
            ? 'Submit Repair Request'
            : 'Broadcast Open Request to Nearby Providers'}
        </span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </motion.div>
  );
};
