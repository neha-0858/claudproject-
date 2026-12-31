import React, { useState } from 'react';
import {
  LayoutDashboard,
  Server,
  Monitor,
  PlusSquare,
  ArrowLeftRight,
  Users,
  ReceiptIndianRupee,
  ScrollText,
  TrendingUp,
  Settings,
  LogOut,
  Menu,
  X,
  Cloud,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Layout({ activePage, onNavigate, children }) {
  const { user, tenant, settings, isAdmin, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'hosts', label: 'Physical Hosts', icon: Server },
    { id: 'vms', label: 'Virtual Machines', icon: Monitor },
    { id: 'create-vm', label: 'Create VM', icon: PlusSquare },
    ...(isAdmin ? [{ id: 'migration', label: 'Live Migration', icon: ArrowLeftRight }] : []),
    ...(isAdmin ? [{ id: 'tenants', label: 'Tenants', icon: Users }] : []),
    { id: 'billing', label: 'Billing & Metering', icon: ReceiptIndianRupee },
    { id: 'events', label: 'Event Logs', icon: ScrollText },
    ...(isAdmin ? [{ id: 'autoscaling', label: 'Auto Scaling', icon: TrendingUp }] : []),
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleSelect = (id) => {
    onNavigate(id);
    setSidebarOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-[#060c18] text-slate-100">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-800/90 bg-[#081020] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/90 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-lg shadow-blue-900/40">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-wide text-white">NimbusLab</p>
              <p className="text-[11px] font-medium text-sky-400">Mini IaaS Console</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`nav-${item.id}`}
                onClick={() => handleSelect(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-gradient-to-r from-sky-500/20 to-blue-600/10 text-sky-300 ring-1 ring-sky-500/30'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/90 p-4">
          <div className="mb-3 rounded-lg border border-slate-800 bg-[#0b1426] px-3 py-2.5">
            <div className="flex items-center gap-2">
              {isAdmin ? (
                <ShieldCheck className="h-4 w-4 shrink-0 text-sky-400" />
              ) : (
                <UserCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{user?.name}</p>
                <p className="truncate text-[11px] text-slate-400">
                  {isAdmin ? 'Administrator' : tenant?.name || 'Tenant'}
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            id="btn-logout"
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-800/90 bg-[#081020]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <p className="text-sm font-semibold text-white">
                {navItems.find((n) => n.id === activePage)?.label || 'Console'}
              </p>
              <p className="hidden text-xs text-slate-400 sm:block">
                ABES Engineering College · Simulated Cloud Infrastructure
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {settings?.placementPolicy && (
              <div className="hidden items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs sm:flex">
                <span className="text-slate-400">Policy:</span>
                <span className="font-semibold text-sky-300">{settings.placementPolicy}</span>
              </div>
            )}
            <span
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                isAdmin
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {isAdmin ? 'Admin' : 'Tenant'}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
