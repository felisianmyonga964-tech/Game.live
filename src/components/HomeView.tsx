import { Calendar, ChevronRight, Heart, MessageCircle, Play, Radio, Trophy, Users } from 'lucide-react';
import { formatCompactCount, formatRelativeTime } from '../lib/validation.ts';
import type { AppTab, FixtureDoc, LiveRoomSummary, PostDoc, TournamentDoc } from '../types.ts';
import { LegaHeroCrest, TeamCrest, UserAvatar } from './BrandMark.tsx';

interface HomeViewProps {
  activeRooms: LiveRoomSummary[];
  fixtures: FixtureDoc[];
  tournaments: TournamentDoc[];
  posts: PostDoc[];
  onNavigate: (tab: AppTab) => void;
  onGoLive: () => void;
  onWatchStream: (streamId: string) => void;
  onOpenTournament: (tournamentId: string) => void;
}

export function HomeView({
  activeRooms,
  fixtures,
  tournaments,
  posts,
  onNavigate,
  onGoLive,
  onWatchStream,
  onOpenTournament,
}: HomeViewProps) {
  const upcomingFixtures = fixtures.filter((f) => f.status !== 'finished').slice(0, 3);
  const featuredTournaments = tournaments.slice(0, 2);
  const latestHighlights = posts.slice(0, 3);

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl lega-stadium-bg border border-blue-500/20 p-6 sm:p-8 lg:p-10">
        <div className="absolute inset-0 lega-pitch-grid opacity-55 pointer-events-none" />
        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="flex items-center gap-4">
              <LegaHeroCrest />
              <div>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[0.95]">
                  LEGA GAMING{' '}
                  <span className="bg-gradient-to-r from-blue-400 via-sky-300 to-purple-400 bg-clip-text text-transparent">
                    LIVE
                  </span>
                </h1>
                <p className="text-sm sm:text-base font-medium text-blue-200/90 mt-1.5">
                  Play · Watch · Share · Compete
                </p>
              </div>
            </div>
            <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
              The football gaming social network built for eFootball, EA SPORTS FC, FC Mobile, and FIFA Mods players. Broadcast your live screen, schedule match days, and climb tournament tables.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl">
              <button
                type="button"
                onClick={onGoLive}
                className="min-h-[58px] rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white px-4 py-3 text-left transition-transform active:scale-[0.98] cursor-pointer shadow-lg shadow-red-950/50 flex items-center gap-3"
              >
                <Play className="h-5 w-5 fill-white shrink-0" />
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold leading-none">Go Live</div>
                  <div className="text-[11px] text-red-100 mt-0.5 truncate">Share Your Game</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('fixtures')}
                className="min-h-[58px] rounded-2xl bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-sky-500 text-white px-4 py-3 text-left transition-transform active:scale-[0.98] cursor-pointer shadow-lg shadow-blue-950/50 flex items-center gap-3"
              >
                <Calendar className="h-5 w-5 shrink-0" />
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold leading-none">Match Day</div>
                  <div className="text-[11px] text-blue-100 mt-0.5 truncate">Fixtures &amp; Results</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('tournaments')}
                className="min-h-[58px] rounded-2xl bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white px-4 py-3 text-left transition-transform active:scale-[0.98] cursor-pointer shadow-lg shadow-purple-950/50 flex items-center gap-3"
              >
                <Trophy className="h-5 w-5 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold leading-none">Tournaments</div>
                  <div className="text-[11px] text-purple-100 mt-0.5 truncate">Join &amp; Compete</div>
                </div>
              </button>
            </div>
          </div>

          {/* Right side live stage summary */}
          <div className="lg:col-span-5">
            {activeRooms.length > 0 ? (
              <button
                type="button"
                onClick={() => onWatchStream(activeRooms[0].streamId)}
                className="w-full rounded-2xl overflow-hidden bg-[#070B1E] border border-red-500/35 text-left cursor-pointer group hover:border-red-400 transition-colors"
              >
                <div className="relative aspect-video bg-gradient-to-br from-blue-950 via-[#0E183E] to-purple-950 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-2">
                    <div className="h-14 w-14 rounded-full bg-red-600 flex items-center justify-center shadow-lg shadow-red-950/60 group-hover:scale-105 transition-transform">
                      <Play className="h-6 w-6 fill-white text-white ml-0.5" />
                    </div>
                    <span className="text-xs font-semibold text-white">Watch Live Stream</span>
                  </div>
                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                      LIVE
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white font-mono-num">
                      <Users className="h-3 w-3 text-blue-400" />
                      {formatCompactCount(activeRooms[0].viewerCount)}
                    </span>
                  </div>
                </div>
                <div className="p-4 flex items-center gap-3">
                  <UserAvatar
                    src={activeRooms[0].hostPhoto}
                    name={activeRooms[0].hostName}
                    verified={activeRooms[0].hostVerified}
                    isLive
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{activeRooms[0].title}</div>
                    <div className="text-xs text-slate-400 truncate">
                      {activeRooms[0].hostName} · {activeRooms[0].game}
                    </div>
                  </div>
                </div>
              </button>
            ) : (
              <div className="rounded-2xl bg-[#070B1E]/90 border border-blue-500/20 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xl font-bold text-white">Community Pulse</span>
                  <Radio className="h-5 w-5 text-blue-400" />
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl bg-[#0D1536] p-3">
                    <div className="font-mono-num text-2xl font-bold text-white">{activeRooms.length}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Live Now</div>
                  </div>
                  <div className="rounded-xl bg-[#0D1536] p-3">
                    <div className="font-mono-num text-2xl font-bold text-blue-400">{fixtures.length}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Matches</div>
                  </div>
                  <div className="rounded-xl bg-[#0D1536] p-3">
                    <div className="font-mono-num text-2xl font-bold text-purple-400">{tournaments.length}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Cups</div>
                  </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Real WebRTC screen broadcasting is ready. Tap <span className="text-white font-semibold">Go Live</span> to stream your next match to the community.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Live Now Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white">
            Live Now
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('live')}
            className="text-xs font-semibold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
          >
            See All
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {activeRooms.length === 0 ? (
          <div className="lega-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm text-slate-300">
              No active broadcasts right now. Start streaming your screen and invite your squad.
            </div>
            <button
              type="button"
              onClick={onGoLive}
              className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Radio className="h-4 w-4" />
              Start Stream
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeRooms.map((room) => (
              <button
                key={room.streamId}
                type="button"
                onClick={() => onWatchStream(room.streamId)}
                className="lega-surface lega-surface-hover rounded-2xl p-4 text-left flex items-center gap-3 cursor-pointer"
              >
                <UserAvatar src={room.hostPhoto} name={room.hostName} verified={room.hostVerified} isLive size="md" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">{room.title}</div>
                  <div className="text-xs text-slate-400 truncate mt-0.5">
                    {room.hostName} · {room.game} · {formatCompactCount(room.viewerCount)} watching
                  </div>
                </div>
                <span className="text-[11px] font-bold text-red-400 shrink-0">LIVE</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Two-Column Fixtures & Tournaments Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white">
              Match Day Fixtures
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('fixtures')}
              className="text-xs font-semibold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
            >
              All Fixtures
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {upcomingFixtures.length === 0 ? (
            <div className="lega-surface rounded-2xl p-6 text-center text-sm text-slate-400">
              No upcoming fixtures published yet. Publish your next match in Fixtures!
            </div>
          ) : (
            <div className="space-y-3">
              {upcomingFixtures.map((f) => (
                <div key={f.id} className="lega-surface rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold text-purple-300">{f.game}</span>
                    <span>{f.matchDate} · {f.matchTime}</span>
                  </div>
                  <div className="grid grid-cols-3 items-center gap-2 text-center">
                    <div className="flex flex-col items-center gap-1.5">
                      <TeamCrest name={f.player1Team} color={f.player1Color} size="sm" />
                      <div className="text-xs font-bold text-white truncate max-w-full">{f.player1Team}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-full">{f.player1Name}</div>
                    </div>
                    <div className="space-y-0.5">
                      {f.status === 'live' ? (
                        <div className="font-mono-num text-xl font-bold text-red-400">
                          {f.score1} - {f.score2}
                        </div>
                      ) : (
                        <div className="font-display text-2xl font-extrabold text-slate-300">VS</div>
                      )}
                      {f.tournamentName && (
                        <div className="text-[11px] text-amber-300/90 truncate">{f.tournamentName}</div>
                      )}
                    </div>
                    <div className="flex flex-col items-center gap-1.5">
                      <TeamCrest name={f.player2Team} color={f.player2Color} size="sm" />
                      <div className="text-xs font-bold text-white truncate max-w-full">{f.player2Team}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-full">{f.player2Name}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white">
              Featured Cups
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tournaments')}
              className="text-xs font-semibold text-purple-400 hover:text-purple-300 inline-flex items-center gap-1 cursor-pointer"
            >
              View Cups
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {featuredTournaments.length === 0 ? (
            <div className="lega-surface rounded-2xl p-6 text-center text-sm text-slate-400">
              No active tournaments yet. Create a league or knockout cup!
            </div>
          ) : (
            <div className="space-y-3">
              {featuredTournaments.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenTournament(t.id)}
                  className="w-full lega-surface lega-surface-hover rounded-2xl p-4 text-left space-y-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                      <Trophy className="h-6 w-6 text-amber-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white text-sm truncate">{t.title}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {t.game} · {t.entryFee || 'Free Entry'} · {t.playersCount}/{t.maxPlayers} players
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#070B1E] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 to-purple-500 rounded-full"
                      style={{ width: `${Math.min(100, (t.playersCount / Math.max(1, t.maxPlayers)) * 100)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Latest Social Feed Highlights */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white">
            Community Highlights
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('create')}
            className="text-xs font-semibold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
          >
            Share Highlight
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {latestHighlights.length === 0 ? (
          <div className="lega-surface rounded-2xl p-6 text-center text-sm text-slate-400">
            No highlights shared yet. Post your latest goal clip or match result!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {latestHighlights.map((p) => (
              <div key={p.id} className="lega-surface rounded-2xl p-4 space-y-3 flex flex-col">
                <div className="flex items-center gap-2.5">
                  <UserAvatar src={p.authorPhoto} name={p.authorName} verified={p.authorVerified} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{p.authorName}</div>
                    <div className="text-[11px] text-slate-400">
                      {p.game} · {formatRelativeTime(p.createdAt?.toMillis())}
                    </div>
                  </div>
                </div>
                <p className="text-sm text-slate-200 line-clamp-3 flex-1">{p.content}</p>
                {p.mediaUrl && p.mediaType === 'image' && (
                  <img
                    src={p.mediaUrl}
                    alt={p.matchSummary || 'Match highlight'}
                    referrerPolicy="no-referrer"
                    className="w-full h-40 object-cover rounded-xl bg-[#070B1E]"
                  />
                )}
                <div className="flex items-center gap-4 text-xs text-slate-400 pt-1">
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <Heart className="h-3.5 w-3.5" /> {p.likesCount}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <MessageCircle className="h-3.5 w-3.5" /> {p.commentsCount}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
