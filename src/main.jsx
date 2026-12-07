import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { BrowserRouter, Route, Routes } from 'react-router';
import Analysis from './Analysis';
import Catalog from './Catalog';
import Dashboard from './Dashboard';
import { EmptyPage, Layout } from './components';
import './styles.css';

const Listing = lazy(() => import('./Listing'));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="dados" element={<Analysis />} />
          <Route path="imoveis" element={<Catalog />} />
          <Route path="imoveis/:id" element={<Suspense fallback={<p role="status">Carregando imóvel…</p>}><Listing /></Suspense>} />
          <Route path="*" element={<EmptyPage title="Página não encontrada" description="Confira o endereço ou volte ao catálogo." />} />
        </Route>
      </Routes>
      <Analytics />
    </BrowserRouter>
  </StrictMode>,
);
