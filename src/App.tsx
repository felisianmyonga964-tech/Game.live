import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Bell,
  Calendar,
  Home,
  LogIn,
  PlusSquare,
  Radio,
  Shield,
  Sparkles,
  TrendingUp,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { AdminView } from './components/AdminView.tsx';
import { AiAssistantView } from './components/AiAssistantView.tsx';
import { LegaLogo, UserAvatar } from './components/BrandMark.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FeedView } from './components/FeedView.tsx';
import { FixturesView } from './components/FixturesView.tsx';
import { HomeView } from './components/HomeView.tsx';
import { LiveStudio } from './components/LiveStudio.tsx';
import { OddsView } from './components/OddsView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { TournamentsView } from './components/TournamentsView.tsx';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase.ts';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  clipText,
  makeId,
  sanitizeUrl,
  sanitizeUsername,
} from './lib/validation.ts';
import { signaling } from './lib/ws.ts';
import type {
  AppTab,
  FixtureDoc,
  LiveRoomSummary,
  NotificationDoc,
  PostDoc,
  TournamentDoc,
  UserPublic,
} from './types.ts';

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

function LegaApp() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [viewedUser, setViewedUser] = useState<UserPublic | null>(null);

  const [activeRooms, setActiveRooms] = useState<LiveRoomSummary[]>([]);
  const [fixtures, setFixtures] = useState<FixtureDoc[]>([]);
  const [tournaments, setTournaments] = useState<TournamentDoc[]>([]);
  const [posts, setPosts] = useState<PostDoc[]>([]);
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());

  const [initialRoomId, setInitialRoomId] = useState<string | null>(null);
  const [startBroadcastTrigger, setStartBroadcastTrigger] = useState(0);
  const [initialTournamentId, setInitialTournamentId] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = makeId('t');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  // Auth listener & profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setIsAdmin(false);
        setFollowingIds(new Set());
        setNotifications([]);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        let profile: UserPublic;

        if (!snap.exists()) {
          const baseName = clipText(fbUser.displayName || 'Lega Player', 60);
          const safeHandle = sanitizeUsername(
            (fbUser.email || baseName).split('@')[0] || baseName,
          );
          const batch = writeBatch(db);
          batch.set(userRef, {
            uid: fbUser.uid,
            username: safeHandle,
            displayName: baseName,
            photoURL: sanitizeUrl(fbUser.photoURL),
            bio: 'Football gamer on LEGA GAMING LIVE',
            favoriteGame: 'EA SPORTS FC',
            isVerified: false,
            isLive: false,
            currentStreamId: '',
            postsCount: 0,
            followersCount: 0,
            followingCount: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            role: 'user',
            isBanned: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'usersPrivate', fbUser.uid), {
            uid: fbUser.uid,
            email: fbUser.email || '',
            notificationsEnabled: true,
            defaultStreamPrivacy: 'public',
            allowInvites: true,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();

          profile = {
            uid: fbUser.uid,
            username: safeHandle,
            displayName: baseName,
            photoURL: sanitizeUrl(fbUser.photoURL),
            bio: 'Football gamer on LEGA GAMING LIVE',
            favoriteGame: 'EA SPORTS FC',
            isVerified: false,
            isLive: false,
            currentStreamId: '',
            postsCount: 0,
            followersCount: 0,
            followingCount: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            role: 'user',
            isBanned: false,
            createdAt: null,
            updatedAt: null,
          };
        } else {
          profile = snap.data() as UserPublic;
        }

        setCurrentUser(profile);
        signaling.setIdentity(profile.uid, profile.displayName, profile.photoURL);

        // Determine admin access safely (verified email bootstrap or /admins doc)
        let adminFlag =
          fbUser.emailVerified && fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL;
        if (!adminFlag) {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
            adminFlag = adminSnap.exists();
          } catch {
            adminFlag = false;
          }
        }
        setIsAdmin(adminFlag);
      } catch (err) {
        console.error('Auth hydration failed:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // WebSocket live rooms & instant live broadcast notifications
  useEffect(() => {
    const unsub = signaling.subscribe((msg) => {
      if ((msg.type === 'connected' || msg.type === 'rooms:list') && Array.isArray(msg.rooms)) {
        setActiveRooms(msg.rooms as LiveRoomSummary[]);
      }
      if (msg.type === 'notification:live' && msg.room) {
        const room = msg.room as LiveRoomSummary;
        if (room.hostId !== currentUser?.uid) {
          pushToast(`${room.hostName} just went LIVE playing ${room.game}!`, 'info');
        }
      }
    });
    return unsub;
  }, [currentUser?.uid, pushToast]);

  // Real-time public Firestore collections (bounded queries)
  useEffect(() => {
    const unsubFixtures = onSnapshot(
      query(
        collection(db, 'fixtures'),
        where('status', 'in', ['upcoming', 'live', 'finished']),
        limit(50),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FixtureDoc, 'id'>) }));
        list.sort((a, b) => (b.updatedAt?.toMillis() || 0) - (a.updatedAt?.toMillis() || 0));
        setFixtures(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'fixtures'),
    );

    const unsubTournaments = onSnapshot(
      query(
        collection(db, 'tournaments'),
        where('status', 'in', ['upcoming', 'ongoing', 'completed']),
        limit(40),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentDoc, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setTournaments(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tournaments'),
    );

    const unsubPosts = onSnapshot(
      query(
        collection(db, 'posts'),
        where('status', '==', 'active'),
        where('visibility', '==', 'public'),
        limit(50),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostDoc, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setPosts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts'),
    );

    return () => {
      unsubFixtures();
      unsubTournaments();
      unsubPosts();
    };
  }, []);

  // Scoped user listeners (follows & notifications)
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!authReady || !uid) return;

    const unsubFollows = onSnapshot(
      query(collection(db, 'follows'), where('followerId', '==', uid), limit(100)),
      (snap) => {
        setFollowingIds(new Set(snap.docs.map((d) => String(d.data().followingId || ''))));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows'),
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('recipientId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) })),
        );
      },
      () => {
        // Fallback without composite index if index is not yet created
        setNotifications([]);
      },
    );

    return () => {
      unsubFollows();
      unsubNotifs();
    };
  }, [authReady, currentUser?.uid]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast('Signed in to LEGA GAMING LIVE!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      pushToast(msg, 'error');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setViewedUser(null);
    setActiveTab('home');
    pushToast('Signed out.', 'info');
  };

  const handleToggleFollow = async (targetUserId: string, targetName: string) => {
    if (!currentUser) {
      void handleSignIn();
      return;
    }
    if (targetUserId === currentUser.uid) return;
    const followId = `${currentUser.uid}_${targetUserId}`;
    const followRef = doc(db, 'follows', followId);
    const targetRef = doc(db, 'users', targetUserId);
    const myRef = doc(db, 'users', currentUser.uid);

    try {
      const snap = await getDoc(followRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        batch.delete(followRef);
        batch.update(targetRef, { followersCount: increment(-1), updatedAt: serverTimestamp() });
        batch.update(myRef, { followingCount: increment(-1), updatedAt: serverTimestamp() });
        await batch.commit();
        pushToast(`Unfollowed ${targetName}.`, 'info');
      } else {
        batch.set(followRef, {
          followerId: currentUser.uid,
          followingId: targetUserId,
          createdAt: serverTimestamp(),
        });
        batch.update(targetRef, { followersCount: increment(1), updatedAt: serverTimestamp() });
        batch.update(myRef, { followingCount: increment(1), updatedAt: serverTimestamp() });
        await batch.commit();
        pushToast(`Following ${targetName}!`, 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'follows');
    }
  };

  const handleOpenProfile = async (uid: string) => {
    if (currentUser && uid === currentUser.uid) {
      setViewedUser(null);
      setActiveTab('profile');
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        setViewedUser(snap.data() as UserPublic);
        setActiveTab('profile');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  };

  const markNotificationsRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const n of unread) {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      }
      await batch.commit();
    } catch {
      // Ignore silent read update failure
    }
  };

  const navigate = (tab: AppTab) => {
    if (tab !== 'profile') setViewedUser(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoLive = () => {
    if (!currentUser) {
      void handleSignIn();
      return;
    }
    setActiveTab('live');
    setStartBroadcastTrigger((n) => n + 1);
  };

  const handleWatchStream = (streamId: string) => {
    setInitialRoomId(streamId);
    setActiveTab('live');
  };

  const handleOpenTournament = (tournamentId: string) => {
    setInitialTournamentId(tournamentId);
    setActiveTab('tournaments');
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const sidebarItems: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'live', label: 'LIVE', icon: Radio },
    { id: 'fixtures', label: 'Fixtures', icon: Calendar },
    { id: 'odds', label: 'Odds', icon: TrendingUp },
    { id: 'tournaments', label: 'Tournaments', icon: Trophy },
    { id: 'create', label: 'Create Post', icon: PlusSquare },
    { id: 'assistant', label: 'AI Chat', icon: Sparkles },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const bottomNavItems: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'live', label: 'LIVE', icon: Radio },
    { id: 'fixtures', label: 'Fixtures', icon: Calendar },
    { id: 'odds', label: 'Odds', icon: TrendingUp },
    { id: 'create', label: 'Post', icon: PlusSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#06091A] text-slate-100 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#080D24] border-r border-blue-500/15 px-4 py-5 justify-between z-30">
        <div className="space-y-7">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="px-2 text-left cursor-pointer"
          >
            <LegaLogo />
          </button>

          <nav className="space-y-1">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-r from-blue-600/30 to-purple-600/20 text-white border border-blue-500/35'
                      : 'text-slate-400 hover:text-white hover:bg-blue-500/10'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className={`h-4 w-4 ${active ? 'text-blue-400' : ''}`} />
                    {item.label}
                  </span>
                  {item.id === 'live' && activeRooms.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-[10px] font-bold text-white font-mono-num">
                      {activeRooms.length}
                    </span>
                  )}
                </button>
              );
            })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'admin'
                    ? 'bg-purple-600/30 text-white border border-purple-400/40'
                    : 'text-purple-300 hover:bg-purple-500/15'
                }`}
              >
                <Shield className="h-4 w-4" />
                Admin
              </button>
            )}
          </nav>

          <button
            type="button"
            onClick={handleGoLive}
            className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-950/50 cursor-pointer"
          >
            <Radio className="h-4 w-4" />
            Go Live
          </button>
        </div>

        <div className="pt-4 border-t border-blue-500/15">
          {currentUser ? (
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-blue-500/10 text-left cursor-pointer"
            >
              <UserAvatar
                src={currentUser.photoURL}
                name={currentUser.displayName}
                verified={currentUser.isVerified}
                isLive={currentUser.isLive}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{currentUser.displayName}</div>
                <div className="text-[11px] text-slate-400 truncate">@{currentUser.username}</div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              Sign in with Google
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact Sticky Header */}
        <header className="sticky top-0 z-20 h-14 bg-[#06091A]/90 backdrop-blur-md border-b border-blue-500/15 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <LegaLogo />
            </div>
            <span className="hidden lg:inline font-display text-xl font-bold tracking-wide text-slate-200 whitespace-nowrap">
              {activeTab === 'home' && 'Home'}
              {activeTab === 'live' && 'LIVE Screen Streams'}
              {activeTab === 'fixtures' && 'Match Day Fixtures'}
              {activeTab === 'odds' && 'Match Day Odds'}
              {activeTab === 'tournaments' && 'Tournaments'}
              {activeTab === 'create' && 'Feed & Create Post'}
              {activeTab === 'assistant' && 'AI Chat Msaidizi'}
              {activeTab === 'profile' && 'Profile'}
              {activeTab === 'admin' && 'Admin Dashboard'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('assistant')}
              className={`h-10 px-3 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'assistant'
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 border-purple-400 text-white'
                  : 'bg-[#0D1330] border-purple-500/30 text-purple-200 hover:border-purple-400 hover:text-white'
              }`}
              aria-label="Open AI Text Editor and Chat Assistant"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">AI Chat</span>
              <span className="sm:hidden">AI</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNotifOpen((o) => !o);
                void markNotificationsRead();
              }}
              className="relative h-10 w-10 rounded-xl bg-[#0D1330] border border-blue-500/20 flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-[10px] font-bold text-white flex items-center justify-center font-mono-num">
                  {unreadCount}
                </span>
              )}
            </button>

            {currentUser ? (
              <button
                type="button"
                onClick={() => navigate('profile')}
                className="lg:hidden cursor-pointer"
                aria-label="Open profile"
              >
                <UserAvatar src={currentUser.photoURL} name={currentUser.displayName} size="sm" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Notifications Panel */}
        {notifOpen && (
          <div className="fixed top-16 right-4 z-40 w-80 max-w-[calc(100vw-2rem)] lega-surface rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-blue-500/15 flex items-center justify-between">
              <span className="font-display text-lg font-bold text-white">Notifications</span>
              <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-blue-500/10">
              {activeRooms.length > 0 && (
                <div className="p-3 bg-red-500/10">
                  <div className="text-xs font-bold text-red-300">Live Right Now</div>
                  {activeRooms.slice(0, 2).map((room) => (
                    <button
                      key={room.streamId}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        handleWatchStream(room.streamId);
                      }}
                      className="w-full text-left text-xs text-slate-200 hover:text-white mt-1.5 truncate cursor-pointer"
                    >
                      {room.hostName}: {room.title}
                    </button>
                  ))}
                </div>
              )}
              {notifications.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400">
                  No notifications yet. Live alerts and match updates appear here.
                </div>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className="p-3.5 text-xs">
                    <div className="font-bold text-white">{n.title}</div>
                    <div className="text-slate-400 mt-0.5">{n.body}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Active View */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 lg:px-8 pt-5 pb-24 lg:pb-10">
          {activeTab === 'home' && (
            <HomeView
              activeRooms={activeRooms}
              fixtures={fixtures}
              tournaments={tournaments}
              posts={posts}
              onNavigate={navigate}
              onGoLive={handleGoLive}
              onWatchStream={handleWatchStream}
              onOpenTournament={handleOpenTournament}
            />
          )}

          {activeTab === 'live' && (
            <LiveStudio
              currentUser={currentUser}
              activeRooms={activeRooms}
              initialRoomId={initialRoomId}
              startBroadcastTrigger={startBroadcastTrigger}
              followingIds={followingIds}
              onToggleFollow={handleToggleFollow}
              onRequireAuth={() => void handleSignIn()}
              onClearInitialRoom={() => setInitialRoomId(null)}
              onToast={pushToast}
            />
          )}

          {activeTab === 'fixtures' && (
            <FixturesView
              currentUser={currentUser}
              isAdmin={isAdmin}
              fixtures={fixtures}
              tournaments={tournaments}
              onRequireAuth={() => void handleSignIn()}
              onToast={pushToast}
            />
          )}

          {activeTab === 'odds' && (
            <OddsView
              isAdmin={isAdmin}
              fixtures={fixtures}
              onNavigate={navigate}
            />
          )}

          {activeTab === 'tournaments' && (
            <TournamentsView
              currentUser={currentUser}
              isAdmin={isAdmin}
              tournaments={tournaments}
              fixtures={fixtures}
              initialTournamentId={initialTournamentId}
              onClearInitialTournament={() => setInitialTournamentId(null)}
              onRequireAuth={() => void handleSignIn()}
              onToast={pushToast}
            />
          )}

          {activeTab === 'create' && (
            <FeedView
              currentUser={currentUser}
              isAdmin={isAdmin}
              posts={posts}
              onRequireAuth={() => void handleSignIn()}
              onOpenProfile={(uid) => void handleOpenProfile(uid)}
              onToast={pushToast}
            />
          )}

          {activeTab === 'assistant' && <AiAssistantView section="chat-only" onToast={pushToast} />}

          {activeTab === 'profile' && (
            <ProfileView
              currentUser={currentUser}
              viewedUser={viewedUser}
              isAdmin={isAdmin}
              posts={posts}
              fixtures={fixtures}
              followingIds={followingIds}
              unreadNotifications={unreadCount}
              onToggleFollow={handleToggleFollow}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onNavigate={navigate}
              onGoLive={handleGoLive}
              onUserUpdated={(next) => setCurrentUser(next)}
              onToast={pushToast}
            />
          )}

          {activeTab === 'admin' && (
            <AdminView
              currentUser={currentUser}
              isAdmin={isAdmin}
              activeRooms={activeRooms}
              fixtures={fixtures}
              tournaments={tournaments}
              posts={posts}
              onToast={pushToast}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (Home, LIVE, Fixtures, Odds, Post, Profile) */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#080D24]/95 backdrop-blur-md border-t border-blue-500/20 grid grid-cols-6 h-16 pb-safe"
      >
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                active ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className={`h-5 w-5 ${active && item.id === 'live' ? 'text-red-500' : ''}`} />
                {item.id === 'live' && activeRooms.length > 0 && (
                  <span className="absolute -top-1 -right-2 h-2 w-2 rounded-full bg-red-500" />
                )}
              </div>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-blocking Toasts */}
      <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl px-4 py-3 text-xs font-semibold shadow-xl border backdrop-blur-md ${
              t.tone === 'error'
                ? 'bg-red-950/90 border-red-500/40 text-red-100'
                : t.tone === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
                : 'bg-[#0E1639]/95 border-blue-500/35 text-blue-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LegaApp />
    </ErrorBoundary>
  );
}
