import { useEffect, useState } from 'react';

export type AppView =
  | 'home'
  | 'repair_new'
  | 'repair_detail'
  | 'database'
  | 'diy'
  | 'map'
  | 'parts'
  | 'volunteers'
  | 'fixer_portal'
  | 'logbook'
  | 'passport_verify'
  | 'impact'
  | 'dashboard'
  | 'settings'
  | 'admin'
  | 'login'
  | 'signup'
  | 'not_found';

export interface RouteMatch {
  view: AppView;
  path: string;
  paramId?: string;
  query: URLSearchParams;
}

const VIEW_TO_PATH: Record<string, string> = {
  home: '/',
  repair_new: '/repair/new',
  database: '/hub',
  hub: '/hub',
  diy: '/diy',
  map: '/fixers',
  fixers: '/fixers',
  parts: '/parts',
  volunteers: '/volunteers',
  fixer_portal: '/radar',
  radar: '/radar',
  logbook: '/logbook',
  impact: '/impact',
  dashboard: '/dashboard',
  settings: '/settings',
  admin: '/admin',
  login: '/login',
  signup: '/signup',
};

export function matchRoute(pathname = window.location.pathname, search = window.location.search): RouteMatch {
  const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const query = new URLSearchParams(search);

  if (cleanPath === '/' || cleanPath === '') {
    return { view: 'home', path: '/', query };
  }
  if (cleanPath === '/repair/new') {
    return { view: 'repair_new', path: '/repair/new', query };
  }
  if (cleanPath.startsWith('/repair/')) {
    const paramId = decodeURIComponent(cleanPath.slice('/repair/'.length));
    return { view: 'repair_detail', path: cleanPath, paramId, query };
  }
  if (cleanPath === '/hub' || cleanPath === '/database') {
    return { view: 'database', path: '/hub', query };
  }
  if (cleanPath === '/diy') {
    return { view: 'diy', path: '/diy', query };
  }
  if (cleanPath === '/fixers' || cleanPath === '/map') {
    return { view: 'map', path: '/fixers', query };
  }
  if (cleanPath === '/parts') {
    return { view: 'parts', path: '/parts', query };
  }
  if (cleanPath === '/volunteers') {
    return { view: 'volunteers', path: '/volunteers', query };
  }
  if (cleanPath === '/radar') {
    return { view: 'fixer_portal', path: '/radar', query };
  }
  if (cleanPath === '/logbook') {
    return { view: 'logbook', path: '/logbook', query };
  }
  if (cleanPath.startsWith('/logbook/')) {
    const paramId = decodeURIComponent(cleanPath.slice('/logbook/'.length));
    return { view: 'passport_verify', path: cleanPath, paramId, query };
  }
  if (cleanPath === '/impact') {
    return { view: 'impact', path: '/impact', query };
  }
  if (cleanPath === '/dashboard') {
    return { view: 'dashboard', path: '/dashboard', query };
  }
  if (cleanPath === '/settings') {
    return { view: 'settings', path: '/settings', query };
  }
  if (cleanPath === '/admin') {
    return { view: 'admin', path: '/admin', query };
  }
  if (cleanPath === '/login') {
    return { view: 'login', path: '/login', query };
  }
  if (cleanPath === '/signup') {
    return { view: 'signup', path: '/signup', query };
  }

  return { view: 'not_found', path: cleanPath, query };
}

export function resolvePathForView(viewOrPath: string, paramId?: string): string {
  if (viewOrPath.startsWith('/')) return viewOrPath;
  if (viewOrPath === 'repair_detail' && paramId) return `/repair/${encodeURIComponent(paramId)}`;
  if (viewOrPath === 'passport_verify' && paramId) return `/logbook/${encodeURIComponent(paramId)}`;
  return VIEW_TO_PATH[viewOrPath] || '/';
}

export function navigateTo(viewOrPath: string, paramId?: string, replace = false) {
  const targetPath = resolvePathForView(viewOrPath, paramId);
  const currentFull = window.location.pathname + window.location.search;
  if (currentFull !== targetPath) {
    if (replace) {
      window.history.replaceState({}, '', targetPath);
    } else {
      window.history.pushState({}, '', targetPath);
    }
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function useAppRoute(): RouteMatch {
  const [route, setRoute] = useState<RouteMatch>(() => matchRoute());

  useEffect(() => {
    const handlePop = () => {
      setRoute(matchRoute());
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  return route;
}
