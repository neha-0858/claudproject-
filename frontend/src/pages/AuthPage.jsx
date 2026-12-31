import React, { useState } from 'react';
import { Cloud, Server, Shield, Cpu, ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AuthPage({ onNotify }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    tenantName: '',
    department: 'Computer Science & Engineering',
  });

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      if (mode === 'login') {
        await login(form.email, form.password);
        onNotify?.('Signed in to NimbusLab console.', 'success');
      } else {
        await register(form);
        onNotify?.('Tenant workspace created successfully.', 'success');
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#060c18]">
      {/* Left Hero Panel */}
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden border-r border-slate-800/80 bg-gradient-to-br from-[#0b1933] via-[#081226] to-[#060c18] p-12 lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-lg shadow-blue-900/50">
            <Cloud className="h-6 w-6" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight text-white">NimbusLab</p>
            <p className="text-xs font-medium text-sky-400">Mini IaaS Cloud Management Console</p>
          </div>
        </div>

        <div className="max-w-lg space-y-6">
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-white">
            University Cloud Infrastructure, Simulated End-to-End.
          </h1>
          <p className="text-base leading-relaxed text-slate-300">
            Provision virtual machines across a four-node physical cluster, switch between Best-Fit
            and First-Fit placement policies, execute live migrations, and track usage-based billing
            directly from lifecycle timestamps.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-[#0b1529]/80 p-4">
              <Server className="h-5 w-5 text-sky-400" />
              <p className="mt-2.5 text-sm font-semibold text-white">4 Physical Hosts</p>
              <p className="mt-0.5 text-xs text-slate-400">16 cores · 32 GB each</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0b1529]/80 p-4">
              <Cpu className="h-5 w-5 text-cyan-400" />
              <p className="mt-2.5 text-sm font-semibold text-white">1.5x Overcommit</p>
              <p className="mt-0.5 text-xs text-slate-400">24 vCPU cap · No RAM OC</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0b1529]/80 p-4">
              <Shield className="h-5 w-5 text-emerald-400" />
              <p className="mt-2.5 text-sm font-semibold text-white">Strict Isolation</p>
              <p className="mt-0.5 text-xs text-slate-400">JWT & Tenant RBAC</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Cloud Hackathon 2026 · ABES Engineering College · Simulated IaaS Platform (No real billing)
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex w-full items-center justify-center p-6 sm:p-10 lg:w-1/2">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-white">NimbusLab</p>
              <p className="text-xs text-sky-400">Mini IaaS Console</p>
            </div>
          </div>

          <div className="panel p-7">
            <div className="mb-6 flex rounded-lg border border-slate-800 bg-[#081020] p-1">
              <button
                type="button"
                id="tab-login"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 rounded-md py-2 text-sm font-medium transition ${
                  mode === 'login'
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                id="tab-register"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 rounded-md py-2 text-sm font-medium transition ${
                  mode === 'register'
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Register Tenant
              </button>
            </div>

            <h2 className="text-xl font-bold text-white">
              {mode === 'login' ? 'Access Cloud Console' : 'Create Tenant Workspace'}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {mode === 'login'
                ? 'Sign in with your administrator or tenant credentials.'
                : 'Register a new department or student lab tenant account.'}
            </p>

            {error && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Full Name
                    </label>
                    <input
                      type="text"
                      name="name"
                      required
                      value={form.name}
                      onChange={handleChange}
                      placeholder="e.g., Neha Verma"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Tenant / Lab Name
                    </label>
                    <input
                      type="text"
                      name="tenantName"
                      required
                      value={form.tenantName}
                      onChange={handleChange}
                      placeholder="e.g., CSE Cloud Lab"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Department
                    </label>
                    <input
                      type="text"
                      name="department"
                      value={form.department}
                      onChange={handleChange}
                      placeholder="Computer Science & Engineering"
                      className="input-field"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Email Address
                </label>
                <input
                  type="email"
                  name="email"
                  required
                  value={form.email}
                  onChange={handleChange}
                  placeholder="you@nimbuslab.edu"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
                <input
                  type="password"
                  name="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={handleChange}
                  placeholder="Minimum 6 characters"
                  className="input-field"
                />
              </div>

              <button
                type="submit"
                id="btn-auth-submit"
                disabled={submitting}
                className="btn-primary mt-2 w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                  </>
                ) : (
                  <>
                    {mode === 'login' ? 'Sign In to Console' : 'Register Tenant'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
