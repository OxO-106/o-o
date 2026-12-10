import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { loadAccent } from './ui/hooks';
import './styles.css';

loadAccent();

// iOS Home Screen apps with a translucent status bar report a viewport that is
// shorter than the screen by the status-bar height, leaving a gap at the bottom.
// In standalone mode the app always fills the screen, so use the screen size.
function setAppHeight() {
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    matchMedia('(display-mode: standalone)').matches;
  let h = window.innerHeight;
  if (standalone) {
    const landscape = window.innerWidth > window.innerHeight;
    const full = landscape ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    h = Math.max(h, full);
  }
  document.documentElement.style.setProperty('--app-h', `${h}px`);
}
setAppHeight();
window.addEventListener('resize', setAppHeight);
window.addEventListener('orientationchange', () => setTimeout(setAppHeight, 300));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
