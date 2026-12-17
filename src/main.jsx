import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import Analysis from './Analysis';
import Catalog from './Catalog';
import Dashboard from './Dashboard';
import { EmptyPage, Layout } from './components';
import TripSelection from './TripSelection';
import { TripAccessProvider } from './TripAccess';
import './styles.css';

const Listing = lazy(() => import('./Listing'));
const Methodology = lazy(() => import('./Methodology'));
const OrderAnalysis = lazy(() => import('./OrderAnalysis'));
function LegacyMethodology({ to }) {
  const { search, hash } = useLocation();
  return <Navigate replace to={{ pathname: to, search, hash }} />;
}

const tripPages = <>
  <Route index element={<Dashboard />} />
  <Route path="dados" element={<Analysis />} />
  <Route path="metodologia/ordenador" element={<Suspense fallback={<p role="status">Carregando análise…</p>}><OrderAnalysis /></Suspense>} />
  <Route path="dados/metodologia" element={<LegacyMethodology to="../metodologia" />} />
  <Route path="dados/ordenador" element={<LegacyMethodology to="../metodologia/ordenador" />} />
  <Route path="metodologia" element={<Suspense fallback={<p role="status">Carregando metodologia…</p>}><Methodology /></Suspense>} />
  <Route path="imoveis" element={<Catalog />} />
  <Route path="imoveis/:id" element={<Suspense fallback={<p role="status">Carregando imóvel…</p>}><Listing /></Suspense>} />
  <Route path="*" element={<EmptyPage title="Página não encontrada" description="Confira o endereço ou volte ao catálogo." />} />
</>;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <TripAccessProvider><Routes>
        <Route path="/" element={<TripSelection />} />
        <Route path="viagens/:tripId" element={<Layout />}>{tripPages}</Route>
        <Route path="dados" element={<Navigate to="/" replace />} />
        <Route path="imoveis/*" element={<Navigate to="/" replace />} />
        <Route path="*" element={<TripSelection />} />
      </Routes></TripAccessProvider>
      <Analytics />
    </BrowserRouter>
  </StrictMode>,
);
