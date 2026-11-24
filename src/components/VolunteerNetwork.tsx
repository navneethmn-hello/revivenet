import React, { useMemo, useState } from 'react';
import {
  AdminPlatformConfig,
  ApplianceCategory,
  ProviderTier,
  RepairTicket,
  Technician,
} from '../types';
import { CATEGORIES_CONFIG } from '../utils/repairDatabase';
import { DEFAULT_ADMIN_CONFIG, matchProvidersWeighted } from '../utils/repairLogic';
import { useAuth } from '../firebase/authContext';
import { navigateTo } from '../utils/router';
import type { LoadState } from '../utils/store';
import {
  Search,
  MapPin,
  Star,
  ShieldCheck,
  Phone,
  ArrowRight,
  CheckCircle2,
  Award,
  Plus,
  X,
  Building2,
  HeartHandshake,
  Clock,
  AlertTriangle,
  RefreshCw,
  FileCheck,
} from 'lucide-react';

interface VolunteerNetworkProps {
  technicians: Technician[];
  tickets?: RepairTicket[];
  providersState?: LoadState;
  platformConfig?: AdminPlatformConfig;
  onRetryProviders?: () => void;
  onSelectFixerForBooking: (tech: Technician) => void;
  onRegisterVolunteer?: (profile: Omit<Technician, 'id'>) => Promise<Technician>;
}

const PAGE_SIZE = 20;

