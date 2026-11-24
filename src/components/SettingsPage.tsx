import React, { useState } from 'react';
import { RepairTicket } from '../types';
import { useAuth, UserRole } from '../firebase/authContext';
import { navigateTo } from '../utils/router';
import {
  Bell,
  CheckCircle2,
  Download,
  Lock,
  MapPin,
  ShieldAlert,
  Sliders,
  User,
  Wrench,
} from 'lucide-react';

interface SettingsPageProps {
  tickets: RepairTicket[];
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ tickets }) => {
  const {
    userProfile,
    updateProfileData,
    switchActiveRole,
    sendPasswordReset,
    anonymizeAccount,
  } = useAuth();

  // Section 1: Profile
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [locality, setLocality] = useState(userProfile?.locality || 'Bengaluru');
  const [savedSection, setSavedSection] = useState<string | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);

  // Section 2: Security
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  // Section 3: Location
  const [homeAddress, setHomeAddress] = useState(userProfile?.location || '');
  const [homeLat, setHomeLat] = useState<number>(userProfile?.homeLat ?? 12.9716);
  const [homeLng, setHomeLng] = useState<number>(userProfile?.homeLng ?? 77.6412);

  // Section 4: Provider Settings
  const [serviceRadius, setServiceRadius] = useState(15);
  const [availability, setAvailability] = useState('Available Today');
  const [pauseRequests, setPauseRequests] = useState(false);
  const [providerBio, setProviderBio] = useState(
    'Verified neighborhood repair specialist focused on extending consumer appliance lifespan.'
  );

  // Section 5: Notifications
  const [prefs, setPrefs] = useState(
    userProfile?.notificationPrefs || {
      offers: true,
      messages: true,
      statusChanges: true,
      partReservations: true,
      emailDigest: false,
    }
  );

  // Section 6: Anonymize double confirm
  const [confirmAnonymize, setConfirmAnonymize] = useState(false);

  // Section 7: Preferences
  const [distanceUnit, setDistanceUnit] = useState<'km' | 'mi'>('km');
  const [highContrast, setHighContrast] = useState(false);

  const flashSave = (sectionName: string) => {
    setSectionError(null);
    setSavedSection(sectionName);
    window.setTimeout(() => setSavedSection((curr) => (curr === sectionName ? null : curr)), 3500);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updateProfileData({ displayName: displayName.trim(), locality: locality.trim() });
    if (res.ok) flashSave('profile');
    else setSectionError(res.error || 'Could not save profile.');
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updateProfileData({
      location: homeAddress.trim(),
      homeLat: Number(homeLat),
      homeLng: Number(homeLng),
    });
    if (res.ok) flashSave('location');
    else setSectionError(res.error || 'Could not save location.');
  };

  const handleSaveNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updateProfileData({ notificationPrefs: prefs });
    if (res.ok) flashSave('notifications');
    else setSectionError(res.error || 'Could not save notifications.');
  };

  const handleExportData = () => {
    const myTickets = tickets.filter((t) => t.ownerId === userProfile?.uid);
    const payload = {
      exportedAt: new Date().toISOString(),
      user: {
        uid: userProfile?.uid,
        displayName: userProfile?.displayName,
        email: userProfile?.email,
        roles: userProfile?.roles,
        locality: userProfile?.locality,
      },
      repairHistoryCount: myTickets.length,
      repairHistory: myTickets,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revive-network-export-${userProfile?.uid || 'user'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashSave('export');
  };

  const handleAnonymize = async () => {
    const res = await anonymizeAccount();
    if (res.ok) {
      navigateTo('/');
    } else {
      setSectionError(res.error || 'Could not anonymize account.');
    }
  };

  return (
    <div className="py-12 bg-[#f4f4f5] min-h-[85vh]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div>
          <div className="inline-block px-3 py-1 bg-[#ffe17c] border-2 border-black rounded-full text-[11px] uppercase tracking-widest text-black font-extrabold mb-2">
            Account, Privacy &amp; Provider Controls
          </div>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter text-black">
            Account &amp; Workspace Settings
          </h1>
        </div>

        {sectionError && (
          <div className="p-4 bg-red-100 border-2 border-black rounded-xl text-xs font-extrabold text-red-950">
            {sectionError}
          </div>
        )}

        {/* 1. Profile */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white border-2 border-black rounded-2xl p-6 space-y-4 nb-shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
              <User className="w-5 h-5" />
              <span>1. Profile Details</span>
            </h2>
            {savedSection === 'profile' && (
              <span className="text-xs font-extrabold bg-[#b7c6c2] border border-black px-2.5 py-1 rounded flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Saved
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold uppercase mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold uppercase mb-1">Public Locality</label>
              <input
                type="text"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
              />
            </div>
          </div>
          <button
            type="submit"
            className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
          >
            Save Profile
          </button>
        </form>

        {/* 2. Account & Security */}
        <div className="bg-white border-2 border-black rounded-2xl p-6 space-y-4 nb-shadow-sm">
          <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
            <Lock className="w-5 h-5" />
            <span>2. Account &amp; Security</span>
          </h2>
          <div className="text-xs font-medium text-neutral-700">
            Email: <strong className="text-black">{userProfile?.email}</strong>
          </div>
          <div>
            <div className="text-xs font-extrabold uppercase text-black mb-2">
              Switch Active Role View
            </div>
            <div className="flex flex-wrap gap-2">
              {(['customer', 'volunteer', 'independent_pro', 'organisation'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => switchActiveRole(r)}
                  className={`px-3 py-1.5 text-xs font-extrabold rounded-lg border-2 border-black capitalize ${
                    userProfile?.activeRole === r
                      ? 'bg-[#171e19] text-[#ffe17c]'
                      : 'bg-white text-black'
                  }`}
                >
                  {r.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                if (!userProfile?.email) return;
                const res = await sendPasswordReset(userProfile.email);
                setResetMsg(
                  res.ok
                    ? `Password reset email dispatched to ${userProfile.email}.`
                    : res.error || 'Password reset unavailable for demo personas.'
                );
              }}
              className="nb-btn h-10 px-4 bg-white text-black text-xs font-extrabold rounded-xl"
            >
              Send Password Reset Link
            </button>
            {resetMsg && <span className="text-xs font-bold text-black">{resetMsg}</span>}
          </div>
        </div>

        {/* 3. Location */}
        <form
          onSubmit={handleSaveLocation}
          className="bg-white border-2 border-black rounded-2xl p-6 space-y-4 nb-shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
              <MapPin className="w-5 h-5" />
              <span>3. Saved Location &amp; Default Pin</span>
            </h2>
            {savedSection === 'location' && (
              <span className="text-xs font-extrabold bg-[#b7c6c2] border border-black px-2.5 py-1 rounded">
                Saved
              </span>
            )}
          </div>
          <input
            type="text"
            value={homeAddress}
            onChange={(e) => setHomeAddress(e.target.value)}
            placeholder="Street / Neighborhood"
            className="w-full h-11 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              step="0.0001"
              value={homeLat}
              onChange={(e) => setHomeLat(Number(e.target.value))}
              className="h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-mono font-bold"
            />
            <input
              type="number"
              step="0.0001"
              value={homeLng}
              onChange={(e) => setHomeLng(Number(e.target.value))}
              className="h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-mono font-bold"
            />
          </div>
          <button
            type="submit"
            className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
          >
            Save Home Location
          </button>
        </form>

        {/* 4. Provider Settings */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            flashSave('provider');
          }}
          className="bg-white border-2 border-black rounded-2xl p-6 space-y-4 nb-shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
              <Wrench className="w-5 h-5" />
              <span>4. Provider Availability &amp; Service Radius</span>
            </h2>
            {savedSection === 'provider' && (
              <span className="text-xs font-extrabold bg-[#b7c6c2] border border-black px-2.5 py-1 rounded">
                Saved
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold uppercase mb-1">Availability</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-bold"
              >
                <option value="Available Today">Available Today</option>
                <option value="Next Day">Next Day</option>
                <option value="Weekend Cafe">Weekend Cafe</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-extrabold uppercase mb-1">Service Radius (km)</label>
              <input
                type="number"
                min={2}
                max={30}
                value={serviceRadius}
                onChange={(e) => setServiceRadius(Number(e.target.value))}
                className="w-full h-10 px-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-mono font-bold"
              />
            </div>
          </div>
          <textarea
            rows={2}
            value={providerBio}
            onChange={(e) => setProviderBio(e.target.value)}
            className="w-full p-3 bg-[#f4f4f5] border-2 border-black rounded-xl text-xs font-medium"
          />
          <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={pauseRequests}
              onChange={(e) => setPauseRequests(e.target.checked)}
              className="accent-black"
            />
            <span>Pause incoming repair request notifications</span>
          </label>
          <button
            type="submit"
            className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
          >
            Save Provider Preferences
          </button>
        </form>

        {/* 5. Notifications */}
        <form
          onSubmit={handleSaveNotifications}
          className="bg-white border-2 border-black rounded-2xl p-6 space-y-4 nb-shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
              <Bell className="w-5 h-5" />
              <span>5. Notification Preferences</span>
            </h2>
            {savedSection === 'notifications' && (
              <span className="text-xs font-extrabold bg-[#b7c6c2] border border-black px-2.5 py-1 rounded">
                Saved
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bold">
            {(
              [
                ['offers', 'New Provider Offers'],
                ['messages', 'Coordination Chat Messages'],
                ['statusChanges', 'Repair Status Updates'],
                ['partReservations', 'Spare-Part Hold Activity'],
                ['emailDigest', 'Weekly E-Waste Impact Digest'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean((prefs as any)[key])}
                  onChange={(e) => setPrefs((prev) => ({ ...prev, [key]: e.target.checked }))}
                  className="accent-black"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <button
            type="submit"
            className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
          >
            Save Notification Rules
          </button>
        </form>

        {/* 6. Privacy & Data Export / Anonymize */}
        <div className="bg-white border-2 border-black rounded-2xl p-6 space-y-4 nb-shadow-sm">
          <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
            <ShieldAlert className="w-5 h-5" />
            <span>6. Privacy, Export &amp; Account Anonymization</span>
          </h2>
          <p className="text-xs text-neutral-700 font-medium">
            Download your complete JSON service archive, or anonymize your personal identifiers while keeping tamper-evident repair passports intact for appliance future owners.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExportData}
              className="nb-btn h-10 px-4 bg-[#b7c6c2] text-black text-xs font-extrabold rounded-xl flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>Export My Data (JSON)</span>
            </button>
            {!confirmAnonymize ? (
              <button
                type="button"
                onClick={() => setConfirmAnonymize(true)}
                className="nb-btn h-10 px-4 bg-red-100 text-red-950 text-xs font-extrabold rounded-xl"
              >
                Anonymize My Account
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-red-100 border-2 border-black px-3 py-1.5 rounded-xl">
                <span className="text-xs font-extrabold text-red-950">Confirm anonymization?</span>
                <button
                  type="button"
                  onClick={handleAnonymize}
                  className="px-3 py-1 bg-black text-[#ffe17c] text-xs font-extrabold rounded"
                >
                  Yes, Anonymize
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAnonymize(false)}
                  className="px-2 py-1 bg-white border border-black text-xs font-bold rounded"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 7. Display Preferences */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            flashSave('prefs');
          }}
          className="bg-white border-2 border-black rounded-2xl p-6 space-y-4 nb-shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-xl text-black flex items-center gap-2">
              <Sliders className="w-5 h-5" />
              <span>7. Units &amp; Accessibility Preferences</span>
            </h2>
            {savedSection === 'prefs' && (
              <span className="text-xs font-extrabold bg-[#b7c6c2] border border-black px-2.5 py-1 rounded">
                Saved
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-bold">
            <label className="flex items-center gap-2">
              <span>Distance Unit:</span>
              <select
                value={distanceUnit}
                onChange={(e) => setDistanceUnit(e.target.value as any)}
                className="h-9 px-2 bg-[#f4f4f5] border-2 border-black rounded-lg"
              >
                <option value="km">Kilometers (km)</option>
                <option value="mi">Miles (mi)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={highContrast}
                onChange={(e) => setHighContrast(e.target.checked)}
                className="accent-black"
              />
              <span>High-Contrast Outline Mode</span>
            </label>
          </div>
          <button
            type="submit"
            className="nb-btn h-10 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl"
          >
            Save Preferences
          </button>
        </form>
      </div>
    </div>
  );
};
