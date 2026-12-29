import React, { useEffect, useState } from 'react';
import { AdminPlatformConfig, ApplianceItem, DIYGuide } from '../types';
import { DIY_GUIDES, APPLIANCES_DATABASE } from '../utils/repairDatabase';
import {
  DEFAULT_ADMIN_CONFIG,
  evaluateSafetyPolicy,
  GroundedWebSource,
  IfixitGuideDetail,
  IfixitGuideSummary,
  IfixitShoppingPart,
} from '../utils/repairLogic';
import {
  Clock,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  BookOpen,
  Search,
  X,
  PlugZap,
  Globe,
  ExternalLink,
  Loader2,
  Sparkles,
  Wrench,
  ShoppingBag,
  Star,
  Download,
  Check,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  getOfflineGuide,
  listOfflineGuides,
  makeCuratedGuideKey,
  makeIfixitGuideKey,
  OfflineSavedGuide,
  removeOfflineGuide,
  saveGuideOffline,
} from '../utils/offlineGuidesDb';

interface DIYLibraryProps {
  onSelectAppliance: (appliance: ApplianceItem) => void;
  openGuideId?: string;
  onCloseGuideModal?: () => void;
  platformConfig?: AdminPlatformConfig;
}

interface GroundingSearchResult {
  answer: string;
  sources: GroundedWebSource[];
  searchQueries: string[];
  model: string;
  groundedAt: string;
}

const QUICK_GROUNDING_PROMPTS = [
  'Ceiling fan 2.5uF capacitor wiring safety',
  'Induction cooktop E0 error code causes',
  'Mixer grinder motor carbon brush specs',
];

const QUICK_IFIXIT_TOPICS = [
  'laptop battery',
  'fan',
  'coffee maker',
  'toaster',
  'headphones',
];

