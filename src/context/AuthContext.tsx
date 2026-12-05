import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { BOOTSTRAPPED_ADMIN_EMAIL, clampText } from '../lib/validation';
import type { UserProfile, UserRole } from '../types/pharmacy';

interface RegisterProfileInput {
  displayName: string;
  department: string;
  licenseNumber: string;
  requestedRole: UserRole;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileLoading: boolean;
  isAdmin: boolean;
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  setPreviewRole: (role: UserRole | null) => void;
  signInWithGoogle: () => Promise<User>;
  completeRegistration: (input: RegisterProfileInput, targetUser?: User) => Promise<void>;
  updateOwnProfile: (input: Partial<RegisterProfileInput>) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setHasAdminDoc(false);
        setPreviewRole(null);
        setProfileLoading(false);
      } else {
        setProfileLoading(true);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    const uid = firebaseUser.uid;
    const userRef = doc(db, 'users', uid);
    const adminRef = doc(db, 'admins', uid);

    const unsubUser = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile(null);
        }
        setProfileLoading(false);
      },
      (error) => {
        setProfileLoading(false);
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    );

    const unsubAdmin = onSnapshot(
      adminRef,
      (snap) => {
        setHasAdminDoc(snap.exists());
      },
      () => {
        setHasAdminDoc(false);
      }
    );

    return () => {
      unsubUser();
      unsubAdmin();
    };
  }, [authReady, firebaseUser]);

  const isBootstrappedAdmin =
    Boolean(firebaseUser?.emailVerified) &&
    firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const isAdmin = Boolean(
    isBootstrappedAdmin || hasAdminDoc || profile?.role === 'admin'
  );

  const actualRole: UserRole = isAdmin ? 'admin' : 'staff';
  const effectiveRole: UserRole =
    isAdmin && previewRole ? previewRole : actualRole;

  async function signInWithGoogle(): Promise<User> {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  }

  async function completeRegistration(
    input: RegisterProfileInput,
    targetUser?: User
  ): Promise<void> {
    const currentUser = targetUser ?? auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('Authentication required before creating a pharmacy profile.');
    }

    const uid = currentUser.uid;
    const email = clampText(currentUser.email, 160);
    const bootstrapped =
      currentUser.emailVerified &&
      email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    const assignedRole: UserRole = bootstrapped ? 'admin' : 'staff';
    const payload = {
      uid,
      email,
      displayName: clampText(input.displayName || currentUser.displayName || 'Pharmacy Staff', 80),
      department: clampText(input.department || 'Outpatient Dispensary', 80),
      licenseNumber: clampText(input.licenseNumber || 'PENDING', 40),
      role: assignedRole,
      requestedRole: input.requestedRole,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'users', uid), payload);
      if (bootstrapped) {
        await setDoc(doc(db, 'admins', uid), {
          uid,
          email,
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }
  }

  async function updateOwnProfile(input: Partial<RegisterProfileInput>): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser || !profile) return;
    const uid = currentUser.uid;

    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: clampText(input.displayName ?? profile.displayName, 80),
        department: clampText(input.department ?? profile.department, 80),
        licenseNumber: clampText(input.licenseNumber ?? profile.licenseNumber, 40),
        requestedRole: input.requestedRole ?? profile.requestedRole,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }

  async function signOut(): Promise<void> {
    setPreviewRole(null);
    await firebaseSignOut(auth);
  }

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        profileLoading,
        isAdmin,
        effectiveRole,
        previewRole,
        setPreviewRole,
        signInWithGoogle,
        completeRegistration,
        updateOwnProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
