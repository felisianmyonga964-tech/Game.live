import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Bell,
  Camera,
  Loader2,
  LogIn,
  LogOut,
  Radio,
  Settings,
  Shield,
  Trophy,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { clipText, formatCompactCount, sanitizeUsername, uploadMediaFile } from '../lib/validation.ts';
import {
  GAME_TITLES,
  type AppTab,
  type FixtureDoc,
  type GameTitle,
  type PostDoc,
  type StreamPrivacy,
  type UserPrivate,
  type UserPublic,
} from '../types.ts';
import { UserAvatar } from './BrandMark.tsx';

interface ProfileViewProps {
  currentUser: UserPublic | null;
  viewedUser: UserPublic | null;
  isAdmin: boolean;
  posts: PostDoc[];
  fixtures: FixtureDoc[];
  followingIds: Set<string>;
  unreadNotifications: number;
  onToggleFollow: (targetUid: string, targetName: string) => Promise<void>;
  onSignIn: () => void;
  onSignOut: () => void;
  onNavigate: (tab: AppTab) => void;
  onGoLive: () => void;
  onUserUpdated: (next: UserPublic) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function ProfileView({
  currentUser,
  viewedUser,
  isAdmin,
  posts,
  fixtures,
  followingIds,
  unreadNotifications,
  onToggleFollow,
  onSignIn,
  onSignOut,
  onNavigate,
  onGoLive,
  onUserUpdated,
  onToast,
}: ProfileViewProps) {
  const [subTab, setSubTab] = useState<'posts' | 'live' | 'history'>('posts');
  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const profile = viewedUser || currentUser;
  const isOwnProfile = Boolean(currentUser && profile && currentUser.uid === profile.uid);

  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [username, setUsername] = useState(currentUser?.username || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [favoriteGame, setFavoriteGame] = useState<GameTitle>(currentUser?.favoriteGame || 'EA SPORTS FC');
  const [photoURL, setPhotoURL] = useState(currentUser?.photoURL || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  // Private preferences state
  const [notifEnabled, setNotifEnabled] = useState(true);
  const [defaultPrivacy, setDefaultPrivacy] = useState<StreamPrivacy>('public');
  const [allowInvites, setAllowInvites] = useState(true);

  useEffect(() => {
    if (!currentUser) return;
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setBio(currentUser.bio);
    setFavoriteGame(currentUser.favoriteGame);
    setPhotoURL(currentUser.photoURL);
  }, [currentUser]);

  useEffect(() => {
    if (!settingsOpen || !currentUser) return;
    getDoc(doc(db, 'usersPrivate', currentUser.uid))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserPrivate;
          setNotifEnabled(data.notificationsEnabled);
          setDefaultPrivacy(data.defaultStreamPrivacy);
          setAllowInvites(data.allowInvites);
        }
      })
      .catch(() => undefined);
  }, [settingsOpen, currentUser]);

