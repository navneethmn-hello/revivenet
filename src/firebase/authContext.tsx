import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User as FirebaseUser,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from './config';
import { UserRole } from '../types';

export type { UserRole };

export interface NotificationPreferences {
  offers: boolean;
  messages: boolean;
  statusChanges: boolean;
  partReservations: boolean;
  emailDigest: boolean;
}

export interface AppUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  phone?: string;
  role: UserRole;
  roles: UserRole[];
  activeRole: UserRole;
  accountStatus: 'active' | 'pending' | 'suspended' | 'anonymized';
  location?: string;
  locality?: string;
  homeLat?: number;
  homeLng?: number;
  notificationPrefs?: NotificationPreferences;
  createdAt?: string;
  updatedAt?: string;
  isSimulated?: boolean;
}

export interface SignUpParams {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
  phone?: string;
  location?: string;
}

interface AuthContextType {
  currentUser: FirebaseUser | null;
  userProfile: AppUserProfile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (params: SignUpParams) => Promise<boolean>;
  signInWithDemoUser: (role: UserRole) => Promise<void>;
  signOut: () => Promise<void>;
  updateRole: (newRole: UserRole) => Promise<void>;
  switchActiveRole: (newRole: UserRole) => Promise<void>;
  updateProfileData: (updates: Partial<AppUserProfile>) => Promise<{ ok: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  anonymizeAccount: () => Promise<{ ok: boolean; error?: string }>;
}

const DEMO_SESSION_KEY = 'revive_demo_session_v2';

const DEFAULT_PREFS: NotificationPreferences = {
  offers: true,
  messages: true,
  statusChanges: true,
  partReservations: true,
  emailDigest: false,
};

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  userProfile: null,
  loading: true,
  authError: null,
  clearAuthError: () => {},
  signInWithGoogle: async () => false,
  signInWithEmail: async () => false,
  signUpWithEmail: async () => false,
  signInWithDemoUser: async () => {},
  signOut: async () => {},
  updateRole: async () => {},
  switchActiveRole: async () => {},
  updateProfileData: async () => ({ ok: false }),
  sendPasswordReset: async () => ({ ok: false }),
  anonymizeAccount: async () => ({ ok: false }),
});

export const useAuth = () => useContext(AuthContext);

function buildDemoProfile(role: UserRole): AppUserProfile {
  if (role === 'volunteer') {
    return {
      uid: 'tech_2',
      email: 'ananya.deshmukh@revive.network',
      displayName: 'Ananya Deshmukh',
      role: 'volunteer',
      roles: ['customer', 'volunteer'],
      activeRole: 'volunteer',
      accountStatus: 'active',
      location: '4th Cross, Koramangala, Bengaluru',
      locality: 'Koramangala, Bengaluru',
      homeLat: 12.9352,
      homeLng: 77.6245,
      phone: '+91 97401 55420',
      notificationPrefs: { ...DEFAULT_PREFS },
      isSimulated: true,
    };
  }
  if (role === 'independent_pro') {
    return {
      uid: 'tech_1',
      email: 'ramesh.sharma@revive.network',
      displayName: 'Ramesh Sharma',
      role: 'independent_pro',
      roles: ['customer', 'independent_pro'],
      activeRole: 'independent_pro',
      accountStatus: 'active',
      location: 'Shop 14, Central Market, Indiranagar',
      locality: 'Indiranagar, Bengaluru',
      homeLat: 12.9716,
      homeLng: 77.6412,
      phone: '+91 98450 23114',
      notificationPrefs: { ...DEFAULT_PREFS },
      isSimulated: true,
    };
  }
  if (role === 'organisation') {
    return {
      uid: 'tech_4',
      email: 'ops@greenearthrepair.org',
      displayName: 'GreenEarth Repair Cafe (NGO)',
      role: 'organisation',
      roles: ['customer', 'organisation'],
      activeRole: 'organisation',
      accountStatus: 'active',
      location: 'Civic Hall, HSR Layout Sector 1',
      locality: 'HSR Layout, Bengaluru',
      homeLat: 12.9121,
      homeLng: 77.6446,
      phone: '+91 80 2552 1199',
      notificationPrefs: { ...DEFAULT_PREFS },
      isSimulated: true,
    };
  }
  if (role === 'admin') {
    return {
      uid: 'admin_navneeth_demo',
      email: 'mnnavneeth@gmail.com',
      displayName: 'Navneeth (Platform Admin)',
      role: 'admin',
      roles: ['customer', 'admin'],
      activeRole: 'admin',
      accountStatus: 'active',
      location: 'Central Operations Hub, Bengaluru',
      locality: 'Bengaluru',
      homeLat: 12.9716,
      homeLng: 77.5946,
      notificationPrefs: { ...DEFAULT_PREFS },
      isSimulated: true,
    };
  }
  return {
    uid: 'user_priya_demo',
    email: 'priya.sundaram@example.com',
    displayName: 'Priya Sundaram',
    role: 'customer',
    roles: ['customer'],
    activeRole: 'customer',
    accountStatus: 'active',
    location: 'Bellandur, Bengaluru',
    locality: 'Bellandur, Bengaluru',
    homeLat: 12.9279,
    homeLng: 77.6762,
    phone: '+91 98451 90214',
    notificationPrefs: { ...DEFAULT_PREFS },
    isSimulated: true,
  };
}

