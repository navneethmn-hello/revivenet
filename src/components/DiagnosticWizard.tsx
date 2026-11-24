import React, { useState, useEffect, useMemo } from 'react';
import { APIProvider, Map as GoogleMapComponent, AdvancedMarker, useMapsLibrary } from '@vis.gl/react-google-maps';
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
  roundCoordinates500m,
} from '../utils/repairLogic';
import { ApplianceIcon } from './ApplianceIcon';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  MapPin,
  Package,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Wrench,
  X,
  Upload,
  AlertTriangle,
  LocateFixed,
  Radio,
  UserCheck,
} from 'lucide-react';
import { APPLIANCES_DATABASE, MOCK_PARTS_INVENTORY, MOCK_TECHNICIANS } from '../utils/repairDatabase';
import { useAuth } from '../firebase/authContext';
import { apiFetch } from '../firebase/firestoreService';
import { navigateTo } from '../utils/router';

const DRAFT_STORAGE_KEY = 'revive_triage_draft_v1';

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

const PlacesAutocompleteInput: React.FC<{
  value: string;
  onChange: (val: string) => void;
  onPlaceSelected: (place: { address: string; lat: number; lng: number }) => void;
}> = ({ value, onChange, onPlaceSelected }) => {
  const placesLib = useMapsLibrary('places');
  const [suggestions, setSuggestions] = useState<Array<{ description: string; placeId: string }>>([]);
  const [token, setToken] = useState<any>(null);

  useEffect(() => {
    if (!placesLib || value.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        const sessionToken = token || new placesLib.AutocompleteSessionToken();
        if (!token) setToken(sessionToken);
        const service = new placesLib.AutocompleteService();
        service.getPlacePredictions(
          { input: value.trim(), sessionToken },
          (predictions: any[] | null) => {
            if (predictions) {
              setSuggestions(
                predictions.slice(0, 5).map((p) => ({
                  description: p.description,
                  placeId: p.place_id,
                }))
              );
            } else {
              setSuggestions([]);
            }
          }
        );
      } catch {
        setSuggestions([]);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [placesLib, value, token]);

  const handleSelectPrediction = (item: { description: string; placeId: string }) => {
    onChange(item.description);
    setSuggestions([]);
    if (!placesLib) return;
    try {
      const dummyDiv = document.createElement('div');
      const placesService = new placesLib.PlacesService(dummyDiv);
      placesService.getDetails(
        { placeId: item.placeId, fields: ['geometry', 'formatted_address'], sessionToken: token },
        (detail: any) => {
          setToken(new placesLib.AutocompleteSessionToken());
          if (detail?.geometry?.location) {
            onPlaceSelected({
              address: detail.formatted_address || item.description,
              lat: detail.geometry.location.lat(),
              lng: detail.geometry.location.lng(),
            });
          }
        }
      );
    } catch {
      // Fallback handled by geocode endpoint
    }
  };

  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Type street or neighborhood (min 3 chars for suggestions)..."
        className="w-full h-11 px-3.5 bg-[#f4f4f5] border-2 border-black rounded-xl text-sm font-medium focus:outline-none focus:bg-[#ffe17c]/30"
      />
      {suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-white border-2 border-black rounded-xl nb-shadow-lg z-40 divide-y divide-black/15 overflow-hidden">
          {suggestions.map((s) => (
            <button
              key={s.placeId}
              type="button"
              onClick={() => handleSelectPrediction(s)}
              className="w-full px-3.5 py-2.5 text-left text-xs font-bold text-black hover:bg-[#ffe17c] flex items-center gap-2"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{s.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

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
  const [mapsKey, setMapsKey] = useState<string>(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '');
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';

  // Restore saved draft prompt
  const [savedDraftPrompt, setSavedDraftPrompt] = useState<any | null>(null);

  const [selectedAppliance, setSelectedAppliance] = useState<ApplianceItem>(initialAppliance);
  const [currentStep, setCurrentStep] = useState<
    'symptom' | 'cost_benefit' | 'intake_details' | 'matchmaking'
  >(initialSymptomId ? 'cost_benefit' : 'symptom');

  const [selectedSymptomId, setSelectedSymptomId] = useState<string>(
    initialSymptomId || initialAppliance.symptoms[0]?.id || ''
  );
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [deviceAgeYears, setDeviceAgeYears] = useState<number>(3);
  const [faultDescription, setFaultDescription] = useState('');
  const [disposalIntent, setDisposalIntent] = useState<DisposalIntent>('replace');
  const [repairAnyway, setRepairAnyway] = useState(false);

  // Location & Contact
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
  const [repairMode, setRepairMode] = useState<'drop_off' | 'home_visit' | 'remote_guidance'>('drop_off');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // AI Diagnosis
  const [aiDiagnosis, setAiDiagnosis] = useState<StructuredAIDiagnosis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Provider matching
  const [selectedTier, setSelectedTier] = useState<ProviderTier | 'all'>('all');
  const [selectedTech, setSelectedTech] = useState<Technician | null>(null);
  const [requestMode, setRequestMode] = useState<'direct' | 'open'>('direct');

  useEffect(() => {
    if (!mapsKey) {
      fetch('/api/config/maps')
        .then((r) => r.json())
        .then((d) => {
          if (d?.apiKey) setMapsKey(d.apiKey);
        })
        .catch(() => {});
    }
  }, [mapsKey]);

  // Check for saved draft on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.applianceId) {
          setSavedDraftPrompt(parsed);
        }
      }
    } catch {
      // Ignore invalid draft
    }
  }, []);

  // Auto-persist triage draft across page refreshes (Sec 17)
  useEffect(() => {
    try {
      const payload = {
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
      };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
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
    const scored = matchProvidersWeighted(
      technicians,
      selectedAppliance.category,
      selectedTier,
      platformConfig.defaultMaxRadiusKm || 15,
      selectedAppliance.id,
      platformConfig.hardGatedAppliances,
      platformConfig.matchWeights
    );
    return scored.slice(0, 5);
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
      const res = await apiFetch<{ diagnosis: StructuredAIDiagnosis }>(
        '/api/gemini/diagnose',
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
          }),
        },
        userProfile ? { uid: userProfile.uid, role: userProfile.activeRole } : undefined
      );

      if (res.data?.diagnosis) {
        setAiDiagnosis(res.data.diagnosis);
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
    if (!consumerAddress.trim()) return;
    const res = await apiFetch<{ lat: number; lng: number; formattedAddress?: string }>(
      '/api/geocode',
      { method: 'POST', body: JSON.stringify({ address: consumerAddress }) }
    );
    if (res.ok && res.data) {
      setCoords({ lat: res.data.lat, lng: res.data.lng });
      if (res.data.formattedAddress) setConsumerAddress(res.data.formattedAddress);
    }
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
    const rounded = roundCoordinates500m(coords.lat, coords.lng);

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
        status: requestMode === 'direct' && chosenTech ? 'submitted' : 'submitted',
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

  const containerClasses = isFullPage
    ? 'bg-white border-2 border-black rounded-2xl w-full max-w-4xl mx-auto overflow-hidden nb-shadow-xl my-8'
    : 'bg-white border-2 border-black rounded-2xl w-full max-w-3xl overflow-hidden nb-shadow-xl flex flex-col max-h-[92vh]';

  const content = (
    <div className={containerClasses}>
      {/* Wizard Header */}
      <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#171e19] text-[#ffe17c] border-2 border-black flex items-center justify-center">
            <ApplianceIcon name={selectedAppliance.icon} className="w-5 h-5" />
          </div>
          <div>
            <h2 id="wizard-title" className="font-display font-extrabold text-base sm:text-xl text-black leading-tight">
              {selectedAppliance.name} Diagnostic &amp; Triage
            </h2>
            <div className="text-xs font-bold text-black flex items-center gap-2">
              <span>{selectedAppliance.categoryLabel}</span>
              <span>·</span>
              <span>
                Step{' '}
                {currentStep === 'symptom'
                  ? '1 of 4'
                  : currentStep === 'cost_benefit'
                  ? '2 of 4'
                  : currentStep === 'intake_details'
                  ? '3 of 4'
                  : '4 of 4'}
              </span>
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="nb-btn w-9 h-9 rounded-lg bg-white text-black flex items-center justify-center"
          aria-label="Close diagnostic wizard"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Saved Draft Banner */}
      {savedDraftPrompt && (
        <div className="px-6 py-3 bg-[#b7c6c2] border-b-2 border-black flex items-center justify-between gap-3 text-xs">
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
      <div className="p-6 overflow-y-auto flex-1 space-y-6">
        {/* STEP 1: SYMPTOM + APPLIANCE SWITCHER */}
        {currentStep === 'symptom' && (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <div className="inline-block px-2.5 py-0.5 bg-[#b7c6c2] border-2 border-black rounded-md text-[11px] font-extrabold uppercase tracking-wider text-black">
                  Step 1 · Symptom Selection
                </div>
                <h3 className="font-display text-2xl font-extrabold text-black mt-2">
                  What is wrong with your {selectedAppliance.name.toLowerCase()}?
                </h3>
              </div>
              <select
                value={selectedAppliance.id}
                onChange={(e) => {
                  const next = APPLIANCES_DATABASE.find((a) => a.id === e.target.value);
                  if (next) {
                    setSelectedAppliance(next);
                    setSelectedSymptomId(next.symptoms[0]?.id || '');
                  }
                }}
                aria-label="Switch appliance type"
                className="h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-extrabold text-black"
              >
                {APPLIANCES_DATABASE.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.categoryLabel})
                  </option>
                ))}
              </select>
            </div>

            {safetyCheck.isLocked && (
              <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl mb-5 flex items-start gap-3 nb-shadow-sm">
                <ShieldAlert className="w-5 h-5 text-black shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-extrabold text-black">
                    High-Voltage Safety Gate Active
                  </div>
                  <div className="text-xs text-black font-medium mt-1">{safetyCheck.reason}</div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {selectedAppliance.symptoms.map((symptom) => (
                <button
                  key={symptom.id}
                  onClick={() => {
                    setSelectedSymptomId(symptom.id);
                    setCurrentStep('cost_benefit');
                  }}
                  className={`p-4 text-left border-2 border-black rounded-xl transition-all flex flex-col justify-between group ${
                    selectedSymptomId === symptom.id ? 'bg-[#ffe17c] nb-shadow-sm' : 'bg-white hover:bg-[#f4f4f5] nb-shadow-sm'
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
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: COST-BENEFIT ENGINE + DISPOSAL INTENT + AI DIAGNOSIS */}
        {currentStep === 'cost_benefit' && costBenefit && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setCurrentStep('symptom')}
                className="nb-btn px-3 py-1.5 bg-white text-xs text-black flex items-center gap-1.5 font-extrabold rounded-lg"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Change symptom</span>
              </button>
              <span className="text-xs font-mono font-extrabold bg-[#f4f4f5] border-2 border-black px-2.5 py-1 rounded-lg">
                {costBenefit.symptom.name}
              </span>
            </div>

            {costBenefit.isHighHazard && (
              <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex items-start gap-3 nb-shadow-sm">
                <ShieldAlert className="w-6 h-6 text-black shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-extrabold text-black">
                    LETHAL VOLTAGE WARNING: Certified Pro Required
                  </div>
                  <div className="text-xs text-black font-medium mt-1">
                    {selectedAppliance.dangerWarning} DIY instructions remain permanently locked for this appliance.
                  </div>
                </div>
              </div>
            )}

            {/* Cost Snapshot Card */}
            <div className="border-2 border-black rounded-2xl p-5 bg-white nb-shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 bg-[#b7c6c2] border-2 border-black rounded-md text-[11px] uppercase font-extrabold">
                  Cost-Benefit Engine ({costBenefit.recommendation} · Ratio {Math.round(costBenefit.ratio * 100)}%)
                </span>
                <span className="text-[11px] font-mono font-bold text-neutral-600">
                  Thresholds: &lt;{Math.round(platformConfig.costThresholds.repairMaxRatio * 100)}% Repair / &gt;{Math.round(platformConfig.costThresholds.considerMaxRatio * 100)}% Replace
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
                    onChange={(e) => setRepairAnyway(e.target.checked)}
                    className="w-4 h-4 accent-black"
                  />
                  <span>Repair anyway (environmental preference to keep appliance out of landfill)</span>
                </label>
              )}
            </div>

            {/* Required Disposal Intent Question (Sec 15) */}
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
                    className={`p-2.5 border-2 border-black rounded-xl flex items-center gap-2 cursor-pointer ${
                      disposalIntent === opt.id ? 'bg-black text-[#ffe17c]' : 'bg-white text-black'
                    }`}
                  >
                    <input
                      type="radio"
                      name="disposalIntent"
                      checked={disposalIntent === opt.id}
                      onChange={() => setDisposalIntent(opt.id)}
                      className="accent-[#ffe17c]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Preliminary AI Diagnosis */}
            <div className="border-2 border-black rounded-2xl p-5 bg-[#f4f4f5]">
              <div className="flex items-center justify-between mb-3 gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-black" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-black">
                    Preliminary AI Diagnosis
                  </span>
                </div>
                {!aiDiagnosis && (
                  <button
                    type="button"
                    onClick={fetchAiDiagnosis}
                    disabled={aiLoading}
                    className="nb-btn h-8 px-3 bg-[#ffe17c] text-black text-xs font-extrabold rounded-lg"
                  >
                    {aiLoading ? 'Analyzing...' : 'Run AI Triage'}
                  </button>
                )}
              </div>

              {aiDiagnosis ? (
                <div className="bg-white border-2 border-black rounded-xl p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-black/15">
                    <span className="px-2 py-0.5 bg-[#ffe17c] border border-black rounded font-extrabold">
                      Preliminary suggestion
                    </span>
                    <span className="font-mono text-[11px] text-neutral-600">
                      {aiDiagnosis.aiUnavailable ? 'AI unavailable · Fallback' : aiDiagnosis.modelName} ·{' '}
                      {new Date(aiDiagnosis.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {aiDiagnosis.likelyFaults.map((f, i) => (
                      <div key={i} className="p-2 bg-[#f4f4f5] border border-black rounded-lg">
                        <div className="font-extrabold text-black flex justify-between">
                          <span>{f.name}</span>
                          <span className="font-mono">{Math.round(f.confidence * 100)}% conf.</span>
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
              ) : (
                <div className="text-xs text-neutral-700 font-medium">
                  Generates a structured preliminary fault list, safety gate evaluation, and part suggestions.
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              {costBenefit.diyAllowed && costBenefit.symptom.diyGuideId ? (
                <button
                  onClick={() => onOpenDIYGuide(costBenefit.symptom.diyGuideId!)}
                  className="nb-btn flex-1 h-11 bg-white text-black font-extrabold text-sm rounded-xl flex items-center justify-center gap-2"
                >
                  <Wrench className="w-4 h-4" />
                  <span>Try DIY Fix (Unplug-First Guide)</span>
                </button>
              ) : (
                <div className="flex-1 p-2.5 text-xs font-bold text-black flex items-center gap-1.5 border-2 border-dashed border-black rounded-xl bg-[#f4f4f5]">
                  <ShieldAlert className="w-4 h-4 text-black shrink-0" />
                  <span>Use a professional — DIY disabled for electrical safety.</span>
                </div>
              )}
              <button
                onClick={() => setCurrentStep('intake_details')}
                className="nb-btn flex-1 h-11 bg-[#171e19] text-[#ffe17c] font-extrabold text-sm rounded-xl flex items-center justify-center gap-2"
              >
                <span>Continue to Item Details &amp; Location</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: BRAND / MODEL / AGE / PHOTOS (MAX 5) / GOOGLE PLACES LOCATION */}
        {currentStep === 'intake_details' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setCurrentStep('cost_benefit')}
                className="nb-btn px-3 py-1.5 bg-white text-xs text-black flex items-center gap-1.5 font-extrabold rounded-lg"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <span className="text-xs font-mono font-extrabold bg-[#f4f4f5] border-2 border-black px-2.5 py-1 rounded-lg">
                Step 3: Details, Photos &amp; Pin
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-extrabold uppercase text-black mb-1">Brand</label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="e.g. Preethi, Bosch, LG"
                  className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-black mb-1">Model</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. Zodiac MG-218"
                  className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-black mb-1">Device Age (Yrs)</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={deviceAgeYears}
                  onChange={(e) => setDeviceAgeYears(Number(e.target.value))}
                  className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase text-black mb-1">
                Additional Fault Notes
              </label>
              <textarea
                rows={2}
                value={faultDescription}
                onChange={(e) => setFaultDescription(e.target.value)}
                placeholder="Describe noises, error codes, or when the issue started..."
                className="w-full p-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-medium"
              />
            </div>

            {/* Photo Upload (Max 5) */}
            <div className="border-2 border-black rounded-xl p-4 bg-[#f4f4f5] space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="text-xs font-extrabold uppercase text-black flex items-center gap-1.5">
                  <Camera className="w-4 h-4" />
                  <span>Photos (Optional · Max 5, 2 MB each)</span>
                </div>
                <label className="px-3 py-1.5 bg-white border-2 border-black rounded-lg text-xs font-extrabold cursor-pointer hover:bg-[#ffe17c] flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Photos</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => handlePhotoUpload(e.target.files)}
                    className="hidden"
                  />
                </label>
              </div>
              {photoError && (
                <div className="text-xs font-bold text-red-700 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{photoError}</span>
                </div>
              )}
              {photoUrls.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {photoUrls.map((url, idx) => (
                    <div key={idx} className="relative w-16 h-16 border-2 border-black rounded-lg overflow-hidden bg-white">
                      <img src={url} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-0.5 right-0.5 w-4 h-4 bg-black text-white text-[10px] flex items-center justify-center rounded"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Contact & Location with Places Autocomplete + Draggable Pin */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">Your Name</label>
                  <input
                    type="text"
                    value={consumerName}
                    onChange={(e) => setConsumerName(e.target.value)}
                    placeholder="Full name"
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">
                    Phone (Hidden until offer accepted)
                  </label>
                  <input
                    type="text"
                    value={consumerPhone}
                    onChange={(e) => setConsumerPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-sm font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">
                    Preferred Repair Mode
                  </label>
                  <select
                    value={repairMode}
                    onChange={(e) => setRepairMode(e.target.value as any)}
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-bold"
                  >
                    <option value="drop_off">Drop-off at Provider / Cafe</option>
                    <option value="home_visit">Home Visit</option>
                    <option value="remote_guidance">Remote Guidance</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase text-black mb-1">Urgency</label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as any)}
                    className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-lg text-xs font-bold"
                  >
                    <option value="Standard">Standard (24–48h)</option>
                    <option value="Urgent (Within 4h)">Urgent (Within 4h)</option>
                    <option value="Weekend Drop-off">Weekend Repair Cafe</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-extrabold uppercase text-black">
                    Pickup / Area Address (Rounded to ~500m until acceptance)
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleUseCurrentLocation}
                      className="text-[11px] font-extrabold underline flex items-center gap-1"
                    >
                      <LocateFixed className="w-3 h-3" /> Use my location
                    </button>
                    <button
                      type="button"
                      onClick={handleGeocodeAddress}
                      className="text-[11px] font-extrabold underline"
                    >
                      Pin address
                    </button>
                  </div>
                </div>
                {mapsKey ? (
                  <APIProvider apiKey={mapsKey}>
                    <PlacesAutocompleteInput
                      value={consumerAddress}
                      onChange={setConsumerAddress}
                      onPlaceSelected={(place) => {
                        setConsumerAddress(place.address);
                        setCoords({ lat: place.lat, lng: place.lng });
                      }}
                    />
                    <div className="mt-2 h-40 border-2 border-black rounded-xl overflow-hidden">
                      <GoogleMapComponent
                        mapId={mapId}
                        defaultCenter={coords}
                        center={coords}
                        defaultZoom={14}
                        gestureHandling="greedy"
                        style={{ width: '100%', height: '100%' }}
                      >
                        <AdvancedMarker
                          position={coords}
                          draggable
                          onDragEnd={(e: any) => {
                            if (e.latLng) {
                              setCoords({ lat: e.latLng.lat(), lng: e.latLng.lng() });
                            }
                          }}
                        />
                      </GoogleMapComponent>
                    </div>
                  </APIProvider>
                ) : (
                  <input
                    type="text"
                    value={consumerAddress}
                    onChange={(e) => setConsumerAddress(e.target.value)}
                    onBlur={handleGeocodeAddress}
                    placeholder="Neighborhood, street, city"
                    className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-sm font-medium"
                  />
                )}
              </div>
            </div>

            <button
              onClick={() => setCurrentStep('matchmaking')}
              className="nb-btn w-full h-12 bg-[#171e19] text-[#ffe17c] font-extrabold text-sm rounded-xl flex items-center justify-center gap-2"
            >
              <span>Rank Top 5 Local Verified Providers</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STEP 4: WEIGHTED PROVIDER MATCHING + DIRECT / OPEN BROADCAST */}
        {currentStep === 'matchmaking' && costBenefit && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setCurrentStep('intake_details')}
                className="nb-btn px-3 py-1.5 bg-white text-xs text-black flex items-center gap-1.5 font-extrabold rounded-lg"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <span className="text-xs font-mono font-extrabold bg-[#f4f4f5] border-2 border-black px-2.5 py-1 rounded-lg">
                Step 4: Provider Routing
              </span>
            </div>

            {/* Direct vs Open Broadcast Switch */}
            <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#f4f4f5] border-2 border-black rounded-xl">
              <button
                type="button"
                onClick={() => setRequestMode('direct')}
                className={`p-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 ${
                  requestMode === 'direct' ? 'bg-black text-[#ffe17c]' : 'text-black'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>Direct Request to Provider</span>
              </button>
              <button
                type="button"
                onClick={() => setRequestMode('open')}
                className={`p-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 ${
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
                  onClick={() => setSelectedTier(tier)}
                  className={`px-3 py-1.5 text-xs font-extrabold rounded-lg border-2 border-black whitespace-nowrap ${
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
                  <div
                    key={tech.id}
                    onClick={() => {
                      setRequestMode('direct');
                      setSelectedTech(tech);
                    }}
                    className={`p-4 border-2 border-black rounded-xl cursor-pointer transition-all ${
                      isChosen ? 'bg-[#ffe17c] nb-shadow-sm' : 'bg-white hover:bg-[#f4f4f5]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-extrabold text-base text-black">{tech.name}</span>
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
                  </div>
                );
              })}

              {matchedTechs.length === 0 && (
                <div className="p-6 text-center text-xs font-bold border-2 border-dashed border-black rounded-xl bg-[#f4f4f5]">
                  No providers match all strict safety/tier filters within {platformConfig.defaultMaxRadiusKm} km. Try Open Broadcast!
                </div>
              )}
            </div>

            {matchedParts.length > 0 && (
              <div className="p-3.5 bg-[#b7c6c2] border-2 border-black rounded-xl flex items-center justify-between text-xs font-bold">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 shrink-0" />
                  <span>
                    Spare part matched: <strong>{matchedParts[0].partName}</strong> (₹{matchedParts[0].price})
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
              onClick={handleConfirmBooking}
              disabled={submitting}
              className="nb-btn w-full h-12 bg-[#171e19] text-[#ffe17c] font-extrabold text-sm rounded-xl flex items-center justify-center gap-2"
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
          </div>
        )}
      </div>
    </div>
  );

  if (isFullPage) {
    return (
      <div className="py-6 px-4 bg-[#f4f4f5] min-h-[85vh]">
        {content}
      </div>
    );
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