  if (!profile) {
    return (
      <div className="max-w-md mx-auto lega-surface rounded-3xl p-8 text-center space-y-5 mt-8">
        <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center">
          <LogIn className="h-8 w-8 text-white" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-extrabold text-white">Join LEGA GAMING LIVE</h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Sign in with Google to start live screen streams, publish fixtures, join tournaments, and build your player profile.
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm cursor-pointer"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const userPosts = posts.filter((p) => p.authorId === profile.uid);
  const matchHistory = fixtures.filter(
    (f) =>
      f.status === 'finished' &&
      (f.creatorId === profile.uid ||
        f.player1Name.toLowerCase() === profile.displayName.toLowerCase() ||
        f.player2Name.toLowerCase() === profile.displayName.toLowerCase()),
  );
  const isFollowing = followingIds.has(profile.uid);

  const handlePhotoUpload = async (file: File | null, saveImmediately = false) => {
    if (!file || !currentUser) return;
    if (!file.type.startsWith('image/')) {
      onToast('Chagua picha (PNG, JPG, WebP, au GIF).', 'error');
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadMediaFile(file);
      setPhotoURL(uploaded.url);
      if (saveImmediately) {
        await updateDoc(doc(db, 'users', currentUser.uid), {
          photoURL: uploaded.url,
          updatedAt: serverTimestamp(),
        });
        onUserUpdated({
          ...currentUser,
          photoURL: uploaded.url,
        });
        onToast('Picha ya profile imehifadhiwa!', 'success');
      } else {
        onToast('Picha imepakiwa. Bonyeza Save Changes.', 'info');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Imeshindikana kupakia picha.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    try {
      const next = {
        displayName: clipText(displayName, 60) || currentUser.displayName,
        username: sanitizeUsername(username || currentUser.username),
        bio: clipText(bio, 240),
        favoriteGame,
        photoURL: photoURL || currentUser.photoURL,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'users', currentUser.uid), next);
      onUserUpdated({
        ...currentUser,
        displayName: next.displayName,
        username: next.username,
        bio: next.bio,
        favoriteGame: next.favoriteGame,
        photoURL: next.photoURL,
      });
      setEditOpen(false);
      onToast('Profile updated!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'usersPrivate', currentUser.uid), {
        notificationsEnabled: notifEnabled,
        defaultStreamPrivacy: defaultPrivacy,
        allowInvites,
        updatedAt: serverTimestamp(),
      });
      setSettingsOpen(false);
      onToast('Privacy preferences saved.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `usersPrivate/${currentUser.uid}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header Card */}
      <div className="lega-surface rounded-3xl p-6 space-y-5 relative overflow-hidden">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-2xl font-bold text-white">
            {isOwnProfile ? 'My Profile' : profile.displayName}
          </h1>
          {isOwnProfile && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#070B1E] border border-blue-500/20 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                aria-label="Privacy settings"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#070B1E] border border-blue-500/20 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
              >
                Menu
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center text-center gap-3">
          <div className="relative p-1 rounded-full bg-gradient-to-tr from-blue-500 via-purple-500 to-amber-400">
            <UserAvatar
              src={profile.photoURL}
              name={profile.displayName}
              verified={profile.isVerified}
              isLive={profile.isLive}
              size="xl"
            />
            {isOwnProfile && (
              <label
                title="Weka picha kutoka kwenye simu"
                className="absolute bottom-0 right-0 h-9 w-9 rounded-full bg-blue-600 hover:bg-blue-500 border-2 border-[#06091A] flex items-center justify-center text-white cursor-pointer shadow-lg"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={uploadingPhoto}
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    e.target.value = '';
                    void handlePhotoUpload(f, true);
                  }}
                />
              </label>
            )}
          </div>
          <div>
            <h2 className="font-display text-3xl font-extrabold text-white">{profile.displayName}</h2>
            <div className="text-xs text-slate-400 mt-0.5">
              @{profile.username} · {profile.favoriteGame}
              {profile.isLive && <span className="text-red-400 font-bold ml-1.5">· LIVE</span>}
            </div>
          </div>
          {profile.bio && (
            <p className="text-sm text-slate-300 max-w-md leading-relaxed">{profile.bio}</p>
          )}
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-2xl bg-[#070B1E] border border-blue-500/15 p-3">
            <div className="font-mono-num text-xl font-bold text-white">{formatCompactCount(userPosts.length || profile.postsCount)}</div>
            <div className="text-[11px] text-slate-400">Posts</div>
          </div>
          <div className="rounded-2xl bg-[#070B1E] border border-blue-500/15 p-3">
            <div className="font-mono-num text-xl font-bold text-blue-400">{formatCompactCount(profile.followersCount)}</div>
            <div className="text-[11px] text-slate-400">Followers</div>
          </div>
          <div className="rounded-2xl bg-[#070B1E] border border-blue-500/15 p-3">
            <div className="font-mono-num text-xl font-bold text-purple-400">{formatCompactCount(profile.followingCount)}</div>
            <div className="text-[11px] text-slate-400">Following</div>
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-3">
          {isOwnProfile ? (
            <>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold cursor-pointer"
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={onGoLive}
                className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Radio className="h-4 w-4" />
                Go Live
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    onSignIn();
                    return;
                  }
                  void onToggleFollow(profile.uid, profile.displayName);
                }}
                className={`min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  isFollowing
                    ? 'bg-slate-800 border border-slate-600 text-white'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                }`}
              >
                {isFollowing ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {isFollowing ? 'Following' : 'Follow'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fixtures')}
                className="min-h-[44px] rounded-xl bg-[#070B1E] border border-blue-500/25 text-white text-sm font-semibold cursor-pointer"
              >
                Challenge
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D1330] border border-blue-500/15">
        {([
          ['posts', 'Posts'],
          ['live', 'Live'],
          ['history', 'History'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
              subTab === key ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'posts' && (
        <div className="space-y-3">
          {userPosts.length === 0 ? (
            <div className="lega-surface rounded-2xl p-8 text-center text-sm text-slate-400">
              No posts shared yet.
            </div>
          ) : (
            userPosts.map((p) => (
              <div key={p.id} className="lega-surface rounded-2xl p-4 space-y-2.5">
                {p.matchSummary && <div className="text-xs font-bold text-amber-300">{p.matchSummary}</div>}
                <p className="text-sm text-slate-200">{p.content}</p>
                {p.mediaUrl && p.mediaType === 'image' && (
                  <img src={p.mediaUrl} alt="Post highlight" referrerPolicy="no-referrer" className="w-full max-h-72 object-cover rounded-xl" />
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'live' && (
        <div className="lega-surface rounded-2xl p-8 text-center space-y-3">
          <Radio className={`h-8 w-8 mx-auto ${profile.isLive ? 'text-red-500' : 'text-slate-500'}`} />
          <p className="text-sm text-slate-300">
            {profile.isLive
              ? `${profile.displayName} is broadcasting live right now!`
              : `${profile.displayName} is currently offline.`}
          </p>
        </div>
      )}

      {subTab === 'history' && (
        <div className="space-y-3">
          {matchHistory.length === 0 ? (
            <div className="lega-surface rounded-2xl p-8 text-center text-sm text-slate-400">
              No finished matches recorded yet.
            </div>
          ) : (
            matchHistory.map((m) => (
              <div key={m.id} className="lega-surface rounded-2xl p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {m.player1Team} vs {m.player2Team}
                  </div>
                  <div className="text-xs text-slate-400">{m.game} · {m.matchDate}</div>
                </div>
                <div className="font-mono-num text-xl font-bold text-white shrink-0">
                  {m.score1} - {m.score2}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Slide-over Account Drawer */}
      {drawerOpen && isOwnProfile && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
          <div className="w-80 max-w-full h-full bg-[#090E26] border-l border-blue-500/20 p-5 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar src={profile.photoURL} name={profile.displayName} verified={profile.isVerified} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{profile.displayName}</div>
                    <div className="text-xs text-slate-400 truncate">@{profile.username}</div>
                  </div>
                </div>
                <button type="button" onClick={() => setDrawerOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-1.5">
                {[
                  { label: 'My Live Streams', icon: Radio, action: () => onNavigate('live') },
                  { label: 'My Posts', icon: Settings, action: () => onNavigate('create') },
                  { label: 'My Tournaments', icon: Trophy, action: () => onNavigate('tournaments') },
                  { label: 'My Results', icon: Bell, action: () => onNavigate('fixtures') },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      item.action();
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-blue-500/10 flex items-center justify-between text-sm text-slate-200 cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <item.icon className="h-4 w-4 text-blue-400" />
                      {item.label}
                    </span>
                    {item.label === 'My Results' && unreadNotifications > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-red-600 text-[10px] font-bold text-white font-mono-num">
                        {unreadNotifications}
                      </span>
                    )}
                  </button>
                ))}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate('admin');
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/35 flex items-center gap-3 text-sm font-semibold text-purple-100 cursor-pointer mt-2"
                  >
                    <Shield className="h-4 w-4 text-purple-300" />
                    Admin Dashboard
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                onSignOut();
              }}
              className="w-full min-h-[46px] rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Log Out
            </button>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={(e) => void handleSaveProfile(e)} className="lega-surface rounded-2xl p-5 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Edit Profile</h2>
              <button type="button" onClick={() => setEditOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-[#070B1E] border border-blue-500/20 p-3">
              <UserAvatar src={photoURL || currentUser?.photoURL} name={displayName || currentUser?.displayName || 'Player'} size="md" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white">Picha ya Profile</div>
                <div className="text-[11px] text-slate-400">Chagua picha moja kwa moja kutoka kwenye simu yako.</div>
              </div>
              <label className="min-h-[38px] px-3 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-400/40 text-xs font-semibold text-blue-100 flex items-center gap-1.5 cursor-pointer shrink-0">
                {uploadingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                {uploadingPhoto ? 'Uploading...' : 'Chagua Picha'}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={uploadingPhoto}
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    e.target.value = '';
                    void handlePhotoUpload(f, false);
                  }}
                />
              </label>
            </div>
            <input
              type="text"
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Display name"
              className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3.5 text-sm text-white"
            />
            <input
              type="text"
              maxLength={32}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username (letters, numbers, _)"
              className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3.5 text-sm text-white"
            />
            <select
              value={favoriteGame}
              onChange={(e) => setFavoriteGame(e.target.value as GameTitle)}
              className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
            >
              {GAME_TITLES.map((g) => (
                <option key={g} value={g} className="bg-[#0B112B]">{g}</option>
              ))}
            </select>
            <textarea
              rows={3}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Short gaming bio..."
              className="w-full rounded-xl bg-[#070B1E] border border-blue-500/25 p-3 text-sm text-white"
            />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold text-white cursor-pointer">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Privacy Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={(e) => void handleSavePrivacy(e)} className="lega-surface rounded-2xl p-5 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Privacy &amp; Notifications</h2>
              <button type="button" onClick={() => setSettingsOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="flex items-center justify-between text-sm text-slate-200">
              <span>Live &amp; match notifications</span>
              <input
                type="checkbox"
                checked={notifEnabled}
                onChange={(e) => setNotifEnabled(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-slate-200">
              <span>Allow tournament invites</span>
              <input
                type="checkbox"
                checked={allowInvites}
                onChange={(e) => setAllowInvites(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-400" htmlFor="def-priv">
                Default live stream privacy
              </label>
              <select
                id="def-priv"
                value={defaultPrivacy}
                onChange={(e) => setDefaultPrivacy(e.target.value as StreamPrivacy)}
                className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              >
                <option value="public" className="bg-[#0B112B]">Public</option>
                <option value="followers" className="bg-[#0B112B]">Followers only</option>
                <option value="private" className="bg-[#0B112B]">Private (Invite Code)</option>
              </select>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setSettingsOpen(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold text-white cursor-pointer">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
