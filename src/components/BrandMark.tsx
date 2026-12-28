import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { sanitizeUrl, teamInitials } from '../lib/validation.ts';

export function LegaLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 shadow-lg shadow-blue-950/60">
        <svg viewBox="0 0 36 36" className="h-6 w-6" fill="none" aria-hidden="true">
          <path
            d="M8 14l4.5 3.2L18 9l5.5 8.2L28 14l-2 9H10l-2-9z"
            fill="#FBBF24"
            stroke="#FEF3C7"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="7" y="23" width="22" height="6" rx="3" fill="#0B112B" stroke="#60A5FA" strokeWidth="1.4" />
          <circle cx="13" cy="26" r="1.4" fill="#60A5FA" />
          <circle cx="23" cy="26" r="1.4" fill="#A78BFA" />
        </svg>
      </div>
      {!compact && (
        <span className="font-display text-2xl font-extrabold tracking-wide text-white whitespace-nowrap shrink-0">
          LEGA <span className="bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">LIVE</span>
        </span>
      )}
    </div>
  );
}

export function LegaHeroCrest() {
  return (
    <svg viewBox="0 0 120 82" className="h-16 w-24 sm:h-20 sm:w-28 drop-shadow-[0_6px_22px_rgba(37,99,235,0.45)]" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="crownGrad" x1="0" y1="0" x2="120" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="padGrad" x1="16" y1="36" x2="104" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="55%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <path
        d="M32 34l8-19 20 12 20-12 8 19H32z"
        fill="url(#crownGrad)"
        stroke="#FEF3C7"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="40" cy="12" r="3" fill="#FEF08A" />
      <circle cx="60" cy="7" r="3.5" fill="#FEF08A" />
      <circle cx="80" cy="12" r="3" fill="#FEF08A" />
      <path
        d="M24 44c0-7.2 5.8-13 13-13h46c7.2 0 13 5.8 13 13l7 21c2.1 6.4-2.6 13-9.3 13-4.1 0-7.8-2.4-9.4-6.2l-3.6-8.3H39.3l-3.6 8.3c-1.6 3.8-5.3 6.2-9.4 6.2-6.7 0-11.4-6.6-9.3-13l7-21z"
        fill="url(#padGrad)"
        stroke="#93C5FD"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M39 43v14M32 50h14" stroke="#E0F2FE" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="80" cy="45" r="3" fill="#FDE047" />
      <circle cx="88" cy="50" r="3" fill="#F87171" />
      <circle cx="80" cy="55" r="3" fill="#60A5FA" />
      <circle cx="72" cy="50" r="3" fill="#34D399" />
      <circle cx="60" cy="50" r="6" fill="#0B112B" stroke="#93C5FD" strokeWidth="1.6" />
      <polygon points="60,46.5 63.2,48.8 62,52.5 58,52.5 56.8,48.8" fill="#E0F2FE" />
    </svg>
  );
}

export function TeamCrest({
  name,
  color = '#2563EB',
  logoUrl,
  size = 'md',
}: {
  name: string;
  color?: string;
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const safeLogo = sanitizeUrl(logoUrl);
  const dims = size === 'sm' ? 'h-9 w-9 text-[11px]' : size === 'lg' ? 'h-16 w-16 text-base' : 'h-12 w-12 text-xs';
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : '#2563EB';
  const abbr = teamInitials(name);
  const isLight = safeColor.toLowerCase() === '#f8fafc' || safeColor.toLowerCase() === '#ffffff';

  if (safeLogo && !failed) {
    return (
      <div
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#070B1E] border border-blue-400/30 p-0.5 shadow-md ${dims}`}
        title={name}
      >
        <img
          src={safeLogo}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain rounded-lg"
        />
      </div>
    );
  }

  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center ${dims}`} title={name}>
      <svg viewBox="0 0 64 72" className="h-full w-full drop-shadow-md" aria-hidden="true">
        <path
          d="M32 3L8 12v22c0 16.4 10.6 28.4 24 35 13.4-6.6 24-18.6 24-35V12L32 3z"
          fill={safeColor}
          stroke={isLight ? '#334155' : 'rgba(255,255,255,0.65)'}
          strokeWidth="2.5"
        />
        <path
          d="M32 8L13 15v19c0 13.2 8.2 23.1 19 28.7 10.8-5.6 19-15.5 19-28.7V15L32 8z"
          fill="none"
          stroke={isLight ? 'rgba(15,23,42,0.2)' : 'rgba(0,0,0,0.28)'}
          strokeWidth="2"
        />
      </svg>
      <span
        className={`absolute font-display font-extrabold tracking-wide ${
          isLight ? 'text-slate-900' : 'text-white'
        }`}
      >
        {abbr}
      </span>
    </div>
  );
}

export function UserAvatar({
  src,
  name,
  verified = false,
  isLive = false,
  size = 'md',
}: {
  src?: string;
  name: string;
  verified?: boolean;
  isLive?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeUrl(src);
  const sizeClass =
    size === 'xs'
      ? 'h-7 w-7 text-[10px]'
      : size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
      ? 'h-16 w-16 text-lg'
      : size === 'xl'
      ? 'h-24 w-24 text-2xl'
      : 'h-10 w-10 text-xs';

  const initials = (name || 'LG')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center">
      <div
        className={`${sizeClass} overflow-hidden rounded-full flex items-center justify-center font-bold bg-gradient-to-br from-blue-600 to-purple-600 text-white ${
          isLive ? 'ring-2 ring-red-500 ring-offset-2 ring-offset-[#06091A]' : 'ring-1 ring-blue-400/35'
        }`}
      >
        {safeSrc && !failed ? (
          <img
            src={safeSrc}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {verified && size !== 'xs' && (
        <BadgeCheck
          className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-[#06091A] text-blue-400"
          aria-label="Verified"
        />
      )}
    </div>
  );
}
