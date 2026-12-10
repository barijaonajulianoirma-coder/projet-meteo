import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth.js';
import { AuthGate } from './components/AuthGate.js';
import { CoordinatesProvider } from './coordinates.js';
import { PreferencesProvider } from './preferences.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { Layout } from './components/Layout.js';
import { Loading } from './components/ui.js';
import './index.css';
import './theme.css';
import './dashboard.css';
import './comparison.css';

const Dashboard = lazy(() => import('./pages/Dashboard.js').then((m) => ({ default: m.Dashboard })));
const Forecasts = lazy(() => import('./pages/Forecasts.js').then((m) => ({ default: m.Forecasts })));
const CityComparison = lazy(() =>
  import('./pages/CityComparison.js').then((m) => ({ default: m.CityComparison })),
);
const History = lazy(() => import('./pages/History.js').then((m) => ({ default: m.History })));
const Agronomy = lazy(() => import('./pages/Agronomy.js').then((m) => ({ default: m.Agronomy })));
const Methodology = lazy(() => import('./pages/Methodology.js').then((m) => ({ default: m.Methodology })));
const Settings = lazy(() => import('./pages/Settings.js').then((m) => ({ default: m.Settings })));
const NotFound = lazy(() => import('./pages/NotFound.js').then((m) => ({ default: m.NotFound })));

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable dans le DOM.');

// Sur GitHub Pages, l'application vit sous /<dépôt>/ : BASE_URL le reflète.
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

createRoot(root).render(
  <StrictMode>
    <BrowserRouter basename={basename}>
      <AuthProvider>
        <AuthGate>
          <PreferencesProvider>
            <CoordinatesProvider>
              <Layout>
                <ErrorBoundary>
                  <Suspense fallback={<Loading label="Chargement de la page…" />}>
                    <Routes>
                      <Route path="/" element={<Dashboard />} />
                      <Route path="/previsions" element={<Forecasts />} />
                      <Route path="/comparaison" element={<CityComparison />} />
                      <Route path="/historique" element={<History />} />
                      <Route path="/agronomie" element={<Agronomy />} />
                      <Route path="/methodologie" element={<Methodology />} />
                      <Route path="/parametres" element={<Settings />} />
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                </ErrorBoundary>
              </Layout>
            </CoordinatesProvider>
          </PreferencesProvider>
        </AuthGate>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
