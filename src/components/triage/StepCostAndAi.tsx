import React from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  ShieldAlert,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import type {
  AdminPlatformConfig,
  ApplianceItem,
  DisposalIntent,
  StructuredAIDiagnosis,
} from '../../types';
import type { calculateCostBenefit } from '../../utils/repairLogic';

type CostBenefitResult = NonNullable<ReturnType<typeof calculateCostBenefit>>;

interface StepCostAndAiProps {
  selectedAppliance: ApplianceItem;
  costBenefit: CostBenefitResult;
  platformConfig: AdminPlatformConfig;
  disposalIntent: DisposalIntent;
  repairAnyway: boolean;
  photoUrls: string[];
  photoError: string | null;
  aiDiagnosis: (StructuredAIDiagnosis & { photosAnalyzed?: number }) | null;
  aiLoading: boolean;
  onBack: () => void;
  onDisposalIntentChange: (intent: DisposalIntent) => void;
  onRepairAnywayChange: (checked: boolean) => void;
  onPhotoUpload: (files: FileList | null) => void;
  onRemovePhoto: (index: number) => void;
  onRunAiTriage: () => void;
  onOpenDIYGuide: (guideId: string) => void;
  onNext: () => void;
}

export const StepCostAndAi: React.FC<StepCostAndAiProps> = ({
  selectedAppliance,
  costBenefit,
  platformConfig,
  disposalIntent,
  repairAnyway,
  photoUrls,
  photoError,
  aiDiagnosis,
  aiLoading,
  onBack,
  onDisposalIntentChange,
  onRepairAnywayChange,
  onPhotoUpload,
  onRemovePhoto,
  onRunAiTriage,
  onOpenDIYGuide,
  onNext,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: 'easeOut' }}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="nb-btn min-h-[44px] px-3.5 py-2 bg-white text-xs text-black flex items-center gap-1.5 font-extrabold rounded-lg"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Change symptom</span>
        </button>
        <span className="text-xs font-mono font-extrabold bg-[#f4f4f5] border-2 border-black px-2.5 py-1 rounded-lg">
          {costBenefit.symptom.name}
        </span>
      </div>

      {costBenefit.isHighHazard && (
        <div
          role="alert"
          className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex items-start gap-3 nb-shadow-sm"
        >
          <ShieldAlert className="w-6 h-6 text-black shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-extrabold text-black">
              LETHAL VOLTAGE WARNING: Certified Pro Required
            </div>
            <div className="text-xs text-black font-medium mt-1">
              {selectedAppliance.dangerWarning} DIY instructions remain permanently locked for this
              appliance.
            </div>
          </div>
        </div>
      )}

      {/* Cost Snapshot Card */}
      <div className="border-2 border-black rounded-2xl p-5 bg-white nb-shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="px-2.5 py-0.5 bg-[#b7c6c2] border-2 border-black rounded-md text-[11px] uppercase font-extrabold">
            Cost-Benefit Engine ({costBenefit.recommendation} · Ratio{' '}
            {Math.round(costBenefit.ratio * 100)}%)
          </span>
          <span className="text-[11px] font-mono font-bold text-neutral-600">
            Thresholds: &lt;{Math.round(platformConfig.costThresholds.repairMaxRatio * 100)}% Repair
            / &gt;{Math.round(platformConfig.costThresholds.considerMaxRatio * 100)}% Replace
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl">
            <div className="text-[11px] font-bold uppercase text-neutral-700">Estimated Parts</div>
            <div className="font-display text-xl font-extrabold font-mono text-black">
              ₹{costBenefit.avgPartCost}
            </div>
            <div className="text-[11px] text-neutral-700">
              Range ₹{costBenefit.symptom.partCostMin}–₹{costBenefit.symptom.partCostMax}
            </div>
          </div>
          <div className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl">
            <div className="text-[11px] font-bold uppercase text-neutral-700">Estimated Labour</div>
            <div className="font-display text-xl font-extrabold font-mono text-black">
              ₹{costBenefit.symptom.laborCost}
            </div>
            <div className="text-[11px] text-neutral-700">₹0 with free volunteer</div>
          </div>
          <div className="p-3 bg-[#f4f4f5] border-2 border-black rounded-xl">
            <div className="text-[11px] font-bold uppercase text-neutral-700">New Retail Price</div>
            <div className="font-display text-xl font-extrabold font-mono text-neutral-500 line-through">
              ₹{costBenefit.replacementCost.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-black font-bold">
              Saves ₹{costBenefit.netSavings.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        <div className="bg-[#171e19] text-white border-2 border-black p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase font-mono text-[#b7c6c2]">Recommendation</div>
            <div className="font-display font-extrabold text-base">{costBenefit.verdict}</div>
          </div>
          <div className="font-mono text-sm font-extrabold bg-[#ffe17c] text-black px-3 py-1 rounded-lg">
            ~{costBenefit.carbonKgSaved} kg CO₂e est.
          </div>
        </div>

        {costBenefit.ratio > platformConfig.costThresholds.considerMaxRatio && (
          <label className="flex items-center gap-2 p-3 bg-[#ffe17c] border-2 border-black rounded-xl text-xs font-extrabold cursor-pointer">
            <input
              type="checkbox"
              checked={repairAnyway}
              onChange={(e) => onRepairAnywayChange(e.target.checked)}
              className="w-4 h-4 accent-black"
            />
            <span>
              Repair anyway (environmental preference to keep appliance out of landfill)
            </span>
          </label>
        )}
      </div>

      {/* Required Disposal Intent Question */}
      <div className="border-2 border-black rounded-2xl p-5 bg-[#ffe17c]">
        <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-1">
          Impact Attribution Question *
        </div>
        <div className="font-display font-extrabold text-base text-black mb-3">
          What would you do if this appliance cannot be fixed cheaply?
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold">
          {(
            [
              { id: 'replace', label: 'Buy a new replacement unit' },
              { id: 'discard', label: 'Discard / hand over to scrap' },
              { id: 'keep_as_is', label: 'Keep using / store it as-is' },
              { id: 'not_sure', label: 'Not sure yet' },
            ] as const
          ).map((opt) => (
            <label
              key={opt.id}
              className={`min-h-[44px] p-2.5 border-2 border-black rounded-xl flex items-center gap-2 cursor-pointer ${
                disposalIntent === opt.id ? 'bg-black text-[#ffe17c]' : 'bg-white text-black'
              }`}
            >
              <input
                type="radio"
                name="disposalIntent"
                checked={disposalIntent === opt.id}
                onChange={() => onDisposalIntentChange(opt.id)}
                className="accent-[#ffe17c]"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Multimodal AI Photo Diagnosis */}
      <div className="border-2 border-black rounded-2xl p-5 bg-[#f4f4f5] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-black" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-black">
              Multimodal AI Photo Triage
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label className="min-h-[40px] px-3 py-1.5 bg-white border-2 border-black rounded-lg text-xs font-extrabold cursor-pointer hover:bg-[#ffe17c] flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              <span>Add Photo</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => onPhotoUpload(e.target.files)}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={onRunAiTriage}
              disabled={aiLoading}
              className="nb-btn min-h-[40px] px-3.5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-lg disabled:opacity-60"
            >
              {aiLoading
                ? 'Analyzing...'
                : aiDiagnosis
                ? 'Re-run AI Triage'
                : photoUrls.length > 0
                ? `Analyze ${photoUrls.length} Photo${photoUrls.length > 1 ? 's' : ''}`
                : 'Run AI Triage'}
            </button>
          </div>
        </div>

        <p className="text-xs text-neutral-700 font-medium flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span>
            Optional: attach up to 5 JPEG, PNG, or WEBP photos (max 2 MB each) of damage, burn
            marks, or error codes. Safety gates are enforced server-side and cannot be overridden.
          </span>
        </p>

        {photoError && (
          <div className="text-xs font-bold text-red-700 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{photoError}</span>
          </div>
        )}

        {photoUrls.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photoUrls.map((url, idx) => (
              <div
                key={idx}
                className="relative w-16 h-16 border-2 border-black rounded-lg overflow-hidden bg-white"
              >
                <img
                  src={url}
                  alt={`Appliance photo ${idx + 1}`}
                  width={64}
                  height={64}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  aria-label={`Remove photo ${idx + 1}`}
                  onClick={() => onRemovePhoto(idx)}
                  className="absolute top-0.5 right-0.5 w-5 h-5 bg-black text-white text-[11px] flex items-center justify-center rounded"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        {aiLoading && (
          <div className="h-2 w-full bg-white border border-black rounded-full overflow-hidden">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 0.9 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              style={{ originX: 0 }}
              className="h-full w-full bg-[#171e19]"
            />
          </div>
        )}

        {aiDiagnosis && (
          <div className="bg-white border-2 border-black rounded-xl p-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-black/15">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 bg-[#ffe17c] border border-black rounded font-extrabold">
                  Preliminary suggestion
                </span>
                {typeof aiDiagnosis.photosAnalyzed === 'number' && aiDiagnosis.photosAnalyzed > 0 && (
                  <span className="px-2 py-0.5 bg-[#b7c6c2] border border-black rounded font-extrabold">
                    {aiDiagnosis.photosAnalyzed} photo{aiDiagnosis.photosAnalyzed > 1 ? 's' : ''}{' '}
                    analyzed
                  </span>
                )}
              </div>
              <span className="font-mono text-[11px] text-neutral-600">
                {aiDiagnosis.aiUnavailable ? 'AI unavailable · Fallback' : aiDiagnosis.modelName} ·{' '}
                {new Date(aiDiagnosis.timestamp).toLocaleTimeString()}
              </span>
            </div>
            <div className="space-y-1.5">
              {aiDiagnosis.likelyFaults.map((f, i) => (
                <div key={i} className="p-2 bg-[#f4f4f5] border border-black rounded-lg">
                  <div className="font-extrabold text-black flex justify-between gap-2">
                    <span>{f.name}</span>
                    <span className="font-mono shrink-0">{Math.round(f.confidence * 100)}% conf.</span>
                  </div>
                  <div className="text-neutral-700 mt-0.5">{f.reasoning}</div>
                </div>
              ))}
            </div>
            {aiDiagnosis.safetyWarnings && aiDiagnosis.safetyWarnings.length > 0 && (
              <div className="p-2.5 bg-[#ffe17c] border border-black rounded-lg font-bold text-black">
                Warning: {aiDiagnosis.safetyWarnings.join(' · ')}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        {costBenefit.diyAllowed && costBenefit.symptom.diyGuideId ? (
          <button
            type="button"
            onClick={() => onOpenDIYGuide(costBenefit.symptom.diyGuideId!)}
            className="nb-btn flex-1 min-h-[48px] bg-white text-black font-extrabold text-sm rounded-xl flex items-center justify-center gap-2"
          >
            <Wrench className="w-4 h-4" />
            <span>Try DIY Fix (Unplug-First Guide)</span>
          </button>
        ) : (
          <div className="flex-1 p-3 text-xs font-bold text-black flex items-center gap-1.5 border-2 border-dashed border-black rounded-xl bg-[#f4f4f5]">
            <ShieldAlert className="w-4 h-4 text-black shrink-0" />
            <span>Use a professional — DIY disabled for electrical safety.</span>
          </div>
        )}
        <button
          type="button"
          onClick={onNext}
          className="nb-btn flex-1 min-h-[48px] bg-[#171e19] text-[#ffe17c] font-extrabold text-sm rounded-xl flex items-center justify-center gap-2"
        >
          <span>Continue to Details &amp; Location</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
};
