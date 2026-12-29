import React, { Suspense, lazy, useEffect, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { ApplianceItem, RepairTicket } from './types';
import { useAppStore } from './utils/store';
import { APPLIANCES_DATABASE } from './utils/repairDatabase';
import { navigateTo, useAppRoute } from './utils/router';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { ServiceSilosGrid } from './components/ServiceSilosGrid';
import { DiagnosticWizard } from './components/DiagnosticWizard';
import { Footer } from './components/Footer';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { AuthProvider, useAuth } from './firebase/authContext';

const RepairabilityHub = lazy(() =>
  import('./components/RepairabilityHub').then((m) => ({ default: m.RepairabilityHub }))
);
const DIYLibrary = lazy(() =>
  import('./components/DIYLibrary').then((m) => ({ default: m.DIYLibrary }))
);
const LocalFixerMap = lazy(() =>
  import('./components/LocalFixerMap').then((m) => ({ default: m.LocalFixerMap }))
);
const ConsumerLogbook = lazy(() =>
  import('./components/ConsumerLogbook').then((m) => ({ default: m.ConsumerLogbook }))
);
const PassportVerifyPage = lazy(() =>
  import('./components/ConsumerLogbook').then((m) => ({ default: m.PassportVerifyPage }))
);
const FixerPortal = lazy(() =>
  import('./components/FixerPortal').then((m) => ({ default: m.FixerPortal }))
);
const SparePartsExchange = lazy(() =>
  import('./components/SparePartsExchange').then((m) => ({ default: m.SparePartsExchange }))
);
const AdminConsole = lazy(() =>
  import('./components/AdminConsole').then((m) => ({ default: m.AdminConsole }))
);
const VolunteerNetwork = lazy(() =>
  import('./components/VolunteerNetwork').then((m) => ({ default: m.VolunteerNetwork }))
);
const AuthPage = lazy(() =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const RepairRequestDetail = lazy(() =>
  import('./components/RepairRequestDetail').then((m) => ({ default: m.RepairRequestDetail }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const ImpactPage = lazy(() =>
  import('./components/ImpactPage').then((m) => ({ default: m.ImpactPage }))
);
const SettingsPage = lazy(() =>
  import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const NotFound = lazy(() =>
  import('./components/NotFound').then((m) => ({ default: m.NotFound }))
);
import {
  ArrowRight,
  CheckCircle2,
  Check,
  X,
  Star,
  Lock,
} from 'lucide-react';

const PROTECTED_VIEWS = new Set([
  'parts',
  'dashboard',
  'settings',
  'logbook',
  'repair_detail',
  'volunteers',
  'fixer_portal',
  'admin',
]);

function AppContent() {
  const { userProfile, loading: authLoading } = useAuth();
  const route = useAppRoute();

  const {
    tickets,
    parts,
    technicians,
    notifications,
    conductReports,
    repairSessions,
    platformConfig,
    ticketsState,
    partsState,
    providersState,
    retryLoad,
    addTicket,
    updateTicketStatus,
    submitOffer,
    acceptOffer,
    sendMessage,
    acceptTicketAtomic,
    completeTicket,
    markUnrepairable,
    confirmCustomerTicket,
    disputeTicket,
    addSparePart,
    reservePart,
    approveReservation,
    confirmCollection,
    releasePart,
    addVolunteerProfile,
    verifyProviderDecision,
    reportConduct,
    resolveConductReport,
    createRepairSession,
    markNotificationRead,
    updatePlatformConfig,
  } = useAppStore();

  const [userMode, setUserMode] = useState<'consumer' | 'fixer'>('consumer');
  const [wizardAppliance, setWizardAppliance] = useState<ApplianceItem | null>(null);
  const [wizardSymptomId, setWizardSymptomId] = useState<string | undefined>(undefined);
  const [activeGuideId, setActiveGuideId] = useState<string | undefined>(undefined);
  const [successToast, setSuccessToast] = useState<{
    message: string;
    ticket: RepairTicket;
  } | null>(null);

  // Sec 4: Protected Route Auth Guard — redirect signed-out visitors to /login?next=<path>
  const requiresAuth = PROTECTED_VIEWS.has(route.view);
  useEffect(() => {
    if (!authLoading && requiresAuth && !userProfile) {
      navigateTo(`/login?next=${encodeURIComponent(route.path)}`, undefined, true);
    }
  }, [authLoading, requiresAuth, userProfile, route.path]);

  const handleSetView = (viewOrPath: string, paramId?: string) => {
    navigateTo(viewOrPath, paramId);
  };

  const openTriageWizard = (applianceId?: string, symptomId?: string) => {
    const target = applianceId
      ? APPLIANCES_DATABASE.find((a) => a.id === applianceId)
      : APPLIANCES_DATABASE[0];

    if (target) {
      setWizardAppliance(target);
      setWizardSymptomId(symptomId);
    }
  };

  const handleBookSuccess = (ticket: RepairTicket) => {
    setWizardAppliance(null);
    setWizardSymptomId(undefined);
    setSuccessToast({
      message: `Repair request logged for ${ticket.applianceName}. Ticket: ${ticket.ticketNumber}`,
      ticket,
    });
    navigateTo('repair_detail', ticket.id);
  };

  const handleOpenDIYGuide = (guideId: string) => {
    setWizardAppliance(null);
    setActiveGuideId(guideId);
    navigateTo('diy');
  };

  // Check role guards for authenticated views
  const activeRole = userProfile?.activeRole || 'customer';
  const isWrongRoleForAdmin = route.view === 'admin' && userProfile && activeRole !== 'admin';
  const isWrongRoleForRadar =
    route.view === 'fixer_portal' &&
    userProfile &&
    !['volunteer', 'independent_pro', 'organisation', 'admin'].includes(activeRole);

  return (
    <div className="min-h-screen bg-white text-black flex flex-col selection:bg-black selection:text-[#ffe17c]">
      <PWAInstallBanner />

      <Navbar
        activeView={route.view}
        setActiveView={handleSetView}
        userMode={userMode}
        setUserMode={setUserMode}
        openTriageWizard={() => openTriageWizard('mixer_grinder')}
        openTicketsCount={
          tickets.filter(
            (t) => !['repaired', 'completed', 'customer_confirmed', 'closed'].includes(t.status)
          ).length
        }
        notifications={notifications}
        onMarkNotificationRead={markNotificationRead}
      />

      {successToast && (
        <div className="bg-[#171e19] text-white px-4 py-3 border-b-2 border-black">
          <div className="max-w-7xl mx-auto flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#ffe17c] shrink-0" />
              <span>
                <strong className="text-[#ffe17c]">Success:</strong> {successToast.message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessToast(null)}
              className="text-[#b7c6c2] hover:text-[#ffe17c] text-xs underline font-bold"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* Hold protected routes with skeleton while Firebase auth resolves */}
        {requiresAuth && (authLoading || !userProfile) ? (
          <div className="py-16 bg-[#f4f4f5] min-h-[75vh] px-4">
            <div className="max-w-5xl mx-auto space-y-4">
              <div className="h-12 w-64 bg-white border-2 border-black rounded-xl animate-pulse" />
              <div className="h-64 w-full bg-white border-2 border-black rounded-2xl animate-pulse" />
            </div>
          </div>
        ) : isWrongRoleForAdmin || isWrongRoleForRadar ? (
          <div className="py-16 bg-[#f4f4f5] min-h-[75vh] px-4">
            <div className="max-w-lg mx-auto bg-white border-2 border-black rounded-2xl p-8 text-center nb-shadow-xl space-y-4">
              <div className="w-14 h-14 bg-[#ffe17c] border-2 border-black rounded-2xl flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7 text-black" />
              </div>
              <h1 className="font-display font-extrabold text-3xl text-black">No Access</h1>
              <p className="text-xs sm:text-sm text-neutral-700 font-medium">
                {isWrongRoleForAdmin
                  ? 'Platform Administration Console is strictly restricted to administrator accounts.'
                  : 'Technician & Volunteer Workbench requires an active Volunteer, Independent Pro, or Organisation role.'}
              </p>
              <div className="flex flex-wrap gap-3 justify-center pt-2">
                <button
                  type="button"
                  onClick={() => navigateTo('dashboard')}
                  className="nb-btn h-11 px-5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl"
                >
                  Go to My Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('settings')}
                  className="nb-btn h-11 px-5 bg-white text-black text-xs font-extrabold rounded-xl"
                >
                  Switch Role in Settings
                </button>
              </div>
            </div>
          </div>
        ) : (
          <motion.div
            key={`${route.view}:${route.paramId || ''}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
          >
          <Suspense
            fallback={
              <div className="py-16 bg-[#f4f4f5] min-h-[70vh] px-4">
                <div className="max-w-5xl mx-auto space-y-4">
                  <div className="h-10 w-56 bg-white border-2 border-black rounded-xl" />
                  <div className="h-64 w-full bg-white border-2 border-black rounded-2xl" />
                </div>
              </div>
            }
          >
            {/* PUBLIC: HOME */}
            {route.view === 'home' && (
              <div>
                <HeroSection
                  tickets={tickets}
                  technicians={technicians}
                  parts={parts}
                  onSelectAppliance={(app, symId) => {
                    setWizardAppliance(app);
                    setWizardSymptomId(symId);
                  }}
                />

                <div aria-hidden="true" className="nb-divider border-b-2 border-black" />

                <section className="py-16 bg-white">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-2xl mx-auto mb-12">
                      <div className="inline-block px-3 py-1 bg-[#b7c6c2] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
                        Why Revive Network
                      </div>
                      <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter text-black">
                        End The Throwaway Cycle
                      </h2>
                      <p className="text-sm sm:text-base text-neutral-700 font-medium mt-2">
                        Most household electronics fail from a ₹60 capacitor or ₹150 carbon brush—yet end up in landfills.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="bg-[#f4f4f5] border-2 border-dashed border-neutral-400 rounded-3xl p-7 opacity-75">
                        <div className="inline-block px-3 py-1 bg-white border-2 border-neutral-400 rounded-full text-xs font-extrabold uppercase tracking-wider text-neutral-700 mb-4">
                          The Old Way · Landfill Default
                        </div>
                        <h3 className="font-display font-extrabold text-2xl text-black mb-4">
                          Blind Replacement &amp; E-Waste
                        </h3>
                        <ul className="space-y-3.5 text-sm font-bold text-neutral-800">
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-neutral-300 border border-neutral-500 flex items-center justify-center shrink-0 mt-0.5">
                              <X className="w-4 h-4 text-black" />
                            </span>
                            <span>Zero visibility into whether a ₹200 part can save a ₹15,000 appliance</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-neutral-300 border border-neutral-500 flex items-center justify-center shrink-0 mt-0.5">
                              <X className="w-4 h-4 text-black" />
                            </span>
                            <span>Unverified technicians with opaque pricing and multi-week part delays</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-neutral-300 border border-neutral-500 flex items-center justify-center shrink-0 mt-0.5">
                              <X className="w-4 h-4 text-black" />
                            </span>
                            <span>Dangerous DIY guesswork on high-voltage microwaves and water geysers</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-neutral-300 border border-neutral-500 flex items-center justify-center shrink-0 mt-0.5">
                              <X className="w-4 h-4 text-black" />
                            </span>
                            <span>No verifiable service history or resale proof for repaired devices</span>
                          </li>
                        </ul>
                      </div>

                      <div className="bg-[#ffe17c] border-2 border-black rounded-3xl p-7 nb-shadow-lg">
                        <div className="inline-block px-3 py-1 bg-white border-2 border-black rounded-full text-xs font-extrabold uppercase tracking-wider text-black mb-4">
                          The Revive Way · Digital Triage
                        </div>
                        <h3 className="font-display font-extrabold text-2xl text-black mb-4">
                          Instant Triage &amp; Verified Fixers
                        </h3>
                        <ul className="space-y-3.5 text-sm font-bold text-black">
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-black text-[#ffe17c] border border-black flex items-center justify-center shrink-0 mt-0.5">
                              <Check className="w-4 h-4" />
                            </span>
                            <span>Symptom-level cost-benefit calculator comparing part + labor vs. new retail</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-black text-[#ffe17c] border border-black flex items-center justify-center shrink-0 mt-0.5">
                              <Check className="w-4 h-4" />
                            </span>
                            <span>Local salvaged spare-parts exchange with donor approval &amp; 48h holds</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-black text-[#ffe17c] border border-black flex items-center justify-center shrink-0 mt-0.5">
                              <Check className="w-4 h-4" />
                            </span>
                            <span>Deterministic safety gating routing lethal-voltage units strictly to pros</span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-md bg-black text-[#ffe17c] border border-black flex items-center justify-center shrink-0 mt-0.5">
                              <Check className="w-4 h-4" />
                            </span>
                            <span>Tamper-evident Digital Service Passport with SHA-256 QR verification</span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </section>

                <div aria-hidden="true" className="nb-divider border-t-2 border-black" />

                <ServiceSilosGrid
                  onSelectAppliance={(app) => {
                    setWizardAppliance(app);
                    setWizardSymptomId(undefined);
                  }}
                />

                <div aria-hidden="true" className="nb-divider border-b-2 border-black" />

                <section className="py-16 bg-[#171e19] text-white">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-2xl mx-auto mb-14">
                      <div className="inline-block px-3 py-1 bg-[#272727] border-2 border-[#b7c6c2] rounded-full text-[11px] uppercase tracking-widest text-[#ffe17c] font-extrabold mb-3">
                        How Revive Intercepts The Waste Stream
                      </div>
                      <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter text-white">
                        A 3-Step Digital Triage Architecture
                      </h2>
                    </div>

                    <div className="relative">
                      <div
                        aria-hidden="true"
                        className="hidden md:block absolute top-12 left-[16%] right-[16%] h-1 bg-[#272727]"
                      />
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-10 relative z-10">
                        <div className="flex flex-col items-center text-center">
                          <div className="w-24 h-24 rounded-full bg-[#171e19] border-4 border-[#b7c6c2] flex items-center justify-center font-display font-extrabold text-3xl text-[#b7c6c2] mb-5">
                            01
                          </div>
                          <h3 className="font-display font-extrabold text-xl text-white mb-2">
                            Symptom-Level Cost Engine
                          </h3>
                          <p className="text-xs sm:text-sm text-[#b7c6c2] leading-relaxed mb-5 max-w-xs">
                            Compare parts + labour vs replacement with clear Repair / Consider / Replace thresholds.
                          </p>
                          <button
                            type="button"
                            onClick={() => openTriageWizard('mixer_grinder', 'mg_burnt_smell')}
                            className="px-4 py-2 bg-[#b7c6c2] text-black hover:bg-[#ffe17c] text-xs font-extrabold rounded-xl nb-btn flex items-center gap-1.5"
                          >
                            <span>Try Mixer Diagnostic</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-col items-center text-center">
                          <div className="w-24 h-24 rounded-full bg-[#171e19] border-4 border-[#ffe17c] flex items-center justify-center font-display font-extrabold text-3xl text-[#ffe17c] mb-5">
                            02
                          </div>
                          <h3 className="font-display font-extrabold text-xl text-white mb-2">
                            Salvaged Spare-Parts Exchange
                          </h3>
                          <p className="text-xs sm:text-sm text-[#b7c6c2] leading-relaxed mb-5 max-w-xs">
                            Match bearings, couplers, and belts within local distance with donor approval.
                          </p>
                          <button
                            type="button"
                            onClick={() => navigateTo('parts')}
                            className="px-4 py-2 bg-[#ffe17c] text-black hover:bg-white text-xs font-extrabold rounded-xl nb-btn flex items-center gap-1.5"
                          >
                            <span>Explore Parts Exchange</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-col items-center text-center">
                          <div className="w-24 h-24 rounded-full bg-[#171e19] border-4 border-white flex items-center justify-center font-display font-extrabold text-3xl text-white mb-5">
                            03
                          </div>
                          <h3 className="font-display font-extrabold text-xl text-white mb-2">
                            Weighted Skill-Based Routing
                          </h3>
                          <p className="text-xs sm:text-sm text-[#b7c6c2] leading-relaxed mb-5 max-w-xs">
                            Verified top-5 weighted matching across volunteers, repair cafes, and local pros.
                          </p>
                          <button
                            type="button"
                            onClick={() => navigateTo('map')}
                            className="px-4 py-2 bg-white text-black hover:bg-[#ffe17c] text-xs font-extrabold rounded-xl nb-btn flex items-center gap-1.5"
                          >
                            <span>View Local Fixer Map</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                <div aria-hidden="true" className="nb-divider border-y-2 border-black" />

                <section className="py-16 bg-white">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-2xl mx-auto mb-12">
                      <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
                        Three-Tier Ecosystem
                      </div>
                      <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter text-black">
                        Built For Every Role In Repair
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="bg-[#b7c6c2] border-2 border-black rounded-2xl p-6 flex flex-col justify-between nb-shadow-sm">
                        <div>
                          <span className="inline-block px-3 py-1 bg-white border-2 border-black rounded-full text-[11px] font-extrabold uppercase tracking-wider text-black mb-4">
                            Households &amp; Consumers
                          </span>
                          <h3 className="font-display font-extrabold text-2xl text-black mb-2">
                            Save Up To 85% vs. Buying New
                          </h3>
                          <p className="text-xs sm:text-sm text-black/85 font-medium leading-relaxed mb-6">
                            Run triage diagnostics, compare verified provider offers, and earn cryptographic Service Passports.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigateTo('repair_new')}
                          className="w-full h-11 px-4 bg-white text-black hover:bg-[#ffe17c] text-xs font-extrabold rounded-xl nb-btn flex items-center justify-between"
                        >
                          <span>Diagnose My Appliance</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="bg-[#ffe17c] border-2 border-black rounded-2xl p-6 flex flex-col justify-between nb-shadow-lg">
                        <div>
                          <span className="inline-block px-3 py-1 bg-white border-2 border-black rounded-full text-[11px] font-extrabold uppercase tracking-wider text-black mb-4">
                            Volunteers &amp; Repair Cafes
                          </span>
                          <h3 className="font-display font-extrabold text-2xl text-black mb-2">
                            Community Fixer Radar
                          </h3>
                          <p className="text-xs sm:text-sm text-black/85 font-medium leading-relaxed mb-6">
                            Claim neighborhood requests, coordinate parts pickups, and track verified diversion impact.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigateTo('fixer_portal')}
                          className="w-full h-11 px-4 bg-black text-[#ffe17c] hover:bg-[#171e19] text-xs font-extrabold rounded-xl nb-btn flex items-center justify-between"
                        >
                          <span>Open Fixer Radar</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="bg-[#272727] text-white border-2 border-black rounded-2xl p-6 flex flex-col justify-between nb-shadow-sm">
                        <div>
                          <span className="inline-block px-3 py-1 bg-white border-2 border-black rounded-full text-[11px] font-extrabold uppercase tracking-wider text-black mb-4">
                            Independent Local Pros
                          </span>
                          <h3 className="font-display font-extrabold text-2xl text-white mb-2">
                            High-Voltage &amp; Pro Routing
                          </h3>
                          <p className="text-xs sm:text-sm text-[#b7c6c2] font-medium leading-relaxed mb-6">
                            Receive hard-gated escalations for microwaves, geysers, and white goods directly on the map.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigateTo('map')}
                          className="w-full h-11 px-4 bg-[#ffe17c] text-black hover:bg-white text-xs font-extrabold rounded-xl nb-btn flex items-center justify-between"
                        >
                          <span>View Pro Network</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <div aria-hidden="true" className="nb-divider border-y-2 border-black" />

                <section className="py-16 bg-[#b7c6c2]">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-2xl mx-auto mb-12">
                      <div className="inline-block px-3 py-1 bg-white border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
                        Verified Community Outcomes
                      </div>
                      <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter text-black">
                        Real Repairs. Zero Landfill.
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {[
                        {
                          quote:
                            '"My washing machine showed an OE drain error and a dealer quoted ₹19,500 for a new unit. Revive matched a salvaged 1240J belt and a local pro fixed it for ₹685!"',
                          author: 'Sneha Kapoor',
                          meta: 'Koramangala · Washing Machine',
                          badge: '65 kg saved (Est.)',
                        },
                        {
                          quote:
                            '"Our ceiling fan was grinding loudly. The diagnostic pinpointed a 6201z bearing, reserved it nearby, and a weekend volunteer helped me press it in."',
                          author: 'Arjun Mehta',
                          meta: 'Indiranagar · Ceiling Fan',
                          badge: '₹2,140 saved (Est.)',
                        },
                        {
                          quote:
                            '"When our microwave sparked, Revive blocked DIY steps due to lethal capacitor voltage and routed us to an electrically qualified technician."',
                          author: 'Priya Sundaram',
                          meta: 'Bellandur · Microwave Oven',
                          badge: 'Pro-Gated',
                        },
                      ].map((t, idx) => (
                        <div
                          key={idx}
                          className="bg-white border-2 border-black rounded-tr-3xl rounded-bl-3xl rounded-tl-[2px] rounded-br-[2px] p-6 nb-shadow-sm flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center gap-1 mb-3">
                              {[...Array(5)].map((_, i) => (
                                <Star key={i} className="w-4 h-4 fill-[#ffbc2e] text-[#ffbc2e]" />
                              ))}
                            </div>
                            <p className="text-sm font-bold text-black leading-relaxed mb-4">{t.quote}</p>
                          </div>
                          <div className="pt-3 border-t-2 border-black flex items-center justify-between text-xs">
                            <div>
                              <div className="font-extrabold text-black">{t.author}</div>
                              <div className="text-neutral-600 font-medium">{t.meta}</div>
                            </div>
                            <span className="font-mono font-extrabold bg-[#ffe17c] border border-black px-2 py-0.5 rounded-md">
                              {t.badge}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* PUBLIC: FULL-PAGE TRIAGE (/repair/new) */}
            {route.view === 'repair_new' && (
              <DiagnosticWizard
                appliance={APPLIANCES_DATABASE[0]}
                technicians={technicians}
                parts={parts}
                platformConfig={platformConfig}
                isFullPage
                onClose={() => navigateTo('/')}
                onBookSuccess={handleBookSuccess}
                onOpenDIYGuide={handleOpenDIYGuide}
                createTicket={addTicket}
              />
            )}

            {/* PROTECTED: REPAIR REQUEST DETAIL (/repair/:id) */}
            {route.view === 'repair_detail' && route.paramId && (
              <RepairRequestDetail
                requestId={route.paramId}
                tickets={tickets}
                parts={parts}
                providers={technicians}
                onAcceptOffer={acceptOffer}
                onSubmitOffer={submitOffer}
                onSendMessage={sendMessage}
                onUpdateStatus={updateTicketStatus}
                onCompleteRepair={completeTicket}
                onMarkUnrepairable={markUnrepairable}
                onConfirmRepair={confirmCustomerTicket}
                onDisputeRepair={disputeTicket}
                onReportConduct={reportConduct}
              />
            )}

            {/* PUBLIC: REPAIRABILITY HUB (/hub) */}
            {route.view === 'database' && (
              <RepairabilityHub
                onSelectAppliance={(app, symId) => {
                  setWizardAppliance(app);
                  setWizardSymptomId(symId);
                }}
              />
            )}

            {/* PUBLIC: DIY LIBRARY (/diy) */}
            {route.view === 'diy' && (
              <DIYLibrary
                platformConfig={platformConfig}
                onSelectAppliance={(app) => {
                  setWizardAppliance(app);
                  setWizardSymptomId(undefined);
                }}
                openGuideId={activeGuideId}
                onCloseGuideModal={() => setActiveGuideId(undefined)}
              />
            )}

            {/* PUBLIC: LOCAL FIXER MAP (/fixers) */}
            {route.view === 'map' && (
              <LocalFixerMap
                technicians={technicians}
                onSelectFixerForBooking={(tech) => {
                  const matchingApp = APPLIANCES_DATABASE.find((a) =>
                    tech.skills.includes(a.category)
                  );
                  openTriageWizard(matchingApp?.id || 'ceiling_fan');
                }}
              />
            )}

            {/* PROTECTED: VOLUNTEER & PROVIDER NETWORK (/volunteers) */}
            {route.view === 'volunteers' && (
              <VolunteerNetwork
                technicians={technicians}
                tickets={tickets}
                providersState={providersState}
                platformConfig={platformConfig}
                onRetryProviders={retryLoad}
                onRegisterVolunteer={addVolunteerProfile}
                onSelectFixerForBooking={(tech) => {
                  const matchingApp = APPLIANCES_DATABASE.find((a) =>
                    tech.skills.includes(a.category)
                  );
                  openTriageWizard(matchingApp?.id || 'ceiling_fan');
                }}
              />
            )}

            {/* PROTECTED: SPARE PARTS EXCHANGE (/parts) */}
            {route.view === 'parts' && (
              <SparePartsExchange
                parts={parts}
                partsState={partsState}
                onRetryParts={retryLoad}
                onReservePart={reservePart}
                onAddPart={addSparePart}
                onApproveReservation={approveReservation}
                onConfirmCollection={confirmCollection}
                onReleasePart={releasePart}
                onReportConduct={reportConduct}
              />
            )}

            {/* PROTECTED: CONSUMER LOGBOOK (/logbook) */}
            {route.view === 'logbook' && (
              <ConsumerLogbook
                tickets={tickets}
                ticketsState={ticketsState}
                onRetryTickets={retryLoad}
                onOpenTriage={() => openTriageWizard('mixer_grinder')}
                onUpdateStatus={(ticketId, status) => updateTicketStatus(ticketId, status)}
                onConfirmRepair={(ticketId, rating, feedback, tags) =>
                  confirmCustomerTicket(ticketId, rating, feedback, tags)
                }
              />
            )}

            {/* PUBLIC: QR SERVICE PASSPORT VERIFY (/logbook/:id) */}
            {route.view === 'passport_verify' && route.paramId && (
              <PassportVerifyPage certCode={route.paramId} tickets={tickets} />
            )}

            {/* PUBLIC: IMPACT METHODOLOGY & TOTALS (/impact) */}
            {route.view === 'impact' && <ImpactPage tickets={tickets} parts={parts} />}

            {/* PROTECTED: UNIFIED ROLE DASHBOARD (/dashboard) */}
            {route.view === 'dashboard' && (
              <DashboardView
                tickets={tickets}
                parts={parts}
                technicians={technicians}
                conductReports={conductReports}
                repairSessions={repairSessions}
                onCreateRepairSession={createRepairSession}
                onOpenTriage={() => openTriageWizard('mixer_grinder')}
              />
            )}

            {/* PROTECTED: SETTINGS (/settings) */}
            {route.view === 'settings' && <SettingsPage tickets={tickets} />}

            {/* PROTECTED & ROLE-GUARDED: FIXER RADAR (/radar) */}
            {route.view === 'fixer_portal' && (
              <FixerPortal
                tickets={tickets}
                parts={parts}
                technicians={technicians}
                onUpdateTicketStatus={(ticketId, status, note) =>
                  updateTicketStatus(ticketId, status, note)
                }
                onAcceptTicketAtomic={acceptTicketAtomic}
                onCompleteTicket={completeTicket}
                onMarkUnrepairable={markUnrepairable}
                onAddPart={(part) => addSparePart(part)}
              />
            )}

            {/* PROTECTED & ROLE-GUARDED: ADMIN CONSOLE (/admin) */}
            {route.view === 'admin' && (
              <AdminConsole
                technicians={technicians}
                tickets={tickets}
                parts={parts}
                conductReports={conductReports}
                platformConfig={platformConfig}
                onVerifyProviderDecision={verifyProviderDecision}
                onResolveConductReport={resolveConductReport}
                onSavePlatformConfig={updatePlatformConfig}
              />
            )}

            {/* PUBLIC: LOGIN & SIGNUP (/login, /signup) */}
            {(route.view === 'login' || route.view === 'signup') && (
              <AuthPage mode={route.view} nextPath={route.query.get('next')} />
            )}

            {/* 404 NOT FOUND */}
            {route.view === 'not_found' && <NotFound path={route.path} />}
          </Suspense>
          </motion.div>
        )}
      </main>

      {wizardAppliance && (
        <DiagnosticWizard
          appliance={wizardAppliance}
          initialSymptomId={wizardSymptomId}
          technicians={technicians}
          parts={parts}
          platformConfig={platformConfig}
          onClose={() => {
            setWizardAppliance(null);
            setWizardSymptomId(undefined);
          }}
          onBookSuccess={handleBookSuccess}
          onOpenDIYGuide={handleOpenDIYGuide}
          createTicket={addTicket}
        />
      )}

      <Footer
        setActiveView={handleSetView}
        openTriageWizard={() => openTriageWizard('mixer_grinder')}
      />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </MotionConfig>
  );
}
