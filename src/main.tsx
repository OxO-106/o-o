import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { loadAccent } from './ui/hooks';
import { applyLook } from './ui/look';
import './styles.css';
import './paper.css';
import './discover.css';

loadAccent();
applyLook();


createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