function renderGroundedLine(line: string, idx: number) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const isHeading = /^#{1,4}\s+/.test(trimmed);
  const isBullet = /^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed);
  const cleanText = trimmed.replace(/^#{1,4}\s+/, '').replace(/^[-*•]\s+/, '');

  const parts = cleanText.split(/(\*\*[^*]+\*\*)/g).map((segment, i) => {
    if (segment.startsWith('**') && segment.endsWith('**')) {
      return (
        <strong key={i} className="font-extrabold text-black">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{segment}</React.Fragment>;
  });

  if (isHeading) {
    return (
      <h4 key={idx} className="font-display font-extrabold text-sm text-black mt-3 mb-1">
        {parts}
      </h4>
    );
  }

  if (isBullet) {
    return (
      <div key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-neutral-800 font-medium leading-relaxed">
        <span className="w-1.5 h-1.5 rounded-sm bg-black mt-2 shrink-0" />
        <span>{parts}</span>
      </div>
    );
  }

  return (
    <p key={idx} className="text-xs sm:text-sm text-neutral-800 font-medium leading-relaxed">
      {parts}
    </p>
  );
}

export const DIYLibrary: React.FC<DIYLibraryProps> = ({
  onSelectAppliance,
  openGuideId,
  onCloseGuideModal,
  platformConfig = DEFAULT_ADMIN_CONFIG,
}) => {
  const [selectedGuide, setSelectedGuide] = useState<DIYGuide | null>(() => {
    if (openGuideId) {
      return DIY_GUIDES.find((g) => g.id === openGuideId) || null;
    }
    return null;
  });

  const [unpluggedConfirmed, setUnpluggedConfirmed] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'safe' | 'locked_hazards' | 'offline_saved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [offlineGuides, setOfflineGuides] = useState<OfflineSavedGuide[]>([]);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);

  useEffect(() => {
    listOfflineGuides().then(setOfflineGuides);
  }, []);

  const refreshOfflineGuides = async () => {
    const items = await listOfflineGuides();
    setOfflineGuides(items);
  };

  const showOfflineNotice = (msg: string) => {
    setOfflineNotice(msg);
    window.setTimeout(() => {
      setOfflineNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const isKeySavedOffline = (key: string) => offlineGuides.some((g) => g.key === key);

  const toggleSaveCuratedOffline = async (guide: DIYGuide) => {
    const key = makeCuratedGuideKey(guide.id);
    if (isKeySavedOffline(key)) {
      await removeOfflineGuide(key);
      await refreshOfflineGuides();
      showOfflineNotice(`Removed "${guide.title}" from offline storage.`);
      return;
    }
    const res = await saveGuideOffline(
      {
        key,
        kind: 'curated',
        title: guide.title,
        applianceId: guide.applianceId,
        applianceName: guide.applianceName,
        difficulty: guide.difficulty,
        durationLabel: `${guide.durationMinutes} mins`,
        payload: guide,
      },
      platformConfig.hardGatedAppliances
    );
    if (!res.saved) {
      showOfflineNotice(res.reason || 'Safety policy blocked offline save.');
      return;
    }
    await refreshOfflineGuides();
    showOfflineNotice(`Saved "${guide.title}" for offline access.`);
  };

  const toggleSaveIfixitOffline = async (guide: IfixitGuideDetail) => {
    const key = makeIfixitGuideKey(guide.guideId);
    if (isKeySavedOffline(key)) {
      await removeOfflineGuide(key);
      await refreshOfflineGuides();
      showOfflineNotice(`Removed "${guide.title}" from offline storage.`);
      return;
    }
    const res = await saveGuideOffline(
      {
        key,
        kind: 'ifixit',
        title: guide.title,
        applianceName: guide.category || 'iFixit Guide',
        difficulty: guide.difficulty,
        durationLabel: guide.timeRequired || `${guide.timeRequiredMinutes} mins`,
        payload: guide,
      },
      platformConfig.hardGatedAppliances
    );
    if (!res.saved) {
      showOfflineNotice(res.reason || 'Safety policy blocked offline save.');
      return;
    }
    await refreshOfflineGuides();
    showOfflineNotice(`Saved "${guide.title}" for offline access.`);
  };

  // Google Search Grounding state
  const [groundingQuery, setGroundingQuery] = useState('');
  const [groundingApplianceId, setGroundingApplianceId] = useState('');
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [groundingSafetyReason, setGroundingSafetyReason] = useState<string | null>(null);
  const [groundingResult, setGroundingResult] = useState<GroundingSearchResult | null>(null);

  // Modal inline grounding advisory state
  const [modalGroundingLoading, setModalGroundingLoading] = useState(false);
  const [modalGroundingError, setModalGroundingError] = useState<string | null>(null);
  const [modalGroundingResult, setModalGroundingResult] = useState<GroundingSearchResult | null>(null);

  // iFixit DIY Manuals & Shopping Parts state
  const [ifixitQuery, setIfixitQuery] = useState('laptop battery');
  const [ifixitLoading, setIfixitLoading] = useState(false);
  const [ifixitError, setIfixitError] = useState<string | null>(null);
  const [ifixitSafetyReason, setIfixitSafetyReason] = useState<string | null>(null);
  const [ifixitGuides, setIfixitGuides] = useState<IfixitGuideSummary[]>([]);
  const [selectedIfixitGuide, setSelectedIfixitGuide] = useState<IfixitGuideDetail | null>(null);
  const [ifixitDetailLoading, setIfixitDetailLoading] = useState(false);
  const [ifixitUnpluggedConfirmed, setIfixitUnpluggedConfirmed] = useState(false);
  const [ifixitPartDetailsMap, setIfixitPartDetailsMap] = useState<
    Record<string, { loading: boolean; data?: IfixitShoppingPart | null; error?: string }>
  >({});

  const searchIfixitGuides = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (trimmed.length < 2) {
      setIfixitError('Enter at least 2 characters to search iFixit repair manuals.');
      return;
    }
    setIfixitLoading(true);
    setIfixitError(null);
    setIfixitSafetyReason(null);
    try {
      const res = await fetch(`/api/ifixit/guides/search?q=${encodeURIComponent(trimmed)}`);
      const payload = await res.json();
      if (payload?.safetyBlocked) {
        setIfixitGuides([]);
        setIfixitSafetyReason(
          payload.safetyReason ||
            'Lethal-voltage appliance query blocked by Revive Safety Policy. Route to an Electrically Qualified Pro.'
        );
        return;
      }
      if (!res.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error || 'Could not load iFixit guides.');
      }
      setIfixitGuides(payload.data.guides || []);
    } catch (err: any) {
      setIfixitError(err?.message || 'Unable to query iFixit API right now.');
    } finally {
      setIfixitLoading(false);
    }
  };

  useEffect(() => {
    searchIfixitGuides('laptop battery');
  }, []);

  const openIfixitGuideDetail = async (guideId: number) => {
    setIfixitDetailLoading(true);
    setIfixitUnpluggedConfirmed(false);
    setIfixitError(null);
    try {
      const res = await fetch(`/api/ifixit/guides/${guideId}`);
      const payload = await res.json();
      if (payload?.safetyBlocked) {
        setIfixitSafetyReason(payload.safetyReason || 'Safety policy blocked this guide.');
        return;
      }
      if (!res.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error || 'Could not load iFixit guide steps.');
      }
      setSelectedIfixitGuide(payload.data);
    } catch (err: any) {
      // Seamless offline fallback to IndexedDB
      const cached = await getOfflineGuide(makeIfixitGuideKey(guideId));
      if (cached && cached.kind === 'ifixit') {
        setSelectedIfixitGuide(cached.payload as IfixitGuideDetail);
        showOfflineNotice('Loaded guide from offline storage.');
      } else {
        setIfixitError(err?.message || 'Unable to load iFixit guide details.');
      }
    } finally {
      setIfixitDetailLoading(false);
    }
  };

  const loadIfixitPartShoppingDetails = async (slug: string) => {
    if (!slug) return;
    setIfixitPartDetailsMap((prev) => ({ ...prev, [slug]: { loading: true } }));
    try {
      const res = await fetch(`/api/ifixit/parts/details?slug=${encodeURIComponent(slug)}`);
      const payload = await res.json();
      if (!res.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error || 'Shopping details unavailable on iFixit Store.');
      }
      setIfixitPartDetailsMap((prev) => ({
        ...prev,
        [slug]: { loading: false, data: payload.data },
      }));
    } catch (err: any) {
      setIfixitPartDetailsMap((prev) => ({
        ...prev,
        [slug]: { loading: false, error: err?.message || 'Unavailable' },
      }));
    }
  };

  const hazardousAppliances = APPLIANCES_DATABASE.filter(
    (a) =>
      evaluateSafetyPolicy(a.id, a.category, platformConfig.hardGatedAppliances).isLocked ||
      a.dangerLevel === 'lethal_hazard'
  );

  const filteredGuides = DIY_GUIDES.filter((guide) => {
    const policy = evaluateSafetyPolicy(
      guide.applianceId,
      undefined,
      platformConfig.hardGatedAppliances
    );
    if (policy.isLocked) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      guide.title.toLowerCase().includes(q) ||
      guide.applianceName.toLowerCase().includes(q) ||
      guide.toolsNeeded.some((t) => t.toLowerCase().includes(q))
    );
  });

  const openGuideModal = (guide: DIYGuide) => {
    setUnpluggedConfirmed(false);
    setModalGroundingResult(null);
    setModalGroundingError(null);
    setSelectedGuide(guide);
  };

  const runGroundedLookup = async (
    queryText: string,
    applianceIdValue: string,
    target: 'page' | 'modal' = 'page'
  ) => {
    const trimmed = queryText.trim();
    if (trimmed.length < 3) {
      if (target === 'page') {
        setGroundingError('Enter at least 3 characters (for example, an appliance fault code, model, or part rating).');
      }
      return;
    }

    const selectedApp = APPLIANCES_DATABASE.find((a) => a.id === applianceIdValue);

    if (target === 'page') {
      setGroundingLoading(true);
      setGroundingError(null);
      setGroundingSafetyReason(null);
      setGroundingResult(null);
    } else {
      setModalGroundingLoading(true);
      setModalGroundingError(null);
      setModalGroundingResult(null);
    }

    try {
      const response = await fetch('/api/diy/search-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          applianceId: applianceIdValue || undefined,
          applianceName: selectedApp?.name || undefined,
        }),
      });

      const payload = await response.json();

      if (payload?.safetyBlocked) {
        if (target === 'page') {
          setGroundingSafetyReason(
            payload.safetyReason ||
              'Lethal-voltage appliance query blocked by Revive Safety Policy. Route to an Electrically Qualified Pro.'
          );
        } else {
          setModalGroundingError(payload.safetyReason || 'Safety policy blocked this query.');
        }
        return;
      }

      if (!response.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error || 'Live Google Search Grounding lookup failed.');
      }

      if (target === 'page') {
        setGroundingResult(payload.data);
      } else {
        setModalGroundingResult(payload.data);
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to complete grounded search right now.';
      if (target === 'page') {
        setGroundingError(msg);
      } else {
        setModalGroundingError(msg);
      }
    } finally {
      if (target === 'page') {
        setGroundingLoading(false);
      } else {
        setModalGroundingLoading(false);
      }
    }
  };

  const handleGroundingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runGroundedLookup(groundingQuery, groundingApplianceId, 'page');
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[80vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-lg text-xs uppercase tracking-widest text-black font-extrabold mb-2 nb-shadow-sm">
            Standardized DIY Knowledge Base &amp; Deterministic Safety Gating
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tighter text-black">
            Community DIY Repair Library
          </h1>
          <p className="text-sm sm:text-base text-neutral-800 mt-2 max-w-3xl font-medium">
            Step-by-step teardown instructions for low-to-moderate voltage household appliances.
            Hard-gated appliances (microwaves, geysers) are locked strictly to Electrically Qualified Pros.
          </p>
        </div>

        {/* Live Google Search Grounding Panel */}
        <section
          aria-label="Live DIY Search Grounding"
          className="bg-white border-2 border-black rounded-xl p-6 mb-8 nb-shadow-lg"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#b7c6c2] border-2 border-black rounded-md text-[11px] font-extrabold uppercase tracking-wider text-black mb-2">
                <Globe className="w-3.5 h-3.5" />
                <span>Google Search Grounding · Live Web Citations</span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-black tracking-tight">
                Live Part Specs, Error Codes &amp; Safety Recall Lookup
              </h2>
              <p className="text-xs sm:text-sm text-neutral-700 font-medium mt-1">
                Search real-time manufacturer service bulletins, replacement capacitor/bearing ratings, and fault codes backed by live web sources.
              </p>
            </div>
          </div>

          <form onSubmit={handleGroundingSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label htmlFor="diy-grounding-appliance" className="sr-only">
                Appliance Filter
              </label>
              <select
                id="diy-grounding-appliance"
                value={groundingApplianceId}
                onChange={(e) => setGroundingApplianceId(e.target.value)}
                className="w-full h-11 px-3 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-lg text-black focus:outline-none focus:bg-[#ffe17c]/30"
              >
                <option value="">All Appliances (General Lookup)</option>
                {APPLIANCES_DATABASE.map((appItem) => (
                  <option key={appItem.id} value={appItem.id}>
                    {appItem.name}
                    {appItem.dangerLevel === 'lethal_hazard' ? ' (Pro-Only Gated)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-6 relative">
              <label htmlFor="diy-grounding-input" className="sr-only">
                Search repair manuals, error codes, or part specs
              </label>
              <Search className="w-4 h-4 text-black absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                id="diy-grounding-input"
                type="text"
                value={groundingQuery}
                onChange={(e) => setGroundingQuery(e.target.value)}
                placeholder="Ask e.g. 'Induction cooktop E0 error code' or '6201z ceiling fan bearing spec'..."
                className="w-full h-11 pl-10 pr-3 text-xs sm:text-sm font-bold bg-[#f4f4f5] border-2 border-black rounded-lg text-black focus:outline-none focus:bg-[#ffe17c]/30"
              />
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={groundingLoading}
                className="nb-btn w-full h-11 px-4 bg-[#171e19] text-[#ffe17c] hover:bg-black disabled:opacity-60 text-xs font-extrabold rounded-lg flex items-center justify-center gap-2"
              >
                {groundingLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Searching Web...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Search Live Sources</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Quick Suggested Queries */}
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-700">
              Try:
            </span>
            {QUICK_GROUNDING_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setGroundingQuery(sample);
                  runGroundedLookup(sample, groundingApplianceId, 'page');
                }}
                className="px-2.5 py-1 text-[11px] font-bold bg-[#f4f4f5] hover:bg-[#ffe17c] text-black border-2 border-black rounded-md transition-colors"
              >
                {sample}
              </button>
            ))}
          </div>

          {/* Grounding Loading State */}
          {groundingLoading && (
            <div className="mt-5 p-4 bg-[#f4f4f5] border-2 border-black rounded-xl flex items-center gap-3">
              <Loader2 className="w-5 h-5 animate-spin text-black shrink-0" />
              <div className="text-xs font-bold text-black">
                Querying live web manuals, part datasheets, and recall notices via Google Search Grounding...
              </div>
            </div>
          )}

          {/* Grounding Safety Block Banner */}
          {groundingSafetyReason && (
            <div
              role="alert"
              className="mt-5 p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 nb-shadow-sm"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-black shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-black">
                    DIY Lookup Blocked · Deterministic Safety Gate
                  </div>
                  <p className="text-xs text-black font-medium mt-1 leading-relaxed">
                    {groundingSafetyReason}
                  </p>
                </div>
              </div>
              {hazardousAppliances[0] && (
                <button
                  type="button"
                  onClick={() => {
                    const matched =
                      APPLIANCES_DATABASE.find(
                        (a) =>
                          a.id === groundingApplianceId ||
                          groundingQuery.toLowerCase().includes(a.id)
                      ) || hazardousAppliances[0];
                    onSelectAppliance(matched);
                  }}
                  className="nb-btn h-9 px-3.5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg whitespace-nowrap shrink-0"
                >
                  Book Certified Pro
                </button>
              )}
            </div>
          )}

          {/* Grounding Honest Error State */}
          {groundingError && (
            <div
              role="alert"
              className="mt-5 p-4 bg-[#f4f4f5] border-2 border-black rounded-xl flex items-start gap-3"
            >
              <AlertTriangle className="w-5 h-5 text-black shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-black">
                  Grounded Search Error
                </div>
                <div className="text-xs text-neutral-800 font-medium mt-0.5">{groundingError}</div>
              </div>
            </div>
          )}

          {/* Grounded Answer + Clickable Sources */}
          {groundingResult && (
            <div className="mt-5 border-2 border-black rounded-xl overflow-hidden bg-[#f4f4f5] nb-shadow-sm">
              <div className="px-4 py-3 bg-[#171e19] text-white border-b-2 border-black flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#ffe17c]" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#ffe17c]">
                    Grounded Repair Advisory
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#b7c6c2]">
                  {groundingResult.sources.length} cited web source
                  {groundingResult.sources.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="p-5 bg-white space-y-2">
                {groundingResult.answer.split('\n').map((line, idx) => renderGroundedLine(line, idx))}
              </div>

              {groundingResult.searchQueries.length > 0 && (
                <div className="px-5 py-3 bg-[#f4f4f5] border-t-2 border-black flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-black">
                    Search Queries:
                  </span>
                  {groundingResult.searchQueries.map((sq) => (
                    <span
                      key={sq}
                      className="px-2 py-0.5 bg-white border border-black rounded text-[11px] font-mono text-black"
                    >
                      {sq}
                    </span>
                  ))}
                </div>
              )}

              {groundingResult.sources.length > 0 && (
                <div className="px-5 py-4 bg-[#b7c6c2] border-t-2 border-black">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-2.5">
                    Verified Grounded Web Sources
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {groundingResult.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2.5 bg-white hover:bg-[#ffe17c] border-2 border-black rounded-lg flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-black truncate">
                            {src.title}
                          </div>
                          {src.domain && (
                            <div className="text-[11px] font-mono text-neutral-700 truncate">
                              {src.domain}
                            </div>
                          )}
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-black shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Tab Filters */}
        <div className="flex flex-col sm:flex-row gap-4 justify-between items-center bg-white border-2 border-black rounded-xl p-4 mb-8 nb-shadow-sm">
          <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all whitespace-nowrap ${
                activeTab === 'all'
                  ? 'bg-[#ffe17c] text-black nb-shadow-sm'
                  : 'bg-white text-black hover:bg-[#f4f4f5]'
              }`}
            >
              All DIY Guides ({filteredGuides.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('safe')}
              className={`px-3.5 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all whitespace-nowrap ${
                activeTab === 'safe'
                  ? 'bg-[#b7c6c2] text-black nb-shadow-sm'
                  : 'bg-white text-black hover:bg-[#f4f4f5]'
              }`}
            >
              Safe / Beginner Friendly
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('locked_hazards')}
              className={`px-3.5 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all whitespace-nowrap ${
                activeTab === 'locked_hazards'
                  ? 'bg-[#171e19] text-[#ffe17c] nb-shadow-sm'
                  : 'bg-white text-black hover:bg-[#f4f4f5]'
              }`}
            >
              Safety Gated Hazards ({hazardousAppliances.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('offline_saved')}
              className={`px-3.5 py-2 text-xs font-extrabold rounded-lg border-2 border-black transition-all whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'offline_saved'
                  ? 'bg-[#171e19] text-[#ffe17c] nb-shadow-sm'
                  : 'bg-white text-black hover:bg-[#f4f4f5]'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline Saved ({offlineGuides.length})</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-black absolute left-3 top-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guides or tools..."
              className="w-full h-10 pl-9 pr-3 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-lg focus:outline-none focus:bg-[#ffe17c]/30"
            />
          </div>
        </div>

        {offlineNotice && (
          <div
            role="status"
            className="mb-6 px-4 py-3 bg-[#171e19] text-[#ffe17c] border-2 border-black rounded-xl text-xs font-extrabold flex items-center justify-between gap-2 nb-shadow-sm"
          >
            <span>{offlineNotice}</span>
            <button
              type="button"
              onClick={() => setOfflineNotice(null)}
              aria-label="Dismiss offline notice"
              className="p-1 hover:opacity-80"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Offline Saved Guides View */}
        {activeTab === 'offline_saved' && (
          <div className="mb-8">
            {offlineGuides.length === 0 ? (
              <div className="p-8 bg-white border-2 border-dashed border-black rounded-xl text-center space-y-2">
                <WifiOff className="w-7 h-7 text-black mx-auto" />
                <div className="font-display font-extrabold text-base text-black">
                  No DIY guides saved offline yet
                </div>
                <p className="text-xs text-neutral-700 font-medium max-w-md mx-auto">
                  Tap &ldquo;Save Offline&rdquo; on any safe curated or iFixit guide to cache its steps on this device for repairs without internet.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {offlineGuides.map((saved) => (
                  <div
                    key={saved.key}
                    className="bg-white border-2 border-black rounded-xl p-5 flex flex-col justify-between nb-shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] mb-2">
                        <span className="px-2 py-0.5 bg-[#b7c6c2] border border-black rounded font-extrabold text-black uppercase">
                          {saved.kind === 'ifixit' ? 'iFixit · Offline' : 'Curated · Offline'}
                        </span>
                        <span className="px-2 py-0.5 bg-[#ffe17c] border border-black rounded font-mono font-extrabold text-black">
                          {saved.durationLabel}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-extrabold text-black leading-snug mb-1.5">
                        {saved.title}
                      </h3>
                      <div className="text-xs text-neutral-700 font-bold mb-4">
                        {saved.applianceName} · {saved.difficulty}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (saved.kind === 'curated') {
                            openGuideModal(saved.payload as DIYGuide);
                          } else {
                            setIfixitUnpluggedConfirmed(false);
                            setSelectedIfixitGuide(saved.payload as IfixitGuideDetail);
                          }
                        }}
                        className="nb-btn flex-1 h-10 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg flex items-center justify-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Open Offline</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${saved.title} from offline storage`}
                        onClick={async () => {
                          await removeOfflineGuide(saved.key);
                          await refreshOfflineGuides();
                          showOfflineNotice(`Removed "${saved.title}" from offline storage.`);
                        }}
                        className="nb-btn h-10 px-3 bg-white hover:bg-[#ffe17c] text-black rounded-lg flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Safety Gated Callout Box */}
        {activeTab !== 'safe' && activeTab !== 'offline_saved' && (
          <div className="bg-[#ffe17c] border-2 border-black rounded-xl p-6 mb-8 nb-shadow-lg">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-[#171e19] text-[#ffe17c] border-2 border-black rounded-lg flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>

              <div className="flex-1">
                <div className="inline-block px-2 py-0.5 bg-[#171e19] text-[#ffe17c] text-[10px] font-extrabold uppercase tracking-wider rounded-md">
                  Hard-Gated · Use a Professional
                </div>
                <h3 className="font-display text-xl font-extrabold text-black mt-1">
                  Lethal Hazard Enclosures (Microwaves &amp; Geysers)
                </h3>
                <p className="text-xs sm:text-sm text-black mt-1 leading-relaxed font-medium">
                  Microwave ovens store lethal charges (&gt;2,000V) even weeks after unplugging. Geysers combine 230V immersion heaters with pressurized boiling water. DIY disassembly is disabled — use a verified Electrically Qualified Pro.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                  {hazardousAppliances.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 bg-white border-2 border-black rounded-lg flex items-center justify-between nb-shadow-sm"
                    >
                      <div>
                        <div className="text-sm font-extrabold text-black">{item.name}</div>
                        <div className="text-[11px] text-neutral-700 font-medium">
                          Use a professional · Lethal voltage / immersion hazard
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectAppliance(item)}
                        className="nb-btn h-8 px-3 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg shrink-0 ml-2"
                      >
                        Book Certified Pro
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Guides Grid */}
        {activeTab !== 'locked_hazards' && activeTab !== 'offline_saved' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredGuides.map((guide) => (
              <div
                key={guide.id}
                className="bg-white border-2 border-black rounded-xl p-6 flex flex-col justify-between nb-shadow-sm hover:nb-shadow-lg transition-all"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="px-2.5 py-0.5 bg-[#b7c6c2] border-2 border-black rounded-md font-extrabold text-black uppercase tracking-wider text-[11px]">
                      {guide.applianceName}
                    </span>
                    <span className="flex items-center gap-1 font-mono font-bold text-black bg-[#ffe17c] border-2 border-black px-2 py-0.5 rounded-md">
                      <Clock className="w-3.5 h-3.5" />
                      {guide.durationMinutes} mins
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-extrabold text-black mb-2 leading-snug">
                    {guide.title}
                  </h3>

                  <div className="text-xs text-neutral-700 mb-4 flex items-center gap-1.5 flex-wrap font-bold">
                    <span className="text-black">Difficulty: {guide.difficulty}</span>
                    <span>·</span>
                    <span>{guide.steps.length} verified steps</span>
                  </div>

                  <div className="text-xs text-black mb-5 bg-[#f4f4f5] border-2 border-black p-3 rounded-lg">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-black mb-1">
                      Tools Required:
                    </div>
                    <div className="text-[11px] text-neutral-700 font-medium truncate">
                      {guide.toolsNeeded.join(' · ')}
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openGuideModal(guide)}
                    className="nb-btn flex-1 h-10 bg-[#171e19] text-[#ffe17c] hover:bg-black text-xs font-extrabold rounded-lg flex items-center justify-center gap-2"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Open Guide</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSaveCuratedOffline(guide)}
                    aria-label={
                      isKeySavedOffline(makeCuratedGuideKey(guide.id))
                        ? `Remove ${guide.title} from offline`
                        : `Save ${guide.title} offline`
                    }
                    className={`nb-btn h-10 px-3 text-xs font-extrabold rounded-lg flex items-center justify-center gap-1 shrink-0 ${
                      isKeySavedOffline(makeCuratedGuideKey(guide.id))
                        ? 'bg-[#b7c6c2] text-black'
                        : 'bg-white text-black hover:bg-[#ffe17c]'
                    }`}
                  >
                    {isKeySavedOffline(makeCuratedGuideKey(guide.id)) ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Saved</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* iFixit Live Repair Manuals & Shopping Parts Catalog */}
        <section
          aria-label="iFixit Repair Manuals Integration"
          className="mt-10 bg-white border-2 border-black rounded-xl p-6 nb-shadow-lg"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#ffe17c] border-2 border-black rounded-md text-[11px] font-extrabold uppercase tracking-wider text-black mb-2">
                <Wrench className="w-3.5 h-3.5" />
                <span>iFixit API 2.0 · Step-by-Step Manuals &amp; Parts</span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-black tracking-tight">
                Live iFixit DIY Guides &amp; Compatible Parts
              </h2>
              <p className="text-xs sm:text-sm text-neutral-700 font-medium mt-1">
                Search thousands of illustrated iFixit repair manuals and inspect exact replacement tools, SKUs, stock, and pricing before opening your device.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              searchIfixitGuides(ifixitQuery);
            }}
            className="flex flex-col sm:flex-row gap-3 mb-4"
          >
            <div className="relative flex-1">
              <label htmlFor="ifixit-guide-search" className="sr-only">
                Search iFixit repair manuals
              </label>
              <Search className="w-4 h-4 text-black absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                id="ifixit-guide-search"
                type="text"
                value={ifixitQuery}
                onChange={(e) => setIfixitQuery(e.target.value)}
                placeholder="Search iFixit guides (e.g. 'laptop battery', 'fan', 'coffee maker')..."
                className="w-full h-11 pl-10 pr-3 text-xs sm:text-sm font-bold bg-[#f4f4f5] border-2 border-black rounded-lg text-black focus:outline-none focus:bg-[#ffe17c]/30"
              />
            </div>
            <button
              type="submit"
              disabled={ifixitLoading}
              className="nb-btn h-11 px-5 bg-[#171e19] text-[#ffe17c] hover:bg-black disabled:opacity-60 text-xs font-extrabold rounded-lg flex items-center justify-center gap-2 shrink-0"
            >
              {ifixitLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Searching iFixit...</span>
                </>
              ) : (
                <>
                  <Wrench className="w-4 h-4" />
                  <span>Search iFixit Manuals</span>
                </>
              )}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2 mb-6">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-700">
              Popular iFixit Searches:
            </span>
            {QUICK_IFIXIT_TOPICS.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setIfixitQuery(topic);
                  searchIfixitGuides(topic);
                }}
                className={`px-2.5 py-1 text-[11px] font-bold border-2 border-black rounded-md transition-colors capitalize ${
                  ifixitQuery.toLowerCase() === topic
                    ? 'bg-[#ffe17c] text-black'
                    : 'bg-[#f4f4f5] hover:bg-[#b7c6c2] text-black'
                }`}
              >
                {topic}
              </button>
            ))}
          </div>

          {ifixitSafetyReason && (
            <div
              role="alert"
              className="mb-5 p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 nb-shadow-sm"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-black shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-black">
                    iFixit DIY Guide Blocked · Deterministic Safety Gate
                  </div>
                  <p className="text-xs text-black font-medium mt-1">{ifixitSafetyReason}</p>
                </div>
              </div>
              {hazardousAppliances[0] && (
                <button
                  type="button"
                  onClick={() => onSelectAppliance(hazardousAppliances[0])}
                  className="nb-btn h-9 px-3.5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-lg shrink-0"
                >
                  Book Certified Pro
                </button>
              )}
            </div>
          )}

          {ifixitError && (
            <div className="mb-5 p-4 bg-[#f4f4f5] border-2 border-black rounded-xl flex items-center gap-2.5 text-xs font-bold text-black">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{ifixitError}</span>
            </div>
          )}

          {ifixitLoading && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-64 bg-[#f4f4f5] border-2 border-black rounded-xl animate-pulse p-5"
                />
              ))}
            </div>
          )}

          {!ifixitLoading && ifixitGuides.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {ifixitGuides.map((g) => (
                <div
                  key={g.guideId}
                  className="bg-[#f4f4f5] border-2 border-black rounded-xl p-5 flex flex-col justify-between nb-shadow-sm"
                >
                  <div>
                    {g.imageUrl && (
                      <div className="mb-3 h-36 bg-white border-2 border-black rounded-lg overflow-hidden">
                        <img
                          src={g.imageUrl}
                          alt={g.title}
                          width={400}
                          height={225}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-2">
                      <span className="px-2 py-0.5 bg-[#b7c6c2] border border-black rounded font-extrabold text-black truncate">
                        {g.category}
                      </span>
                      <span className="px-2 py-0.5 bg-[#ffe17c] border border-black rounded font-mono font-extrabold text-black shrink-0">
                        {g.timeRequiredMinutes} mins
                      </span>
                    </div>
                    <h3 className="font-display font-extrabold text-base text-black leading-snug mb-1.5">
                      {g.title}
                    </h3>
                    <div className="text-[11px] font-bold text-neutral-700 mb-2">
                      Difficulty: {g.difficulty} · Subject: {g.subject}
                    </div>
                    {g.summary && (
                      <p className="text-xs text-neutral-700 font-medium line-clamp-2 mb-4">
                        {g.summary}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={ifixitDetailLoading}
                    onClick={() => openIfixitGuideDetail(g.guideId)}
                    className="nb-btn w-full h-10 bg-[#171e19] text-[#ffe17c] hover:bg-black text-xs font-extrabold rounded-lg flex items-center justify-center gap-2"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Open Guide &amp; Parts</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {!ifixitLoading && !ifixitError && !ifixitSafetyReason && ifixitGuides.length === 0 && (
            <div className="p-6 bg-[#f4f4f5] border-2 border-dashed border-black rounded-xl text-center text-xs font-bold text-neutral-700">
              No iFixit repair manuals matched that search. Try a device or component name like &ldquo;laptop battery&rdquo; or &ldquo;fan&rdquo;.
            </div>
          )}
        </section>

        {/* Guide Modal View with Prominent Unplug-First Banner */}
        {selectedGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="guide-modal-title"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-3xl overflow-hidden nb-shadow-xl flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c] shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-[#171e19] text-[#ffe17c] border-2 border-black rounded-lg flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 id="guide-modal-title" className="font-display font-extrabold text-base sm:text-xl text-black leading-tight">
                      {selectedGuide.title}
                    </h2>
                    <div className="text-xs font-bold text-black">
                      {selectedGuide.applianceName} · {selectedGuide.difficulty} · ~{selectedGuide.durationMinutes} mins
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleSaveCuratedOffline(selectedGuide)}
                    className={`nb-btn h-9 px-3 rounded-lg text-xs font-extrabold flex items-center gap-1.5 ${
                      isKeySavedOffline(makeCuratedGuideKey(selectedGuide.id))
                        ? 'bg-[#b7c6c2] text-black'
                        : 'bg-white text-black hover:bg-[#f4f4f5]'
                    }`}
                  >
                    {isKeySavedOffline(makeCuratedGuideKey(selectedGuide.id)) ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Saved Offline</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Save Offline</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGuide(null);
                      if (onCloseGuideModal) onCloseGuideModal();
                    }}
                    className="nb-btn w-9 h-9 rounded-lg bg-white text-black flex items-center justify-center"
                    aria-label="Close guide modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Mandatory Unplug-First Banner (Sec 5.2 / 14) */}
              <div className="bg-[#171e19] text-white px-6 py-4 border-b-2 border-black flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="flex items-start gap-3">
                  <PlugZap className="w-6 h-6 text-[#ffe17c] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#ffe17c]">
                      MANDATORY UNPLUG-FIRST SAFETY CHECK
                    </div>
                    <div className="text-xs text-white font-medium mt-0.5">
                      Switch OFF wall MCB/breaker, physically unplug power cord, and verify zero voltage before opening any enclosure or touching motor windings.
                    </div>
                  </div>
                </div>
                <label className="flex items-center gap-2 bg-[#ffe17c] text-black px-3 py-2 rounded-lg border-2 border-black text-xs font-extrabold cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={unpluggedConfirmed}
                    onChange={(e) => setUnpluggedConfirmed(e.target.checked)}
                    className="w-4 h-4 accent-black"
                  />
                  <span>Unplugged &amp; Verified 0V</span>
                </label>
              </div>

              {/* Body */}
              <div className="p-6 overflow-y-auto flex-1 space-y-6">
                {selectedGuide.safetyAdvisory && (
                  <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl flex items-start gap-3 nb-shadow-sm">
                    <AlertTriangle className="w-5 h-5 text-black shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-wider text-black">
                        Safety Precaution Before Starting
                      </div>
                      <div className="text-xs text-black font-medium mt-1">
                        {selectedGuide.safetyAdvisory}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="border-2 border-black rounded-xl p-4 bg-[#f4f4f5]">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-2">
                      Tools Required
                    </div>
                    <ul className="text-xs text-black font-medium space-y-1.5">
                      {selectedGuide.toolsNeeded.map((t, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-black shrink-0" />
                          <span>{t}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-2 border-black rounded-xl p-4 bg-[#b7c6c2]">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-2">
                      Parts Needed
                    </div>
                    <ul className="text-xs text-black font-medium space-y-1.5">
                      {selectedGuide.partsNeeded.map((p, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-black shrink-0" />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Inline Google Search Grounding Advisory Checker for Selected Guide */}
                <div className="border-2 border-black rounded-xl p-4 bg-[#f4f4f5]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-black">
                        <Globe className="w-3.5 h-3.5" />
                        <span>Live Part Specs &amp; Safety Bulletin Check</span>
                      </div>
                      <div className="text-[11px] text-neutral-700 font-medium mt-0.5">
                        Verify current replacement part specifications and recalls for {selectedGuide.applianceName} using Google Search Grounding.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={modalGroundingLoading}
                      onClick={() =>
                        runGroundedLookup(
                          `${selectedGuide.title} replacement part specs ${selectedGuide.partsNeeded.join(', ')} safety advisory`,
                          selectedGuide.applianceId,
                          'modal'
                        )
                      }
                      className="nb-btn h-9 px-3.5 bg-[#171e19] text-[#ffe17c] disabled:opacity-60 text-xs font-extrabold rounded-lg flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {modalGroundingLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Checking...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Check Live Sources</span>
                        </>
                      )}
                    </button>
                  </div>

                  {modalGroundingError && (
                    <div className="mt-3 p-3 bg-white border-2 border-black rounded-lg text-xs font-medium text-black">
                      {modalGroundingError}
                    </div>
                  )}

                  {modalGroundingResult && (
                    <div className="mt-3 p-4 bg-white border-2 border-black rounded-lg space-y-2">
                      {modalGroundingResult.answer
                        .split('\n')
                        .map((line, idx) => renderGroundedLine(line, idx))}
                      {modalGroundingResult.sources.length > 0 && (
                        <div className="pt-2 border-t border-neutral-300 flex flex-wrap gap-2">
                          {modalGroundingResult.sources.map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 bg-[#b7c6c2] hover:bg-[#ffe17c] border border-black rounded text-[11px] font-bold text-black"
                            >
                              <span className="truncate max-w-[180px]">{src.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {!unpluggedConfirmed ? (
                  <div className="p-6 bg-[#f4f4f5] border-2 border-dashed border-black rounded-xl text-center">
                    <PlugZap className="w-7 h-7 text-black mx-auto mb-2" />
                    <div className="font-display font-extrabold text-base text-black">
                      Confirm Power Disconnection Above to Unlock Teardown Steps
                    </div>
                    <div className="text-xs text-neutral-700 font-medium mt-1">
                      Safety policy requires verifying zero mains voltage before displaying step-by-step instructions.
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-4">
                      Step-by-Step Instructions
                    </div>
                    <div className="space-y-4">
                      {selectedGuide.steps.map((step, stepIdx) => (
                        <div
                          key={`${step.stepNumber}-${stepIdx}`}
                          className="border-2 border-black rounded-xl p-4 bg-white nb-shadow-sm"
                        >
                          <div className="flex items-center gap-3 mb-2">
                            <div className="w-7 h-7 rounded-lg bg-[#171e19] text-[#ffe17c] border-2 border-black text-xs font-extrabold flex items-center justify-center font-mono">
                              {step.stepNumber}
                            </div>
                            <div className="font-display font-extrabold text-base text-black">{step.title}</div>
                          </div>

                          <p className="text-xs sm:text-sm text-neutral-800 font-medium leading-relaxed pl-10">
                            {step.instruction}
                          </p>

                          {step.proTip && (
                            <div className="mt-3 ml-10 p-3 bg-[#ffe17c] border-2 border-black rounded-lg text-xs text-black font-medium">
                              <span className="font-extrabold">Pro Tip: </span>
                              <span>{step.proTip}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-4 border-2 border-black rounded-xl bg-[#171e19] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-[#ffe17c]">
                      Unsure or don&apos;t have the specialty tool?
                    </div>
                    <div className="text-xs text-[#b7c6c2] mt-0.5">
                      Submit a triage ticket for a verified local volunteer or pro.
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const matchedApp = APPLIANCES_DATABASE.find(
                        (a) => a.id === selectedGuide.applianceId
                      );
                      if (matchedApp) {
                        setSelectedGuide(null);
                        onSelectAppliance(matchedApp);
                      }
                    }}
                    className="nb-btn h-10 px-4 bg-[#ffe17c] text-black text-xs font-extrabold rounded-lg whitespace-nowrap"
                  >
                    Request Fixer Help
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* iFixit Live Step-by-Step Guide & Shopping Parts Modal */}
        {selectedIfixitGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ifixit-guide-modal-title"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-4xl overflow-hidden nb-shadow-xl flex flex-col max-h-[90vh]">
              <div className="px-6 py-4 border-b-2 border-black flex items-center justify-between bg-[#ffe17c] shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 bg-[#171e19] text-[#ffe17c] border-2 border-black rounded-lg flex items-center justify-center shrink-0">
                    <Wrench className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="ifixit-guide-modal-title"
                      className="font-display font-extrabold text-base sm:text-xl text-black leading-tight truncate"
                    >
                      {selectedIfixitGuide.title}
                    </h2>
                    <div className="text-xs font-bold text-black">
                      iFixit · {selectedIfixitGuide.category} · {selectedIfixitGuide.difficulty} · {selectedIfixitGuide.timeRequired}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleSaveIfixitOffline(selectedIfixitGuide)}
                    className={`nb-btn h-9 px-3 rounded-lg text-xs font-extrabold flex items-center gap-1.5 ${
                      isKeySavedOffline(makeIfixitGuideKey(selectedIfixitGuide.guideId))
                        ? 'bg-[#b7c6c2] text-black'
                        : 'bg-white text-black hover:bg-[#f4f4f5]'
                    }`}
                  >
                    {isKeySavedOffline(makeIfixitGuideKey(selectedIfixitGuide.guideId)) ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Saved Offline</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Save Offline</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIfixitGuide(null)}
                    className="nb-btn w-9 h-9 rounded-lg bg-white text-black flex items-center justify-center shrink-0"
                    aria-label="Close iFixit guide modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Mandatory Unplug-First Banner */}
              <div className="bg-[#171e19] text-white px-6 py-4 border-b-2 border-black flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="flex items-start gap-3">
                  <PlugZap className="w-6 h-6 text-[#ffe17c] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#ffe17c]">
                      MANDATORY UNPLUG-FIRST SAFETY CHECK
                    </div>
                    <div className="text-xs text-white font-medium mt-0.5">
                      Power off the device completely, unplug mains / disconnect battery, and discharge residual power before touching internal hardware.
                    </div>
                  </div>
                </div>
                <label className="flex items-center gap-2 bg-[#ffe17c] text-black px-3 py-2 rounded-lg border-2 border-black text-xs font-extrabold cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={ifixitUnpluggedConfirmed}
                    onChange={(e) => setIfixitUnpluggedConfirmed(e.target.checked)}
                    className="w-4 h-4 accent-black"
                  />
                  <span>Unplugged &amp; Verified 0V</span>
                </label>
              </div>

              <div className="p-6 overflow-y-auto flex-1 space-y-6">
                {selectedIfixitGuide.introduction && (
                  <p className="text-xs sm:text-sm text-neutral-800 font-medium bg-[#f4f4f5] border-2 border-black rounded-xl p-4">
                    {selectedIfixitGuide.introduction}
                  </p>
                )}

                {/* Tools & Replacement Shopping Parts */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border-2 border-black rounded-xl p-4 bg-[#f4f4f5]">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-2.5">
                      Tools Needed ({selectedIfixitGuide.tools.length})
                    </div>
                    {selectedIfixitGuide.tools.length === 0 ? (
                      <div className="text-xs text-neutral-600 font-medium">No specialty tools listed.</div>
                    ) : (
                      <ul className="space-y-2 text-xs font-medium text-black">
                        {selectedIfixitGuide.tools.map((tool, i) => (
                          <li key={i} className="flex items-center justify-between gap-2 bg-white border border-black rounded-lg p-2">
                            <span className="font-bold">{tool.text}</span>
                            {tool.slug && (
                              <button
                                type="button"
                                onClick={() => loadIfixitPartShoppingDetails(tool.slug!)}
                                className="px-2 py-1 bg-[#ffe17c] hover:bg-black hover:text-[#ffe17c] border border-black rounded text-[10px] font-extrabold shrink-0"
                              >
                                Tool Info
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="border-2 border-black rounded-xl p-4 bg-[#b7c6c2]">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-2.5 flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Replacement Parts ({selectedIfixitGuide.parts.length})</span>
                    </div>
                    {selectedIfixitGuide.parts.length === 0 ? (
                      <div className="text-xs text-black font-medium">No replacement parts listed for this procedure.</div>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedIfixitGuide.parts.map((part, i) => {
                          const detailState = part.slug ? ifixitPartDetailsMap[part.slug] : undefined;
                          return (
                            <div key={i} className="bg-white border-2 border-black rounded-lg p-3 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {part.thumbnail && (
                                    <img
                                      src={part.thumbnail}
                                      alt={part.text}
                                      className="w-10 h-10 object-cover border border-black rounded shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-xs font-extrabold text-black leading-snug">
                                      {part.text}
                                    </div>
                                    <div className="text-[11px] font-medium text-neutral-600">
                                      Qty: {part.quantity} {part.isOptional ? '· Optional' : '· Required'}
                                    </div>
                                  </div>
                                </div>

                                {part.slug && !detailState?.data && (
                                  <button
                                    type="button"
                                    disabled={detailState?.loading}
                                    onClick={() => loadIfixitPartShoppingDetails(part.slug!)}
                                    className="nb-btn px-2.5 py-1.5 bg-[#171e19] text-[#ffe17c] text-[10px] font-extrabold rounded shrink-0"
                                  >
                                    {detailState?.loading ? 'Loading...' : 'Get Price & Stock'}
                                  </button>
                                )}
                              </div>

                              {detailState?.error && (
                                <div className="text-[11px] text-neutral-700 font-medium">
                                  {detailState.error}
                                </div>
                              )}

                              {detailState?.data && (
                                <div className="p-2.5 bg-[#ffe17c] border border-black rounded-lg space-y-1.5 text-[11px]">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono font-extrabold text-black text-sm">
                                      {detailState.data.price !== undefined
                                        ? `${detailState.data.priceCurrency === 'USD' ? '$' : ''}${detailState.data.price.toFixed(2)} ${detailState.data.priceCurrency}`
                                        : 'See iFixit Store'}
                                    </span>
                                    <span className="px-2 py-0.5 bg-white border border-black rounded font-extrabold text-black">
                                      {detailState.data.availability}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-black font-medium">
                                    {detailState.data.mpn && (
                                      <span>
                                        SKU: <strong className="font-mono">{detailState.data.mpn}</strong>
                                      </span>
                                    )}
                                    {detailState.data.ratingValue !== undefined && (
                                      <span className="inline-flex items-center gap-0.5">
                                        <Star className="w-3 h-3 fill-black text-black" />
                                        {detailState.data.ratingValue} ({detailState.data.reviewCount || 0})
                                      </span>
                                    )}
                                  </div>
                                  <a
                                    href={detailState.data.storeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-extrabold underline text-black pt-0.5"
                                  >
                                    <span>View Shopping Listing on iFixit</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Tool Shopping Details Preview */}
                {Object.entries(ifixitPartDetailsMap).some(
                  ([slug, st]) =>
                    st.data && selectedIfixitGuide.tools.some((t) => t.slug === slug)
                ) && (
                  <div className="border-2 border-black rounded-xl p-4 bg-[#f4f4f5] space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-black">
                      Tool Shopping Details
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {selectedIfixitGuide.tools.map((t) => {
                        const info = t.slug ? ifixitPartDetailsMap[t.slug]?.data : null;
                        if (!info) return null;
                        return (
                          <div key={info.slug} className="p-3 bg-white border border-black rounded-lg text-xs space-y-1">
                            <div className="font-extrabold text-black">{info.name}</div>
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-bold text-black">
                                {info.price !== undefined ? `$${info.price.toFixed(2)} ${info.priceCurrency}` : 'Check Store'}
                              </span>
                              <span className="px-1.5 py-0.5 bg-[#ffe17c] border border-black rounded text-[10px] font-extrabold">
                                {info.availability}
                              </span>
                            </div>
                            <a
                              href={info.storeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold underline text-black"
                            >
                              <span>Buy on iFixit</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {!ifixitUnpluggedConfirmed ? (
                  <div className="p-6 bg-[#f4f4f5] border-2 border-dashed border-black rounded-xl text-center">
                    <PlugZap className="w-7 h-7 text-black mx-auto mb-2" />
                    <div className="font-display font-extrabold text-base text-black">
                      Confirm Power Disconnection Above to Unlock Illustrated iFixit Steps
                    </div>
                    <div className="text-xs text-neutral-700 font-medium mt-1">
                      Revive Safety Policy requires confirming zero voltage before showing all {selectedIfixitGuide.steps.length} disassembly steps.
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-black mb-4">
                      Step-by-Step Illustrated Instructions ({selectedIfixitGuide.steps.length} steps)
                    </div>
                    <div className="space-y-4">
                      {selectedIfixitGuide.steps.map((step, stepIdx) => (
                        <div
                          key={`${step.stepNumber}-${stepIdx}`}
                          className="border-2 border-black rounded-xl p-4 bg-white nb-shadow-sm space-y-3"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-7 h-7 rounded-lg bg-[#171e19] text-[#ffe17c] border-2 border-black text-xs font-extrabold flex items-center justify-center font-mono shrink-0">
                              {step.stepNumber}
                            </div>
                            <div className="font-display font-extrabold text-base text-black">
                              {step.title}
                            </div>
                          </div>

                          {step.imageUrls.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pl-0 sm:pl-10">
                              {step.imageUrls.slice(0, 3).map((imgUrl, idx) => (
                                <img
                                  key={idx}
                                  src={imgUrl}
                                  alt={`${step.title} photo ${idx + 1}`}
                                  width={320}
                                  height={180}
                                  className="w-full h-32 object-cover border-2 border-black rounded-lg bg-[#f4f4f5]"
                                  loading="lazy"
                                />
                              ))}
                            </div>
                          )}

                          <ul className="space-y-1.5 pl-0 sm:pl-10 text-xs sm:text-sm text-neutral-800 font-medium">
                            {step.lines.map((line, lIdx) => (
                              <li key={lIdx} className="flex items-start gap-2">
                                <span className="w-1.5 h-1.5 rounded-sm bg-black mt-2 shrink-0" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-4 border-2 border-black rounded-xl bg-[#171e19] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-[#ffe17c]">
                      Source: iFixit Community Repair Manual #{selectedIfixitGuide.guideId}
                    </div>
                    <div className="text-xs text-[#b7c6c2] mt-0.5">
                      Prefer a local verified fixer to perform this repair for you?
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={selectedIfixitGuide.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nb-btn h-10 px-4 bg-white text-black text-xs font-extrabold rounded-lg inline-flex items-center gap-1.5"
                    >
                      <span>View on iFixit</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIfixitGuide(null);
                        onSelectAppliance(APPLIANCES_DATABASE[0]);
                      }}
                      className="nb-btn h-10 px-4 bg-[#ffe17c] text-black text-xs font-extrabold rounded-lg"
                    >
                      Request Fixer Help
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

