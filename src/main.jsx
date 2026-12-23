import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App.jsx';
import { I18nProvider } from './lib/i18n.jsx';
import { AuthProvider } from './lib/auth.jsx';
import { ToastProvider } from './components/ui.jsx';
import '@fontsource-variable/inter';
import '@fontsource-variable/kantumruy-pro';
import '@fontsource-variable/noto-sans-khmer';
import '@fontsource/battambang/400.css';
import '@fontsource/battambang/700.css';
import '@fontsource/hanuman/400.css';
import '@fontsource/hanuman/700.css';
import '@fontsource/nokora/400.css';
import '@fontsource/nokora/700.css';
import '@fontsource/siemreap/400.css';
import '@fontsource/moul/400.css';
import './styles.css';
import { registerServiceWorker } from './lib/pwa.js';
import { installTapFeedback } from './lib/uifx.js';

registerServiceWorker();
installTapFeedback();

// On GitHub Pages (served from /<repo>/) use HashRouter so deep links work without
// server-side rewrites. Everywhere else (local dev, a real backend deploy) use clean URLs.
const Router = import.meta.env.BASE_URL === '/' ? BrowserRouter : HashRouter;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Router>
      <I18nProvider>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </I18nProvider>
    </Router>
  </StrictMode>,
);
