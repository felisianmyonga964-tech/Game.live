import { useState } from 'react';
import { Trophy, User } from 'lucide-react';
import type { FixtureDoc } from '../types.ts';
import { TeamCrest } from './BrandMark.tsx';

interface MatchDayPosterProps {
  fixture: FixtureDoc;
  compact?: boolean;
  onClick?: () => void;
}

function CenterGoldenTrophy({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      viewBox="0 0 120 180"
      className={
        compact
          ? 'h-24 w-16 sm:h-28 sm:w-20 drop-shadow-[0_10px_24px_rgba(0,0,0,0.65)]'
          : 'h-32 w-24 sm:h-40 sm:w-28 drop-shadow-[0_14px_30px_rgba(0,0,0,0.75)]'
      }
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="legaGoldBall" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#FFF5B8" />
          <stop offset="38%" stopColor="#F5C542" />
          <stop offset="78%" stopColor="#C48A14" />
          <stop offset="100%" stopColor="#6D4403" />
        </radialGradient>
        <linearGradient id="legaSilverBlade" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#CBD5E1" />
          <stop offset="35%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="legaSilverCenter" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="50%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
      </defs>

      {/* Golden Football Globe */}
      <circle cx="60" cy="48" r="34" fill="url(#legaGoldBall)" stroke="#422006" strokeWidth="1.8" />
      {/* Classic football panels */}
      <polygon
        points="60,29 73,39 68,54 52,54 47,39"
        fill="#1E1B18"
        fillOpacity="0.82"
      />
      <path
        d="M60 29 L60 15 M73 39 L87 33 M68 54 L79 68 M52 54 L41 68 M47 39 L33 33"
        stroke="#422006"
        strokeWidth="2"
        strokeOpacity="0.7"
      />
      <path
        d="M46 18 C54 22, 66 22, 74 18 M28 45 C32 39, 36 33, 41 27 M92 45 C88 39, 84 33, 79 27"
        fill="none"
        stroke="#FEF08A"
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />

      {/* Metallic Ribbon Arms */}
      <path d="M22 66 L36 62 L52 162 L44 162 Z" fill="url(#legaSilverBlade)" />
      <path d="M98 66 L84 62 L68 162 L76 162 Z" fill="url(#legaSilverBlade)" />
      <path d="M40 60 L60 66 L80 60 L67 166 L53 166 Z" fill="url(#legaSilverCenter)" />
      {/* Base ring */}
      <ellipse cx="60" cy="166" rx="22" ry="6" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.5" />
    </svg>
  );
}

function PlayerPortrait({
  photoUrl,
  name,
  color,
  align,
}: {
  photoUrl?: string;
  name: string;
  color: string;
  align: 'left' | 'right';
}) {
  const [failed, setFailed] = useState(false);

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover object-top select-none ${
          align === 'left' ? 'object-[45%_15%]' : 'object-[55%_15%]'
        }`}
      />
    );
  }

  return (
    <div
      className="h-full w-full flex flex-col items-center justify-end pb-9 sm:pb-11 select-none"
      style={{
        background: `radial-gradient(circle at 50% 40%, ${color}40 0%, transparent 70%)`,
      }}
    >
      <div
        className="h-16 w-16 sm:h-20 sm:w-20 rounded-full border-2 border-white/40 flex items-center justify-center shadow-2xl mb-1"
        style={{
          background: `linear-gradient(135deg, ${color}, #0B112B)`,
        }}
      >
        <User className="h-9 w-9 sm:h-11 sm:w-11 text-white/90" />
      </div>
    </div>
  );
}

function GiantWatermark({ logoUrl, teamName }: { logoUrl?: string; teamName: string }) {
  const [failed, setFailed] = useState(false);
  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain opacity-30 mix-blend-screen scale-110 select-none pointer-events-none"
      />
    );
  }
  const initials = teamName
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 3);
  return (
    <div className="w-full h-full flex items-center justify-center font-display text-6xl sm:text-8xl font-black text-white/10 tracking-tighter select-none pointer-events-none">
      {initials || 'FC'}
    </div>
  );
}

