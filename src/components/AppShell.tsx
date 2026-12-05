import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  Boxes,
  LogOut,
  Menu,
  ShieldCheck,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AppShellProps {
  title: string;
  breadcrumb: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  title,
  breadcrumb,
  primaryAction,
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();

  const navItems = [
    { to: '/', label: 'Inventory', icon: Boxes, adminOnly: false },
    { to: '/movements', label: 'Movements & Restocks', icon: Activity, adminOnly: false },
    { to: '/suppliers', label: 'Suppliers', icon: Truck, adminOnly: false },
    { to: '/staff', label: 'Staff & Roles', icon: Users, adminOnly: true },
  ];

  const visibleNavItems = navItems.filter(
    (item) => !item.adminOnly || effectiveRole === 'admin'
  );

  const displayName =
    profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Pharmacy User';
  const department = profile?.department || 'General Dispensary';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
        <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
          Veridian Rx
        </span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Primary navigation">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileNavOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-teal-50 text-teal-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-teal-700' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {isAdmin && (
        <div className="px-4 py-4 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-500 mb-2">
            Workspace view mode
          </p>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPreviewRole(null)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                previewRole === null
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => setPreviewRole('staff')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                previewRole === 'staff'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Staff
            </button>
          </div>
        </div>
      )}

      <div className="px-5 py-4 border-t border-slate-200">
        <div className="mb-3">
          <p className="text-sm font-medium text-slate-900 truncate">
            {displayName}
          </p>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {effectiveRole === 'admin' ? 'Administrator' : 'Pharmacy Staff'} · {department}
          </p>
          {profile?.licenseNumber && (
            <p className="text-xs font-mono text-slate-400 mt-0.5 truncate">
              {profile.licenseNumber}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-4 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 truncate">{breadcrumb}</p>
              <h1 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight truncate">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {previewRole === 'staff' && isAdmin && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 mr-2 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5" />
                Previewing Staff Mode
              </span>
            )}
            {primaryAction}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
