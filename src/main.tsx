import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Two-tier Google Maps Platform quota & authorization detector (runs before React renders)
declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

const dispatchGmpQuotaError = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-error'));
};

window.gm_authFailure = () => {
  dispatchGmpQuotaError();
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const joined = args.map((a) => (typeof a === 'string' ? a : '')).join(' ');
  if (
    /OVER_QUERY_LIMIT|OverQuotaMapError|REQUEST_DENIED|BillingNotEnabledMapError|ApiNotActivatedMapError/i.test(
      joined,
    )
  ) {
    dispatchGmpQuotaError();
  }
  originalConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
