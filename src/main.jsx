import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';

import App from './App';
import { DataProvider } from './context/data';
import { UiProvider } from './context/ui';
import './styles/index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <DataProvider>
        <UiProvider>
          <App />
        </UiProvider>
      </DataProvider>
    </HashRouter>
  </StrictMode>,
);
