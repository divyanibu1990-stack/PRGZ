/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import type { AddOnItem, AuthUser, RealtimeEventPayload, ServicePackage } from './shared/types';
import { apiFetch } from './utils/api';
import { useRealtimeEvents } from './hooks/useRealtimeEvents';
import { Navbar, type ActiveRoute } from './components/Navbar';
import { AgencyShowcase } from './components/AgencyShowcase';
import { CheckoutModal } from './components/CheckoutModal';
import { CustomerPortal } from './components/CustomerPortal';
import { AdminDashboard } from './components/AdminDashboard';

interface EmailActionLink {
  type: 'verify-email' | 'reset-password';
  token: string;
}

function resolveEmailActionFromLocation(): EmailActionLink | null {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token')?.trim() || '';
  if ((path === '/verify-email' || params.get('mode') === 'verify-email') && token) {
    return { type: 'verify-email', token };
  }
  if ((path === '/reset-password' || params.get('mode') === 'reset-password') && token) {
    return { type: 'reset-password', token };
  }
  return null;
}

function resolveRouteFromLocation(): ActiveRoute {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace('#', '').replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();
  if (path === '/owner' || path === '/admin' || hash === 'owner' || hash === 'admin') {
    return 'owner';
  }
  if (
    path === '/portal' ||
    path === '/verify-email' ||
    path === '/reset-password' ||
    hash === 'portal'
  ) {
    return 'portal';
  }
  return 'home';
}

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>(() => resolveRouteFromLocation());
  const [emailAction, setEmailAction] = useState<EmailActionLink | null>(() =>
    resolveEmailActionFromLocation()
  );
  const [services, setServices] = useState<ServicePackage[]>([]);
  const [addOns, setAddOns] = useState<AddOnItem[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutServiceId, setCheckoutServiceId] = useState<string | null>(null);
  const [portalLookup, setPortalLookup] = useState<{
    orderNumber: string;
    email: string;
  } | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      const data = await apiFetch<{
        services: ServicePackage[];
        addOns: AddOnItem[];
      }>('/api/public/catalog');
      setServices(data.services);
      setAddOns(data.addOns);
    } catch {
      // Keep previous catalog state on transient errors
    } finally {
      setLoadingServices(false);
    }
  }, []);

  const handleGlobalEvent = useCallback(
    (evt: RealtimeEventPayload) => {
      if (evt.type === 'services:updated') {
        loadCatalog();
      }
    },
    [loadCatalog]
  );

  useRealtimeEvents(handleGlobalEvent, true);

  useEffect(() => {
    loadCatalog();
    const syncLocation = () => {
      setRoute(resolveRouteFromLocation());
      setEmailAction(resolveEmailActionFromLocation());
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, [loadCatalog]);

  function navigate(nextRoute: ActiveRoute, sectionId?: string) {
    setRoute(nextRoute);
    if (nextRoute === 'home') {
      const target = sectionId ? `/#${sectionId}` : '/';
      window.history.pushState(null, '', target);
      if (sectionId) {
        setTimeout(() => {
          document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
        }, 40);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (nextRoute === 'portal') {
      window.history.pushState(null, '', '/portal');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.history.pushState(null, '', '/owner');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function openCheckout(service?: ServicePackage) {
    setCheckoutServiceId(service?.id || services[1]?.id || services[0]?.id || null);
    setCheckoutOpen(true);
  }

  // Standalone password-protected Owner Website (completely separate from Customer Website)
  if (route === 'owner') {
    return (
      <div className="min-h-screen bg-[#06070b] text-[#f4f6fb]">
        <AdminDashboard
          currentUser={currentUser}
          onAuthChange={(user) => setCurrentUser(user)}
          onServicesChanged={loadCatalog}
          onOpenCustomerSite={() => navigate('home')}
        />
      </div>
    );
  }

  // Customer Website (Storefront + Client Portal)
  return (
    <div className="min-h-screen bg-[#06070b] text-[#f4f6fb]">
      <Navbar
        activeRoute={route}
        onNavigate={navigate}
        onStartProject={() => openCheckout()}
      />

      {route === 'home' && (
        <AgencyShowcase
          services={services}
          loadingServices={loadingServices}
          onSelectService={(svc) => openCheckout(svc)}
          onOpenPortal={() => navigate('portal')}
          onOpenOwner={() => navigate('owner')}
        />
      )}

      {route === 'portal' && (
        <CustomerPortal
          currentUser={currentUser}
          initialLookup={portalLookup}
          initialEmailAction={emailAction}
          onClearEmailAction={() => {
            setEmailAction(null);
            window.history.replaceState(null, '', '/portal');
          }}
          onAuthChange={(user) => setCurrentUser(user)}
          onStartProject={() => openCheckout()}
          onOpenOwner={() => navigate('owner')}
        />
      )}

      <CheckoutModal
        isOpen={checkoutOpen}
        services={services}
        addOns={addOns}
        initialServiceId={checkoutServiceId}
        currentUser={currentUser}
        onClose={() => setCheckoutOpen(false)}
        onOrderComplete={({ user }) => {
          if (user) setCurrentUser(user);
        }}
        onGoToPortal={(orderNumber, email) => {
          if (orderNumber && email) {
            setPortalLookup({ orderNumber, email });
          }
          navigate('portal');
        }}
      />
    </div>
  );
}
