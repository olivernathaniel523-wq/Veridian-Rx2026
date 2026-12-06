import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  User,
  verifyBeforeUpdateEmail,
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
  clearGmailAccessToken,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  setGmailAccessToken,
} from '../lib/firebase';
import {
  generateOtpCode,
  hashOtpCode,
  sendGmailTwoFactorCode,
} from '../lib/gmail2fa';
import { BOOTSTRAPPED_ADMIN_EMAIL, clampText } from '../lib/validation';
import type { UserProfile, UserRole } from '../types/pharmacy';

export interface RegisterProfileInput {
  displayName: string;
  department: string;
  licenseNumber: string;
  requestedRole: UserRole;
}

interface UserSecurityDoc {
  uid: string;
  twoFactorEnabled: boolean;
  pendingCodeHash: string;
  pendingPurpose: '' | 'enable' | 'login';
  codeExpiresAtMs: number;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileLoading: boolean;
  securityLoading: boolean;
  twoFactorEnabled: boolean;
  twoFactorVerified: boolean;
  isAdmin: boolean;
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  setPreviewRole: (role: UserRole | null) => void;
  signInWithGoogle: () => Promise<User>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  signUpWithEmail: (
    email: string,
    password: string,
    profileInput: RegisterProfileInput
  ) => Promise<User>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  completeRegistration: (
    input: RegisterProfileInput,
    targetUser?: User
  ) => Promise<void>;
  updateOwnProfile: (input: Partial<RegisterProfileInput>) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  linkPasswordCredential: (newPassword: string) => Promise<void>;
  sendPasswordReset: () => Promise<void>;
  sendPasswordResetToEmail: (email: string) => Promise<void>;
  requestEmailUpdate: (newEmail: string, currentPassword?: string) => Promise<void>;
  sendTwoFactorCode: (
    purpose: 'enable' | 'login',
    pharmacyName?: string
  ) => Promise<void>;
  verifyTwoFactorCode: (
    code: string,
    purpose: 'enable' | 'login'
  ) => Promise<void>;
  disableTwoFactor: () => Promise<void>;
  signOut: () => Promise<void>;
}

function getSessionVerifiedKey(user: User): string {
  return `vrx_2fa_ok_${user.uid}_${user.metadata.lastSignInTime || 'active'}`;
}

