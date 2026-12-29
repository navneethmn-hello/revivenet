import React from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import type { ApplianceItem } from '../../types';
import { APPLIANCES_DATABASE } from '../../utils/repairDatabase';

interface StepSymptomSelectProps {
  selectedAppliance: ApplianceItem;
  selectedSymptomId: string;
  safetyLocked: boolean;
  safetyReason?: string;
  onApplianceChange: (appliance: ApplianceItem) => void;
  onSymptomSelect: (symptomId: string) => void;
}

export const StepSymptomSelect: React.FC<StepSymptomSelectProps> = ({
  selectedAppliance,
  selectedSymptomId,
  safetyLocked,
  safetyReason,
  onApplianceChange,
  onSymptomSelect,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <span className="inline-block px-2.5 py-0.5 bg-[#b7c6c2] border-2 border-black rounded-md text-[11px] font-extrabold uppercase tracking-wider text-black">
            Step 1 · Symptom Selection
          </span>
          <h3 className="font-display text-2xl font-extrabold text-black mt-2">
            What is wrong with your {selectedAppliance.name.toLowerCase()}?
          </h3>
        </div>
        <select
          value={selectedAppliance.id}
          onChange={(e) => {
            const next = APPLIANCES_DATABASE.find((a) => a.id === e.target.value);
            if (next) onApplianceChange(next);
          }}
          aria-label="Switch appliance type"
          className="h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-extrabold text-black"
        >
          {APPLIANCES_DATABASE.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.categoryLabel})
            </option>
          ))}
        </select>
      </div>

      {safetyLocked && (
        <div
          role="alert"
          className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl mb-5 flex items-start gap-3 nb-shadow-sm"
        >
          <ShieldAlert className="w-5 h-5 text-black shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-extrabold text-black">High-Voltage Safety Gate Active</div>
            <div className="text-xs text-black font-medium mt-1">{safetyReason}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {selectedAppliance.symptoms.map((symptom, idx) => (
          <motion.button
            key={symptom.id}
            type="button"
            initial={idx < 8 ? { opacity: 0, y: 8 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: idx < 8 ? idx * 0.04 : 0 }}
            onClick={() => onSymptomSelect(symptom.id)}
            className={`min-h-[88px] p-4 text-left border-2 border-black rounded-xl transition-colors flex flex-col justify-between group ${
              selectedSymptomId === symptom.id
                ? 'bg-[#ffe17c] nb-shadow-sm'
                : 'bg-white hover:bg-[#f4f4f5] nb-shadow-sm'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2 gap-2">
                <span className="font-display font-extrabold text-sm text-black">{symptom.name}</span>
                <span className="text-xs font-mono font-extrabold bg-[#b7c6c2] border border-black px-2 py-0.5 rounded-md text-black shrink-0">
                  ~₹{symptom.laborCost + Math.round((symptom.partCostMin + symptom.partCostMax) / 2)}
                </span>
              </div>
              <p className="text-xs text-neutral-800 font-medium line-clamp-2 mb-3">
                {symptom.description}
              </p>
            </div>
            <div className="flex items-center justify-between pt-2.5 border-t-2 border-black text-xs font-bold text-black">
              <span>Likely: {symptom.likelyFault.split('(')[0]}</span>
              <ArrowRight className="w-4 h-4 text-black group-hover:translate-x-1 transition-transform" />
            </div>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
};
