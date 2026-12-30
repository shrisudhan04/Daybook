import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/onest';
import './utils/links'; // reads a sign-in link from the code email before any page opens
import './styles/tableFonts.css';
import './styles/index.css';
import App from './App';
import { openOnNewNote } from './hooks/useOpenOnNewNote';

openOnNewNote();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
