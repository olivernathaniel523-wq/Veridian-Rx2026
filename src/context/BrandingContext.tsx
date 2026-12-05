import React, { createContext, useContext, useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from './AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampText } from '../lib/validation';

interface BrandingState {
  pharmacyName: string;
  tagline: string;
}

interface BrandingContextValue extends BrandingState {
  updateBranding: (pharmacyName: string, tagline: string) => Promise<void>;
}

const STORAGE_KEY = 'veridian_rx_branding';
const DEFAULT_BRANDING: BrandingState = {
  pharmacyName: 'Veridian Rx',
  tagline: '',
};

function loadCachedBranding(): BrandingState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BRANDING;
    const parsed = JSON.parse(raw) as Partial<BrandingState>;
    return {
      pharmacyName: parsed.pharmacyName?.trim() || DEFAULT_BRANDING.pharmacyName,
      tagline: parsed.tagline?.trim() ?? '',
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

const BrandingContext = createContext<BrandingContextValue | null>(null);

export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser, profile, isAdmin } = useAuth();
  const [branding, setBranding] = useState<BrandingState>(loadCachedBranding);

  const canReadSettings = Boolean(
    authReady &&
      firebaseUser?.emailVerified &&
      profile &&
      (profile.status === 'active' || isAdmin)
  );

  useEffect(() => {
    document.title = `${branding.pharmacyName} — Pharmacy Inventory Management`;
  }, [branding.pharmacyName]);

  useEffect(() => {
    if (!canReadSettings) return;

    const unsub = onSnapshot(
      doc(db, 'settings', 'pharmacy'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<BrandingState>;
          const next: BrandingState = {
            pharmacyName: data.pharmacyName?.trim() || DEFAULT_BRANDING.pharmacyName,
            tagline: data.tagline?.trim() ?? '',
          };
          setBranding(next);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'settings/pharmacy');
      }
    );
    return unsub;
  }, [canReadSettings]);

  async function updateBranding(pharmacyName: string, tagline: string) {
    const uid = firebaseUser?.uid;
    if (!uid) throw new Error('Authentication required.');

    const cleanName = clampText(pharmacyName, 60);
    const cleanTagline = clampText(tagline, 80);
    if (cleanName.length < 2) {
      throw new Error('Pharmacy name must be at least 2 characters.');
    }

    try {
      await setDoc(doc(db, 'settings', 'pharmacy'), {
        pharmacyName: cleanName,
        tagline: cleanTagline,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
      const next = { pharmacyName: cleanName, tagline: cleanTagline };
      setBranding(next);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/pharmacy');
    }
  }

  return (
    <BrandingContext.Provider
      value={{
        pharmacyName: branding.pharmacyName,
        tagline: branding.tagline,
        updateBranding,
      }}
    >
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) {
    throw new Error('useBranding must be used inside BrandingProvider');
  }
  return ctx;
}
