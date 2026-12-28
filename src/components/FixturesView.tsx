import { useState } from 'react';
import {
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Bell, BellRing, Calendar, Clock, ImagePlus, Loader2, Plus, Trash2, Trophy, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { clipText, makeId, uploadMediaFile } from '../lib/validation.ts';
import {
  GAME_TITLES,
  TEAM_COLOR_PRESETS,
  type FixtureDoc,
  type GameTitle,
  type TournamentDoc,
  type UserPublic,
} from '../types.ts';
import { TeamCrest } from './BrandMark.tsx';
import { MatchDayPoster } from './MatchDayPoster.tsx';

interface FixturesViewProps {
  currentUser: UserPublic | null;
  isAdmin: boolean;
  fixtures: FixtureDoc[];
  tournaments: TournamentDoc[];
  onRequireAuth: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function FixturesView({
  currentUser,
  isAdmin,
  fixtures,
  tournaments,
  onRequireAuth,
  onToast,
}: FixturesViewProps) {
  const [tab, setTab] = useState<'upcoming' | 'live' | 'finished'>('upcoming');
  const [gameFilter, setGameFilter] = useState<'All' | GameTitle>('All');
  const [createOpen, setCreateOpen] = useState(false);
  const [scoreModal, setScoreModal] = useState<FixtureDoc | null>(null);
  const [remindedIds, setRemindedIds] = useState<Set<string>>(new Set());

  // Create form state
  const [p1Name, setP1Name] = useState('');
  const [p1Team, setP1Team] = useState('Real Madrid');
  const [p1Color, setP1Color] = useState('#F8FAFC');
  const [p1Logo, setP1Logo] = useState('');
  const [p1Photo, setP1Photo] = useState('');
  const [p2Name, setP2Name] = useState('');
  const [p2Team, setP2Team] = useState('Barcelona');
  const [p2Color, setP2Color] = useState('#2563EB');
  const [p2Logo, setP2Logo] = useState('');
  const [p2Photo, setP2Photo] = useState('');
  const [uploadingSlot, setUploadingSlot] = useState<'p1' | 'p2' | 'p1Photo' | 'p2Photo' | null>(null);
  const [game, setGame] = useState<GameTitle>('eFootball');
  const [tournamentId, setTournamentId] = useState('');
  const [tournamentName, setTournamentName] = useState('');
  const [matchDate, setMatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [matchTime, setMatchTime] = useState('21:00');
  const [saving, setSaving] = useState(false);

  // Score modal state
  const [score1, setScore1] = useState(0);
  const [score2, setScore2] = useState(0);
  const [nextStatus, setNextStatus] = useState<'upcoming' | 'live' | 'finished'>('live');
  const [editP1Logo, setEditP1Logo] = useState('');
  const [editP2Logo, setEditP2Logo] = useState('');
  const [editP1Photo, setEditP1Photo] = useState('');
  const [editP2Photo, setEditP2Photo] = useState('');

  const filtered = fixtures.filter((f) => {
    if (f.status !== tab) return false;
    if (gameFilter !== 'All' && f.game !== gameFilter) return false;
    return true;
  });

  const handleImageUpload = async (
    file: File | null,
    slot: 'p1' | 'p2' | 'p1Photo' | 'p2Photo',
    forEditModal = false,
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Chagua picha (PNG, JPG, WebP, au GIF).', 'error');
      return;
    }
    setUploadingSlot(slot);
    try {
      const uploaded = await uploadMediaFile(file);
      if (forEditModal) {
        if (slot === 'p1') setEditP1Logo(uploaded.url);
        else if (slot === 'p2') setEditP2Logo(uploaded.url);
        else if (slot === 'p1Photo') setEditP1Photo(uploaded.url);
        else setEditP2Photo(uploaded.url);
      } else {
        if (slot === 'p1') setP1Logo(uploaded.url);
        else if (slot === 'p2') setP2Logo(uploaded.url);
        else if (slot === 'p1Photo') setP1Photo(uploaded.url);
        else setP2Photo(uploaded.url);
      }
      onToast(slot.includes('Photo') ? 'Picha ya mchezaji imepakiwa!' : 'Logo imepakiwa!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Imeshindikana kupakia picha.', 'error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const cleanP1 = clipText(p1Name || currentUser.displayName, 50);
    const cleanP2 = clipText(p2Name, 50);
    if (!cleanP2) {
      onToast('Enter Player 2 name.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = makeId('fix');
      const selectedCup = tournaments.find((t) => t.id === tournamentId);
      await setDoc(doc(db, 'fixtures', id), {
        creatorId: currentUser.uid,
        player1Name: cleanP1,
        player1Team: clipText(p1Team, 40) || 'Home FC',
        player1Color: p1Color,
        player1Logo: p1Logo,
        player1Photo: p1Photo,
        player2Name: cleanP2,
        player2Team: clipText(p2Team, 40) || 'Away FC',
        player2Color: p2Color,
        player2Logo: p2Logo,
        player2Photo: p2Photo,
        game,
        tournamentId: selectedCup ? selectedCup.id : '',
        tournamentName: clipText(selectedCup ? selectedCup.title : tournamentName, 80),
        matchDate: clipText(matchDate, 20),
        matchTime: clipText(matchTime, 10),
        status: 'upcoming',
        score1: 0,
        score2: 0,
        remindersCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCreateOpen(false);
      setP1Name('');
      setP2Name('');
      setP1Logo('');
      setP2Logo('');
      setP1Photo('');
      setP2Photo('');
      setTournamentId('');
      setTournamentName('');
      setTab('upcoming');
      onToast('Fixture published!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'fixtures');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReminder = async (fixture: FixtureDoc) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const remRef = doc(db, 'fixtures', fixture.id, 'reminders', currentUser.uid);
    const fixRef = doc(db, 'fixtures', fixture.id);
    try {
      const snap = await getDoc(remRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        batch.delete(remRef);
        batch.update(fixRef, {
          remindersCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setRemindedIds((prev) => {
          const next = new Set(prev);
          next.delete(fixture.id);
          return next;
        });
        onToast('Reminder removed.', 'info');
      } else {
        batch.set(remRef, {
          userId: currentUser.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(fixRef, {
          remindersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setRemindedIds((prev) => new Set(prev).add(fixture.id));
        onToast('Match reminder set!', 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `fixtures/${fixture.id}/reminders`);
    }
  };

  const openScoreModal = (fixture: FixtureDoc) => {
    setScoreModal(fixture);
    setScore1(fixture.score1);
    setScore2(fixture.score2);
    setEditP1Logo(fixture.player1Logo || '');
    setEditP2Logo(fixture.player2Logo || '');
    setEditP1Photo(fixture.player1Photo || '');
    setEditP2Photo(fixture.player2Photo || '');
    setNextStatus(fixture.status === 'upcoming' ? 'live' : fixture.status);
  };

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoreModal || !currentUser) return;
    setSaving(true);
    try {
      const safeS1 = Math.max(0, Math.min(99, Math.floor(Number(score1) || 0)));
      const safeS2 = Math.max(0, Math.min(99, Math.floor(Number(score2) || 0)));
      await updateDoc(doc(db, 'fixtures', scoreModal.id), {
        score1: safeS1,
        score2: safeS2,
        status: nextStatus,
        player1Logo: editP1Logo,
        player1Photo: editP1Photo,
        player2Logo: editP2Logo,
        player2Photo: editP2Photo,
        updatedAt: serverTimestamp(),
      });
      setScoreModal(null);
      setTab(nextStatus);
      onToast(nextStatus === 'finished' ? 'Final result published!' : 'Match score updated!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `fixtures/${scoreModal.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (fixture: FixtureDoc) => {
    try {
      await deleteDoc(doc(db, 'fixtures', fixture.id));
      onToast('Fixture deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `fixtures/${fixture.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white">
            Match Day Fixtures
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Publish Player vs Player fixtures, set reminders, and post full-time scores.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!currentUser) {
              onRequireAuth();
              return;
            }
            setCreateOpen(true);
          }}
          className="min-h-[46px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Fixture
        </button>
      </div>

      {/* Segmented Tabs + Game Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D1330] border border-blue-500/15 max-w-md w-full">
          {([
            ['upcoming', 'Upcoming'],
            ['live', 'Live'],
            ['finished', 'Results'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                tab === key ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={gameFilter}
          onChange={(e) => setGameFilter(e.target.value as 'All' | GameTitle)}
          aria-label="Filter fixtures by game"
          className="h-11 rounded-xl bg-[#0D1330] border border-blue-500/20 px-3.5 text-xs font-semibold text-white"
        >
          <option value="All" className="bg-[#0B112B]">All Games</option>
          {GAME_TITLES.map((g) => (
            <option key={g} value={g} className="bg-[#0B112B]">{g}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="lega-surface rounded-2xl p-10 text-center space-y-3">
          <Calendar className="h-10 w-10 text-blue-400 mx-auto opacity-80" />
          <h2 className="font-display text-2xl font-bold text-white">
            No {tab === 'finished' ? 'match results' : `${tab} fixtures`} yet
          </h2>
          <p className="text-sm text-slate-400 max-w-sm mx-auto">
            Create a match card with Player 1 vs Player 2, teams, date, and kickoff time.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((f) => {
            const canManage = isAdmin || (currentUser?.uid === f.creatorId && f.status !== 'finished');
            const isReminded = remindedIds.has(f.id);
            return (
              <div key={f.id} className="lega-surface rounded-2xl p-2.5 flex flex-col gap-2.5">
                <MatchDayPoster fixture={f} compact />

                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2 flex-1">
                    {f.status === 'upcoming' && (
                      <button
                        type="button"
                        onClick={() => void handleToggleReminder(f)}
                        className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          isReminded
                            ? 'bg-purple-600/30 border border-purple-400 text-purple-100'
                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                        }`}
                      >
                        {isReminded ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                        {isReminded ? 'Reminder Set' : 'Set Reminder'}
                        {f.remindersCount > 0 && <span className="font-mono-num">({f.remindersCount})</span>}
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openScoreModal(f)}
                        className="flex-1 min-h-[40px] rounded-xl bg-[#111A42] hover:bg-[#19255C] border border-blue-500/25 text-xs font-bold text-white cursor-pointer"
                      >
                        Update Score / Picha
                      </button>
                    )}
                  </div>
                  {(isAdmin || currentUser?.uid === f.creatorId) && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(f)}
                      className="h-10 w-10 rounded-xl bg-[#0D1330] border border-blue-500/15 hover:border-red-500/40 text-slate-400 hover:text-red-400 flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="Delete fixture"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Fixture Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="lega-surface rounded-2xl p-5 sm:p-6 max-w-lg w-full space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Publish Match Fixture</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2 p-3 rounded-xl bg-[#070B1E] border border-blue-500/15">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TeamCrest name={p1Team} color={p1Color} logoUrl={p1Logo} size="sm" />
                    <span className="text-xs font-bold text-blue-300">Player 1</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="px-2 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 border border-blue-400/30 text-[10px] font-semibold text-blue-100 flex items-center gap-1 cursor-pointer">
                      {uploadingSlot === 'p1' ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />}
                      Logo
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = '';
                          void handleImageUpload(f, 'p1');
                        }}
                      />
                    </label>
                    <label className="px-2 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/30 text-[10px] font-semibold text-sky-100 flex items-center gap-1 cursor-pointer">
                      {uploadingSlot === 'p1Photo' ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />}
                      {p1Photo ? 'Picha ✓' : 'Picha'}
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = '';
                          void handleImageUpload(f, 'p1Photo');
                        }}
                      />
                    </label>
                  </div>
                </div>
                <input
                  type="text"
                  maxLength={50}
                  value={p1Name}
                  onChange={(e) => setP1Name(e.target.value)}
                  placeholder={currentUser?.displayName || 'Player 1 name'}
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={p1Team}
                  onChange={(e) => setP1Team(e.target.value)}
                  placeholder="Team name"
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <div className="flex gap-1.5 flex-wrap">
                  {TEAM_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setP1Color(c)}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded-full cursor-pointer ${p1Color === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#070B1E]' : ''}`}
                      aria-label={`Select color ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2 p-3 rounded-xl bg-[#070B1E] border border-purple-500/15">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TeamCrest name={p2Team} color={p2Color} logoUrl={p2Logo} size="sm" />
                    <span className="text-xs font-bold text-purple-300">Player 2</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="px-2 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/30 text-[10px] font-semibold text-purple-100 flex items-center gap-1 cursor-pointer">
                      {uploadingSlot === 'p2' ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />}
                      Logo
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = '';
                          void handleImageUpload(f, 'p2');
                        }}
                      />
                    </label>
                    <label className="px-2 py-1 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-400/30 text-[10px] font-semibold text-amber-100 flex items-center gap-1 cursor-pointer">
                      {uploadingSlot === 'p2Photo' ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />}
                      {p2Photo ? 'Picha ✓' : 'Picha'}
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = '';
                          void handleImageUpload(f, 'p2Photo');
                        }}
                      />
                    </label>
                  </div>
                </div>
                <input
                  type="text"
                  maxLength={50}
                  required
                  value={p2Name}
                  onChange={(e) => setP2Name(e.target.value)}
                  placeholder="Opponent name"
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={p2Team}
                  onChange={(e) => setP2Team(e.target.value)}
                  placeholder="Team name"
                  className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/20 px-3 text-xs text-white"
                />
                <div className="flex gap-1.5 flex-wrap">
                  {TEAM_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setP2Color(c)}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded-full cursor-pointer ${p2Color === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#070B1E]' : ''}`}
                      aria-label={`Select color ${c}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={game}
                onChange={(e) => setGame(e.target.value as GameTitle)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              >
                {GAME_TITLES.map((g) => (
                  <option key={g} value={g} className="bg-[#0B112B]">{g}</option>
                ))}
              </select>
              <select
                value={tournamentId}
                onChange={(e) => setTournamentId(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              >
                <option value="" className="bg-[#0B112B]">Friendly / Custom Cup</option>
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0B112B]">{t.title}</option>
                ))}
              </select>
            </div>

            {!tournamentId && (
              <input
                type="text"
                maxLength={80}
                value={tournamentName}
                onChange={(e) => setTournamentName(e.target.value)}
                placeholder="Tournament or league label (optional)"
                className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={matchDate}
                onChange={(e) => setMatchDate(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
              <input
                type="time"
                value={matchTime}
                onChange={(e) => setMatchTime(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
            </div>

            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-bold text-white cursor-pointer"
              >
                {saving ? 'Publishing...' : 'Publish Fixture'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Update Score Modal */}
      {scoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={(e) => void handleSaveScore(e)} className="lega-surface rounded-2xl p-5 max-w-sm w-full space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Update Match Score</h2>
              <button type="button" onClick={() => setScoreModal(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 items-center gap-3 text-center">
              <div className="flex flex-col items-center gap-1.5">
                <TeamCrest name={scoreModal.player1Team} color={scoreModal.player1Color} logoUrl={editP1Logo} size="sm" />
                <div className="text-xs font-semibold text-white truncate max-w-full">{scoreModal.player1Team}</div>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={score1}
                  onChange={(e) => setScore1(Number(e.target.value))}
                  className="w-full h-14 rounded-xl bg-[#070B1E] border border-blue-500/30 text-center font-mono-num text-2xl font-bold text-white"
                />
                <div className="flex items-center gap-2">
                  <label className="text-[10px] text-blue-300 hover:text-white cursor-pointer inline-flex items-center gap-1">
                    <ImagePlus className="h-3 w-3" /> Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = '';
                        void handleImageUpload(f, 'p1', true);
                      }}
                    />
                  </label>
                  <label className="text-[10px] text-sky-300 hover:text-white cursor-pointer inline-flex items-center gap-1">
                    <ImagePlus className="h-3 w-3" /> {editP1Photo ? 'Picha ✓' : 'Picha'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = '';
                        void handleImageUpload(f, 'p1Photo', true);
                      }}
                    />
                  </label>
                </div>
              </div>
              <span className="font-display text-2xl font-bold text-slate-400 pt-2">-</span>
              <div className="flex flex-col items-center gap-1.5">
                <TeamCrest name={scoreModal.player2Team} color={scoreModal.player2Color} logoUrl={editP2Logo} size="sm" />
                <div className="text-xs font-semibold text-white truncate max-w-full">{scoreModal.player2Team}</div>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={score2}
                  onChange={(e) => setScore2(Number(e.target.value))}
                  className="w-full h-14 rounded-xl bg-[#070B1E] border border-purple-500/30 text-center font-mono-num text-2xl font-bold text-white"
                />
                <div className="flex items-center gap-2">
                  <label className="text-[10px] text-purple-300 hover:text-white cursor-pointer inline-flex items-center gap-1">
                    <ImagePlus className="h-3 w-3" /> Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = '';
                        void handleImageUpload(f, 'p2', true);
                      }}
                    />
                  </label>
                  <label className="text-[10px] text-amber-300 hover:text-white cursor-pointer inline-flex items-center gap-1">
                    <ImagePlus className="h-3 w-3" /> {editP2Photo ? 'Picha ✓' : 'Picha'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = '';
                        void handleImageUpload(f, 'p2Photo', true);
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['upcoming', 'Upcoming'],
                ['live', 'Live'],
                ['finished', 'Full Time'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setNextStatus(key)}
                  className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
                    nextStatus === key ? 'bg-blue-600 text-white' : 'bg-[#070B1E] text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setScoreModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold text-white cursor-pointer">
                Save Score
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