function clearStoredSessionVerifications(uid?: string): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(uid ? `vrx_2fa_ok_${uid}_` : 'vrx_2fa_ok_')) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [securityDoc, setSecurityDoc] = useState<UserSecurityDoc | null>(null);
  const [securityLoading, setSecurityLoading] = useState(true);
  const [session2faPassed, setSession2faPassed] = useState(false);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        clearGmailAccessToken();
        setProfile(null);
        setSecurityDoc(null);
        setHasAdminDoc(false);
        setPreviewRole(null);
        setSession2faPassed(false);
        setProfileLoading(false);
        setSecurityLoading(false);
      } else if (!user.emailVerified) {
        setProfile(null);
        setSecurityDoc(null);
        setHasAdminDoc(false);
        setSession2faPassed(false);
        setProfileLoading(false);
        setSecurityLoading(false);
      } else {
        setProfileLoading(true);
        setSecurityLoading(true);
        const alreadyVerified =
          sessionStorage.getItem(getSessionVerifiedKey(user)) === '1';
        setSession2faPassed(alreadyVerified);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;

    const uid = firebaseUser.uid;
    const userRef = doc(db, 'users', uid);
    const adminRef = doc(db, 'admins', uid);
    const securityRef = doc(db, 'userSecurity', uid);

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

    const unsubSecurity = onSnapshot(
      securityRef,
      (snap) => {
        if (snap.exists()) {
          setSecurityDoc(snap.data() as UserSecurityDoc);
        } else {
          setSecurityDoc(null);
        }
        setSecurityLoading(false);
      },
      (error) => {
        setSecurityLoading(false);
        handleFirestoreError(error, OperationType.GET, `userSecurity/${uid}`);
      }
    );

    return () => {
      unsubUser();
      unsubAdmin();
      unsubSecurity();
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

  const twoFactorEnabled = Boolean(securityDoc?.twoFactorEnabled);
  const twoFactorVerified = !twoFactorEnabled || session2faPassed;

  async function signInWithGoogle(): Promise<User> {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setGmailAccessToken(credential.accessToken);
    }
    clearStoredSessionVerifications(result.user.uid);
    setSession2faPassed(false);
    return result.user;
  }

  async function signInWithEmail(email: string, password: string): Promise<User> {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    clearStoredSessionVerifications(result.user.uid);
    setSession2faPassed(false);
    return result.user;
  }

  async function signUpWithEmail(
    email: string,
    password: string,
    profileInput: RegisterProfileInput
  ): Promise<User> {
    const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (profileInput.displayName.trim()) {
      await updateProfile(result.user, {
        displayName: clampText(profileInput.displayName, 80),
      });
    }
    sessionStorage.setItem(
      `pending_profile_${result.user.uid}`,
      JSON.stringify(profileInput)
    );
    await sendEmailVerification(result.user);
    return result.user;
  }

  async function resendVerificationEmail(): Promise<void> {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }

  async function refreshVerificationStatus(): Promise<boolean> {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed ? ({ ...refreshed } as User) : null);
    if (refreshed.emailVerified) {
      const savedDraft = sessionStorage.getItem(`pending_profile_${refreshed.uid}`);
      if (savedDraft) {
        try {
          const parsed = JSON.parse(savedDraft) as RegisterProfileInput;
          await completeRegistration(parsed, refreshed);
          sessionStorage.removeItem(`pending_profile_${refreshed.uid}`);
        } catch {
          // User can complete registration form manually if draft fails
        }
      }
    }
    return Boolean(refreshed.emailVerified);
  }

  async function completeRegistration(
    input: RegisterProfileInput,
    targetUser?: User
  ): Promise<void> {
    const currentUser = targetUser ?? auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('Authentication required before creating a pharmacy profile.');
    }
    if (!currentUser.emailVerified) {
      throw new Error('Please verify your email address before activating your pharmacy profile.');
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
    const nextName = clampText(input.displayName ?? profile.displayName, 80);

    if (nextName !== currentUser.displayName) {
      await updateProfile(currentUser, { displayName: nextName });
    }

    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: nextName,
        department: clampText(input.department ?? profile.department, 80),
        licenseNumber: clampText(input.licenseNumber ?? profile.licenseNumber, 40),
        requestedRole: input.requestedRole ?? profile.requestedRole,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }

  async function changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('No authenticated user session found.');
    }
    const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
    await reauthenticateWithCredential(currentUser, credential);
    await updatePassword(currentUser, newPassword);
  }

  async function linkPasswordCredential(newPassword: string): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('No authenticated user session found.');
    }
    try {
      const credential = EmailAuthProvider.credential(currentUser.email, newPassword);
      await linkWithCredential(currentUser, credential);
      await currentUser.reload();
      setFirebaseUser(auth.currentUser ? ({ ...auth.currentUser } as User) : null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('requires-recent-login')) {
        const reauth = await reauthenticateWithPopup(currentUser, googleProvider);
        const oauthCred = GoogleAuthProvider.credentialFromResult(reauth);
        if (oauthCred?.accessToken) {
          setGmailAccessToken(oauthCred.accessToken);
        }
        const credential = EmailAuthProvider.credential(currentUser.email, newPassword);
        await linkWithCredential(currentUser, credential);
        await currentUser.reload();
        setFirebaseUser(auth.currentUser ? ({ ...auth.currentUser } as User) : null);
      } else {
        throw err;
      }
    }
  }

  async function sendPasswordReset(): Promise<void> {
    const email = auth.currentUser?.email;
    if (!email) {
      throw new Error('No email address associated with this account.');
    }
    await sendPasswordResetEmail(auth, email);
  }

  async function sendPasswordResetToEmail(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email.trim());
  }

  async function requestEmailUpdate(
    newEmail: string,
    currentPassword?: string
  ): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('No authenticated user session found.');
    }
    const hasPasswordProvider = currentUser.providerData.some(
      (p) => p.providerId === 'password'
    );
    if (hasPasswordProvider && currentPassword) {
      const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
      await reauthenticateWithCredential(currentUser, credential);
    } else if (!hasPasswordProvider) {
      const reauth = await reauthenticateWithPopup(currentUser, googleProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(reauth);
      if (oauthCred?.accessToken) {
        setGmailAccessToken(oauthCred.accessToken);
      }
    }
    await verifyBeforeUpdateEmail(currentUser, newEmail.trim());
  }

  async function sendTwoFactorCode(
    purpose: 'enable' | 'login',
    pharmacyName = 'Pharmacy System'
  ): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('Authenticated user email is required.');
    }

    const uid = currentUser.uid;
    const code = generateOtpCode();
    const codeHash = await hashOtpCode(uid, code);
    const expiresAtMs = Date.now() + 10 * 60 * 1000;

    try {
      await setDoc(doc(db, 'userSecurity', uid), {
        uid,
        twoFactorEnabled: Boolean(securityDoc?.twoFactorEnabled),
        pendingCodeHash: codeHash,
        pendingPurpose: purpose,
        codeExpiresAtMs: expiresAtMs,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `userSecurity/${uid}`);
    }

    await sendGmailTwoFactorCode({
      currentUser,
      toEmail: currentUser.email,
      code,
      pharmacyName,
      purpose,
    });
  }

  async function verifyTwoFactorCode(
    code: string,
    purpose: 'enable' | 'login'
  ): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('No active session found.');
    }
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      throw new Error('Enter the 6-digit verification code sent to your Gmail.');
    }
    if (!securityDoc || !securityDoc.pendingCodeHash || securityDoc.pendingPurpose !== purpose) {
      throw new Error('No pending verification code found. Request a new code to your Gmail.');
    }
    if (Date.now() > securityDoc.codeExpiresAtMs) {
      throw new Error('This verification code has expired. Please request a new code.');
    }

    const candidateHash = await hashOtpCode(currentUser.uid, trimmed);
    if (candidateHash !== securityDoc.pendingCodeHash) {
      throw new Error('Invalid verification code. Please check your Gmail inbox and try again.');
    }

    const nextEnabled = purpose === 'enable' ? true : Boolean(securityDoc.twoFactorEnabled);
    try {
      await setDoc(doc(db, 'userSecurity', currentUser.uid), {
        uid: currentUser.uid,
        twoFactorEnabled: nextEnabled,
        pendingCodeHash: '',
        pendingPurpose: '',
        codeExpiresAtMs: 0,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `userSecurity/${currentUser.uid}`);
    }

    sessionStorage.setItem(getSessionVerifiedKey(currentUser), '1');
    setSession2faPassed(true);
  }

  async function disableTwoFactor(): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('No active session found.');
    }
    try {
      await setDoc(doc(db, 'userSecurity', currentUser.uid), {
        uid: currentUser.uid,
        twoFactorEnabled: false,
        pendingCodeHash: '',
        pendingPurpose: '',
        codeExpiresAtMs: 0,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `userSecurity/${currentUser.uid}`);
    }
    clearStoredSessionVerifications(currentUser.uid);
    setSession2faPassed(false);
  }

  async function signOut(): Promise<void> {
    clearStoredSessionVerifications();
    clearGmailAccessToken();
    setSession2faPassed(false);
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
        securityLoading,
        twoFactorEnabled,
        twoFactorVerified,
        isAdmin,
        effectiveRole,
        previewRole,
        setPreviewRole,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resendVerificationEmail,
        refreshVerificationStatus,
        completeRegistration,
        updateOwnProfile,
        changePassword,
        linkPasswordCredential,
        sendPasswordReset,
        sendPasswordResetToEmail,
        requestEmailUpdate,
        sendTwoFactorCode,
        verifyTwoFactorCode,
        disableTwoFactor,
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
