import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Boxes,
  CalendarClock,
  ClipboardList,
  FileCheck2,
  LogOut,
  Menu,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  Receipt,
  Settings,
  ShoppingBag,
  Tag,
  TrendingUp,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBranding } from '../context/BrandingContext';
import { useInventory } from '../context/InventoryContext';

interface AppShellProps {
  breadcrumb: string;
  primaryAction?: React.ReactNode;
  hideAlertBanner?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  breadcrumb,
  primaryAction,
  hideAlertBanner = false,
  children,
}: AppShellProps) {
  const {
    profile,
    firebaseUser,
    isAdmin,
    effectiveRole,
    previewRole,
    setPreviewRole,
    signOut,
  } = useAuth();
  const { pharmacyName, tagline } = useBranding();
  const { alertMeds, alertSummaryText } = useInventory();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vrx_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const location = useLocation();

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('vrx_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  const adminMode = isAdmin && effectiveRole === 'admin';
  const displayName =
    profile?.displayName || firebaseUser?.displayName || 'Pharmacy User';
  const email = profile?.email || firebaseUser?.email || '';

  const adminNavItems = [
    { to: '/', label: 'Inventory & Stock', icon: Boxes },
    { to: '/pricing', label: 'Retail Pricing', icon: Tag },
    { to: '/drug-reference', label: 'Drug Reference', icon: BookOpen },
    {
      to: '/expiry',
      label: 'Expiry Monitor',
      icon: CalendarClock,
      badge: alertMeds.length > 0 ? alertMeds.length : undefined,
    },
    { to: '/trends', label: 'Profit & Trends', icon: TrendingUp },
    { to: '/movements', label: 'All Sales History', icon: ClipboardList },
    { to: '/staff', label: 'Staff & Access', icon: Users },
    { to: '/settings', label: 'Pharmacy Settings', icon: Settings },
    { to: '/profile', label: 'Profile & Security', icon: UserCircle },
  ];

  const sellerNavItems = [
    {
      to: adminMode ? '/pos' : '/',
      label: 'POS Checkout',
      icon: ShoppingBag,
    },
    {
      to: '/restock',
      label: 'Shelf Replenishment',
      icon: PackagePlus,
    },
    {
      to: '/loyalty',
      label: 'Loyalty Cards',
      icon: QrCode,
    },
    {
      to: '/shift-sales',
      label: 'My Shift Sales',
      icon: Receipt,
    },
    ...(!adminMode
      ? [{ to: '/profile', label: 'Profile & Security', icon: UserCircle }]
      : []),
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1220] text-slate-200 select-none">
      <div className="px-5 py-5 border-b border-slate-800/80 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="text-lg font-bold tracking-tight text-white font-display block truncate">
            {pharmacyName}
          </span>
          <span className="text-xs text-slate-400 block mt-0.5 truncate">
            {tagline || (adminMode ? 'Admin & Counter Access' : 'Seller POS Counter')}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {adminMode && (
            <Link
              to="/settings"
              onClick={() => setMobileNavOpen(false)}
              title="Pharmacy branding & name settings"
              aria-label="Pharmacy branding settings"
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
            >
              <Settings className="w-4 h-4" />
            </Link>
          )}
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title="Close sidebar & maximize area"
            aria-label="Close sidebar"
            className="hidden lg:inline-flex p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {adminMode && (
          <div>
            <p className="px-3 mb-2 text-xs font-medium text-slate-400">
              Admin Console
            </p>
            <nav className="space-y-1" aria-label="Admin Console navigation">
              {adminNavItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 text-xs font-mono tabular-nums rounded ${
                          active
                            ? 'bg-emerald-800 text-white'
                            : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        )}

        <div>
          <p className="px-3 mb-2 text-xs font-medium text-slate-400">
            Seller Panel
          </p>
          <nav className="space-y-1" aria-label="Seller Panel navigation">
            {sellerNavItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {isAdmin && previewRole === 'staff' && (
          <div className="px-3">
            <button
              type="button"
              onClick={() => setPreviewRole(null)}
              className="w-full py-2 px-3 text-xs font-medium text-emerald-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors"
            >
              Return to Admin Console
            </button>
          </div>
        )}
      </div>

      <div className="px-4 py-4 border-t border-slate-800/80 space-y-3">
        {isAdmin && !previewRole && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setPreviewRole(null)}
              className="py-1 text-xs font-medium rounded bg-slate-800 text-white"
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => setPreviewRole('staff')}
              className="py-1 text-xs font-medium rounded text-slate-400 hover:text-white"
            >
              Staff View
            </button>
          </div>
        )}

        <Link
          to="/profile"
          onClick={() => setMobileNavOpen(false)}
          className="block rounded-lg px-2 py-1.5 -mx-2 hover:bg-slate-800/70 transition-colors"
        >
          <p className="text-sm font-medium text-white truncate">{displayName}</p>
          <p className="text-xs text-slate-400 truncate mt-0.5">
            {email} · {effectiveRole === 'admin' ? 'Admin' : 'Staff'}
          </p>
        </Link>

        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {!sidebarCollapsed && (
        <aside className="hidden lg:block w-60 xl:w-64 shrink-0 sticky top-0 h-screen">
          {sidebarContent}
        </aside>
      )}

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={
                sidebarCollapsed
                  ? 'Open navigation sidebar'
                  : 'Close sidebar to maximize workspace area'
              }
              aria-label={sidebarCollapsed ? 'Open navigation sidebar' : 'Close navigation sidebar'}
              className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 -ml-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                sidebarCollapsed
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {sidebarCollapsed ? (
                <>
                  <PanelLeftOpen className="w-4 h-4 shrink-0" />
                  <span>Open Sidebar</span>
                </>
              ) : (
                <>
                  <PanelLeftClose className="w-4 h-4 shrink-0" />
                  <span>Maximize</span>
                </>
              )}
            </button>
            <p className="text-sm font-medium text-slate-600 truncate">
              {breadcrumb}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {adminMode ? (
              <Link
                to="/expiry"
                title={`Expiry & Stock Alerts (${alertMeds.length})`}
                aria-label={`Expiry & Stock Alerts (${alertMeds.length})`}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  alertMeds.length > 0
                    ? 'border-red-200 bg-red-50/80 text-red-700 hover:bg-red-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Bell className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Expiry & Stock Alerts </span>
                <span>({alertMeds.length})</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setShowAlertsDrawer((p) => !p)}
                title={`Expiry & Stock Alerts (${alertMeds.length})`}
                aria-label={`Expiry & Stock Alerts (${alertMeds.length})`}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  alertMeds.length > 0
                    ? 'border-red-200 bg-red-50/80 text-red-700 hover:bg-red-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Bell className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Expiry & Stock Alerts </span>
                <span>({alertMeds.length})</span>
              </button>
            )}
            {primaryAction}
          </div>
        </header>

        <main
          className={`flex-1 px-4 sm:px-8 py-6 w-full mx-auto ${
            sidebarCollapsed ? 'max-w-none' : 'max-w-[1440px]'
          }`}
        >
          {!hideAlertBanner && alertMeds.length > 0 && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-red-800 min-w-0">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span className="truncate font-medium">{alertSummaryText}</span>
              </div>
              {adminMode ? (
                <Link
                  to="/expiry"
                  className="text-xs font-medium text-red-700 hover:text-red-900 underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  Review Alerts
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAlertsDrawer(true)}
                  className="text-xs font-medium text-red-700 hover:text-red-900 underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  Review Alerts
                </button>
              )}
            </div>
          )}

          {showAlertsDrawer && !adminMode && (
            <div className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Batch & Low Stock Warnings ({alertMeds.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAlertsDrawer(false)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Close
                </button>
              </div>
              {alertMeds.length === 0 ? (
                <p className="text-xs text-slate-500">All batches are healthy.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {alertMeds.slice(0, 8).map((m) => (
                    <div
                      key={m.id}
                      className="py-2 flex items-center justify-between gap-4"
                    >
                      <span className="font-medium text-slate-800">
                        {m.name} · Batch {m.batchNumber}
                      </span>
                      <span className="font-mono text-red-700">
                        {m.quantity} {m.unit} · Exp {m.expiryDate}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
