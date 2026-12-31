import React, { useState, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Toast from './components/Toast';
import LoadingSpinner from './components/LoadingSpinner';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import HostsPage from './pages/HostsPage';
import VmsPage from './pages/VmsPage';
import CreateVmPage from './pages/CreateVmPage';
import MigrationPage from './pages/MigrationPage';
import TenantsPage from './pages/TenantsPage';
import BillingPage from './pages/BillingPage';
import EventsPage from './pages/EventsPage';
import AutoScalingPage from './pages/AutoScalingPage';
import SettingsPage from './pages/SettingsPage';

function ConsoleShell() {
  const { user, isAdmin, loading } = useAuth();
  const [activePage, setActivePage] = useState('dashboard');
  const [toast, setToast] = useState(null);

  const notify = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060c18]">
        <LoadingSpinner label="Initializing NimbusLab console..." />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthPage onNotify={notify} />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // Guard admin-only views in the UI (backend independently enforces 403)
  const adminOnlyPages = new Set(['migration', 'tenants', 'autoscaling']);
  const resolvedPage = !isAdmin && adminOnlyPages.has(activePage) ? 'dashboard' : activePage;

  const renderPage = () => {
    switch (resolvedPage) {
      case 'hosts':
        return <HostsPage onNotify={notify} />;
      case 'vms':
        return <VmsPage onNavigate={setActivePage} onNotify={notify} />;
      case 'create-vm':
        return <CreateVmPage onNavigate={setActivePage} onNotify={notify} />;
      case 'migration':
        return <MigrationPage onNotify={notify} />;
      case 'tenants':
        return <TenantsPage onNotify={notify} />;
      case 'billing':
        return <BillingPage onNotify={notify} />;
      case 'events':
        return <EventsPage onNotify={notify} />;
      case 'autoscaling':
        return <AutoScalingPage onNotify={notify} />;
      case 'settings':
        return <SettingsPage onNotify={notify} />;
      case 'dashboard':
      default:
        return <DashboardPage onNavigate={setActivePage} onNotify={notify} />;
    }
  };

  return (
    <Layout activePage={resolvedPage} onNavigate={setActivePage}>
      {renderPage()}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ConsoleShell />
    </AuthProvider>
  );
}
