import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TwoFactorGate } from './components/TwoFactorGate';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BrandingProvider } from './context/BrandingContext';
import { DrugReferenceProvider } from './context/DrugReferenceContext';
import { InventoryProvider } from './context/InventoryContext';
import { DrugReferencePage } from './pages/DrugReferencePage';
import { ExpiryMonitorPage } from './pages/ExpiryMonitorPage';
import { InventoryPage } from './pages/InventoryPage';
import { LoginPage } from './pages/LoginPage';
import { LoyaltyCardsPage } from './pages/LoyaltyCardsPage';
import { MovementsPage } from './pages/MovementsPage';
import { PharmacySettingsPage } from './pages/PharmacySettingsPage';
import { PosCheckoutPage } from './pages/PosCheckoutPage';
import { PrescriptionsPage } from './pages/PrescriptionsPage';
import { ProfileSecurityPage } from './pages/ProfileSecurityPage';
import { ProfitTrendsPage } from './pages/ProfitTrendsPage';
import { RetailPricePage } from './pages/RetailPricePage';
import { ShelfReplenishmentPage } from './pages/ShelfReplenishmentPage';
import { ShiftSalesPage } from './pages/ShiftSalesPage';
import { SellerLoginPage } from './pages/SellerLoginPage';
import { SignUpPage } from './pages/SignUpPage';
import { StaffAccessPage } from './pages/StaffAccessPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const {
    firebaseUser,
    profile,
    authReady,
    profileLoading,
    securityLoading,
    twoFactorEnabled,
    twoFactorVerified,
    isAdmin,
    signOut,
  } = useAuth();

  if (!authReady || profileLoading || securityLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">
          Verifying pharmacy credentials...
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" replace />;
  }

  if (!firebaseUser.emailVerified || !profile) {
    return <Navigate to="/signup" replace />;
  }

  if (profile.status === 'suspended' && !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
          <h1 className="text-xl font-semibold text-slate-900 mb-2">
            Account suspended
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Your pharmacy staff access has been suspended by an Administrator. Contact your lead pharmacist to restore access.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (twoFactorEnabled && !twoFactorVerified) {
    return <TwoFactorGate />;
  }

  return (
    <DrugReferenceProvider>
      <InventoryProvider>{children}</InventoryProvider>
    </DrugReferenceProvider>
  );
}

function RoleHome() {
  const { isAdmin, effectiveRole } = useAuth();
  if (isAdmin && effectiveRole === 'admin') {
    return <InventoryPage />;
  }
  return <PosCheckoutPage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrandingProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/seller-login" element={<SellerLoginPage />} />
              <Route path="/signup" element={<SignUpPage />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <RoleHome />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pricing"
                element={
                  <ProtectedRoute>
                    <RetailPricePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/drug-reference"
                element={
                  <ProtectedRoute>
                    <DrugReferencePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/expiry"
                element={
                  <ProtectedRoute>
                    <ExpiryMonitorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trends"
                element={
                  <ProtectedRoute>
                    <ProfitTrendsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/movements"
                element={
                  <ProtectedRoute>
                    <MovementsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/staff"
                element={
                  <ProtectedRoute>
                    <StaffAccessPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <PharmacySettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/prescriptions"
                element={
                  <ProtectedRoute>
                    <PrescriptionsPage panelMode="admin" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pos"
                element={
                  <ProtectedRoute>
                    <PosCheckoutPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/rx-verification"
                element={
                  <ProtectedRoute>
                    <PrescriptionsPage panelMode="seller" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/restock"
                element={
                  <ProtectedRoute>
                    <ShelfReplenishmentPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/shift-sales"
                element={
                  <ProtectedRoute>
                    <ShiftSalesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/loyalty"
                element={
                  <ProtectedRoute>
                    <LoyaltyCardsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfileSecurityPage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </BrandingProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
