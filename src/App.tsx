import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ToastProvider } from '@/contexts/ToastContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import HomePage from '@/pages/HomePage';
import { InstallApp } from '@/components/InstallApp';

const TorneioDetailPage = lazy(() => import('@/pages/TorneioDetailPage'));
const SincronizarPage = lazy(() => import('@/pages/SincronizarPage'));
const ColetorLetzPlayPage = lazy(() => import('@/pages/ColetorLetzPlayPage'));
const AdminFontesPage = lazy(() => import('@/pages/AdminFontesPage'));

function PageLoader() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--fundo)]">
      <Loader2 className="h-7 w-7 animate-spin text-[var(--acento-forte)]" />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
    <ToastProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/torneio/:id" element={<TorneioDetailPage />} />
            <Route path="/sincronizar" element={<SincronizarPage />} />
            <Route path="/admin/fontes" element={<AdminFontesPage />} />
            <Route path="/coletor-letzplay" element={<ColetorLetzPlayPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <InstallApp />
      </BrowserRouter>
    </ToastProvider>
    </ThemeProvider>
  );
}
