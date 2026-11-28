import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { PLATFORM_DEFAULTS } from '../../domain/constants';
import type { BusinessMemberRecord, UserRecord } from '../../domain/entities';
import { auth, db, testConnection } from './clientApp';
import { handleFirestoreError, OperationType } from './firestoreErrors';

interface AuthState {
  firebaseUser: FirebaseUser | null;
  profile: UserRecord | null;
  memberships: BusinessMemberRecord[];
  activeBusinessId: string | null;
  setActiveBusinessId: (businessId: string | null) => void;
  isReady: boolean;
  isBusy: boolean;
  authError: string | null;
  clearError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    displayName: string,
    email: string,
    password: string,
    phoneNumber?: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  refreshBackendProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserRecord | null>(null);
  const [memberships, setMemberships] = useState<BusinessMemberRecord[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncWithBackend = useCallback(
    async (user: FirebaseUser, phoneNumber?: string) => {
      const idToken = await user.getIdToken();
      const response = await fetch('/api/v1/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          displayName: user.displayName || user.email?.split('@')[0] || 'مستخدم جديد',
          governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
          cityId: PLATFORM_DEFAULTS.defaultCityId,
          phoneNumber: phoneNumber || '',
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          user: UserRecord;
          memberships: BusinessMemberRecord[];
        };
        setProfile(data.user);
        setMemberships(data.memberships);
        if (data.memberships.length > 0 && !activeBusinessId) {
          setActiveBusinessId(data.memberships[0].businessId);
        }
      }

      // Also sync public user profile in Firestore under security rules
      const userDocRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          await setDoc(userDocRef, {
            id: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'مستخدم جديد',
            primaryRole: 'CUSTOMER',
            status: 'ACTIVE',
            governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
            cityId: PLATFORM_DEFAULTS.defaultCityId,
            preferredLanguage: 'ar',
            authProviders: [user.providerData[0]?.providerId === 'google.com' ? 'google' : 'password'],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        // Surface structured context if rules reject an unexpected write
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    [activeBusinessId]
  );

  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await syncWithBackend(user);
        } catch (err) {
          console.error('Auth sync error:', err);
        }
      } else {
        setProfile(null);
        setMemberships([]);
        setActiveBusinessId(null);
      }
      setIsReady(true);
    });
    return () => unsubscribe();
  }, [syncWithBackend]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setIsBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google.');
    } finally {
      setIsBusy(false);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    setIsBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'بيانات الدخول غير صحيحة.');
    } finally {
      setIsBusy(false);
    }
  };

  const registerWithEmail = async (
    displayName: string,
    email: string,
    password: string,
    phoneNumber?: string
  ) => {
    setAuthError(null);
    setIsBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName });
      await sendEmailVerification(cred.user);
      await syncWithBackend(cred.user, phoneNumber);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر إنشاء الحساب الجديد.');
    } finally {
      setIsBusy(false);
    }
  };

  const logout = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const getIdToken = async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  const refreshBackendProfile = async () => {
    if (auth.currentUser) {
      await syncWithBackend(auth.currentUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        memberships,
        activeBusinessId,
        setActiveBusinessId,
        isReady,
        isBusy,
        authError,
        clearError: () => setAuthError(null),
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        logout,
        getIdToken,
        refreshBackendProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
