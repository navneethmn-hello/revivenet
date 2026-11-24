import React, { useState } from 'react';
import {
  Wrench,
  Search,
  Layers,
  MapPin,
  ArrowRight,
  LogOut,
  ShieldCheck,
  Zap,
  X,
  Users,
  Bell,
  LayoutDashboard,
  Settings,
  Leaf,
  Check,
} from 'lucide-react';
import { useAuth, UserRole } from '../firebase/authContext';
import { AppNotification } from '../types';
import { navigateTo } from '../utils/router';

interface NavbarProps {
  activeView: string;
  setActiveView: (view: string) => void;
  userMode: 'consumer' | 'fixer';
  setUserMode: (mode: 'consumer' | 'fixer') => void;
  openTriageWizard: (applianceId?: string) => void;
  openTicketsCount: number;
  notifications?: AppNotification[];
  onMarkNotificationRead?: (id: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeView,
  setActiveView,
  userMode,
  setUserMode,
  openTriageWizard,
  openTicketsCount,
  notifications = [],
  onMarkNotificationRead,
}) => {
  const { userProfile, signInWithGoogle, signInWithDemoUser, switchActiveRole, signOut } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeRole = userProfile?.activeRole || userProfile?.role;
  const isProviderRole =
    activeRole === 'volunteer' || activeRole === 'independent_pro' || activeRole === 'organisation';

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#ffe17c] border-b-2 border-black">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-2 lg:gap-4">
          {/* Logo */}
          <button
            onClick={() => setActiveView('home')}
            className="flex items-center gap-2 sm:gap-3 text-left focus:outline-none group shrink-0"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 bg-black text-[#ffe17c] border-2 border-black rounded-lg flex items-center justify-center nb-shadow-sm group-hover:translate-x-[2px] group-hover:translate-y-[2px] transition-transform">
              <Zap className="w-4 h-4 sm:w-5 sm:h-5 fill-[#ffe17c] text-[#ffe17c]" />
            </div>
            <div>
              <span className="font-display font-extrabold text-lg sm:text-xl tracking-tighter text-black block leading-none">
                REVIVE
              </span>
              <span className="hidden min-[400px]:block text-[9px] sm:text-[10px] tracking-widest text-black/80 uppercase font-bold">
                Repair Network
              </span>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 text-xs font-bold text-black min-w-0">
            <button
              onClick={() => setActiveView('home')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                activeView === 'home' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              Services
            </button>
            <button
              onClick={() => setActiveView('database')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                activeView === 'database' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              Repair Hub
            </button>
            <button
              onClick={() => setActiveView('diy')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                activeView === 'diy' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              DIY
            </button>
            <button
              onClick={() => setActiveView('map')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                activeView === 'map' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              Fixers Map
            </button>
            <button
              onClick={() => setActiveView('volunteers')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                activeView === 'volunteers' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              Providers
            </button>
            <button
              onClick={() => setActiveView('parts')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                activeView === 'parts' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              Parts
            </button>
            <button
              onClick={() => setActiveView('logbook')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 ${
                activeView === 'logbook' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              <span>Logbook</span>
              {openTicketsCount > 0 && (
                <span className="px-1.5 py-0.5 bg-white text-black border border-black text-[10px] rounded-md font-mono font-extrabold leading-none">
                  {openTicketsCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveView('impact')}
              className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap hidden lg:inline-block ${
                activeView === 'impact' ? 'bg-black text-[#ffe17c]' : 'hover:bg-black/10 text-black'
              }`}
            >
              Impact
            </button>

            {activeRole === 'admin' && (
              <button
                onClick={() => setActiveView('admin')}
                className={`px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 ${
                  activeView === 'admin'
                    ? 'bg-black text-[#ffe17c]'
                    : 'bg-[#b7c6c2] text-black border-2 border-black'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            )}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Notification Bell */}
            {userProfile && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifDrawer((v) => !v)}
                  aria-label="Notifications"
                  className="w-9 h-9 sm:w-10 sm:h-10 bg-white text-black rounded-xl nb-btn flex items-center justify-center relative"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 sm:w-5 sm:h-5 bg-black text-[#ffe17c] border border-black rounded-md font-mono text-[10px] font-extrabold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifDrawer && (
                  <div className="absolute right-0 mt-2 w-80 bg-white border-2 border-black rounded-2xl nb-shadow-xl z-50 overflow-hidden">
                    <div className="px-4 py-3 bg-[#171e19] text-white border-b-2 border-black flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase tracking-wider">
                        Notifications ({unreadCount} unread)
                      </span>
                      <button onClick={() => setShowNotifDrawer(false)} aria-label="Close notifications">
                        <X className="w-4 h-4 text-[#ffe17c]" />
                      </button>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y-2 divide-black/10">
                      {notifications.length === 0 ? (
                        <div className="p-4 text-xs text-neutral-600 text-center font-medium">
                          No notifications yet.
                        </div>
                      ) : (
                        notifications.slice(0, 8).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              onMarkNotificationRead?.(n.id);
                              setShowNotifDrawer(false);
                              if (n.link) navigateTo(n.link);
                            }}
                            className={`w-full p-3.5 text-left hover:bg-[#ffe17c]/30 transition-colors ${
                              n.read ? 'opacity-70' : 'bg-[#ffe17c]/15'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-black">{n.title}</span>
                              {!n.read && (
                                <span className="w-2 h-2 rounded-full bg-black shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-neutral-700 font-medium mt-0.5">{n.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Account / Sign In Button */}
            {userProfile ? (
              <button
                onClick={() => setShowAuthModal(true)}
                className="flex items-center gap-1.5 h-9 sm:h-10 px-2 sm:px-2.5 bg-white text-black text-xs font-bold rounded-xl nb-btn"
                title="Manage Account, Dashboard & Switch Roles"
              >
                <div className="w-5 h-5 sm:w-6 sm:h-6 bg-[#b7c6c2] border border-black rounded-md flex items-center justify-center text-[10px] font-extrabold text-black">
                  {userProfile.displayName?.[0] || 'U'}
                </div>
                <span className="hidden lg:inline font-bold">
                  {userProfile.displayName?.split(' ')[0]}
                </span>
                <span className="text-[9px] sm:text-[10px] uppercase font-mono font-bold text-black bg-[#ffe17c] border border-black px-1.5 py-0.5 rounded-md">
                  {activeRole === 'independent_pro' ? 'PRO' : activeRole}
                </span>
              </button>
            ) : (
              <button
                onClick={() => setActiveView('login')}
                className="flex items-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3.5 bg-white text-black text-xs font-extrabold rounded-xl nb-btn"
              >
                <span>Sign In</span>
              </button>
            )}

            {/* Radar Quick Toggle */}
            {isProviderRole && (
              <button
                onClick={() => {
                  const nextMode = userMode === 'consumer' ? 'fixer' : 'consumer';
                  setUserMode(nextMode);
                  setActiveView(nextMode === 'fixer' ? 'fixer_portal' : 'dashboard');
                }}
                className="hidden 2xl:flex items-center gap-1.5 h-10 px-3 bg-[#b7c6c2] text-black text-xs font-bold rounded-xl nb-btn"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>{activeView === 'fixer_portal' ? 'Dashboard' : 'Fixer Radar'}</span>
              </button>
            )}

            {/* Primary CTA */}
            <button
              onClick={() => openTriageWizard()}
              className="h-9 sm:h-10 px-2.5 sm:px-3.5 bg-black text-white hover:bg-[#171e19] rounded-xl font-bold text-xs whitespace-nowrap flex items-center gap-1.5 nb-btn"
            >
              <span className="sm:hidden">Diagnose</span>
              <span className="hidden sm:inline">Diagnose &amp; Fix</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#ffe17c]" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#ffe17c] border-t-2 border-black grid grid-cols-5 items-center h-16 pb-safe"
      >
        <button
          onClick={() => setActiveView('home')}
          className={`flex flex-col items-center justify-center py-1 transition-colors ${
            activeView === 'home' ? 'text-black font-extrabold' : 'text-black/70 font-bold'
          }`}
        >
          <Search className="w-5 h-5" />
          <span className="text-[10px] tracking-tight mt-1">Diagnose</span>
        </button>

        <button
          onClick={() => setActiveView('map')}
          className={`flex flex-col items-center justify-center py-1 transition-colors ${
            activeView === 'map' ? 'text-black font-extrabold' : 'text-black/70 font-bold'
          }`}
        >
          <MapPin className="w-5 h-5" />
          <span className="text-[10px] tracking-tight mt-1">Map</span>
        </button>

        <button
          onClick={() => setActiveView('volunteers')}
          className={`flex flex-col items-center justify-center py-1 transition-colors ${
            activeView === 'volunteers' ? 'text-black font-extrabold' : 'text-black/70 font-bold'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px] tracking-tight mt-1">Fixers</span>
        </button>

        <button
          onClick={() => setActiveView('parts')}
          className={`flex flex-col items-center justify-center py-1 transition-colors ${
            activeView === 'parts' ? 'text-black font-extrabold' : 'text-black/70 font-bold'
          }`}
        >
          <Wrench className="w-5 h-5" />
          <span className="text-[10px] tracking-tight mt-1">Parts</span>
        </button>

        <button
          onClick={() => setActiveView(userProfile ? 'dashboard' : 'logbook')}
          className={`flex flex-col items-center justify-center py-1 relative transition-colors ${
            activeView === 'dashboard' || activeView === 'logbook'
              ? 'text-black font-extrabold'
              : 'text-black/70 font-bold'
          }`}
        >
          <div className="relative">
            <Layers className="w-5 h-5" />
            {openTicketsCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 w-4 h-4 bg-black text-[#ffe17c] border border-black text-[9px] rounded-md flex items-center justify-center font-mono font-bold">
                {openTicketsCount}
              </span>
            )}
          </div>
          <span className="text-[10px] tracking-tight mt-1">Dashboard</span>
        </button>
      </nav>

      {/* Account, Navigation & Role Switcher Modal */}
      {showAuthModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-3 sm:p-6"
        >
          <div className="bg-white border-2 border-black rounded-2xl w-full max-w-md overflow-hidden nb-shadow-xl">
            <div className="px-6 py-4 bg-[#ffe17c] border-b-2 border-black flex items-center justify-between">
              <div>
                <h2 id="auth-modal-title" className="font-display font-extrabold text-lg text-black">
                  Account &amp; Role Workspace
                </h2>
                <div className="text-xs text-black/80 font-medium mt-0.5">
                  {userProfile?.displayName} · <strong>{userProfile?.email}</strong>
                </div>
              </div>
              <button
                onClick={() => setShowAuthModal(false)}
                className="w-8 h-8 bg-white border-2 border-black rounded-lg flex items-center justify-center text-black hover:bg-black hover:text-[#ffe17c]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Quick Navigation Tiles */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => {
                    setShowAuthModal(false);
                    setActiveView('dashboard');
                  }}
                  className="p-2.5 bg-[#ffe17c] border-2 border-black rounded-xl text-xs font-extrabold flex flex-col items-center gap-1 nb-btn"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Dashboard</span>
                </button>
                <button
                  onClick={() => {
                    setShowAuthModal(false);
                    setActiveView('impact');
                  }}
                  className="p-2.5 bg-[#b7c6c2] border-2 border-black rounded-xl text-xs font-extrabold flex flex-col items-center gap-1 nb-btn"
                >
                  <Leaf className="w-4 h-4" />
                  <span>Impact</span>
                </button>
                <button
                  onClick={() => {
                    setShowAuthModal(false);
                    setActiveView('settings');
                  }}
                  className="p-2.5 bg-white border-2 border-black rounded-xl text-xs font-extrabold flex flex-col items-center gap-1 nb-btn"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>
              </div>

              {/* Multi-Role Active Mode Switcher */}
              {userProfile && (
                <div className="border-t-2 border-black pt-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-black mb-2">
                    Active Workspace Role
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      ['customer', 'volunteer', 'independent_pro', 'organisation'] as UserRole[]
                    ).map((r) => (
                      <button
                        key={r}
                        onClick={() => {
                          switchActiveRole(r);
                          setUserMode(r === 'customer' ? 'consumer' : 'fixer');
                        }}
                        className={`px-2.5 py-1 border-2 border-black rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                          activeRole === r ? 'bg-black text-[#ffe17c]' : 'bg-white hover:bg-[#f4f4f5]'
                        }`}
                      >
                        {activeRole === r && <Check className="w-3 h-3" />}
                        <span>{r.replace('_', ' ')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Persona / Account Switch */}
              <div className="border-t-2 border-black pt-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-black mb-2">
                  Switch Demo Persona or Sign In
                </div>
                <div className="space-y-2">
                  <button
                    onClick={() => {
                      signInWithGoogle();
                      setShowAuthModal(false);
                    }}
                    className="w-full h-10 bg-[#ffe17c] text-black font-extrabold text-xs rounded-xl nb-btn"
                  >
                    Sign In with Google Account
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => {
                        signInWithDemoUser('customer');
                        setUserMode('consumer');
                        setActiveView('dashboard');
                        setShowAuthModal(false);
                      }}
                      className="p-2 bg-white border-2 border-black rounded-xl text-left text-[11px] font-bold hover:bg-[#ffe17c]"
                    >
                      Priya · Customer
                    </button>
                    <button
                      onClick={() => {
                        signInWithDemoUser('volunteer');
                        setUserMode('fixer');
                        setActiveView('fixer_portal');
                        setShowAuthModal(false);
                      }}
                      className="p-2 bg-white border-2 border-black rounded-xl text-left text-[11px] font-bold hover:bg-[#b7c6c2]"
                    >
                      Ananya · Volunteer
                    </button>
                    <button
                      onClick={() => {
                        signInWithDemoUser('independent_pro');
                        setUserMode('fixer');
                        setActiveView('fixer_portal');
                        setShowAuthModal(false);
                      }}
                      className="p-2 bg-white border-2 border-black rounded-xl text-left text-[11px] font-bold hover:bg-[#ffe17c]"
                    >
                      Ramesh · Local Pro
                    </button>
                    <button
                      onClick={() => {
                        signInWithDemoUser('admin');
                        setActiveView('admin');
                        setShowAuthModal(false);
                      }}
                      className="p-2 bg-[#171e19] text-white border-2 border-black rounded-xl text-left text-[11px] font-bold hover:bg-black"
                    >
                      Navneeth · Admin
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-1 flex gap-2">
                <button
                  onClick={() => {
                    signOut();
                    setShowAuthModal(false);
                    setActiveView('home');
                  }}
                  className="flex-1 py-2.5 text-xs font-bold text-black bg-[#f4f4f5] hover:bg-black hover:text-white border-2 border-black rounded-xl flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
