import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { updateUserAccess } from '../lib/pharmacyService';
import type { UserProfile, UserRole, UserStatus } from '../types/pharmacy';

export function StaffAccessPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const uid = firebaseUser?.uid;
  const adminAuthorized = isAdmin && effectiveRole === 'admin';

  useEffect(() => {
    if (!authReady || !uid || !adminAuthorized) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'users'),
      orderBy('displayName', 'asc'),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'users');
      }
    );
    return unsub;
  }, [authReady, uid, adminAuthorized]);

  async function handleRoleOrStatusChange(
    target: UserProfile,
    nextRole: UserRole,
    nextStatus: UserStatus
  ) {
    if (!uid) return;
    setBusyUid(target.uid);
    try {
      await updateUserAccess({
        targetUser: target,
        role: nextRole,
        status: nextStatus,
        adminUid: uid,
      });
      setFeedback(
        `Updated ${target.displayName} to ${
          nextRole === 'admin' ? 'Administrator' : 'Pharmacy Staff'
        } (${nextStatus}).`
      );
    } finally {
      setBusyUid(null);
    }
  }

  if (!adminAuthorized) {
    return (
      <AppShell breadcrumb="Admin Panel / Staff & Access">
        <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-lg mx-auto text-center mt-8">
          <ShieldAlert className="w-8 h-8 text-red-700 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-2">
            Administrator access required
          </h2>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            Personnel directory and role elevation controls are restricted to verified Pharmacy Administrators.
          </p>
          <Link
            to="/"
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
          >
            Return to Workspace
          </Link>
        </div>
      </AppShell>
    );
  }

  const pendingElevation = users.filter(
    (u) => u.requestedRole === 'admin' && u.role === 'staff'
  );

  return (
    <AppShell breadcrumb="Admin Panel / Staff & Access">
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Staff & Role Access Control
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Approve administrator requests, manage seller counter permissions, and suspend inactive accounts.
        </p>
      </div>

      {feedback && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-emerald-700"
          >
            Dismiss
          </button>
        </div>
      )}

      {pendingElevation.length > 0 && (
        <section className="mb-6 bg-amber-50/70 border border-amber-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-amber-950 mb-1">
            Pending Administrator Role Requests ({pendingElevation.length})
          </h2>
          <p className="text-xs text-amber-900 mb-4">
            The following personnel requested Administrator access during registration and currently hold Staff permissions.
          </p>
          <div className="space-y-2.5">
            {pendingElevation.map((u) => (
              <div
                key={u.uid}
                className="bg-white border border-amber-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {u.displayName} · <span className="font-mono text-xs">{u.licenseNumber}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {u.email} · {u.department}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyUid === u.uid}
                  onClick={() =>
                    void handleRoleOrStatusChange(u, 'admin', u.status)
                  }
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                >
                  Approve Administrator
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No registered pharmacy personnel found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Personnel</th>
                  <th className="py-3 px-4">License & Department</th>
                  <th className="py-3 px-4">Assigned Role</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4 text-right">Access Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {users.map((u) => {
                  const isSelf = u.uid === uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {u.displayName} {isSelf && <span className="text-xs text-slate-400">(You)</span>}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs text-slate-800">
                          {u.licenseNumber}
                        </div>
                        <div className="text-xs text-slate-500">{u.department}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            u.role === 'admin' ? 'text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {u.role === 'admin' ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          <span>
                            {u.role === 'admin' ? 'Administrator' : 'Pharmacy Staff'}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium capitalize">
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isSelf ? (
                          <span className="text-xs text-slate-400">
                            Active session
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() =>
                                void handleRoleOrStatusChange(
                                  u,
                                  u.role === 'admin' ? 'staff' : 'admin',
                                  u.status
                                )
                              }
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                            >
                              {u.role === 'admin' ? 'Set Staff' : 'Make Admin'}
                            </button>
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() =>
                                void handleRoleOrStatusChange(
                                  u,
                                  u.role,
                                  u.status === 'active' ? 'suspended' : 'active'
                                )
                              }
                              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                                u.status === 'active'
                                  ? 'text-red-700 bg-red-50 hover:bg-red-100'
                                  : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                              }`}
                            >
                              {u.status === 'active' ? 'Suspend' : 'Activate'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
