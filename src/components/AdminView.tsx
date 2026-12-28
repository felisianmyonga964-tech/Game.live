import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { BadgeCheck, Ban, CheckCircle2, EyeOff, KeyRound, Lock, Shield, Sparkles, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { makeId } from '../lib/validation.ts';
import type {
  FixtureDoc,
  LiveRoomSummary,
  PostDoc,
  ReportDoc,
  TournamentDoc,
  UserPublic,
} from '../types.ts';
import { AiAssistantView } from './AiAssistantView.tsx';
import { UserAvatar } from './BrandMark.tsx';

interface AdminViewProps {
  currentUser: UserPublic | null;
  isAdmin: boolean;
  activeRooms: LiveRoomSummary[];
  fixtures: FixtureDoc[];
  tournaments: TournamentDoc[];
  posts: PostDoc[];
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AdminView({
  currentUser,
  isAdmin,
  activeRooms,
  fixtures,
  tournaments,
  posts,
  onToast,
}: AdminViewProps) {
  const [tab, setTab] = useState<'users' | 'posts' | 'tournaments' | 'reports' | 'odds' | 'editor'>('users');
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [reports, setReports] = useState<ReportDoc[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [oddsDrafts, setOddsDrafts] = useState<Record<string, { odds1: string; oddsX: string; odds2: string }>>({});
  const [savingOddsId, setSavingOddsId] = useState<string | null>(null);

  // Server-side admin passcode gate (token held strictly in React memory)
  const [gateLoading, setGateLoading] = useState(true);
  const [gateConfigured, setGateConfigured] = useState(true);
  const [gateViaEnv, setGateViaEnv] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState('');
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!isAdmin) {
      setGateLoading(false);
      return;
    }
    setGateLoading(true);
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data: { configured?: boolean; viaEnv?: boolean }) => {
        setGateConfigured(Boolean(data.configured));
        setGateViaEnv(Boolean(data.viaEnv));
      })
      .catch(() => {
        setPasscodeError('Could not reach passcode server.');
      })
      .finally(() => setGateLoading(false));
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !adminToken) return;
    getDocs(query(collection(db, 'users'), limit(60)))
      .then((snap) => setUsers(snap.docs.map((d) => d.data() as UserPublic)))
      .catch((err) => handleFirestoreError(err, OperationType.LIST, 'users'));

    getDocs(query(collection(db, 'reports'), limit(60)))
      .then((snap) =>
        setReports(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportDoc, 'id'>) })),
        ),
      )
      .catch((err) => handleFirestoreError(err, OperationType.LIST, 'reports'));
  }, [isAdmin, adminToken]);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError('');
    const trimmed = passcodeInput.trim();
    if (trimmed.length < 4) {
      setPasscodeError('Passcode must be at least 4 characters.');
      return;
    }
    setVerifying(true);
    try {
      const endpoint = gateConfigured ? '/api/admin/verify' : '/api/admin/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setPasscodeError(data.error || 'Verification failed.');
        return;
      }
      setAdminToken(data.token);
      setGateConfigured(true);
      setPasscodeInput('');
      onToast(gateConfigured ? 'Admin panel unlocked!' : 'Admin passcode saved and unlocked!', 'success');
    } catch {
      setPasscodeError('Network error while checking passcode.');
    } finally {
      setVerifying(false);
    }
  };

  const handleLockAdmin = async () => {
    if (adminToken) {
      await fetch('/api/admin/lock', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => undefined);
    }
    setAdminToken(null);
    onToast('Admin panel locked.', 'info');
  };

  if (!isAdmin) {
    return (
      <div className="lega-surface rounded-2xl p-10 text-center max-w-md mx-auto space-y-3">
        <Shield className="h-10 w-10 text-red-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">Admin Access Required</h1>
        <p className="text-sm text-slate-400">
          This dashboard is restricted to platform administrators.
        </p>
      </div>
    );
  }

  if (gateLoading) {
    return (
      <div className="lega-surface rounded-2xl p-10 text-center max-w-md mx-auto text-sm text-slate-400">
        Checking admin security...
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="lega-surface rounded-2xl p-7 max-w-md mx-auto space-y-5 mt-4">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="h-14 w-14 rounded-2xl bg-purple-600/20 border border-purple-500/35 flex items-center justify-center">
            <KeyRound className="h-7 w-7 text-purple-300" />
          </div>
          <h1 className="font-display text-3xl font-extrabold text-white">
            {gateConfigured ? 'Unlock Admin Panel' : 'Set Admin Passcode'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
            {gateConfigured
              ? 'Enter the admin passcode to manage users, posts, leagues, and reports.'
              : 'No passcode is configured yet. Enter your chosen admin passcode once to protect this dashboard (or set ADMIN_PASSCODE in Secrets).'}
          </p>
        </div>

        <form onSubmit={(e) => void handlePasscodeSubmit(e)} className="space-y-3">
          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder={gateConfigured ? 'Enter admin passcode' : 'Create admin passcode'}
            autoComplete="off"
            className="w-full h-12 rounded-xl bg-[#070B1E] border border-purple-500/35 px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-400"
          />
          {passcodeError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3.5 py-2.5 text-xs text-red-200">
              {passcodeError}
            </div>
          )}
          <button
            type="submit"
            disabled={verifying}
            className="w-full min-h-[46px] rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
          >
            {verifying ? 'Checking...' : gateConfigured ? 'Unlock Dashboard' : 'Save Passcode & Unlock'}
          </button>
          {gateViaEnv && (
            <p className="text-[11px] text-center text-slate-400">
              Managed via server environment secret (<span className="font-mono">ADMIN_PASSCODE</span>).
            </p>
          )}
        </form>
      </div>
    );
  }

  const toggleVerify = async (u: UserPublic) => {
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        isVerified: !u.isVerified,
        updatedAt: serverTimestamp(),
      });
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, isVerified: !u.isVerified } : x)));
      onToast(`${u.displayName} ${!u.isVerified ? 'verified' : 'unverified'}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const toggleBan = async (u: UserPublic) => {
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        isBanned: !u.isBanned,
        updatedAt: serverTimestamp(),
      });
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, isBanned: !u.isBanned } : x)));
      onToast(`${u.displayName} ${!u.isBanned ? 'suspended' : 'restored'}.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const togglePostVisibility = async (p: PostDoc) => {
    const nextStatus = p.status === 'active' ? 'hidden' : 'active';
    try {
      await updateDoc(doc(db, 'posts', p.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onToast(`Post marked ${nextStatus}.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${p.id}`);
    }
  };

  const deletePost = async (p: PostDoc) => {
    try {
      await deleteDoc(doc(db, 'posts', p.id));
      onToast('Post permanently deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${p.id}`);
    }
  };

  const resolveReport = async (r: ReportDoc, status: 'resolved' | 'dismissed') => {
    try {
      await updateDoc(doc(db, 'reports', r.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      setReports((prev) => prev.map((item) => (item.id === r.id ? { ...item, status } : item)));
      onToast(`Report marked ${status}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${r.id}`);
    }
  };

  const deleteTournament = async (t: TournamentDoc) => {
    try {
      await deleteDoc(doc(db, 'tournaments', t.id));
      onToast('Tournament removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tournaments/${t.id}`);
    }
  };

  const getOddsDraft = (f: FixtureDoc) => {
    return (
      oddsDrafts[f.id] || {
        odds1: f.odds1 || '',
        oddsX: f.oddsX || '',
        odds2: f.odds2 || '',
      }
    );
  };

  const setOddsField = (fixture: FixtureDoc, field: 'odds1' | 'oddsX' | 'odds2', value: string) => {
    const clean = value.replace(/[^0-9.]/g, '').slice(0, 6);
    setOddsDrafts((prev) => ({
      ...prev,
      [fixture.id]: {
        ...getOddsDraft(fixture),
        [field]: clean,
      },
    }));
  };

  const handleSaveOdds = async (fixture: FixtureDoc, clear = false) => {
    const draft = clear ? { odds1: '', oddsX: '', odds2: '' } : getOddsDraft(fixture);
    const pattern = /^[0-9]{1,3}(\.[0-9]{1,2})?$/;
    const vals = [draft.odds1.trim(), draft.oddsX.trim(), draft.odds2.trim()];
    for (const v of vals) {
      if (v !== '' && !pattern.test(v)) {
        onToast('Weka namba sahihi za odds (mfano: 1.85, 3.20, 2.40).', 'error');
        return;
      }
    }
    setSavingOddsId(fixture.id);
    try {
      await updateDoc(doc(db, 'fixtures', fixture.id), {
        odds1: vals[0],
        oddsX: vals[1],
        odds2: vals[2],
        updatedAt: serverTimestamp(),
      });
      setOddsDrafts((prev) => ({
        ...prev,
        [fixture.id]: { odds1: vals[0], oddsX: vals[1], odds2: vals[2] },
      }));
      onToast(clear ? 'Odds zimeondolewa.' : 'Odds zimehifadhiwa!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `fixtures/${fixture.id}`);
    } finally {
      setSavingOddsId(null);
    }
  };

  const handleSeedStarterContent = async () => {
    if (!currentUser) return;
    setSeeding(true);
    try {
      const batch = writeBatch(db);
      const today = new Date().toISOString().slice(0, 10);
      const cupId = makeId('cup');

      batch.set(doc(db, 'tournaments', cupId), {
        creatorId: currentUser.uid,
        title: 'Lega FC Cup 2026',
        game: 'EA SPORTS FC',
        format: 'league',
        entryFee: 'Free Entry',
        maxPlayers: 32,
        playersCount: 0,
        startDate: today,
        endDate: '2026-12-30',
        status: 'ongoing',
        winnerName: '',
        description: 'Official community season tournament. Play fair, submit scores promptly, and stream your knockout ties live.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const sampleFixtures = [
        { p1: 'PlayMaker TZ', t1: 'Real Madrid', c1: '#F8FAFC', p2: 'KingDavid', t2: 'Barcelona', c2: '#2563EB', g: 'eFootball', time: '21:00', status: 'upcoming', s1: 0, s2: 0 },
        { p1: 'Felia Gamer', t1: 'Man Utd', c1: '#DC2626', p2: 'TZ eFootball', t2: 'Man City', c2: '#0EA5E9', g: 'EA SPORTS FC', time: '20:00', status: 'upcoming', s1: 0, s2: 0 },
        { p1: 'Lega Champion', t1: 'Liverpool', c1: '#DC2626', p2: 'Mshindi001', t2: 'Arsenal', c2: '#F59E0B', g: 'FC Mobile', time: '18:30', status: 'finished', s1: 2, s2: 1 },
      ];
      for (const f of sampleFixtures) {
        batch.set(doc(db, 'fixtures', makeId('fix')), {
          creatorId: currentUser.uid,
          player1Name: f.p1,
          player1Team: f.t1,
          player1Color: f.c1,
          player2Name: f.p2,
          player2Team: f.t2,
          player2Color: f.c2,
          game: f.g,
          tournamentId: cupId,
          tournamentName: 'Lega FC Cup 2026',
          matchDate: today,
          matchTime: f.time,
          status: f.status,
          score1: f.s1,
          score2: f.s2,
          remindersCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'posts', makeId('post')), {
        authorId: currentUser.uid,
        authorName: currentUser.displayName,
        authorPhoto: currentUser.photoURL,
        authorVerified: true,
        content: 'Welcome to LEGA GAMING LIVE! Share your live phone or desktop screen during matches, post your highlights, and join Lega FC Cup 2026.',
        game: 'EA SPORTS FC',
        mediaUrl: '',
        mediaType: 'none',
        visibility: 'public',
        matchSummary: 'Season 2026 Kickoff',
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      onToast('Starter community content published!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed');
    } finally {
      setSeeding(false);
    }
  };

  const openReports = reports.filter((r) => r.status === 'open').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
            Admin Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage player accounts, moderate community content, and oversee tournaments.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedStarterContent()}
            className="min-h-[42px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            {seeding ? 'Publishing...' : 'Seed Starter Content'}
          </button>
          <button
            type="button"
            onClick={() => void handleLockAdmin()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#0D1330] border border-blue-500/25 hover:border-red-400/50 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock
          </button>
        </div>
      </div>

      {/* Platform Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Users', value: users.length },
          { label: 'Live Now', value: activeRooms.length },
          { label: 'Fixtures', value: fixtures.length },
          { label: 'Tournaments', value: tournaments.length },
          { label: 'Posts', value: posts.length },
          { label: 'Open Reports', value: openReports },
        ].map((stat) => (
          <div key={stat.label} className="lega-surface rounded-2xl p-4 text-center">
            <div className="font-mono-num text-2xl font-bold text-white">{stat.value}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-xl bg-[#0D1330] border border-blue-500/15 max-w-3xl">
        {([
          ['users', 'Users'],
          ['posts', 'Posts'],
          ['tournaments', 'Cups'],
          ['reports', 'Reports'],
          ['odds', 'Odds'],
          ['editor', 'Edita'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
              tab === key ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <div className="lega-surface rounded-2xl divide-y divide-blue-500/10">
          {users.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No registered users loaded.</div>
          ) : (
            users.map((u) => (
              <div key={u.uid} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar src={u.photoURL} name={u.displayName} verified={u.isVerified} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {u.displayName} {u.isBanned && <span className="text-red-400 text-xs">(Suspended)</span>}
                    </div>
                    <div className="text-xs text-slate-400 truncate">@{u.username} · {u.favoriteGame}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleVerify(u)}
                    className="min-h-[36px] px-3 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" />
                    {u.isVerified ? 'Unverify' : 'Verify'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleBan(u)}
                    className="min-h-[36px] px-3 rounded-lg bg-red-600/20 border border-red-500/30 text-red-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {u.isBanned ? 'Restore' : 'Suspend'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'posts' && (
        <div className="lega-surface rounded-2xl divide-y divide-blue-500/10">
          {posts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No posts to moderate.</div>
          ) : (
            posts.map((p) => (
              <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">
                    {p.authorName} · <span className="text-xs text-slate-400">{p.status}</span>
                  </div>
                  <p className="text-xs text-slate-300 truncate">{p.content}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void togglePostVisibility(p)}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-800 text-xs text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    {p.status === 'active' ? 'Hide' : 'Restore'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deletePost(p)}
                    className="min-h-[36px] px-3 rounded-lg bg-red-600/20 text-red-200 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'tournaments' && (
        <div className="lega-surface rounded-2xl divide-y divide-blue-500/10">
          {tournaments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No tournaments to manage.</div>
          ) : (
            tournaments.map((t) => (
              <div key={t.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{t.title}</div>
                  <div className="text-xs text-slate-400">{t.game} · {t.status} · {t.playersCount}/{t.maxPlayers}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteTournament(t)}
                  className="min-h-[36px] px-3 rounded-lg bg-red-600/20 text-red-200 text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'reports' && (
        <div className="lega-surface rounded-2xl divide-y divide-blue-500/10">
          {reports.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No reports submitted.</div>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white">
                    {r.targetType.toUpperCase()} · {r.reason}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{r.details || `Target ID: ${r.targetId}`} · Status: {r.status}</p>
                </div>
                {r.status === 'open' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void resolveReport(r, 'resolved')}
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-600/25 text-emerald-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveReport(r, 'dismissed')}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
      {tab === 'odds' && (
        <div className="lega-surface rounded-2xl p-4 space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Panga Odds za Match Day</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Admin pekee ndiye anayeweka au kubadilisha odds (1 · X · 2). Zitaonekana chini ya poster za mechi kwenye Home na Fixtures.
            </p>
          </div>
          {fixtures.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Hakuna mechi (fixtures) zilizoongezwa bado.
            </div>
          ) : (
            <div className="space-y-3">
              {fixtures.map((f) => {
                const draft = getOddsDraft(f);
                const busy = savingOddsId === f.id;
                return (
                  <div
                    key={f.id}
                    className="rounded-xl bg-[#070B1E] border border-blue-500/20 p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">
                          {f.player1Name} ({f.player1Team}) vs {f.player2Name} ({f.player2Team})
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {f.game} · {f.matchDate} · {f.matchTime} · {f.status}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-1">
                        <span className="text-[10px] font-bold text-blue-300 uppercase">1 ({f.player1Name})</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={draft.odds1}
                          onChange={(e) => setOddsField(f, 'odds1', e.target.value)}
                          placeholder="1.85"
                          className="w-full h-10 rounded-lg bg-[#0D1330] border border-blue-500/25 px-3 font-mono-num text-sm text-white"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-bold text-slate-300 uppercase">X (Draw)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={draft.oddsX}
                          onChange={(e) => setOddsField(f, 'oddsX', e.target.value)}
                          placeholder="3.20"
                          className="w-full h-10 rounded-lg bg-[#0D1330] border border-slate-500/25 px-3 font-mono-num text-sm text-white"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-bold text-purple-300 uppercase">2 ({f.player2Name})</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={draft.odds2}
                          onChange={(e) => setOddsField(f, 'odds2', e.target.value)}
                          placeholder="2.40"
                          className="w-full h-10 rounded-lg bg-[#0D1330] border border-purple-500/25 px-3 font-mono-num text-sm text-white"
                        />
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveOdds(f, true)}
                        className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer disabled:opacity-50"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveOdds(f, false)}
                        className="min-h-[36px] px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                      >
                        {busy ? 'Inahifadhi...' : 'Hifadhi Odds'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {tab === 'editor' && (
        <AiAssistantView section="editor-only" onToast={onToast} />
      )}
    </div>
  );
}
