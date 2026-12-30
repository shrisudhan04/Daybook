import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/onest';
import '../styles/index.css';
import '../styles/addin.css';
import Panel from './Panel';
import { ToastProvider } from '../context/ToastContext';
import { setDevicePlatform } from '../premium/premiumService';
import { appTooltips } from '../utils/tooltips';

appTooltips();

setDevicePlatform('excel');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <Panel />
    </ToastProvider>
  </StrictMode>,
);
