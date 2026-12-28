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
import { BadgeCheck, Ban, CheckCircle2, EyeOff, Shield, Sparkles, Trash2 } from 'lucide-react';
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
  const [tab, setTab] = useState<'users' | 'posts' | 'tournaments' | 'reports'>('users');
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [reports, setReports] = useState<ReportDoc[]>([]);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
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
  }, [isAdmin]);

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
        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedStarterContent()}
          className="min-h-[42px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          {seeding ? 'Publishing...' : 'Seed Starter Content'}
        </button>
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
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0D1330] border border-blue-500/15 max-w-xl">
        {([
          ['users', 'Users'],
          ['posts', 'Posts'],
          ['tournaments', 'Cups'],
          ['reports', 'Reports'],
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
    </div>
  );
}
