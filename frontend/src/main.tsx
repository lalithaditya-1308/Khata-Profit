import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { App } from './App';
import { I18nProvider } from './i18n';
import { AuthProvider } from './lib/auth';
import { ThemeProvider } from './lib/theme';
import { VoiceProvider } from './lib/voice';
import { ShopProvider } from './data/store';

// Apply the saved light or dark theme before the first paint.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <I18nProvider>
          <VoiceProvider>
            <AuthProvider>
              <ShopProvider>
                <App />
              </ShopProvider>
            </AuthProvider>
          </VoiceProvider>
        </I18nProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
