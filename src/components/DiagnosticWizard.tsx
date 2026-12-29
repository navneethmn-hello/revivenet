import React, { useState, useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import {
  AdminPlatformConfig,
  ApplianceItem,
  DisposalIntent,
  ProviderTier,
  RepairTicket,
  SparePart,
  StructuredAIDiagnosis,
  Technician,
} from '../types';
import {
  calculateCostBenefit,
  checkSafetyGating,
  DEFAULT_ADMIN_CONFIG,
  encodeGeohash,
  findCompatibleSpareParts,
  matchProvidersWeighted,
  roundCoordinates2Decimals,
} from '../utils/repairLogic';
import { ApplianceIcon } from './ApplianceIcon';
import { APPLIANCES_DATABASE, MOCK_PARTS_INVENTORY, MOCK_TECHNICIANS } from '../utils/repairDatabase';
import { useAuth } from '../firebase/authContext';
import { apiFetch } from '../firebase/firestoreService';
import { navigateTo } from '../utils/router';
import { StepSymptomSelect } from './triage/StepSymptomSelect';
import { StepCostAndAi } from './triage/StepCostAndAi';
import { StepDetailsAndLocation } from './triage/StepDetailsAndLocation';
import { StepProviderMatch } from './triage/StepProviderMatch';

const DRAFT_STORAGE_KEY = 'revive_triage_draft_v1';

type WizardStep = 'symptom' | 'cost_benefit' | 'intake_details' | 'matchmaking';

const WIZARD_STEPS: Array<{ id: WizardStep; label: string; shortLabel: string }> = [
  { id: 'symptom', label: '1. Symptom', shortLabel: '1. Issue' },
  { id: 'cost_benefit', label: '2. Value & AI', shortLabel: '2. AI' },
  { id: 'intake_details', label: '3. Details', shortLabel: '3. Info' },
  { id: 'matchmaking', label: '4. Match', shortLabel: '4. Match' },
];

interface DiagnosticWizardProps {
  appliance: ApplianceItem;
  initialSymptomId?: string;
  technicians?: Technician[];
  parts?: SparePart[];
  platformConfig?: AdminPlatformConfig;
  isFullPage?: boolean;
  onClose: () => void;
  onBookSuccess: (ticket: RepairTicket) => void;
  onOpenDIYGuide: (guideId: string) => void;
  createTicket: (ticket: Omit<RepairTicket, 'id' | 'ticketNumber' | 'createdAt'>) => Promise<RepairTicket>;
}

export const DiagnosticWizard: React.FC<DiagnosticWizardProps> = ({
  appliance: initialAppliance,
  initialSymptomId,
  technicians = MOCK_TECHNICIANS,
  parts = MOCK_PARTS_INVENTORY,
  platformConfig = DEFAULT_ADMIN_CONFIG,
  isFullPage = false,
  onClose,
  onBookSuccess,
  onOpenDIYGuide,
  createTicket,
}) => {
  const { userProfile } = useAuth();
  const [savedDraftPrompt, setSavedDraftPrompt] = useState<any | null>(null);

  const [selectedAppliance, setSelectedAppliance] = useState<ApplianceItem>(initialAppliance);
  const [currentStep, setCurrentStep] = useState<WizardStep>(
    initialSymptomId ? 'cost_benefit' : 'symptom'
  );
  const [selectedSymptomId, setSelectedSymptomId] = useState<string>(
    initialSymptomId || initialAppliance.symptoms[0]?.id || ''
  );

  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [deviceAgeYears, setDeviceAgeYears] = useState<number>(3);
  const [faultDescription, setFaultDescription] = useState('');
  const [disposalIntent, setDisposalIntent] = useState<DisposalIntent>('replace');
  const [repairAnyway, setRepairAnyway] = useState(false);

  const [consumerName, setConsumerName] = useState(userProfile?.displayName || '');
  const [consumerPhone, setConsumerPhone] = useState(userProfile?.phone || '');
  const [consumerAddress, setConsumerAddress] = useState(
    userProfile?.location || 'Indiranagar, Bengaluru'
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: userProfile?.homeLat || 12.9716,
    lng: userProfile?.homeLng || 77.6412,
  });
  const [urgency, setUrgency] = useState<'Standard' | 'Urgent (Within 4h)' | 'Weekend Drop-off'>(
    'Standard'
  );
  const [repairMode, setRepairMode] = useState<'drop_off' | 'home_visit' | 'remote_guidance'>(
    'drop_off'
  );
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [aiDiagnosis, setAiDiagnosis] = useState<
    (StructuredAIDiagnosis & { photosAnalyzed?: number }) | null
  >(null);
  const [aiLoading, setAiLoading] = useState(false);

  const [selectedTier, setSelectedTier] = useState<ProviderTier | 'all'>('all');
  const [selectedTech, setSelectedTech] = useState<Technician | null>(null);
  const [requestMode, setRequestMode] = useState<'direct' | 'open'>('direct');

  // Check for saved draft on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.applianceId) setSavedDraftPrompt(parsed);
      }
    } catch {
      // Ignore corrupt draft
    }
  }, []);

  // Auto-persist draft across refreshes
  useEffect(() => {
    try {
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          applianceId: selectedAppliance.id,
          selectedSymptomId,
          currentStep,
          brand,
          model,
          deviceAgeYears,
          faultDescription,
          disposalIntent,
          repairAnyway,
          consumerName,
          consumerPhone,
          consumerAddress,
          coords,
          urgency,
          repairMode,
          photoUrls: photoUrls.slice(0, 5),
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage quota error
    }
  }, [
    selectedAppliance.id,
    selectedSymptomId,
    currentStep,
    brand,
    model,
    deviceAgeYears,
    faultDescription,
    disposalIntent,
    repairAnyway,
    consumerName,
    consumerPhone,
    consumerAddress,
    coords,
    urgency,
    repairMode,
    photoUrls,
  ]);

  const restoreDraft = () => {
    if (!savedDraftPrompt) return;
    const foundApp = APPLIANCES_DATABASE.find((a) => a.id === savedDraftPrompt.applianceId);
    if (foundApp) setSelectedAppliance(foundApp);
    if (savedDraftPrompt.selectedSymptomId) setSelectedSymptomId(savedDraftPrompt.selectedSymptomId);
    if (savedDraftPrompt.currentStep) setCurrentStep(savedDraftPrompt.currentStep);
    if (savedDraftPrompt.brand) setBrand(savedDraftPrompt.brand);
    if (savedDraftPrompt.model) setModel(savedDraftPrompt.model);
    if (savedDraftPrompt.deviceAgeYears) setDeviceAgeYears(savedDraftPrompt.deviceAgeYears);
    if (savedDraftPrompt.faultDescription) setFaultDescription(savedDraftPrompt.faultDescription);
    if (savedDraftPrompt.disposalIntent) setDisposalIntent(savedDraftPrompt.disposalIntent);
    if (savedDraftPrompt.repairAnyway) setRepairAnyway(savedDraftPrompt.repairAnyway);
    if (savedDraftPrompt.consumerName) setConsumerName(savedDraftPrompt.consumerName);
    if (savedDraftPrompt.consumerPhone) setConsumerPhone(savedDraftPrompt.consumerPhone);
    if (savedDraftPrompt.consumerAddress) setConsumerAddress(savedDraftPrompt.consumerAddress);
    if (savedDraftPrompt.coords) setCoords(savedDraftPrompt.coords);
    if (savedDraftPrompt.urgency) setUrgency(savedDraftPrompt.urgency);
    if (savedDraftPrompt.repairMode) setRepairMode(savedDraftPrompt.repairMode);
    if (Array.isArray(savedDraftPrompt.photoUrls)) setPhotoUrls(savedDraftPrompt.photoUrls);
    setSavedDraftPrompt(null);
  };

  const discardDraft = () => {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    setSavedDraftPrompt(null);
  };

  const costBenefit = useMemo(
    () =>
      calculateCostBenefit(selectedAppliance.id, selectedSymptomId, {
        providerTier: selectedTier === 'all' ? undefined : selectedTier,
        deviceAgeYears,
        thresholds: platformConfig.costThresholds,
        hardGatedList: platformConfig.hardGatedAppliances,
      }),
    [selectedAppliance.id, selectedSymptomId, selectedTier, platformConfig, deviceAgeYears]
  );

  const safetyCheck = checkSafetyGating(selectedAppliance, platformConfig.hardGatedAppliances);

  const matchedTechs = useMemo(() => {
    return matchProvidersWeighted(
      technicians,
      selectedAppliance.category,
      selectedTier,
      platformConfig.defaultMaxRadiusKm || 15,
      selectedAppliance.id,
      platformConfig.hardGatedAppliances,
      platformConfig.matchWeights
    ).slice(0, 5);
  }, [technicians, selectedAppliance.category, selectedAppliance.id, selectedTier, platformConfig]);

  const matchedParts = useMemo(
    () =>
      costBenefit
        ? findCompatibleSpareParts(costBenefit.symptom.compatiblePartNames, selectedAppliance.id, parts)
        : [],
    [costBenefit, selectedAppliance.id, parts]
  );

  const handlePhotoUpload = (files: FileList | null) => {
    if (!files) return;
    setPhotoError(null);
    const list = Array.from(files);
    if (photoUrls.length + list.length > 5) {
      setPhotoError('Maximum 5 photos allowed per repair request.');
      return;
    }

    list.forEach((file) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setPhotoError('Only JPEG, PNG, or WEBP images are supported.');
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        setPhotoError(`"${file.name}" exceeds 2 MB limit.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotoUrls((prev) => [...prev.slice(0, 4), reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const fetchAiDiagnosis = async () => {
    if (!costBenefit) return;
    setAiLoading(true);
    try {
      const res = await apiFetch<StructuredAIDiagnosis & { photosAnalyzed?: number; diagnosis?: StructuredAIDiagnosis & { photosAnalyzed?: number } }>(
        '/api/triage/ai',
        {
          method: 'POST',
          body: JSON.stringify({
            applianceId: selectedAppliance.id,
            category: selectedAppliance.categoryLabel,
            applianceName: selectedAppliance.name,
            brand,
            model,
            deviceAgeYears,
            symptoms: [costBenefit.symptom.name],
            faultDescription: faultDescription || costBenefit.symptom.description,
            photoDataUrls: photoUrls.slice(0, 3),
          }),
        },
        userProfile ? { uid: userProfile.uid, role: userProfile.activeRole } : undefined
      );

      const resolved = (res as any)?.diagnosis || res.data?.diagnosis || (res.data?.likelyFaults ? res.data : null);
      if (resolved) {
        setAiDiagnosis(resolved);
      } else {
        throw new Error(res.error || 'AI unavailable');
      }
    } catch {
      setAiDiagnosis({
        likelyFaults: [
          {
            name: costBenefit.symptom.likelyFault,
            confidence: 0.72,
            reasoning: 'Matched from empirical appliance failure database.',
          },
        ],
        suggestedChecks: ['Verify power outlet and cord integrity before inspection'],
        partsNeeded: costBenefit.symptom.compatiblePartNames,
        safetyLevel: selectedAppliance.dangerLevel,
        diyAllowed: !safetyCheck.isLocked && selectedAppliance.diyAllowed,
        needsProfessional: safetyCheck.isLocked,
        modelName: 'empirical-fallback',
        timestamp: new Date().toISOString(),
        isPreliminary: true,
        aiUnavailable: true,
        photosAnalyzed: 0,
        possibleCauses: [costBenefit.symptom.likelyFault],
        likelyComponents: costBenefit.symptom.compatiblePartNames,
        difficulty: safetyCheck.isLocked ? 'Pro Only' : 'Intermediate',
        safetyWarnings: safetyCheck.isLocked && safetyCheck.reason ? [safetyCheck.reason] : [],
      });
    } finally {
      setAiLoading(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setConsumerAddress(
        `GPS Pin (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
      );
    });
  };

  const handleGeocodeAddress = async () => {
    const q = consumerAddress.trim();
    if (q.length < 3) return;
    try {
      const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
      const json = await res.json();
      const first = json?.ok && Array.isArray(json.data) ? json.data[0] : null;
      if (first) {
        setCoords({ lat: first.lat, lng: first.lng });
        if (first.description) setConsumerAddress(first.description);
      }
    } catch {
      // User can still tap the Leaflet map directly
    }
  };

  const handleChangeField = (field: string, value: any) => {
    if (field === 'brand') setBrand(value);
    else if (field === 'model') setModel(value);
    else if (field === 'deviceAgeYears') setDeviceAgeYears(value);
    else if (field === 'faultDescription') setFaultDescription(value);
    else if (field === 'consumerName') setConsumerName(value);
    else if (field === 'consumerPhone') setConsumerPhone(value);
    else if (field === 'consumerAddress') setConsumerAddress(value);
    else if (field === 'coords') setCoords(value);
    else if (field === 'repairMode') setRepairMode(value);
    else if (field === 'urgency') setUrgency(value);
  };

  const handleConfirmBooking = async () => {
    if (!costBenefit) return;
    if (!userProfile) {
      setSubmitError('Please sign in to submit your repair request. Your triage draft is safely saved.');
      window.setTimeout(() => {
        onClose();
        navigateTo('/login?next=/repair/new');
      }, 900);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    const chosenTech = requestMode === 'direct' ? selectedTech || matchedTechs[0] : undefined;
    const rounded = roundCoordinates2Decimals(coords.lat, coords.lng);

    try {
      const newTicket = await createTicket({
        ownerId: userProfile.uid,
        consumerName: consumerName.trim() || userProfile.displayName,
        consumerPhone: consumerPhone.trim() || userProfile.phone || '',
        consumerAddress: consumerAddress.trim() || userProfile.location || 'Bengaluru',
        locality: consumerAddress.split(',').slice(-2).join(',').trim() || 'Bengaluru',
        lat: coords.lat,
        lng: coords.lng,
        roundedLat: rounded.lat,
        roundedLng: rounded.lng,
        geohash: encodeGeohash(rounded.lat, rounded.lng, 6),
        applianceId: selectedAppliance.id,
        applianceName: selectedAppliance.name,
        brand: brand.trim() || undefined,
        model: model.trim() || undefined,
        deviceAgeYears,
        category: selectedAppliance.category,
        symptomId: costBenefit.symptom.id,
        symptomName: costBenefit.symptom.name,
        likelyFault: costBenefit.symptom.likelyFault,
        faultDescription: faultDescription.trim() || costBenefit.symptom.description,
        disposalIntent,
        requestMode,
        repairMode,
        estimatedCost: costBenefit.totalRepairCost,
        replacementCost: costBenefit.replacementCost,
        estimatedSavings: costBenefit.netSavings,
        costSnapshot: costBenefit.costSnapshot,
        aiDiagnosis: aiDiagnosis || undefined,
        status: 'submitted',
        assignedTechId: undefined,
        assignedTechName: chosenTech ? `Requested: ${chosenTech.name}` : undefined,
        tier: chosenTech ? chosenTech.tier : costBenefit.recommendedTier,
        urgency,
        photoUrl: photoUrls[0],
        photoUrls,
        matchedSparePart: matchedParts[0] || undefined,
        serviceNotes: [
          `Intake recorded (${requestMode === 'direct' ? 'Direct Request' : 'Open Broadcast'}). Disposal intent: ${disposalIntent}.`,
          `Preliminary ratio ${(costBenefit.ratio * 100).toFixed(0)}% -> Recommendation: ${costBenefit.recommendation}.`,
        ],
      });

      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      onBookSuccess(newTicket);
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to submit repair request.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStepIdx = WIZARD_STEPS.findIndex((s) => s.id === currentStep);

  const containerClasses = isFullPage
    ? 'bg-white border-2 border-black rounded-2xl w-full max-w-4xl mx-auto overflow-hidden nb-shadow-xl my-8'
    : 'bg-white border-2 border-black rounded-2xl w-full max-w-3xl overflow-hidden nb-shadow-xl flex flex-col max-h-[92vh]';

  const content = (
    <div className={containerClasses}>
      {/* Wizard Header */}
      <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#171e19] text-[#ffe17c] border-2 border-black flex items-center justify-center shrink-0">
            <ApplianceIcon name={selectedAppliance.icon} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2
              id="wizard-title"
              className="font-display font-extrabold text-base sm:text-xl text-black leading-tight truncate"
            >
              {selectedAppliance.name} Diagnostic &amp; Triage
            </h2>
            <div className="text-xs font-bold text-black flex items-center gap-2">
              <span>{selectedAppliance.categoryLabel}</span>
              <span>·</span>
              <span>Step {activeStepIdx + 1} of 4</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="nb-btn w-10 h-10 rounded-lg bg-white text-black flex items-center justify-center shrink-0"
          aria-label="Close diagnostic wizard"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 4-Step Progress Bar */}
      <nav
        aria-label="Diagnostic wizard steps"
        className="px-6 py-2.5 bg-white border-b-2 border-black grid grid-cols-4 gap-2 shrink-0"
      >
        {WIZARD_STEPS.map((step, idx) => {
          const isCurrent = step.id === currentStep;
          const isDone = idx < activeStepIdx;
          const canJump = idx <= activeStepIdx || Boolean(costBenefit);
          return (
            <button
              key={step.id}
              type="button"
              disabled={!canJump}
              onClick={() => canJump && setCurrentStep(step.id)}
              className={`min-h-[34px] px-1.5 sm:px-2 rounded-lg border-2 border-black text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                isCurrent
                  ? 'bg-[#171e19] text-[#ffe17c]'
                  : isDone
                  ? 'bg-[#b7c6c2] text-black'
                  : 'bg-[#f4f4f5] text-neutral-600'
              }`}
            >
              <span className="sm:hidden">{step.shortLabel}</span>
              <span className="hidden sm:inline">{step.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Saved Draft Banner */}
      {savedDraftPrompt && (
        <div className="px-6 py-3 bg-[#b7c6c2] border-b-2 border-black flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-extrabold text-black">
            Saved triage draft found for {savedDraftPrompt.applianceId.replace('_', ' ')} (saved{' '}
            {new Date(savedDraftPrompt.updatedAt).toLocaleTimeString()}).
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={restoreDraft}
              className="px-3 py-1 bg-black text-[#ffe17c] font-extrabold rounded-lg border border-black"
            >
              Resume Draft
            </button>
            <button type="button" onClick={discardDraft} className="underline font-bold text-black">
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="p-6 overflow-y-auto flex-1">
        {currentStep === 'symptom' && (
          <StepSymptomSelect
            selectedAppliance={selectedAppliance}
            selectedSymptomId={selectedSymptomId}
            safetyLocked={safetyCheck.isLocked}
            safetyReason={safetyCheck.reason}
            onApplianceChange={(next) => {
              setSelectedAppliance(next);
              setSelectedSymptomId(next.symptoms[0]?.id || '');
              setAiDiagnosis(null);
            }}
            onSymptomSelect={(symptomId) => {
              setSelectedSymptomId(symptomId);
              setAiDiagnosis(null);
              setCurrentStep('cost_benefit');
            }}
          />
        )}

        {currentStep === 'cost_benefit' && costBenefit && (
          <StepCostAndAi
            selectedAppliance={selectedAppliance}
            costBenefit={costBenefit}
            platformConfig={platformConfig}
            disposalIntent={disposalIntent}
            repairAnyway={repairAnyway}
            photoUrls={photoUrls}
            photoError={photoError}
            aiDiagnosis={aiDiagnosis}
            aiLoading={aiLoading}
            onBack={() => setCurrentStep('symptom')}
            onDisposalIntentChange={setDisposalIntent}
            onRepairAnywayChange={setRepairAnyway}
            onPhotoUpload={handlePhotoUpload}
            onRemovePhoto={(idx) => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
            onRunAiTriage={fetchAiDiagnosis}
            onOpenDIYGuide={onOpenDIYGuide}
            onNext={() => setCurrentStep('intake_details')}
          />
        )}

        {currentStep === 'intake_details' && (
          <StepDetailsAndLocation
            brand={brand}
            model={model}
            deviceAgeYears={deviceAgeYears}
            faultDescription={faultDescription}
            photoUrls={photoUrls}
            photoError={photoError}
            consumerName={consumerName}
            consumerPhone={consumerPhone}
            consumerAddress={consumerAddress}
            coords={coords}
            repairMode={repairMode}
            urgency={urgency}
            onBack={() => setCurrentStep('cost_benefit')}
            onChangeField={handleChangeField}
            onPhotoUpload={handlePhotoUpload}
            onRemovePhoto={(idx) => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
            onUseCurrentLocation={handleUseCurrentLocation}
            onGeocodeAddress={handleGeocodeAddress}
            onNext={() => setCurrentStep('matchmaking')}
          />
        )}

        {currentStep === 'matchmaking' && costBenefit && (
          <StepProviderMatch
            requestMode={requestMode}
            selectedTier={selectedTier}
            selectedTech={selectedTech}
            matchedTechs={matchedTechs}
            matchedParts={matchedParts}
            platformConfig={platformConfig}
            submitError={submitError}
            submitting={submitting}
            onBack={() => setCurrentStep('intake_details')}
            onRequestModeChange={setRequestMode}
            onTierChange={setSelectedTier}
            onSelectTech={(tech) => {
              setRequestMode('direct');
              setSelectedTech(tech);
            }}
            onSubmit={handleConfirmBooking}
          />
        )}
      </div>
    </div>
  );

  if (isFullPage) {
    return <div className="py-6 px-4 bg-[#f4f4f5] min-h-[85vh]">{content}</div>;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
    >
      {content}
    </div>
  );
};