function readPersistedDemoProfile(): AppUserProfile | null {
  try {
    const raw = window.localStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppUserProfile;
    if (parsed && parsed.uid && parsed.role) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function persistDemoProfile(profile: AppUserProfile | null) {
  try {
    if (!profile) {
      window.localStorage.removeItem(DEMO_SESSION_KEY);
    } else if (profile.isSimulated) {
      window.localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<AppUserProfile | null>(() => readPersistedDemoProfile());
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let resolved = false;
    const safetyTimeout = window.setTimeout(() => {
      if (!resolved) {
        resolved = true;
        setLoading(false);
      }
    }, 1500);

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      resolved = true;
      window.clearTimeout(safetyTimeout);
      setCurrentUser(user);

      if (user) {
        try {
          const userDocRef = doc(db, 'users', user.uid);
          const privateDocRef = doc(db, 'users', user.uid, 'private', 'contact');
          const [snap, privateSnap] = await Promise.all([
            getDoc(userDocRef),
            getDoc(privateDocRef).catch(() => null),
          ]);

          if (snap.exists()) {
            const pub = snap.data() as Partial<AppUserProfile>;
            const priv = privateSnap?.exists() ? (privateSnap.data() as Partial<AppUserProfile>) : {};
            const activeRole = pub.activeRole || pub.role || 'customer';
            const roles = Array.isArray(pub.roles) && pub.roles.length > 0 ? pub.roles : [activeRole];
            const hydrated: AppUserProfile = {
              uid: user.uid,
              email: priv.email || user.email || pub.email || 'user@revive.network',
              displayName: pub.displayName || user.displayName || 'Community Member',
              photoURL: pub.photoURL || user.photoURL || undefined,
              phone: priv.phone || pub.phone || '',
              role: activeRole,
              roles,
              activeRole,
              accountStatus: pub.accountStatus || 'active',
              location: priv.location || pub.locality || 'Bengaluru, India',
              locality: pub.locality || priv.location || 'Bengaluru, India',
              homeLat: priv.homeLat,
              homeLng: priv.homeLng,
              notificationPrefs: priv.notificationPrefs || { ...DEFAULT_PREFS },
              isSimulated: false,
            };
            setUserProfile(hydrated);
            persistDemoProfile(null);
          } else {
            const isAdmin = user.email === 'mnnavneeth@gmail.com' && user.emailVerified;
            const role: UserRole = isAdmin ? 'admin' : 'customer';
            const publicPayload = {
              uid: user.uid,
              displayName: user.displayName || 'Community Member',
              photoURL: user.photoURL || '',
              role,
              roles: [role],
              activeRole: role,
              accountStatus: 'active',
              locality: 'Bengaluru, India',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            const privatePayload = {
              email: user.email || 'user@revive.network',
              phone: '',
              location: 'Bengaluru, India',
              notificationPrefs: { ...DEFAULT_PREFS },
              updatedAt: new Date().toISOString(),
            };
            await Promise.all([
              setDoc(userDocRef, publicPayload),
              setDoc(privateDocRef, privatePayload),
            ]);
            setUserProfile({
              ...publicPayload,
              ...privatePayload,
              role,
              roles: [role],
              activeRole: role,
              accountStatus: 'active',
              isSimulated: false,
            });
            persistDemoProfile(null);
          }
        } catch (err) {
          console.warn('Could not sync user profile with Firestore:', err);
          const fallbackRole: UserRole = user.email === 'mnnavneeth@gmail.com' ? 'admin' : 'customer';
          setUserProfile({
            uid: user.uid,
            email: user.email || 'user@revive.network',
            displayName: user.displayName || 'Community Member',
            role: fallbackRole,
            roles: [fallbackRole],
            activeRole: fallbackRole,
            accountStatus: 'active',
            location: 'Bengaluru, India',
            locality: 'Bengaluru, India',
            notificationPrefs: { ...DEFAULT_PREFS },
            isSimulated: false,
          });
        }
      } else {
        const persistedDemo = readPersistedDemoProfile();
        setUserProfile(persistedDemo);
      }

      setLoading(false);
    });

    return () => {
      window.clearTimeout(safetyTimeout);
      unsubscribe();
    };
  }, []);

  const clearAuthError = () => setAuthError(null);

  const signInWithGoogle = async (): Promise<boolean> => {
    setLoading(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      return true;
    } catch (error: any) {
      console.error('Google Sign-In failed:', error);
      if (error?.code === 'auth/popup-blocked' || error?.code === 'auth/cancelled-popup-request') {
        setAuthError('Browser blocked the sign-in popup. Allow popups or use email/demo sign-in below.');
      } else {
        setAuthError(error?.message || 'Google sign-in failed.');
      }
      return false;
    } finally {
      setLoading(false);
    }
  };

  const signInWithEmail = async (email: string, password: string): Promise<boolean> => {
    setLoading(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return true;
    } catch (error: any) {
      console.error('Email sign-in error:', error);
      setAuthError(error?.message || 'Invalid email or password.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const signUpWithEmail = async (params: SignUpParams): Promise<boolean> => {
    setLoading(true);
    setAuthError(null);
    try {
      const safeRole: UserRole = params.role === 'admin' ? 'customer' : params.role;
      const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
      await updateProfile(cred.user, { displayName: params.displayName.trim() });

      const roles: UserRole[] = safeRole === 'customer' ? ['customer'] : ['customer', safeRole];
      const publicPayload = {
        uid: cred.user.uid,
        displayName: params.displayName.trim(),
        role: safeRole,
        roles,
        activeRole: safeRole,
        accountStatus: 'active' as const,
        locality: params.location || 'Bengaluru, India',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const privatePayload = {
        email: params.email.trim(),
        phone: params.phone || '',
        location: params.location || 'Bengaluru, India',
        notificationPrefs: { ...DEFAULT_PREFS },
        updatedAt: new Date().toISOString(),
      };
      await Promise.all([
        setDoc(doc(db, 'users', cred.user.uid), publicPayload),
        setDoc(doc(db, 'users', cred.user.uid, 'private', 'contact'), privatePayload),
      ]);

      setUserProfile({
        ...publicPayload,
        ...privatePayload,
        isSimulated: false,
      });
      persistDemoProfile(null);
      return true;
    } catch (error: any) {
      console.error('Sign-up failed:', error);
      setAuthError(error?.message || 'Could not create account.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const signInWithDemoUser = async (role: UserRole) => {
    setAuthError(null);
    const mockProfile = buildDemoProfile(role);
    persistDemoProfile(mockProfile);
    setUserProfile(mockProfile);
    setLoading(false);
  };

  const signOut = async () => {
    persistDemoProfile(null);
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignore if not signed into Firebase
    }
    setCurrentUser(null);
    setUserProfile(null);
  };

  const switchActiveRole = async (newRole: UserRole) => {
    if (!userProfile) return;

    if (
      newRole === 'admin' &&
      !userProfile.isSimulated &&
      currentUser?.email !== 'mnnavneeth@gmail.com'
    ) {
      setAuthError('Administrator role requires verified root admin email.');
      return;
    }

    const updatedRoles = userProfile.roles.includes(newRole)
      ? userProfile.roles
      : [...userProfile.roles, newRole];

    const updated: AppUserProfile = {
      ...userProfile,
      role: newRole,
      activeRole: newRole,
      roles: updatedRoles,
    };
    setUserProfile(updated);
    if (updated.isSimulated) {
      persistDemoProfile(updated);
    }

    if (currentUser && newRole !== 'admin') {
      try {
        await setDoc(
          doc(db, 'users', currentUser.uid),
          { activeRole: newRole, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      } catch (err) {
        console.warn('Failed to update activeRole in Firestore:', err);
      }
    }
  };

  const updateProfileData = async (
    updates: Partial<AppUserProfile>
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!userProfile) return { ok: false, error: 'Sign in required' };

    const merged: AppUserProfile = {
      ...userProfile,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    setUserProfile(merged);
    if (merged.isSimulated) {
      persistDemoProfile(merged);
    }

    if (currentUser) {
      try {
        await Promise.all([
          setDoc(
            doc(db, 'users', currentUser.uid),
            {
              displayName: merged.displayName,
              locality: merged.locality || merged.location || 'Bengaluru',
              updatedAt: merged.updatedAt,
            },
            { merge: true }
          ),
          setDoc(
            doc(db, 'users', currentUser.uid, 'private', 'contact'),
            {
              email: merged.email,
              phone: merged.phone || '',
              location: merged.location || '',
              homeLat: merged.homeLat ?? null,
              homeLng: merged.homeLng ?? null,
              notificationPrefs: merged.notificationPrefs || DEFAULT_PREFS,
              updatedAt: merged.updatedAt,
            },
            { merge: true }
          ),
        ]);
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Failed to sync profile with Firestore' };
      }
    }

    return { ok: true };
  };

  const sendPasswordReset = async (email: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not send reset email' };
    }
  };

  const anonymizeAccount = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!userProfile) return { ok: false, error: 'No active session' };
    if (currentUser) {
      try {
        const now = new Date().toISOString();
        await Promise.all([
          setDoc(
            doc(db, 'users', currentUser.uid),
            {
              displayName: 'Anonymized Community Member',
              locality: 'Redacted',
              accountStatus: 'anonymized',
              updatedAt: now,
            },
            { merge: true }
          ),
          setDoc(
            doc(db, 'users', currentUser.uid, 'private', 'contact'),
            {
              email: `anonymized_${currentUser.uid.slice(0, 8)}@redacted.local`,
              phone: '',
              location: '',
              homeLat: null,
              homeLng: null,
              updatedAt: now,
            },
            { merge: true }
          ),
        ]);
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Anonymization failed' };
      }
    }
    await signOut();
    return { ok: true };
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        loading,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        signInWithDemoUser,
        signOut,
        updateRole: switchActiveRole,
        switchActiveRole,
        updateProfileData,
        sendPasswordReset,
        anonymizeAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