export const VolunteerNetwork: React.FC<VolunteerNetworkProps> = ({
  technicians,
  tickets = [],
  providersState = 'loaded',
  platformConfig = DEFAULT_ADMIN_CONFIG,
  onRetryProviders,
  onSelectFixerForBooking,
  onRegisterVolunteer,
}) => {
  const { userProfile } = useAuth();
  const [selectedTier, setSelectedTier] = useState<ProviderTier | 'all'>('all');
  const [selectedCategory, setSelectedCategory] = useState<ApplianceCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  // Sec 6.7 Verification Application modal
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [regName, setRegName] = useState(userProfile?.displayName || '');
  const [regBusiness, setRegBusiness] = useState('');
  const [regTier, setRegTier] = useState<ProviderTier>('volunteer');
  const [regSkills, setRegSkills] = useState<ApplianceCategory[]>([
    'climate_airflow',
    'kitchen_electronics',
  ]);
  const [regRepairModes, setRegRepairModes] = useState<('drop_off' | 'home_visit' | 'remote_guidance')[]>([
    'drop_off',
  ]);
  const [regAddress, setRegAddress] = useState('Indiranagar, Bengaluru');
  const [regPhone, setRegPhone] = useState('+91 98450 ');
  const [regRadius, setRegRadius] = useState<number>(10);
  const [regBaseFee, setRegBaseFee] = useState<number>(0);
  const [regBadge, setRegBadge] = useState('Community Fixer');
  const [regDocType, setRegDocType] = useState<'identity' | 'certificates' | 'affiliation'>('identity');
  const [regDocReference, setRegDocReference] = useState('');
  const [regAvailability, setRegAvailability] = useState<
    'Available Today' | 'Next Day' | 'Weekend Cafe'
  >('Available Today');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  const isProviderRole =
    userProfile &&
    (userProfile.activeRole === 'volunteer' ||
      userProfile.activeRole === 'independent_pro' ||
      userProfile.activeRole === 'organisation');

  const myProviderRecord = useMemo(() => {
    if (!userProfile) return undefined;
    return technicians.find(
      (t) =>
        t.id === userProfile.uid ||
        t.name.toLowerCase() === userProfile.displayName.toLowerCase()
    );
  }, [technicians, userProfile]);

  const matchingOpenRequests = useMemo(() => {
    if (!isProviderRole || !myProviderRecord || !myProviderRecord.verified) return [];
    const openTickets = tickets.filter((t) =>
      ['submitted', 'offered', 'awaiting_volunteer', 'triage'].includes(t.status)
    );
    return openTickets
      .map((t) => {
        const ranked = matchProvidersWeighted(
          [myProviderRecord],
          t.category,
          'all',
          platformConfig.defaultMaxRadiusKm,
          t.applianceId,
          platformConfig.hardGatedAppliances,
          platformConfig.matchWeights
        );
        if (ranked.length === 0) return null;
        return {
          ticket: t,
          score: ranked[0].matchScore || 80,
          reasons: ranked[0].matchReasons || [],
        };
      })
      .filter((x): x is { ticket: RepairTicket; score: number; reasons: string[] } => Boolean(x))
      .sort((a, b) => b.score - a.score);
  }, [isProviderRole, myProviderRecord, tickets, platformConfig]);

  const filteredTechnicians = useMemo(() => {
    return technicians.filter((tech) => {
      if (tech.active === false) return false;
      if (selectedTier !== 'all' && tech.tier !== selectedTier) return false;
      if (selectedCategory !== 'all' && !tech.skills.includes(selectedCategory)) return false;
      if (verifiedOnly && !tech.verified) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      return (
        tech.name.toLowerCase().includes(q) ||
        (tech.businessName && tech.businessName.toLowerCase().includes(q)) ||
        tech.address.toLowerCase().includes(q) ||
        (tech.badge && tech.badge.toLowerCase().includes(q))
      );
    });
  }, [technicians, selectedTier, selectedCategory, verifiedOnly, searchQuery]);

  const paginatedTechs = filteredTechnicians.slice(0, visibleCount);

  const volunteerCount = technicians.filter((t) => t.tier === 'volunteer').length;
  const proCount = technicians.filter((t) => t.tier === 'independent_pro').length;
  const cafeCount = technicians.filter((t) => t.tier === 'repair_cafe').length;
  const verifiedCount = technicians.filter((t) => t.verified).length;

  const toggleSkill = (cat: ApplianceCategory) => {
    setRegSkills((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleMode = (mode: 'drop_off' | 'home_visit' | 'remote_guidance') => {
    setRegRepairModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode]
    );
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || regSkills.length === 0) return;

    setIsSubmitting(true);
    const tierLabel =
      regTier === 'volunteer'
        ? 'Community Volunteer / Hobbyist'
        : regTier === 'repair_cafe'
        ? 'NGO / Community Repair Cafe'
        : 'Independent Local Pro';

    // Sec 6.7: Always submit with verified: false, verificationStatus: 'pending'
    const newProfile: Omit<Technician, 'id'> = {
      name: regName.trim(),
      businessName: regBusiness.trim() || undefined,
      tier: regTier,
      tierLabel,
      rating: 5.0,
      reviewsCount: 0,
      completedRepairs: 0,
      skills: regSkills,
      repairModes: regRepairModes.length > 0 ? regRepairModes : ['drop_off'],
      serviceRadiusKm: Number(regRadius),
      distanceKm: 1.0,
      address: regAddress.trim(),
      baseFee: regTier === 'volunteer' || regTier === 'repair_cafe' ? 0 : Number(regBaseFee),
      phone: regPhone.trim(),
      badge: 'Pending Admin Verification',
      verified: false,
      verificationStatus: 'pending',
      electricallyQualified: false,
      evidenceDocs: [`${regDocType.toUpperCase()}: ${regDocReference.trim() || 'Uploaded evidence'}`],
      availability: regAvailability,
      lat: userProfile?.homeLat || 12.9716,
      lng: userProfile?.homeLng || 77.6412,
    };

    if (onRegisterVolunteer) {
      await onRegisterVolunteer(newProfile);
    }

    setIsSubmitting(false);
    setShowRegisterModal(false);
    setPendingNotice(
      `Application submitted for ${newProfile.name}. Status: PENDING ADMIN VERIFICATION — you cannot accept repair requests until an administrator approves your credentials.`
    );
    setRegDocReference('');
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
              Three-Tier Verified Community Network
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter text-black">
              Volunteers, Pros &amp; Repair Cafes
            </h1>
            <p className="text-sm sm:text-base text-neutral-700 font-medium mt-2 max-w-2xl">
              Connect with vetted community volunteers offering free repair help, certified independent professionals for high-voltage appliances, and weekend repair cafes.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowRegisterModal(true)}
            className="h-12 px-5 bg-black text-[#ffe17c] hover:bg-[#171e19] text-xs sm:text-sm font-extrabold uppercase tracking-wider rounded-xl nb-btn flex items-center gap-2 self-start md:self-auto shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Apply As Fixer / Volunteer</span>
          </button>
        </div>

        {/* Sec 6.7 Pending Verification Alert */}
        {(pendingNotice || myProviderRecord?.verificationStatus === 'pending') && (
          <div className="p-4 bg-[#ffe17c] border-2 border-black rounded-xl mb-6 flex items-center justify-between gap-3 nb-shadow-sm">
            <div className="flex items-center gap-3 text-xs font-extrabold text-black">
              <Clock className="w-5 h-5 shrink-0" />
              <span>
                {pendingNotice ||
                  'Your provider profile is PENDING ADMIN VERIFICATION. Verified admins review newest-last (oldest-first queue).'}
              </span>
            </div>
            {pendingNotice && (
              <button
                type="button"
                onClick={() => setPendingNotice(null)}
                className="text-xs font-extrabold underline shrink-0"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* Matching Open Requests Panel for Verified Signed-in Providers */}
        {isProviderRole && myProviderRecord?.verified && (
          <div className="bg-[#171e19] text-white border-2 border-black rounded-2xl p-6 mb-8 nb-shadow-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#ffe17c]">
                  Provider Radar · Open Requests Matching Your Skills
                </div>
                <h2 className="font-display font-extrabold text-2xl text-white">
                  {matchingOpenRequests.length} Compatible Requests Nearby
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('fixer_portal')}
                className="nb-btn h-10 px-4 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl flex items-center gap-1.5 self-start sm:self-auto"
              >
                <span>Open Full Workbench</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {matchingOpenRequests.length === 0 ? (
              <p className="text-xs text-[#b7c6c2] font-medium">
                No unmatched open requests within your {myProviderRecord.serviceRadiusKm || 15} km radius right now.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {matchingOpenRequests.slice(0, 6).map(({ ticket, score, reasons }) => (
                  <div
                    key={ticket.id}
                    className="bg-white text-black border-2 border-black rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[10px] font-mono font-extrabold bg-[#ffe17c] border border-black px-2 py-0.5 rounded">
                          {ticket.ticketNumber}
                        </span>
                        <span className="text-[10px] font-extrabold bg-[#b7c6c2] border border-black px-2 py-0.5 rounded">
                          {score}% Fit
                        </span>
                      </div>
                      <div className="font-display font-extrabold text-base text-black">
                        {ticket.applianceName} · {ticket.symptomName}
                      </div>
                      <div className="text-xs text-neutral-700 font-medium mt-0.5">
                        {ticket.locality || ticket.consumerAddress}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {reasons.map((r) => (
                          <span
                            key={r}
                            className="text-[10px] font-bold bg-[#f4f4f5] border border-black px-1.5 py-0.5 rounded"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateTo('repair_detail', ticket.id)}
                      className="nb-btn h-9 px-3 bg-black text-[#ffe17c] text-xs font-extrabold rounded-lg flex items-center justify-center gap-1.5"
                    >
                      <span>Inspect &amp; Submit Offer</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4-Stat Ecosystem Ribbon */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-white border-2 border-black rounded-2xl p-4 nb-shadow-sm flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#b7c6c2] border-2 border-black flex items-center justify-center shrink-0">
              <HeartHandshake className="w-6 h-6 text-black" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600">
                Community Volunteers
              </div>
              <div className="font-display text-2xl font-extrabold text-black font-mono">
                {volunteerCount} Fixers
              </div>
              <div className="text-[10px] text-neutral-700 font-bold">Free &amp; Barter Labor</div>
            </div>
          </div>

          <div className="bg-white border-2 border-black rounded-2xl p-4 nb-shadow-sm flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-white border-2 border-black flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-black" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600">
                Independent Local Pros
              </div>
              <div className="font-display text-2xl font-extrabold text-black font-mono">
                {proCount} Techs
              </div>
              <div className="text-[10px] text-neutral-700 font-bold">High-Voltage Certified</div>
            </div>
          </div>

          <div className="bg-white border-2 border-black rounded-2xl p-4 nb-shadow-sm flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#ffe17c] border-2 border-black flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6 text-black" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600">
                NGOs &amp; Repair Cafes
              </div>
              <div className="font-display text-2xl font-extrabold text-black font-mono">
                {cafeCount} Hubs
              </div>
              <div className="text-[10px] text-neutral-700 font-bold">Weekend Group Workshops</div>
            </div>
          </div>

          <div className="bg-white border-2 border-black rounded-2xl p-4 nb-shadow-sm flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#171e19] text-[#ffe17c] border-2 border-black flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600">
                Verified Credentials
              </div>
              <div className="font-display text-2xl font-extrabold text-black font-mono">
                {verifiedCount} Verified
              </div>
              <div className="text-[10px] text-neutral-700 font-bold">Admin-Vetted Fixers</div>
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-white border-2 border-black rounded-2xl p-5 mb-8 flex flex-col lg:flex-row gap-4 items-center justify-between nb-shadow-sm">
          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-black absolute left-3.5 top-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, neighborhood, skill..."
              className="w-full h-11 pl-10 pr-3 text-xs sm:text-sm font-medium bg-[#f4f4f5] border-2 border-black rounded-xl focus:bg-white focus:outline-none text-black"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full lg:w-auto pb-1 lg:pb-0">
            <button
              type="button"
              onClick={() => setSelectedTier('all')}
              className={`px-3 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                selectedTier === 'all'
                  ? 'bg-[#171e19] text-[#ffe17c]'
                  : 'bg-white text-black hover:bg-[#ffe17c]'
              }`}
            >
              All Tiers ({technicians.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedTier('volunteer')}
              className={`px-3 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                selectedTier === 'volunteer'
                  ? 'bg-[#171e19] text-[#ffe17c]'
                  : 'bg-[#b7c6c2] text-black hover:bg-[#ffe17c]'
              }`}
            >
              Volunteers (Free)
            </button>
            <button
              type="button"
              onClick={() => setSelectedTier('independent_pro')}
              className={`px-3 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                selectedTier === 'independent_pro'
                  ? 'bg-[#171e19] text-[#ffe17c]'
                  : 'bg-white text-black hover:bg-[#ffe17c]'
              }`}
            >
              Local Pros
            </button>
            <button
              type="button"
              onClick={() => setSelectedTier('repair_cafe')}
              className={`px-3 py-2 text-xs font-extrabold rounded-xl border-2 border-black transition-colors whitespace-nowrap ${
                selectedTier === 'repair_cafe'
                  ? 'bg-[#171e19] text-[#ffe17c]'
                  : 'bg-[#ffe17c] text-black hover:bg-white'
              }`}
            >
              Repair Cafes
            </button>
          </div>

          <div className="flex items-center gap-3 w-full lg:w-auto">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as any)}
              className="h-11 px-3 text-xs font-extrabold bg-[#f4f4f5] border-2 border-black rounded-xl focus:bg-white focus:outline-none text-black w-full sm:w-auto"
            >
              <option value="all">All Skill Categories</option>
              {CATEGORIES_CONFIG.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setVerifiedOnly(!verifiedOnly)}
              className={`h-11 px-3 text-xs font-extrabold rounded-xl border-2 border-black whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                verifiedOnly ? 'bg-black text-[#ffe17c]' : 'bg-white text-black hover:bg-[#f4f4f5]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Verified Only</span>
            </button>
          </div>
        </div>

        {/* 4-STATE: LOADING */}
        {providersState === 'loading' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white border-2 border-black rounded-2xl p-6 h-72 animate-pulse space-y-4"
              >
                <div className="h-5 w-1/3 bg-neutral-200 rounded" />
                <div className="h-8 w-2/3 bg-neutral-200 rounded" />
                <div className="h-24 w-full bg-neutral-100 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* 4-STATE: ERROR */}
        {providersState === 'error' && (
          <div className="bg-white border-2 border-black rounded-2xl p-10 text-center nb-shadow-sm">
            <AlertTriangle className="w-8 h-8 text-black mx-auto mb-2" />
            <div className="font-display font-extrabold text-xl text-black">
              Could not load provider directory
            </div>
            {onRetryProviders && (
              <button
                type="button"
                onClick={onRetryProviders}
                className="nb-btn mt-4 h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl inline-flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* 4-STATE: EMPTY OR LOADED */}
        {providersState === 'loaded' && (
          <>
            {filteredTechnicians.length === 0 ? (
              <div className="p-12 text-center bg-white border-2 border-black rounded-2xl text-black font-bold text-sm nb-shadow-sm">
                No providers found matching your filters. Try expanding your tier filter or clearing search.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {paginatedTechs.map((tech) => {
                    const isVolunteer = tech.tier === 'volunteer';
                    const isCafe = tech.tier === 'repair_cafe';

                    return (
                      <div
                        key={tech.id}
                        className="bg-white border-2 border-black rounded-2xl p-6 flex flex-col justify-between nb-shadow-sm hover:-translate-y-1 transition-transform"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-4">
                            <span
                              className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md border-2 border-black ${
                                isVolunteer
                                  ? 'bg-[#b7c6c2] text-black'
                                  : isCafe
                                  ? 'bg-[#ffe17c] text-black'
                                  : 'bg-white text-black'
                              }`}
                            >
                              {tech.tierLabel}
                            </span>

                            {tech.verified ? (
                              <span className="flex items-center gap-1 text-[11px] font-extrabold text-black bg-[#ffe17c] border border-black px-2 py-0.5 rounded-md">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Verified</span>
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-[11px] font-extrabold text-black bg-amber-100 border border-black px-2 py-0.5 rounded-md">
                                <Clock className="w-3.5 h-3.5" />
                                <span>{tech.verificationStatus || 'Pending'}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3.5 mb-3">
                            <div
                              className={`w-12 h-12 rounded-xl border-2 border-black flex items-center justify-center font-display font-extrabold text-xl text-black shrink-0 ${
                                isVolunteer
                                  ? 'bg-[#b7c6c2]'
                                  : isCafe
                                  ? 'bg-[#ffe17c]'
                                  : 'bg-[#f4f4f5]'
                              }`}
                            >
                              {tech.name[0]}
                            </div>
                            <div>
                              <h3 className="font-display font-extrabold text-xl text-black leading-tight">
                                {tech.name}
                              </h3>
                              {tech.businessName && (
                                <div className="text-xs text-neutral-700 font-medium">
                                  {tech.businessName}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="text-xs text-black flex items-center gap-3 py-2 border-y-2 border-black mb-4 font-bold flex-wrap">
                            <span className="flex items-center">
                              <Star className="w-3.5 h-3.5 fill-[#ffbc2e] text-[#ffbc2e] mr-1" />
                              {tech.rating} ({tech.completedRepairs ?? tech.reviewsCount} repairs)
                            </span>
                            <span>·</span>
                            <span className="flex items-center gap-1 text-neutral-800">
                              <MapPin className="w-3.5 h-3.5 text-black" />
                              {tech.distanceKm} km away
                            </span>
                            <span>·</span>
                            <span className="text-neutral-700">{tech.availability}</span>
                          </div>

                          <div className="text-xs text-neutral-700 font-medium mb-3">
                            <strong className="text-black">Area:</strong> {tech.address}
                          </div>

                          {tech.electricallyQualified && (
                            <div className="mb-3">
                              <span className="text-[11px] font-extrabold bg-[#171e19] text-[#ffe17c] border border-black px-2.5 py-0.5 rounded-md inline-block">
                                HV Electrically Qualified
                              </span>
                            </div>
                          )}

                          <div className="mb-6">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-600 mb-2">
                              Supported Categories
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {tech.skills.map((skillId) => {
                                const cat = CATEGORIES_CONFIG.find((c) => c.id === skillId);
                                return (
                                  <span
                                    key={skillId}
                                    className="px-2 py-0.5 bg-white border border-black rounded-md text-[11px] font-bold text-black"
                                  >
                                    {cat?.name || skillId}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="pt-4 border-t-2 border-black flex items-center justify-between gap-3">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                              Service Fee
                            </div>
                            <div className="font-display text-xl font-extrabold font-mono text-black">
                              {tech.baseFee === 0 ? 'FREE' : `₹${tech.baseFee} Base`}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {tech.phone && (
                              <a
                                href={`tel:${tech.phone}`}
                                className="w-10 h-10 bg-white hover:bg-[#ffe17c] border-2 border-black rounded-xl flex items-center justify-center text-black transition-colors"
                                title="Phone Contact"
                              >
                                <Phone className="w-4 h-4" />
                              </a>
                            )}

                            <button
                              type="button"
                              disabled={!tech.verified}
                              onClick={() => onSelectFixerForBooking(tech)}
                              className={`h-10 px-3.5 text-xs font-extrabold uppercase tracking-wider rounded-xl flex items-center gap-1.5 ${
                                tech.verified
                                  ? 'bg-black text-[#ffe17c] hover:bg-[#171e19] nb-btn'
                                  : 'bg-neutral-200 text-neutral-500 border-2 border-neutral-400 cursor-not-allowed'
                              }`}
                            >
                              <span>{tech.verified ? 'Route Ticket' : 'Pending Review'}</span>
                              {tech.verified && <ArrowRight className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {visibleCount < filteredTechnicians.length && (
                  <div className="mt-8 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                      className="nb-btn h-11 px-6 bg-white text-black text-xs font-extrabold rounded-xl"
                    >
                      Load more ({filteredTechnicians.length - visibleCount} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* Sec 6.7 Provider Verification Application Modal */}
        {showRegisterModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="volunteer-modal-title"
            className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl w-full max-w-lg overflow-hidden nb-shadow-xl">
              <div className="px-6 py-4 bg-[#ffe17c] border-b-2 border-black flex items-center justify-between">
                <div>
                  <h2 id="volunteer-modal-title" className="font-display font-extrabold text-xl text-black">
                    Provider Verification Application
                  </h2>
                  <div className="text-xs text-black/80 font-medium">
                    Enters pending review queue · Admin approval required before accepting jobs
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="w-8 h-8 bg-white border-2 border-black rounded-lg flex items-center justify-center text-black"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleRegisterSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                <div>
                  <label className="block text-xs font-extrabold text-black uppercase tracking-wider mb-1">
                    Full Name / Representative
                  </label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g. Meera Krishnan"
                    className="w-full h-11 px-3 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-xl text-black"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-black uppercase tracking-wider mb-1">
                    Workshop / Organisation Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={regBusiness}
                    onChange={(e) => setRegBusiness(e.target.value)}
                    placeholder="e.g. Koramangala Fixers Collective"
                    className="w-full h-11 px-3 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-xl text-black"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-black uppercase tracking-wider mb-1">
                    Provider Tier
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRegTier('volunteer');
                        setRegBaseFee(0);
                      }}
                      className={`p-2.5 text-xs font-extrabold rounded-xl border-2 border-black ${
                        regTier === 'volunteer' ? 'bg-[#b7c6c2] nb-shadow-sm' : 'bg-white'
                      }`}
                    >
                      Volunteer (Free)
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegTier('independent_pro')}
                      className={`p-2.5 text-xs font-extrabold rounded-xl border-2 border-black ${
                        regTier === 'independent_pro' ? 'bg-black text-[#ffe17c] nb-shadow-sm' : 'bg-white'
                      }`}
                    >
                      Local Pro
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRegTier('repair_cafe');
                        setRegBaseFee(0);
                      }}
                      className={`p-2.5 text-xs font-extrabold rounded-xl border-2 border-black ${
                        regTier === 'repair_cafe' ? 'bg-[#ffe17c] nb-shadow-sm' : 'bg-white'
                      }`}
                    >
                      Repair Cafe
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-black uppercase tracking-wider mb-1">
                    Skill Categories
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES_CONFIG.map((c) => {
                      const selected = regSkills.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleSkill(c.id)}
                          className={`p-2 text-left text-xs font-extrabold rounded-xl border-2 border-black ${
                            selected ? 'bg-[#ffe17c] text-black' : 'bg-white text-neutral-700'
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-black uppercase tracking-wider mb-1">
                    Repair Modes Offered
                  </label>
                  <div className="flex gap-2">
                    {[
                      { id: 'drop_off' as const, label: 'Drop-off' },
                      { id: 'home_visit' as const, label: 'Home Visit' },
                      { id: 'remote_guidance' as const, label: 'Remote' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleMode(m.id)}
                        className={`flex-1 py-2 text-xs font-extrabold rounded-xl border-2 border-black ${
                          regRepairModes.includes(m.id) ? 'bg-[#171e19] text-[#ffe17c]' : 'bg-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 bg-[#f4f4f5] border-2 border-black rounded-xl space-y-2.5">
                  <div className="text-xs font-extrabold text-black flex items-center gap-1.5">
                    <FileCheck className="w-4 h-4" />
                    <span>Verification Documents (Sec 6.7)</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['identity', 'certificates', 'affiliation'] as const).map((dt) => (
                      <button
                        key={dt}
                        type="button"
                        onClick={() => setRegDocType(dt)}
                        className={`py-1.5 text-[11px] font-extrabold rounded-lg border-2 border-black capitalize ${
                          regDocType === dt ? 'bg-[#ffe17c] text-black' : 'bg-white'
                        }`}
                      >
                        {dt}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    value={regDocReference}
                    onChange={(e) => setRegDocReference(e.target.value)}
                    placeholder="Document ID / Trade Certificate ref or filename..."
                    className="w-full h-10 px-3 text-xs font-bold bg-white border-2 border-black rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Locality
                    </label>
                    <input
                      type="text"
                      required
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      className="w-full h-10 px-2.5 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Phone
                    </label>
                    <input
                      type="text"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      className="w-full h-10 px-2.5 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Radius (km)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={30}
                      value={regRadius}
                      onChange={(e) => setRegRadius(Number(e.target.value))}
                      className="w-full h-10 px-2.5 text-xs font-mono font-bold bg-[#f4f4f5] border-2 border-black rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Base Service Fee (₹)
                    </label>
                    <input
                      type="number"
                      disabled={regTier === 'volunteer' || regTier === 'repair_cafe'}
                      value={regBaseFee}
                      onChange={(e) => setRegBaseFee(Number(e.target.value))}
                      className="w-full h-10 px-3 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-xl disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-black mb-1">
                      Availability
                    </label>
                    <select
                      value={regAvailability}
                      onChange={(e) => setRegAvailability(e.target.value as any)}
                      className="w-full h-10 px-3 text-xs font-bold bg-[#f4f4f5] border-2 border-black rounded-xl"
                    >
                      <option value="Available Today">Available Today</option>
                      <option value="Next Day">Next Day</option>
                      <option value="Weekend Cafe">Weekend Cafe</option>
                    </select>
                  </div>
                </div>

                <div className="pt-2 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowRegisterModal(false)}
                    className="flex-1 h-11 bg-white text-black text-xs font-extrabold rounded-xl nb-btn"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 h-11 bg-black text-[#ffe17c] hover:bg-[#171e19] text-xs font-extrabold uppercase tracking-wider rounded-xl nb-btn flex items-center justify-center gap-1.5"
                  >
                    <span>{isSubmitting ? 'Submitting...' : 'Submit For Verification'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
