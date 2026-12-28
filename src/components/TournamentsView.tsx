import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Calendar,
  Crown,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Swords,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { clipText, makeId, uploadMediaFile } from '../lib/validation.ts';
import {
  GAME_TITLES,
  TEAM_COLOR_PRESETS,
  type FixtureDoc,
  type GameTitle,
  type TournamentDoc,
  type TournamentRegistrationDoc,
  type UserPublic,
} from '../types.ts';
import { TeamCrest } from './BrandMark.tsx';

interface TournamentsViewProps {
  currentUser: UserPublic | null;
  isAdmin: boolean;
  tournaments: TournamentDoc[];
  fixtures: FixtureDoc[];
  initialTournamentId: string | null;
  onClearInitialTournament: () => void;
  onRequireAuth: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function TournamentsView({
  currentUser,
  isAdmin,
  tournaments,
  fixtures,
  initialTournamentId,
  onClearInitialTournament,
  onRequireAuth,
  onToast,
}: TournamentsViewProps) {
  const [tab, setTab] = useState<'ongoing' | 'upcoming' | 'completed'>('ongoing');
  const [selected, setSelected] = useState<TournamentDoc | null>(null);
  const [registrations, setRegistrations] = useState<TournamentRegistrationDoc[]>([]);
  const [loadingRegs, setLoadingRegs] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState<TournamentDoc | null>(null);
  const [joinTeam, setJoinTeam] = useState('Real Madrid');
  const [joinLogo, setJoinLogo] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [winnerInput, setWinnerInput] = useState('');
  const [saving, setSaving] = useState(false);

  // Full editable league table row modal (null = closed, 'new' = add manual row, else edit row)
  const [rowModalMode, setRowModalMode] = useState<'new' | 'edit' | null>(null);
  const [editingRowId, setEditingRowId] = useState<string>('');
  const [rowDisplayName, setRowDisplayName] = useState('');
  const [rowTeamName, setRowTeamName] = useState('');
  const [rowTeamLogo, setRowTeamLogo] = useState('');
  const [rowPlayed, setRowPlayed] = useState(0);
  const [rowWon, setRowWon] = useState(0);
  const [rowDrawn, setRowDrawn] = useState(0);
  const [rowLost, setRowLost] = useState(0);
  const [rowGf, setRowGf] = useState(0);
  const [rowGa, setRowGa] = useState(0);
  const [rowPts, setRowPts] = useState(0);

  // Create form
  const [title, setTitle] = useState('');
  const [game, setGame] = useState<GameTitle>('EA SPORTS FC');
  const [format, setFormat] = useState<'league' | 'knockout'>('league');
  const [entryFee, setEntryFee] = useState('Free Entry');
  const [maxPlayers, setMaxPlayers] = useState(16);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!initialTournamentId) return;
    const found = tournaments.find((t) => t.id === initialTournamentId);
    if (found) {
      setSelected(found);
      onClearInitialTournament();
    }
  }, [initialTournamentId, tournaments, onClearInitialTournament]);

  useEffect(() => {
    if (!selected) return;
    setLoadingRegs(true);
    const path = `tournaments/${selected.id}/registrations`;
    getDocs(query(collection(db, path), limit(128)))
      .then((snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TournamentRegistrationDoc, 'id'>),
        }));
        rows.sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst));
        setRegistrations(rows);
      })
      .catch((err) => handleFirestoreError(err, OperationType.LIST, path))
      .finally(() => setLoadingRegs(false));
  }, [selected]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const cleanTitle = clipText(title, 80);
    if (cleanTitle.length < 2) {
      onToast('Tournament title must be at least 2 characters.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = makeId('cup');
      await setDoc(doc(db, 'tournaments', id), {
        creatorId: currentUser.uid,
        title: cleanTitle,
        game,
        format,
        entryFee: clipText(entryFee, 40) || 'Free Entry',
        maxPlayers: Math.max(2, Math.min(256, Number(maxPlayers) || 16)),
        playersCount: 0,
        startDate: clipText(startDate, 20),
        endDate: clipText(endDate, 20),
        status: 'upcoming',
        winnerName: '',
        description: clipText(description, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setTab('upcoming');
      onToast('Tournament created!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'tournaments');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoPick = async (file: File | null, target: 'join' | 'row') => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Chagua picha ya logo (PNG, JPG, WebP, au GIF).', 'error');
      return;
    }
    setUploadingLogo(true);
    try {
      const uploaded = await uploadMediaFile(file);
      if (target === 'join') setJoinLogo(uploaded.url);
      else setRowTeamLogo(uploaded.url);
      onToast('Logo ya timu imepakiwa!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Imeshindikana kupakia logo.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const sortStandings = (rows: TournamentRegistrationDoc[]) =>
    [...rows].sort(
      (a, b) =>
        b.points - a.points ||
        b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) ||
        b.goalsFor - a.goalsFor,
    );

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !joinOpen) {
      onRequireAuth();
      return;
    }
    setSaving(true);
    try {
      const regRef = doc(db, 'tournaments', joinOpen.id, 'registrations', currentUser.uid);
      const cupRef = doc(db, 'tournaments', joinOpen.id);
      const batch = writeBatch(db);
      batch.set(regRef, {
        userId: currentUser.uid,
        displayName: clipText(currentUser.displayName, 60),
        teamName: clipText(joinTeam, 40) || 'My Club FC',
        teamLogo: joinLogo,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
        registeredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(cupRef, {
        playersCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setJoinOpen(null);
      setJoinLogo('');
      onToast('Registered for tournament!', 'success');
      if (selected?.id === joinOpen.id) {
        const snap = await getDocs(query(collection(db, `tournaments/${joinOpen.id}/registrations`), limit(128)));
        setRegistrations(
          sortStandings(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<TournamentRegistrationDoc, 'id'>),
            })),
          ),
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `tournaments/${joinOpen.id}/registrations`);
    } finally {
      setSaving(false);
    }
  };

  const openAddRowModal = () => {
    setRowModalMode('new');
    setEditingRowId('');
    setRowDisplayName('');
    setRowTeamName('');
    setRowTeamLogo('');
    setRowPlayed(0);
    setRowWon(0);
    setRowDrawn(0);
    setRowLost(0);
    setRowGf(0);
    setRowGa(0);
    setRowPts(0);
  };

  const openEditRowModal = (row: TournamentRegistrationDoc) => {
    setRowModalMode('edit');
    setEditingRowId(row.id);
    setRowDisplayName(row.displayName);
    setRowTeamName(row.teamName);
    setRowTeamLogo(row.teamLogo || '');
    setRowPlayed(row.played);
    setRowWon(row.won);
    setRowDrawn(row.drawn);
    setRowLost(row.lost);
    setRowGf(row.goalsFor);
    setRowGa(row.goalsAgainst);
    setRowPts(row.points);
  };

  const autoCalcFromWdl = (w: number, d: number, l: number) => {
    setRowWon(w);
    setRowDrawn(d);
    setRowLost(l);
    setRowPlayed(w + d + l);
    setRowPts(w * 3 + d);
  };

  const handleSaveRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !currentUser || !rowModalMode) return;
    const cleanPlayer = clipText(rowDisplayName, 60);
    const cleanTeam = clipText(rowTeamName, 40);
    if (!cleanPlayer || !cleanTeam) {
      onToast('Jaza jina la mchezaji na jina la timu.', 'error');
      return;
    }

    const stats = {
      displayName: cleanPlayer,
      teamName: cleanTeam,
      teamLogo: rowTeamLogo,
      played: Math.max(0, Math.floor(Number(rowPlayed) || 0)),
      won: Math.max(0, Math.floor(Number(rowWon) || 0)),
      drawn: Math.max(0, Math.floor(Number(rowDrawn) || 0)),
      lost: Math.max(0, Math.floor(Number(rowLost) || 0)),
      goalsFor: Math.max(0, Math.floor(Number(rowGf) || 0)),
      goalsAgainst: Math.max(0, Math.floor(Number(rowGa) || 0)),
      points: Math.max(0, Math.floor(Number(rowPts) || 0)),
      updatedAt: serverTimestamp(),
    };

    setSaving(true);
    try {
      if (rowModalMode === 'new') {
        const newId = makeId('club');
        const regRef = doc(db, 'tournaments', selected.id, 'registrations', newId);
        const batch = writeBatch(db);
        batch.set(regRef, {
          userId: newId,
          ...stats,
          registeredAt: serverTimestamp(),
        });
        if (selected.playersCount < selected.maxPlayers) {
          batch.update(doc(db, 'tournaments', selected.id), {
            playersCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setRegistrations((prev) =>
          sortStandings([
            ...prev,
            {
              id: newId,
              userId: newId,
              ...stats,
              registeredAt: null,
              updatedAt: null,
            },
          ]),
        );
        setSelected({ ...selected, playersCount: Math.min(selected.maxPlayers, selected.playersCount + 1) });
        onToast(`${cleanTeam} imeongezwa kwenye jedwali!`, 'success');
      } else {
        const targetRef = doc(db, 'tournaments', selected.id, 'registrations', editingRowId);
        await updateDoc(targetRef, stats);
        setRegistrations((prev) =>
          sortStandings(
            prev.map((item) =>
              item.id === editingRowId ? { ...item, ...stats, updatedAt: item.updatedAt } : item,
            ),
          ),
        );
        onToast(`Jedwali limesasishwa kwa ${cleanTeam}!`, 'success');
      }
      setRowModalMode(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `tournaments/${selected.id}/registrations`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRow = async (row: TournamentRegistrationDoc) => {
    if (!selected) return;
    try {
      await deleteDoc(doc(db, 'tournaments', selected.id, 'registrations', row.id));
      if (selected.playersCount > 0) {
        await updateDoc(doc(db, 'tournaments', selected.id), {
          playersCount: increment(-1),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      setRegistrations((prev) => prev.filter((item) => item.id !== row.id));
      setSelected({ ...selected, playersCount: Math.max(0, selected.playersCount - 1) });
      onToast(`${row.teamName} imeondolewa kwenye jedwali.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tournaments/${selected.id}/registrations/${row.id}`);
    }
  };

  const handleGenerateFixtures = async (cup: TournamentDoc) => {
    if (registrations.length < 2) {
      onToast('At least 2 registered players are required to generate fixtures.', 'error');
      return;
    }
    setSaving(true);
    try {
      const batch = writeBatch(db);
      let count = 0;
      const list = registrations.slice(0, 12);
      if (cup.format === 'knockout') {
        for (let i = 0; i + 1 < list.length; i += 2) {
          const p1 = list[i];
          const p2 = list[i + 1];
          const fid = makeId('fix');
          batch.set(doc(db, 'fixtures', fid), {
            creatorId: currentUser?.uid || cup.creatorId,
            player1Name: p1.displayName,
            player1Team: p1.teamName,
            player1Color: TEAM_COLOR_PRESETS[i % TEAM_COLOR_PRESETS.length],
            player1Logo: p1.teamLogo || '',
            player2Name: p2.displayName,
            player2Team: p2.teamName,
            player2Color: TEAM_COLOR_PRESETS[(i + 1) % TEAM_COLOR_PRESETS.length],
            player2Logo: p2.teamLogo || '',
            game: cup.game,
            tournamentId: cup.id,
            tournamentName: cup.title,
            matchDate: cup.startDate || new Date().toISOString().slice(0, 10),
            matchTime: `${18 + (count % 5)}:00`,
            status: 'upcoming',
            score1: 0,
            score2: 0,
            remindersCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          count++;
        }
      } else {
        for (let i = 0; i < list.length && count < 10; i++) {
          for (let j = i + 1; j < list.length && count < 10; j++) {
            const p1 = list[i];
            const p2 = list[j];
            const fid = makeId('fix');
            batch.set(doc(db, 'fixtures', fid), {
              creatorId: currentUser?.uid || cup.creatorId,
              player1Name: p1.displayName,
              player1Team: p1.teamName,
              player1Color: TEAM_COLOR_PRESETS[i % TEAM_COLOR_PRESETS.length],
              player1Logo: p1.teamLogo || '',
              player2Name: p2.displayName,
              player2Team: p2.teamName,
              player2Color: TEAM_COLOR_PRESETS[j % TEAM_COLOR_PRESETS.length],
              player2Logo: p2.teamLogo || '',
              game: cup.game,
              tournamentId: cup.id,
              tournamentName: cup.title,
              matchDate: cup.startDate || new Date().toISOString().slice(0, 10),
              matchTime: `${17 + (count % 6)}:00`,
              status: 'upcoming',
              score1: 0,
              score2: 0,
              remindersCount: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            count++;
          }
        }
      }
      batch.update(doc(db, 'tournaments', cup.id), {
        status: 'ongoing',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setSelected({ ...cup, status: 'ongoing' });
      onToast(`Generated ${count} tournament fixtures!`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'fixtures');
    } finally {
      setSaving(false);
    }
  };

  const handleCrownWinner = async (cup: TournamentDoc) => {
    const cleanWinner = clipText(winnerInput || registrations[0]?.displayName || '', 60);
    if (!cleanWinner) {
      onToast('Enter a winner name first.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'tournaments', cup.id), {
        status: 'completed',
        winnerName: cleanWinner,
        updatedAt: serverTimestamp(),
      });
      setSelected({ ...cup, status: 'completed', winnerName: cleanWinner });
      onToast(`${cleanWinner} crowned champion!`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tournaments/${cup.id}`);
    }
  };

  const adjustStanding = async (row: TournamentRegistrationDoc, outcome: 'win' | 'draw' | 'loss') => {
    if (!selected) return;
    const ref = doc(db, 'tournaments', selected.id, 'registrations', row.id);
    const next = {
      played: row.played + 1,
      won: row.won + (outcome === 'win' ? 1 : 0),
      drawn: row.drawn + (outcome === 'draw' ? 1 : 0),
      lost: row.lost + (outcome === 'loss' ? 1 : 0),
      points: row.points + (outcome === 'win' ? 3 : outcome === 'draw' ? 1 : 0),
      updatedAt: serverTimestamp(),
    };
    try {
      await updateDoc(ref, next);
      setRegistrations((prev) =>
        sortStandings(
          prev.map((item) => (item.id === row.id ? { ...item, ...next, updatedAt: item.updatedAt } : item)),
        ),
      );
      onToast(`Recorded ${outcome} for ${row.displayName}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, ref.path);
    }
  };

  // ---- Detail View ----
  if (selected) {
    const canManage = isAdmin || currentUser?.uid === selected.creatorId;
    const cupFixtures = fixtures.filter((f) => f.tournamentId === selected.id);
    const alreadyJoined = Boolean(currentUser && registrations.some((r) => r.userId === currentUser.uid));

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-blue-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Tournaments
        </button>

        <div className="lega-surface rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                <Trophy className="h-7 w-7 text-amber-400" />
              </div>
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">{selected.title}</h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
                  <span className="text-purple-300 font-semibold">{selected.game}</span>
                  <span>·</span>
                  <span className="capitalize">{selected.format}</span>
                  <span>·</span>
                  <span>{selected.entryFee}</span>
                  <span>·</span>
                  <span className="font-mono-num">{selected.playersCount}/{selected.maxPlayers} players</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {selected.status !== 'completed' && !alreadyJoined && (
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      onRequireAuth();
                      return;
                    }
                    setJoinOpen(selected);
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
                >
                  Join Tournament
                </button>
              )}
              {canManage && selected.status !== 'completed' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleGenerateFixtures(selected)}
                  className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Swords className="h-4 w-4" />
                  Generate Fixtures
                </button>
              )}
            </div>
          </div>

          {selected.description && <p className="text-sm text-slate-300 leading-relaxed">{selected.description}</p>}

          {selected.winnerName && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 flex items-center gap-3">
              <Crown className="h-6 w-6 text-amber-400 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-amber-300">Tournament Champion</div>
                <div className="font-display text-2xl font-extrabold text-white">{selected.winnerName}</div>
              </div>
            </div>
          )}

          {canManage && selected.status !== 'completed' && (
            <div className="flex flex-wrap gap-2 pt-3 border-t border-blue-500/15">
              <input
                type="text"
                maxLength={60}
                value={winnerInput}
                onChange={(e) => setWinnerInput(e.target.value)}
                placeholder="Champion name (defaults to #1 standing)"
                className="flex-1 min-w-[200px] h-10 rounded-xl bg-[#070B1E] border border-amber-500/30 px-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => void handleCrownWinner(selected)}
                className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
              >
                Finish &amp; Crown Winner
              </button>
            </div>
          )}
        </div>

        {/* Standings Table (Editable League Table) */}
        <div className="lega-surface rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-500/15 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">League Table &amp; Standings</h2>
              <span className="text-xs text-slate-400 font-mono-num">{registrations.length} teams</span>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={openAddRowModal}
                className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Team Row
              </button>
            )}
          </div>
          {loadingRegs ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading standings...</div>
          ) : registrations.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No players registered yet. Join or add a team row to start the league table!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#090F29] text-slate-400 font-semibold border-b border-blue-500/15">
                  <tr>
                    <th className="py-3 px-3">#</th>
                    <th className="py-3 px-3">Club / Player</th>
                    <th className="py-3 px-2 text-center">P</th>
                    <th className="py-3 px-2 text-center">W</th>
                    <th className="py-3 px-2 text-center">D</th>
                    <th className="py-3 px-2 text-center">L</th>
                    <th className="py-3 px-2 text-center">GF</th>
                    <th className="py-3 px-2 text-center">GA</th>
                    <th className="py-3 px-2 text-center">GD</th>
                    <th className="py-3 px-2 text-center">PTS</th>
                    {canManage && <th className="py-3 px-3 text-right">Edit</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-500/10">
                  {registrations.map((row, idx) => {
                    const gd = row.goalsFor - row.goalsAgainst;
                    return (
                      <tr key={row.id} className="hover:bg-blue-500/5">
                        <td className="py-2.5 px-3 font-mono-num font-bold text-slate-300">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5 min-w-[140px]">
                            <TeamCrest
                              name={row.teamName}
                              color={TEAM_COLOR_PRESETS[idx % TEAM_COLOR_PRESETS.length]}
                              logoUrl={row.teamLogo}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{row.teamName}</div>
                              <div className="text-[11px] text-slate-400 truncate">{row.displayName}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono-num">{row.played}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num text-emerald-300">{row.won}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num text-slate-300">{row.drawn}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num text-rose-300">{row.lost}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num text-slate-300">{row.goalsFor}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num text-slate-400">{row.goalsAgainst}</td>
                        <td className="py-2.5 px-2 text-center font-mono-num text-blue-300">
                          {gd > 0 ? `+${gd}` : gd}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono-num font-bold text-amber-300">{row.points}</td>
                        {canManage && (
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {selected.status !== 'completed' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void adjustStanding(row, 'win')}
                                    className="px-1.5 py-1 rounded bg-emerald-600/25 text-emerald-200 font-bold cursor-pointer"
                                    title="Quick +1 Win"
                                  >
                                    +W
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void adjustStanding(row, 'draw')}
                                    className="px-1.5 py-1 rounded bg-slate-700 text-slate-200 font-bold cursor-pointer"
                                    title="Quick +1 Draw"
                                  >
                                    +D
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void adjustStanding(row, 'loss')}
                                    className="px-1.5 py-1 rounded bg-rose-600/25 text-rose-200 font-bold cursor-pointer"
                                    title="Quick +1 Loss"
                                  >
                                    +L
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditRowModal(row)}
                                className="p-1.5 rounded bg-blue-600/25 text-blue-200 hover:bg-blue-600/40 cursor-pointer"
                                aria-label="Edit team row"
                                title="Edit stats & logo"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteRow(row)}
                                className="p-1.5 rounded bg-red-600/20 text-red-200 hover:bg-red-600/35 cursor-pointer"
                                aria-label="Delete team row"
                                title="Delete row"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Add / Edit League Table Row Modal */}
        {rowModalMode && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
            <form onSubmit={(e) => void handleSaveRow(e)} className="lega-surface rounded-2xl p-5 max-w-md w-full space-y-4 my-auto">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold text-white">
                  {rowModalMode === 'new' ? 'Add Team Row' : 'Edit League Row'}
                </h2>
                <button type="button" onClick={() => setRowModalMode(null)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center gap-3 rounded-xl bg-[#070B1E] border border-blue-500/20 p-3">
                <TeamCrest name={rowTeamName || 'FC'} logoUrl={rowTeamLogo} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white">Logo ya Timu</div>
                  <div className="text-[11px] text-slate-400">Chagua picha ya logo kutoka kwenye simu yako.</div>
                </div>
                <label className="min-h-[36px] px-3 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-400/35 text-xs font-semibold text-blue-100 flex items-center gap-1.5 cursor-pointer shrink-0">
                  {uploadingLogo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                  Logo
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={uploadingLogo}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.target.value = '';
                      void handleLogoPick(f, 'row');
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={rowTeamName}
                  onChange={(e) => setRowTeamName(e.target.value)}
                  placeholder="Team / Club name"
                  className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
                />
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={rowDisplayName}
                  onChange={(e) => setRowDisplayName(e.target.value)}
                  placeholder="Player / Manager name"
                  className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">P</label>
                  <input
                    type="number"
                    min={0}
                    value={rowPlayed}
                    onChange={(e) => setRowPlayed(Number(e.target.value))}
                    className="w-full h-10 rounded-lg bg-[#070B1E] border border-blue-500/25 text-center font-mono-num text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-emerald-300 mb-1">W</label>
                  <input
                    type="number"
                    min={0}
                    value={rowWon}
                    onChange={(e) => autoCalcFromWdl(Math.max(0, Number(e.target.value)), rowDrawn, rowLost)}
                    className="w-full h-10 rounded-lg bg-[#070B1E] border border-emerald-500/30 text-center font-mono-num text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-300 mb-1">D</label>
                  <input
                    type="number"
                    min={0}
                    value={rowDrawn}
                    onChange={(e) => autoCalcFromWdl(rowWon, Math.max(0, Number(e.target.value)), rowLost)}
                    className="w-full h-10 rounded-lg bg-[#070B1E] border border-slate-600 text-center font-mono-num text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-rose-300 mb-1">L</label>
                  <input
                    type="number"
                    min={0}
                    value={rowLost}
                    onChange={(e) => autoCalcFromWdl(rowWon, rowDrawn, Math.max(0, Number(e.target.value)))}
                    className="w-full h-10 rounded-lg bg-[#070B1E] border border-rose-500/30 text-center font-mono-num text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">GF (Goals For)</label>
                  <input
                    type="number"
                    min={0}
                    value={rowGf}
                    onChange={(e) => setRowGf(Number(e.target.value))}
                    className="w-full h-10 rounded-lg bg-[#070B1E] border border-blue-500/25 text-center font-mono-num text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">GA (Against)</label>
                  <input
                    type="number"
                    min={0}
                    value={rowGa}
                    onChange={(e) => setRowGa(Number(e.target.value))}
                    className="w-full h-10 rounded-lg bg-[#070B1E] border border-blue-500/25 text-center font-mono-num text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-amber-300 mb-1">PTS (Override)</label>
                  <input
                    type="number"
                    min={0}
                    value={rowPts}
                    onChange={(e) => setRowPts(Number(e.target.value))}
                    className="w-full h-10 rounded-lg bg-[#070B1E] border border-amber-500/40 text-center font-mono-num text-sm font-bold text-amber-300"
                  />
                </div>
              </div>

              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setRowModalMode(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving || uploadingLogo} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-bold text-white cursor-pointer">
                  {saving ? 'Saving...' : 'Save Row'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Linked Fixtures */}
        {cupFixtures.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-display text-2xl font-bold text-white">Tournament Fixtures</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {cupFixtures.map((f) => (
                <div key={f.id} className="lega-surface rounded-xl p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {f.player1Team} vs {f.player2Team}
                    </div>
                    <div className="text-xs text-slate-400">
                      {f.player1Name} vs {f.player2Name} · {f.matchDate}
                    </div>
                  </div>
                  <div className="font-mono-num text-lg font-bold text-blue-300 shrink-0">
                    {f.status === 'upcoming' ? 'VS' : `${f.score1}-${f.score2}`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const filtered = tournaments.filter((t) => t.status === tab);

  return (
    <div className="space-y-6">
      {/* Golden Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1A133D] via-[#131845] to-[#2B1F09] border border-amber-500/25 p-6 sm:p-8 flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-950/60 shrink-0">
            <Trophy className="h-9 w-9 text-slate-950" />
          </div>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white">
              LEGA GAMING TOURNAMENT
            </h1>
            <p className="text-sm text-amber-200/90 mt-0.5">Play · Compete · Win</p>
          </div>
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
          className="min-h-[46px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Create Tournament
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D1330] border border-blue-500/15 max-w-md w-full">
        {([
          ['ongoing', 'Ongoing'],
          ['upcoming', 'Upcoming'],
          ['completed', 'Past'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              tab === key ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="lega-surface rounded-2xl p-10 text-center space-y-3">
          <Trophy className="h-10 w-10 text-amber-400 mx-auto opacity-80" />
          <h2 className="font-display text-2xl font-bold text-white">No {tab} tournaments yet</h2>
          <p className="text-sm text-slate-400 max-w-sm mx-auto">
            Launch a league or knockout competition, register players, and track live standings.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((cup) => (
            <div key={cup.id} className="lega-surface rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-start gap-3.5">
                <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <Trophy className="h-7 w-7 text-amber-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-2xl font-bold text-white truncate">{cup.title}</h3>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {cup.game} · {cup.entryFee}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 mt-2">
                    <span className="inline-flex items-center gap-1 font-mono-num">
                      <Users className="h-3.5 w-3.5 text-blue-400" />
                      {cup.playersCount}/{cup.maxPlayers}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-purple-400" />
                      Ends {cup.endDate}
                    </span>
                  </div>
                </div>
              </div>

              {cup.winnerName && (
                <div className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
                  <Crown className="h-4 w-4" /> Winner: {cup.winnerName}
                </div>
              )}

              <div className="flex gap-2 mt-auto">
                <button
                  type="button"
                  onClick={() => setSelected(cup)}
                  className="flex-1 min-h-[44px] rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
                >
                  Standings &amp; Fixtures
                </button>
                {cup.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser) {
                        onRequireAuth();
                        return;
                      }
                      setJoinOpen(cup);
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Join Tournament
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Tournament Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form onSubmit={(e) => void handleCreate(e)} className="lega-surface rounded-2xl p-5 sm:p-6 max-w-md w-full space-y-4 my-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Create Tournament</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Tournament title (e.g. Lega FC Cup 2026)"
              className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3.5 text-sm text-white"
            />
            <div className="grid grid-cols-2 gap-3">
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
                value={format}
                onChange={(e) => setFormat(e.target.value as 'league' | 'knockout')}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              >
                <option value="league" className="bg-[#0B112B]">League (Points)</option>
                <option value="knockout" className="bg-[#0B112B]">Knockout Cup</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                maxLength={40}
                value={entryFee}
                onChange={(e) => setEntryFee(e.target.value)}
                placeholder="Entry fee (e.g. Free Entry)"
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
              <input
                type="number"
                min={2}
                max={256}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                placeholder="Max players"
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              />
            </div>
            <textarea
              rows={3}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Rules, prize pool, or match settings..."
              className="w-full rounded-xl bg-[#070B1E] border border-blue-500/25 p-3 text-sm text-white"
            />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold cursor-pointer">
                Create Cup
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Join Tournament Modal */}
      {joinOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={(e) => void handleJoin(e)} className="lega-surface rounded-2xl p-5 max-w-sm w-full space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Join {joinOpen.title}</h2>
              <button type="button" onClick={() => setJoinOpen(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-[#070B1E] border border-amber-500/25 p-3">
              <TeamCrest name={joinTeam || 'FC'} logoUrl={joinLogo} size="md" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white">Logo ya Timu (hiari)</div>
                <div className="text-[11px] text-slate-400">Chagua logo kutoka kwenye simu.</div>
              </div>
              <label className="min-h-[36px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 text-xs font-semibold text-amber-100 flex items-center gap-1.5 cursor-pointer shrink-0">
                {uploadingLogo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                Logo
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={uploadingLogo}
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    e.target.value = '';
                    void handleLogoPick(f, 'join');
                  }}
                />
              </label>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300" htmlFor="join-team">
                Your club / team name
              </label>
              <input
                id="join-team"
                type="text"
                required
                maxLength={40}
                value={joinTeam}
                onChange={(e) => setJoinTeam(e.target.value)}
                placeholder="e.g. Manchester City"
                className="w-full h-11 rounded-xl bg-[#070B1E] border border-amber-500/35 px-3.5 text-sm text-white"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setJoinOpen(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving || uploadingLogo} className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold cursor-pointer">
                Confirm Registration
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
