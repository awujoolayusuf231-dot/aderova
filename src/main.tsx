import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import 'material-symbols/outlined.css';
import './index.css';
import { App } from './App';
import { AuthProvider } from './features/auth/AuthProvider';
import { ConfigError } from './pages/ConfigError';
import { PwaInstallPrompt } from './components/layout/PwaInstallPrompt';
import { env, envProblems } from './lib/env';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    // OneSignal already uses this root-scope worker for web push. PWA caching
    // is integrated into it so a second "/" worker cannot replace push support.
    void navigator.serviceWorker.register('/OneSignalSDKWorker.js', { scope: '/' }).catch((error) => {
      console.warn('Aderova Pulse service worker could not be registered.', error);
    });
  });
}

const root = createRoot(document.getElementById('root') as HTMLElement);

if (!env) {
  root.render(
    <StrictMode>
      <ConfigError problems={envProblems} />
    </StrictMode>,
  );
} else {
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <App />
            <PwaInstallPrompt />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}