export function MatchDayPoster({ fixture, compact = false, onClick }: MatchDayPosterProps) {
  const leftColor = fixture.player1Color || '#2563EB';
  const rightColor = fixture.player2Color || '#EAB308';

  const statusLabel =
    fixture.status === 'live'
      ? 'LIVE NOW'
      : fixture.status === 'finished'
      ? 'FULL TIME'
      : 'MATCH DAY';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') onClick();
            }
          : undefined
      }
      className={`relative overflow-hidden rounded-2xl border border-blue-400/35 bg-[#070B1E] select-none ${
        onClick ? 'cursor-pointer hover:border-blue-300/70 transition-colors' : ''
      }`}
    >
      {/* Broadcast Clash Split Poster Stage */}
      <div
        className={`relative w-full overflow-hidden ${
          compact ? 'h-44 sm:h-48' : 'h-56 sm:h-64'
        }`}
        style={{
          background: `linear-gradient(105deg, ${leftColor}CC 0%, #0EA5E999 42%, #F8FAFC33 50%, #38BDF888 58%, ${rightColor}CC 100%)`,
        }}
      >
        {/* Bright stadium center halo */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 42%, rgba(255,255,255,0.42) 0%, rgba(14,165,233,0.18) 38%, rgba(6,9,26,0.52) 100%)',
          }}
        />

        {/* Giant Faded Edge Watermark Crests (mirrors reference poster edges) */}
        <div className="absolute -left-8 -top-6 h-48 w-48 sm:h-60 sm:w-60 pointer-events-none">
          <GiantWatermark logoUrl={fixture.player1Logo} teamName={fixture.player1Team} />
        </div>
        <div className="absolute -right-8 -top-6 h-48 w-48 sm:h-60 sm:w-60 pointer-events-none">
          <GiantWatermark logoUrl={fixture.player2Logo} teamName={fixture.player2Team} />
        </div>

        {/* Left & Right Player Portraits */}
        <div className="absolute inset-0 grid grid-cols-2">
          <div className="relative h-full overflow-hidden pr-5 sm:pr-7">
            <PlayerPortrait
              photoUrl={fixture.player1Photo}
              name={fixture.player1Name}
              color={leftColor}
              align="left"
            />
          </div>
          <div className="relative h-full overflow-hidden pl-5 sm:pl-7">
            <PlayerPortrait
              photoUrl={fixture.player2Photo}
              name={fixture.player2Name}
              color={rightColor}
              align="right"
            />
          </div>
        </div>

        {/* Center Bottom Dark Contrast Vignette for Overlapping Badges & Trophy */}
        <div
          className="absolute inset-x-0 bottom-0 h-20 pointer-events-none"
          style={{
            background: 'linear-gradient(to top, rgba(6,9,26,0.94) 0%, rgba(6,9,26,0.42) 55%, transparent 100%)',
          }}
        />

        {/* Center Golden Championship Trophy */}
        <div className="absolute left-1/2 bottom-1 -translate-x-1/2 z-10 pointer-events-none flex flex-col items-center">
          <CenterGoldenTrophy compact={compact} />
        </div>

        {/* Overlapping Circular Club Logo Medallions flanking the center Trophy */}
        <div
          className={`absolute left-1/2 bottom-2 -translate-x-[108%] z-20 rounded-full p-1 bg-white shadow-[0_8px_22px_rgba(0,0,0,0.65)] ring-2 ring-[#070B1E]`}
        >
          <TeamCrest
            name={fixture.player1Team}
            color={leftColor}
            logoUrl={fixture.player1Logo}
            size={compact ? 'sm' : 'md'}
          />
        </div>
        <div
          className={`absolute left-1/2 bottom-2 translate-x-[8%] z-20 rounded-full p-1 bg-white shadow-[0_8px_22px_rgba(0,0,0,0.65)] ring-2 ring-[#070B1E]`}
        >
          <TeamCrest
            name={fixture.player2Team}
            color={rightColor}
            logoUrl={fixture.player2Logo}
            size={compact ? 'sm' : 'md'}
          />
        </div>

        {/* Top Header Overlay: Status + Game + Date/Time */}
        <div className="absolute top-2.5 inset-x-2.5 z-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider text-white shadow ${
                fixture.status === 'live'
                  ? 'bg-red-600'
                  : fixture.status === 'finished'
                  ? 'bg-slate-800'
                  : 'bg-blue-600'
              }`}
            >
              {statusLabel}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-sm text-[10px] font-bold text-white truncate">
              {fixture.game}
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-sm text-[10px] font-semibold text-slate-100 shrink-0">
            {fixture.matchDate} · {fixture.matchTime}
          </span>
        </div>

        {/* Center Top VS / Live Score Pill */}
        <div className="absolute left-1/2 top-9 -translate-x-1/2 z-20">
          {fixture.status === 'upcoming' ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-black/65 backdrop-blur-sm border border-amber-300/45 font-display text-sm sm:text-base font-black text-amber-300 tracking-wider shadow">
              VS
            </span>
          ) : (
            <span className="inline-flex items-center px-3 py-0.5 rounded-lg bg-black/80 backdrop-blur-sm border border-red-400/50 font-mono-num text-sm sm:text-base font-extrabold text-white shadow">
              {fixture.score1} - {fixture.score2}
            </span>
          )}
        </div>
      </div>

      {/* Crisp Footer Names & Teams Bar */}
      <div className="px-3.5 py-2.5 bg-[#070B1E] border-t border-blue-500/20 grid grid-cols-11 items-center gap-2">
        <div className="col-span-5 min-w-0">
          <div className="font-display text-base sm:text-xl font-extrabold text-white leading-tight truncate">
            {fixture.player1Name}
          </div>
          <div className="text-[11px] font-semibold text-blue-300 truncate">{fixture.player1Team}</div>
        </div>

        <div className="col-span-1 flex justify-center">
          <Trophy className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        </div>

        <div className="col-span-5 min-w-0 text-right">
          <div className="font-display text-base sm:text-xl font-extrabold text-white leading-tight truncate">
            {fixture.player2Name}
          </div>
          <div className="text-[11px] font-semibold text-purple-300 truncate">{fixture.player2Team}</div>
        </div>
      </div>

      {fixture.tournamentName && (
        <div className="px-3.5 py-1 bg-[#0B1230] border-t border-blue-500/15 text-center text-[10px] font-semibold text-amber-300 truncate">
          {fixture.tournamentName}
        </div>
      )}

      {/* Match Odds Bar (Admin-managed display only) */}
      <div className="px-3 py-2.5 bg-[#050918] border-t border-amber-400/30">
        <div className="flex items-center justify-between mb-1.5 px-0.5">
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
            ODDS (1 · X · 2)
          </span>
          <span className="text-[10px] font-semibold text-slate-400">
            {fixture.odds1 || fixture.oddsX || fixture.odds2 ? 'Admin Set' : 'Inapangwa na Admin'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <div className="rounded-lg bg-[#0D1536] border border-blue-500/30 px-2.5 py-1.5 flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-blue-300">1</span>
            <span className="font-mono-num text-xs font-extrabold text-white">
              {fixture.odds1 || '—'}
            </span>
          </div>
          <div className="rounded-lg bg-[#0D1536] border border-slate-500/30 px-2.5 py-1.5 flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-slate-300">X</span>
            <span className="font-mono-num text-xs font-extrabold text-white">
              {fixture.oddsX || '—'}
            </span>
          </div>
          <div className="rounded-lg bg-[#0D1536] border border-purple-500/30 px-2.5 py-1.5 flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-purple-300">2</span>
            <span className="font-mono-num text-xs font-extrabold text-white">
              {fixture.odds2 || '—'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
