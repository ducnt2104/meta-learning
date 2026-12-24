import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { flushSubmissionQueue } from './lib/offlineQueue';
import './index.css';
import '@/effects/effects.css';

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    flushSubmissionQueue().catch(() => {});
  });
  // Flush any queued offline submissions on startup
  setTimeout(() => {
    flushSubmissionQueue().catch(() => {});
  }, 1500);

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => {
          navigator.serviceWorker.addEventListener('message', (event) => {
            if (event.data?.type === 'FLUSH_SUBMISSION_QUEUE') {
              flushSubmissionQueue().catch(() => {});
            }
          });
        })
        .catch(() => {});
    });
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
