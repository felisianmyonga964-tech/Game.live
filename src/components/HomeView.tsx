import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Heart,
  Loader2,
  Maximize2,
  MessageCircle,
  Pause,
  Play,
  Radio,
  Trophy,
  Tv,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatCompactCount, formatRelativeTime } from '../lib/validation.ts';
import { signaling } from '../lib/ws.ts';
import type { AppTab, FixtureDoc, LiveRoomSummary, PostDoc, TournamentDoc } from '../types.ts';
import { LegaHeroCrest, TeamCrest, UserAvatar } from './BrandMark.tsx';
import { MatchDayPoster } from './MatchDayPoster.tsx';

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

const DEFAULT_ICE: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
};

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
  const orderedMatchDay = useMemo(() => {
    const rank = (s: FixtureDoc['status']) => (s === 'live' ? 0 : s === 'upcoming' ? 1 : 2);
    return [...fixtures].sort((a, b) => rank(a.status) - rank(b.status));
  }, [fixtures]);

  const [slideIndex, setSlideIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  // Live Match Stage (inline connected match viewer inside top LEGA Hero)
  const [stageRoomId, setStageRoomId] = useState<string | null>(null);
  const [previewRoomId, setPreviewRoomId] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<'idle' | 'connecting' | 'connected' | 'failed'>('idle');
  const [previewMuted, setPreviewMuted] = useState(true);
  const [previewViewerCount, setPreviewViewerCount] = useState<number | null>(null);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewPcRef = useRef<RTCPeerConnection | null>(null);
  const previewRoomIdRef = useRef<string | null>(null);
  const iceConfigRef = useRef<RTCConfiguration>(DEFAULT_ICE);

  useEffect(() => {
    fetch('/api/ice-servers')
      .then((res) => res.json())
      .then((data: { iceServers?: RTCIceServer[] }) => {
        if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          iceConfigRef.current = { iceServers: data.iceServers };
        }
      })
      .catch(() => {
        iceConfigRef.current = DEFAULT_ICE;
      });
  }, []);

  const stopPreview = useCallback(() => {
    const activeId = previewRoomIdRef.current;
    previewRoomIdRef.current = null;
    if (previewPcRef.current) {
      previewPcRef.current.close();
      previewPcRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    if (activeId) {
      signaling.send({ type: 'room:leave', streamId: activeId });
    }
    setPreviewRoomId(null);
    setPreviewState('idle');
    setPreviewViewerCount(null);
  }, []);

  const startPreview = useCallback(
    (room: LiveRoomSummary) => {
      if (room.privacy === 'private') {
        stopPreview();
        onWatchStream(room.streamId);
        return;
      }
      if (previewRoomIdRef.current && previewRoomIdRef.current !== room.streamId) {
        stopPreview();
      }
      previewRoomIdRef.current = room.streamId;
      setStageRoomId(room.streamId);
      setPreviewRoomId(room.streamId);
      setPreviewState('connecting');
      setPreviewViewerCount(room.viewerCount);
      signaling.send({ type: 'room:join', streamId: room.streamId });
    },
    [onWatchStream, stopPreview],
  );

  const openFullStudio = useCallback(
    (streamId: string) => {
      if (previewRoomIdRef.current) {
        stopPreview();
      }
      onWatchStream(streamId);
    },
    [onWatchStream, stopPreview],
  );

  useEffect(() => {
    const unsubscribe = signaling.subscribe((msg) => {
      const type = msg.type;
      const activeId = previewRoomIdRef.current;
      if (!activeId) return;

      if (type === 'room:joined' && (msg.room as LiveRoomSummary | undefined)?.streamId === activeId) {
        const room = msg.room as LiveRoomSummary;
        setPreviewViewerCount(room.viewerCount);
        setPreviewState('connecting');
        return;
      }

      if (type === 'room:stats' && msg.streamId === activeId) {
        if (typeof msg.viewerCount === 'number') setPreviewViewerCount(msg.viewerCount);
        return;
      }

      if (type === 'room:error') {
        stopPreview();
        return;
      }

      if (type === 'room:ended' && msg.streamId === activeId) {
        stopPreview();
        return;
      }

      if (type === 'webrtc:offer' && msg.streamId === activeId) {
        const fromPeerId = msg.fromPeerId as string;
        const sdp = msg.sdp as RTCSessionDescriptionInit;

        void (async () => {
          if (previewPcRef.current) previewPcRef.current.close();
          const pc = new RTCPeerConnection(iceConfigRef.current);
          previewPcRef.current = pc;

          pc.ontrack = (event) => {
            const [remoteStream] = event.streams;
            if (previewVideoRef.current && remoteStream) {
              previewVideoRef.current.srcObject = remoteStream;
              void previewVideoRef.current.play().catch(() => undefined);
              setPreviewState('connected');
            }
          };

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              signaling.send({
                type: 'webrtc:ice-candidate',
                streamId: activeId,
                targetPeerId: fromPeerId,
                candidate: event.candidate.toJSON(),
              });
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'connected') {
              setPreviewState('connected');
            } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
              setPreviewState('failed');
            }
          };

          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            signaling.send({
              type: 'webrtc:answer',
              streamId: activeId,
              sdp: answer,
            });
          } catch {
            setPreviewState('failed');
          }
        })();
        return;
      }

      if (type === 'webrtc:ice-candidate' && msg.streamId === activeId) {
        const candidate = msg.candidate as RTCIceCandidateInit;
        if (previewPcRef.current && candidate) {
          void previewPcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
        }
      }
    });

    return () => {
      unsubscribe();
      if (previewRoomIdRef.current) {
        stopPreview();
      }
    };
  }, [stopPreview]);

  useEffect(() => {
    if (previewVideoRef.current) {
      previewVideoRef.current.muted = previewMuted;
    }
  }, [previewMuted]);

  // Keep selected stage room in sync with active live rooms
  useEffect(() => {
    if (activeRooms.length === 0) {
      if (previewRoomIdRef.current) stopPreview();
      setStageRoomId(null);
      return;
    }
    if (!stageRoomId || !activeRooms.some((r) => r.streamId === stageRoomId)) {
      if (previewRoomIdRef.current && !activeRooms.some((r) => r.streamId === previewRoomIdRef.current)) {
        stopPreview();
      }
      setStageRoomId(activeRooms[0].streamId);
    }
  }, [activeRooms, stageRoomId, stopPreview]);

  useEffect(() => {
    if (orderedMatchDay.length === 0) {
      setSlideIndex(0);
      return;
    }
    if (slideIndex >= orderedMatchDay.length) {
      setSlideIndex(0);
    }
  }, [orderedMatchDay.length, slideIndex]);

  useEffect(() => {
    if (!autoPlay || orderedMatchDay.length <= 1) return;
    const id = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % orderedMatchDay.length);
    }, 1000);
    return () => window.clearInterval(id);
  }, [autoPlay, orderedMatchDay.length]);

  const activeSlide = orderedMatchDay[slideIndex] || null;
  const stageRoom = activeRooms.find((r) => r.streamId === stageRoomId) || activeRooms[0] || null;
  const isInlineWatching = Boolean(stageRoom && previewRoomId === stageRoom.streamId);
  const upcomingFixtures = fixtures.filter((f) => f.status !== 'finished').slice(0, 3);
  const featuredTournaments = tournaments.slice(0, 2);
  const latestHighlights = posts.slice(0, 3);

  return (
    <div className="space-y-8">
      {/* Top LEGA Hero: Brand + Actions + Match Day Board (1s) + Live Connected Match Stage */}
      <section className="relative overflow-hidden rounded-3xl lega-stadium-bg border border-blue-500/25 p-5 sm:p-7 lg:p-8 space-y-6">
        <div className="absolute inset-0 lega-pitch-grid opacity-55 pointer-events-none" />

        {/* Compact Top Brand & Quick Actions Row */}
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <LegaHeroCrest />
            <div className="min-w-0">
              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-[0.95]">
                LEGA GAMING{' '}
                <span className="bg-gradient-to-r from-blue-400 via-sky-300 to-purple-400 bg-clip-text text-transparent">
                  LIVE
                </span>
              </h1>
              <p className="text-xs sm:text-sm font-medium text-blue-200/90 mt-1">
                Play · Watch · Share · Compete
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 lg:w-auto lg:shrink-0">
            <button
              type="button"
              onClick={onGoLive}
              className="min-h-[48px] rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white px-3.5 py-2.5 text-left transition-transform active:scale-[0.98] cursor-pointer shadow-lg shadow-red-950/50 flex items-center justify-center sm:justify-start gap-2"
            >
              <Play className="h-4 w-4 fill-white shrink-0" />
              <span className="font-display text-base sm:text-lg font-bold leading-none whitespace-nowrap">Go Live</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('fixtures')}
              className="min-h-[48px] rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-sky-500 text-white px-3.5 py-2.5 text-left transition-transform active:scale-[0.98] cursor-pointer shadow-lg shadow-blue-950/50 flex items-center justify-center sm:justify-start gap-2"
            >
              <Calendar className="h-4 w-4 shrink-0" />
              <span className="font-display text-base sm:text-lg font-bold leading-none whitespace-nowrap">Match Day</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('tournaments')}
              className="min-h-[48px] rounded-xl bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white px-3.5 py-2.5 text-left transition-transform active:scale-[0.98] cursor-pointer shadow-lg shadow-purple-950/50 flex items-center justify-center sm:justify-start gap-2"
            >
              <Trophy className="h-4 w-4 shrink-0 text-amber-300" />
              <span className="font-display text-base sm:text-lg font-bold leading-none whitespace-nowrap">Cups</span>
            </button>
          </div>
        </div>

        {/* Dual Top Showcase: Match Day Board (1s) + Connected Live Match Stage */}
        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Auto-Rotating Match Day Board */}
          <div
            className="lg:col-span-6 flex flex-col rounded-2xl bg-[#070B1E]/90 border border-blue-500/30 p-4 sm:p-5 space-y-4"
            aria-label="Match Day Spotlight"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-white truncate">
                  Match Day Board
                </span>
                {orderedMatchDay.length > 0 && (
                  <span className="font-mono-num text-xs font-semibold text-blue-300 shrink-0">
                    {slideIndex + 1}/{orderedMatchDay.length}
                  </span>
                )}
              </div>

              {orderedMatchDay.length > 1 && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIndex((prev) => (prev - 1 + orderedMatchDay.length) % orderedMatchDay.length)
                    }
                    className="h-8 w-8 rounded-lg bg-[#0D1536] border border-blue-500/20 hover:border-blue-400 text-slate-200 flex items-center justify-center cursor-pointer"
                    aria-label="Previous match"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoPlay((p) => !p)}
                    className="h-8 px-2.5 rounded-lg bg-[#0D1536] border border-blue-500/20 hover:border-blue-400 text-[11px] font-semibold text-blue-200 inline-flex items-center gap-1 cursor-pointer"
                    aria-label={autoPlay ? 'Pause rotation' : 'Resume rotation'}
                  >
                    {autoPlay ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    {autoPlay ? '1s' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIndex((prev) => (prev + 1) % orderedMatchDay.length)}
                    className="h-8 w-8 rounded-lg bg-[#0D1536] border border-blue-500/20 hover:border-blue-400 text-slate-200 flex items-center justify-center cursor-pointer"
                    aria-label="Next match"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {activeSlide ? (
              <div className="flex-1 flex flex-col justify-between space-y-2.5">
                <div key={activeSlide.id}>
                  <MatchDayPoster
                    fixture={activeSlide}
                    onClick={() => onNavigate('fixtures')}
                  />
                </div>

                {orderedMatchDay.length > 1 ? (
                  <div className="flex items-center justify-center gap-1.5">
                    {orderedMatchDay.map((m, idx) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSlideIndex(idx)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === slideIndex ? 'w-6 bg-blue-400' : 'w-2 bg-slate-600 hover:bg-slate-400'
                        }`}
                        aria-label={`Show match ${idx + 1}: ${m.player1Name} vs ${m.player2Name}`}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-center text-[11px] text-slate-400">
                    Bonyeza poster kuongeza picha au kufungua Fixtures
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-between gap-2.5">
                <div className="overflow-hidden rounded-2xl border border-blue-400/35 bg-[#070B1E]">
                  <div className="relative h-56 sm:h-64 bg-[#070B1E]">
                    <img
                      src="/assets/aistudio/images__15__a8aa203d.jpeg"
                      alt="Mfano wa muonekano wa Match Day Poster"
                      className="w-full h-full object-cover object-top"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#06091A] via-[#06091A]/75 to-transparent p-4 flex items-end justify-between gap-3">
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded bg-blue-600 text-[10px] font-bold uppercase text-white mb-1">
                          Mfano wa Poster
                        </span>
                        <div className="text-xs text-slate-200 max-w-[230px]">
                          Ongeza mechi yenye picha za wachezaji na logo za timu kwenye Fixtures.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('fixtures')}
                        className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        Ongeza
                      </button>
                    </div>
                  </div>
                  {/* Always-visible Odds Bar at the bottom */}
                  <div className="px-3 py-2.5 bg-[#050918] border-t border-amber-400/30">
                    <div className="flex items-center justify-between mb-1.5 px-0.5">
                      <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                        ODDS (1 · X · 2)
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400">
                        Inapangwa na Admin
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="rounded-lg bg-[#0D1536] border border-blue-500/30 px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-300">1</span>
                        <span className="font-mono-num text-xs font-extrabold text-white">—</span>
                      </div>
                      <div className="rounded-lg bg-[#0D1536] border border-slate-500/30 px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-300">X</span>
                        <span className="font-mono-num text-xs font-extrabold text-white">—</span>
                      </div>
                      <div className="rounded-lg bg-[#0D1536] border border-purple-500/30 px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-purple-300">2</span>
                        <span className="font-mono-num text-xs font-extrabold text-white">—</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: Connected Live Match Viewing Stage */}
          <div
            className="lg:col-span-6 flex flex-col rounded-2xl bg-[#070B1E]/90 border border-blue-500/30 p-4 sm:p-5 space-y-4"
            aria-label="Live Match Stage"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-white truncate">
                  Live Match Stage
                </span>
                {activeRooms.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                    LIVE · {activeRooms.length}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300 shrink-0">
                    Waiting
                  </span>
                )}
              </div>

              {stageRoom && (
                <button
                  type="button"
                  onClick={() => openFullStudio(stageRoom.streamId)}
                  className="text-xs font-semibold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  Full Studio
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {stageRoom ? (
              <div className="flex-1 flex flex-col gap-3">
                {/* 16:9 Live Video / Connected Match Screen */}
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#050919] border border-red-500/40">
                  {isInlineWatching ? (
                    <>
                      <video
                        ref={previewVideoRef}
                        autoPlay
                        playsInline
                        muted={previewMuted}
                        className="w-full h-full object-contain bg-black"
                      />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                          LIVE
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white font-mono-num">
                          <Users className="h-3 w-3 text-blue-400" />
                          {formatCompactCount(previewViewerCount ?? stageRoom.viewerCount)}
                        </span>
                      </div>

                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewMuted((m) => !m)}
                          className="h-8 w-8 rounded-lg bg-black/70 hover:bg-black/90 text-white flex items-center justify-center cursor-pointer"
                          aria-label={previewMuted ? 'Unmute stream' : 'Mute stream'}
                        >
                          {previewMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openFullStudio(stageRoom.streamId)}
                          className="h-8 w-8 rounded-lg bg-black/70 hover:bg-black/90 text-white flex items-center justify-center cursor-pointer"
                          aria-label="Open full live studio"
                        >
                          <Maximize2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={stopPreview}
                          className="h-8 w-8 rounded-lg bg-black/70 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer"
                          aria-label="Close live preview"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {previewState === 'connecting' && (
                        <div className="absolute inset-0 bg-[#050919]/80 flex flex-col items-center justify-center gap-2 text-xs text-blue-200">
                          <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
                          <span>Connecting to live match...</span>
                        </div>
                      )}
                      {previewState === 'failed' && (
                        <div className="absolute inset-0 bg-[#050919]/90 flex flex-col items-center justify-center gap-2.5 px-4 text-center">
                          <span className="text-xs font-semibold text-red-300">Stream connection interrupted.</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startPreview(stageRoom)}
                              className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                            >
                              Retry
                            </button>
                            <button
                              type="button"
                              onClick={() => openFullStudio(stageRoom.streamId)}
                              className="h-8 px-3 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer"
                            >
                              Full Studio
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="relative w-full h-full bg-gradient-to-br from-blue-950 via-[#0E183E] to-purple-950 flex flex-col items-center justify-center gap-3 p-4 text-center">
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          LIVE
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white font-mono-num">
                          <Users className="h-3 w-3 text-blue-400" />
                          {formatCompactCount(stageRoom.viewerCount)}
                        </span>
                      </div>

                      <UserAvatar
                        src={stageRoom.hostPhoto}
                        name={stageRoom.hostName}
                        verified={stageRoom.hostVerified}
                        isLive
                        size="md"
                      />
                      <div className="space-y-0.5 max-w-xs">
                        <div className="text-sm font-bold text-white truncate">{stageRoom.title}</div>
                        <div className="text-[11px] text-blue-200/85 truncate">
                          {stageRoom.hostName} · {stageRoom.game} · {stageRoom.sourceType === 'screen' ? 'Screen Share' : 'Camera'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => startPreview(stageRoom)}
                          className="min-h-[38px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-lg shadow-red-950/60"
                        >
                          <Play className="h-3.5 w-3.5 fill-white" />
                          Watch Here
                        </button>
                        <button
                          type="button"
                          onClick={() => openFullStudio(stageRoom.streamId)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#0D1536] border border-blue-500/35 hover:border-blue-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                          Full Studio
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Connected Stream Details / Switcher */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar
                      src={stageRoom.hostPhoto}
                      name={stageRoom.hostName}
                      verified={stageRoom.hostVerified}
                      isLive
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white truncate">{stageRoom.title}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {stageRoom.hostName} · {stageRoom.game}
                      </div>
                    </div>
                  </div>
                  {activeRooms.length > 1 && (
                    <div className="flex items-center gap-1 shrink-0">
                      {activeRooms.slice(0, 3).map((room, idx) => (
                        <button
                          key={room.streamId}
                          type="button"
                          onClick={() => {
                            if (previewRoomIdRef.current && previewRoomIdRef.current !== room.streamId) {
                              startPreview(room);
                            } else {
                              setStageRoomId(room.streamId);
                            }
                          }}
                          className={`h-7 px-2 rounded-lg text-[10px] font-bold cursor-pointer ${
                            room.streamId === stageRoom.streamId
                              ? 'bg-red-600 text-white'
                              : 'bg-[#0D1536] text-slate-300 hover:text-white border border-blue-500/20'
                          }`}
                        >
                          #{idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#0A1130] to-[#110D2B] border border-dashed border-blue-500/25 p-5 gap-4">
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-2.5 py-3">
                  <div className="h-14 w-14 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
                    <Tv className="h-7 w-7 text-blue-400" />
                  </div>
                  <div className="space-y-1">
                    <div className="font-display text-xl font-bold text-white">
                      Waiting for Live Match Connection
                    </div>
                    <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                      As soon as players connect via <span className="text-white font-semibold">Go Live</span> (Web or Android screen share), their live match screen appears right here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onGoLive}
                    className="min-h-[38px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer mt-1"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    Go Live Now
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl bg-[#070B1E]/80 p-2.5">
                    <div className="font-mono-num text-lg font-bold text-white">{activeRooms.length}</div>
                    <div className="text-[10px] text-slate-400">Live Now</div>
                  </div>
                  <div className="rounded-xl bg-[#070B1E]/80 p-2.5">
                    <div className="font-mono-num text-lg font-bold text-blue-400">{fixtures.length}</div>
                    <div className="text-[10px] text-slate-400">Matches</div>
                  </div>
                  <div className="rounded-xl bg-[#070B1E]/80 p-2.5">
                    <div className="font-mono-num text-lg font-bold text-purple-400">{tournaments.length}</div>
                    <div className="text-[10px] text-slate-400">Cups</div>
                  </div>
                </div>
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
                      <TeamCrest
                        name={f.player1Team}
                        color={f.player1Color}
                        logoUrl={f.player1Logo}
                        size="sm"
                      />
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
                      <TeamCrest
                        name={f.player2Team}
                        color={f.player2Color}
                        logoUrl={f.player2Logo}
                        size="sm"
                      />
                      <div className="text-xs font-bold text-white truncate max-w-full">{f.player2Team}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-full">{f.player2Name}</div>
                    </div>
                  </div>
                  {/* Odds Bar at bottom of fixture card */}
                  <div className="pt-2 border-t border-blue-500/15 space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                        ODDS (1 · X · 2)
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400">
                        {f.odds1 || f.oddsX || f.odds2 ? 'Admin Set' : 'Inapangwa na Admin'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="rounded-lg bg-[#070B1E] border border-blue-500/30 px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-blue-300">1</span>
                        <span className="font-mono-num text-xs font-extrabold text-white">{f.odds1 || '—'}</span>
                      </div>
                      <div className="rounded-lg bg-[#070B1E] border border-slate-500/30 px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-300">X</span>
                        <span className="font-mono-num text-xs font-extrabold text-white">{f.oddsX || '—'}</span>
                      </div>
                      <div className="rounded-lg bg-[#070B1E] border border-purple-500/30 px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-purple-300">2</span>
                        <span className="font-mono-num text-xs font-extrabold text-white">{f.odds2 || '—'}</span>
                      </div>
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
