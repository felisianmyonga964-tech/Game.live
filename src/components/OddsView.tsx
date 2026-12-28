import { useState } from 'react';
import { Calendar, Shield, TrendingUp } from 'lucide-react';
import { GAME_TITLES, type AppTab, type FixtureDoc, type GameTitle } from '../types.ts';
import { TeamCrest } from './BrandMark.tsx';

interface OddsViewProps {
  isAdmin: boolean;
  fixtures: FixtureDoc[];
  onNavigate: (tab: AppTab) => void;
}

export function OddsView({ isAdmin, fixtures, onNavigate }: OddsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'live' | 'finished'>('all');
  const [gameFilter, setGameFilter] = useState<'All' | GameTitle>('All');

  const filtered = fixtures.filter((f) => {
    if (statusFilter !== 'all' && f.status !== statusFilter) return false;
    if (gameFilter !== 'All' && f.game !== gameFilter) return false;
    return true;
  });

  const configuredCount = fixtures.filter(
    (f) => Boolean(f.odds1 || f.oddsX || f.odds2),
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white flex items-center gap-2.5">
            <TrendingUp className="h-7 w-7 text-amber-400" />
            Match Day Odds
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Odds za mechi (1 · X · 2) — zinawekwa na kubadilishwa na <span className="text-amber-300 font-semibold">Admin</span> pekee.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-3 py-2 rounded-xl bg-[#0D1330] border border-blue-500/20 text-xs text-slate-300 font-mono-num">
            {configuredCount}/{fixtures.length} zimewekwa
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="min-h-[42px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Shield className="h-4 w-4" />
              Admin: Panga Odds
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0D1330] border border-blue-500/15 max-w-md w-full">
          {([
            ['all', 'Zote'],
            ['upcoming', 'Zinakuja'],
            ['live', 'Live'],
            ['finished', 'Matokeo'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`min-h-[38px] rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === key ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={gameFilter}
          onChange={(e) => setGameFilter(e.target.value as 'All' | GameTitle)}
          aria-label="Filter odds by game"
          className="h-11 rounded-xl bg-[#0D1330] border border-blue-500/20 px-3.5 text-xs font-semibold text-white"
        >
          <option value="All" className="bg-[#0B112B]">All Games</option>
          {GAME_TITLES.map((g) => (
            <option key={g} value={g} className="bg-[#0B112B]">{g}</option>
          ))}
        </select>
      </div>

      {/* Column Legend */}
      <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-4 text-[10px] font-black uppercase tracking-widest text-slate-400">
        <div className="col-span-6">Mechi (1 vs 2)</div>
        <div className="col-span-2 text-center text-blue-300">1 (Home)</div>
        <div className="col-span-2 text-center text-slate-300">X (Draw)</div>
        <div className="col-span-2 text-center text-purple-300">2 (Away)</div>
      </div>

      {filtered.length === 0 ? (
        <div className="lega-surface rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="text-center space-y-2">
            <TrendingUp className="h-10 w-10 text-amber-400 mx-auto opacity-85" />
            <h2 className="font-display text-2xl font-bold text-white">
              Hakuna mechi za kuonyesha odds bado
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Ongeza mechi kwenye <span className="text-white font-semibold">Fixtures</span> kisha Admin ataingia <span className="text-amber-300 font-semibold">Admin → Odds</span> kupanga namba za 1 · X · 2.
            </p>
          </div>

          {/* Sample layout preview (no fake fixture data) */}
          <div className="rounded-xl bg-[#070B1E] border border-amber-400/25 p-4 space-y-3 max-w-2xl mx-auto">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
              <span className="text-amber-300">Mfano wa Muonekano wa Odds</span>
              <span className="text-slate-400">Inapangwa na Admin</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#0D1536] border border-blue-500/30 p-3 flex items-center justify-between">
                <span className="text-xs font-bold text-blue-300">1</span>
                <span className="font-mono-num text-base font-extrabold text-white">—</span>
              </div>
              <div className="rounded-xl bg-[#0D1536] border border-slate-500/30 p-3 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300">X</span>
                <span className="font-mono-num text-base font-extrabold text-white">—</span>
              </div>
              <div className="rounded-xl bg-[#0D1536] border border-purple-500/30 p-3 flex items-center justify-between">
                <span className="text-xs font-bold text-purple-300">2</span>
                <span className="font-mono-num text-base font-extrabold text-white">—</span>
              </div>
            </div>
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => onNavigate('fixtures')}
              className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Calendar className="h-4 w-4" />
              Fungua Fixtures
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((f) => {
            const hasOdds = Boolean(f.odds1 || f.oddsX || f.odds2);
            return (
              <div
                key={f.id}
                className="lega-surface rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center"
              >
                <div className="sm:col-span-6 space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase text-white shrink-0 ${
                          f.status === 'live'
                            ? 'bg-red-600'
                            : f.status === 'finished'
                            ? 'bg-slate-700'
                            : 'bg-blue-600'
                        }`}
                      >
                        {f.status === 'live' ? 'LIVE' : f.status === 'finished' ? 'FT' : 'UPCOMING'}
                      </span>
                      <span className="text-purple-300 font-semibold truncate">{f.game}</span>
                    </div>
                    <span className="text-slate-400 shrink-0">
                      {f.matchDate} · {f.matchTime}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <TeamCrest name={f.player1Team} color={f.player1Color} logoUrl={f.player1Logo} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{f.player1Name}</div>
                        <div className="text-[11px] text-blue-300 truncate">{f.player1Team}</div>
                      </div>
                    </div>

                    <div className="px-2 font-display text-sm font-black text-amber-300 shrink-0">
                      {f.status === 'upcoming' ? 'VS' : `${f.score1}-${f.score2}`}
                    </div>

                    <div className="flex items-center justify-end gap-2 min-w-0 flex-1 text-right">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{f.player2Name}</div>
                        <div className="text-[11px] text-purple-300 truncate">{f.player2Team}</div>
                      </div>
                      <TeamCrest name={f.player2Team} color={f.player2Color} logoUrl={f.player2Logo} size="sm" />
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-6 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-[#070B1E] border border-blue-500/35 px-3 py-2.5 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-bold text-blue-300">1</span>
                    <span className="font-mono-num text-base font-extrabold text-white mt-0.5">
                      {f.odds1 || '—'}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#070B1E] border border-slate-500/35 px-3 py-2.5 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-bold text-slate-300">X</span>
                    <span className="font-mono-num text-base font-extrabold text-white mt-0.5">
                      {f.oddsX || '—'}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#070B1E] border border-purple-500/35 px-3 py-2.5 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-bold text-purple-300">2</span>
                    <span className="font-mono-num text-base font-extrabold text-white mt-0.5">
                      {f.odds2 || '—'}
                    </span>
                  </div>
                </div>

                {!hasOdds && (
                  <div className="sm:col-span-12 text-[10px] text-slate-400 text-right -mt-1">
                    Odds bado hazijapangwa na Admin
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
