// Tiny inline icon set (24×24, currentColor).
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function I({ size = 24, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const Play = (p: P) => <I {...p}><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" /></I>;
export const Pause = (p: P) => <I {...p}><rect x="5.5" y="4" width="4.5" height="16" rx="1.2" /><rect x="14" y="4" width="4.5" height="16" rx="1.2" /></I>;
export const Next = (p: P) => <I {...p}><path d="M4 5.2v13.6a1 1 0 0 0 1.53.85L16 13v5.5a1 1 0 0 0 2 0v-13a1 1 0 0 0-2 0V11L5.53 4.35A1 1 0 0 0 4 5.2z" /></I>;
export const Prev = (p: P) => <I {...p}><path d="M20 5.2v13.6a1 1 0 0 1-1.53.85L8 13v5.5a1 1 0 0 1-2 0v-13a1 1 0 0 1 2 0V11l10.47-6.65A1 1 0 0 1 20 5.2z" /></I>;
export const Shuffle = (p: P) => <I {...p}><g {...stroke}><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></g></I>;
export const Repeat = (p: P) => <I {...p}><g {...stroke}><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></g></I>;
export const RepeatOne = (p: P) => <I {...p}><g {...stroke}><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /><path d="M11 10h1v4" /></g></I>;
export const Heart = (p: P) => <I {...p}><path {...stroke} d="M19.5 12.6 12 20l-7.5-7.4A5 5 0 1 1 12 6.1a5 5 0 1 1 7.5 6.5z" /></I>;
export const HeartFill = (p: P) => <I {...p}><path d="M19.5 12.6 12 20l-7.5-7.4A5 5 0 1 1 12 6.1a5 5 0 1 1 7.5 6.5z" /></I>;
export const More = (p: P) => <I {...p}><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></I>;
export const Search = (p: P) => <I {...p}><g {...stroke}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></g></I>;
export const Home = (p: P) => <I {...p}><g {...stroke}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></g></I>;
export const Library = (p: P) => <I {...p}><g {...stroke}><path d="M4 3v18M9 3v18M14 4l5 16.5" /></g></I>;
export const Back = (p: P) => <I {...p}><path {...stroke} d="m15 18-6-6 6-6" /></I>;
export const ChevronRight = (p: P) => <I {...p}><path {...stroke} d="m9 18 6-6-6-6" /></I>;
export const ChevronDown = (p: P) => <I {...p}><path {...stroke} d="m6 9 6 6 6-6" /></I>;
export const Plus = (p: P) => <I {...p}><path {...stroke} d="M12 5v14M5 12h14" /></I>;
export const Queue = (p: P) => <I {...p}><g {...stroke}><path d="M3 6h13M3 12h13M3 18h8" /><path d="M17 15v6l4-3z" fill="currentColor" /></g></I>;
export const Drag = (p: P) => <I {...p}><g {...stroke}><path d="M4 9h16M4 15h16" /></g></I>;
export const Close = (p: P) => <I {...p}><path {...stroke} d="M18 6 6 18M6 6l12 12" /></I>;
export const Trash = (p: P) => <I {...p}><g {...stroke}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></g></I>;
export const Import = (p: P) => <I {...p}><g {...stroke}><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></g></I>;
export const Settings = (p: P) => <I {...p}><g {...stroke}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></g></I>;
export const Note = (p: P) => <I {...p}><path d="M9 18V5l12-2v13" {...stroke} /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></I>;
export const Clock = (p: P) => <I {...p}><g {...stroke}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></g></I>;
export const User = (p: P) => <I {...p}><g {...stroke}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></g></I>;
export const Disc = (p: P) => <I {...p}><g {...stroke}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /></g></I>;
export const ListIcon = (p: P) => <I {...p}><g {...stroke}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></g></I>;
export const Download = (p: P) => <I {...p}><g {...stroke}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v8M8.5 12.5l3.5 3.5 3.5-3.5" /></g></I>;
export const Check = (p: P) => <I {...p}><path {...stroke} d="m5 12.5 4.5 4.5L19 7.5" /></I>;
export const Retry = (p: P) => <I {...p}><g {...stroke}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></g></I>;
export const Globe = (p: P) => <I {...p}><g {...stroke}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></g></I>;
export const Edit =(p: P) => <I {...p}><g {...stroke}><path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z" /></g></I>;
