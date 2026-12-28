import { useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Flag,
  Heart,
  ImagePlus,
  MessageCircle,
  Send,
  Share2,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  clipText,
  formatRelativeTime,
  makeId,
  sanitizeUrl,
  uploadMediaFile,
} from '../lib/validation.ts';
import {
  GAME_TITLES,
  type GameTitle,
  type PostCommentDoc,
  type PostDoc,
  type UserPublic,
} from '../types.ts';
import { UserAvatar } from './BrandMark.tsx';

interface FeedViewProps {
  currentUser: UserPublic | null;
  isAdmin: boolean;
  posts: PostDoc[];
  onRequireAuth: () => void;
  onOpenProfile: (uid: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function FeedView({
  currentUser,
  isAdmin,
  posts,
  onRequireAuth,
  onOpenProfile,
  onToast,
}: FeedViewProps) {
  const [content, setContent] = useState('');
  const [game, setGame] = useState<GameTitle>(currentUser?.favoriteGame || 'EA SPORTS FC');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [matchSummary, setMatchSummary] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState('');
  const [mediaKind, setMediaKind] = useState<'none' | 'image' | 'video'>('none');
  const [posting, setPosting] = useState(false);

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, PostCommentDoc[]>>({});
  const [commentDraft, setCommentDraft] = useState('');
  const [filterGame, setFilterGame] = useState<'All' | GameTitle>('All');

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const pickFile = (file: File | undefined, kind: 'image' | 'video') => {
    if (!file) return;
    const maxBytes = kind === 'image' ? 5 * 1024 * 1024 : 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      onToast(kind === 'image' ? 'Images must be under 5 MB.' : 'Videos must be under 20 MB.', 'error');
      return;
    }
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(file);
    setMediaKind(kind);
    setMediaPreview(URL.createObjectURL(file));
  };

  const clearMedia = () => {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(null);
    setMediaKind('none');
    setMediaPreview('');
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const cleanText = clipText(content, 1200);
    if (!cleanText && !mediaFile) {
      onToast('Write a message or attach a highlight image/video.', 'error');
      return;
    }

    setPosting(true);
    try {
      let mediaUrl = '';
      let mediaType: 'none' | 'image' | 'video' = 'none';
      if (mediaFile) {
        const uploaded = await uploadMediaFile(mediaFile);
        mediaUrl = uploaded.url;
        mediaType = uploaded.mediaType;
      }

      const postId = makeId('post');
      const batch = writeBatch(db);
      batch.set(doc(db, 'posts', postId), {
        authorId: currentUser.uid,
        authorName: clipText(currentUser.displayName, 60),
        authorPhoto: sanitizeUrl(currentUser.photoURL),
        authorVerified: currentUser.isVerified,
        content: cleanText,
        game,
        mediaUrl,
        mediaType,
        visibility,
        matchSummary: clipText(matchSummary, 120),
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', currentUser.uid), {
        postsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setContent('');
      setMatchSummary('');
      clearMedia();
      onToast('Post published to the feed!', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to publish post.';
      onToast(message, 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleToggleLike = async (post: PostDoc) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const likeRef = doc(db, 'posts', post.id, 'likes', currentUser.uid);
    const postRef = doc(db, 'posts', post.id);
    try {
      const snap = await getDoc(likeRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        batch.delete(likeRef);
        batch.update(postRef, {
          likesCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setLikedIds((prev) => {
          const next = new Set(prev);
          next.delete(post.id);
          return next;
        });
      } else {
        batch.set(likeRef, {
          userId: currentUser.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(postRef, {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setLikedIds((prev) => new Set(prev).add(post.id));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/likes`);
    }
  };

  const toggleComments = async (postId: string) => {
    if (openCommentsId === postId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(postId);
    const path = `posts/${postId}/comments`;
    try {
      const snap = await getDocs(
        query(collection(db, path), orderBy('createdAt', 'asc'), limit(50)),
      );
      setCommentsMap((prev) => ({
        ...prev,
        [postId]: snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PostCommentDoc, 'id'>),
        })),
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  };

  const handleAddComment = async (post: PostDoc) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const clean = clipText(commentDraft, 500);
    if (!clean) return;
    const commentId = makeId('cmt');
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'posts', post.id, 'comments', commentId), {
        authorId: currentUser.uid,
        authorName: clipText(currentUser.displayName, 60),
        authorPhoto: sanitizeUrl(currentUser.photoURL),
        text: clean,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'posts', post.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setCommentDraft('');
      setCommentsMap((prev) => ({
        ...prev,
        [post.id]: [
          ...(prev[post.id] || []),
          {
            id: commentId,
            authorId: currentUser.uid,
            authorName: currentUser.displayName,
            authorPhoto: currentUser.photoURL,
            text: clean,
            createdAt: null,
          },
        ],
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/comments`);
    }
  };

  const handleShare = async (post: PostDoc) => {
    const shareText = `${post.authorName} on LEGA GAMING LIVE: ${post.content}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      if (currentUser) {
        await updateDoc(doc(db, 'posts', post.id), {
          sharesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      onToast('Highlight link text copied!', 'success');
    } catch {
      onToast('Could not copy post text.', 'error');
    }
  };

  const handleReportPost = async (post: PostDoc) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: currentUser.uid,
        targetType: 'post',
        targetId: post.id,
        reason: 'Inappropriate highlight or spam',
        details: clipText(post.content, 200),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onToast('Post reported to moderators.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  };

  const handleDeletePost = async (post: PostDoc) => {
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      onToast('Post deleted.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
    }
  };

  const visiblePosts = posts.filter((p) => {
    if (p.status === 'hidden' && !isAdmin && p.authorId !== currentUser?.uid) return false;
    if (filterGame !== 'All' && p.game !== filterGame) return false;
    return true;
  });

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white">
          Create Post &amp; Highlights
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Share match screenshots, goal clips, and final score reactions.
        </p>
      </div>

      {/* Composer */}
      <form onSubmit={(e) => void handlePublish(e)} className="lega-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              src={currentUser?.photoURL}
              name={currentUser?.displayName || 'Player'}
              verified={currentUser?.isVerified}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {currentUser?.displayName || 'Sign in to post'}
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'followers')}
                  className="bg-transparent text-xs text-slate-400 focus:outline-none cursor-pointer"
                  aria-label="Post visibility"
                >
                  <option value="public" className="bg-[#0B112B]">Public</option>
                  <option value="followers" className="bg-[#0B112B]">Followers only</option>
                </select>
                <span className="text-slate-600">·</span>
                <select
                  value={game}
                  onChange={(e) => setGame(e.target.value as GameTitle)}
                  className="bg-transparent text-xs text-blue-300 font-semibold focus:outline-none cursor-pointer"
                  aria-label="Game title"
                >
                  {GAME_TITLES.map((g) => (
                    <option key={g} value={g} className="bg-[#0B112B]">{g}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <textarea
          rows={3}
          maxLength={1200}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="What a match! Share your score, tactics, or highlight story..."
          className="w-full rounded-xl bg-[#070B1E] border border-blue-500/20 p-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-400 resize-none"
        />

        <input
          type="text"
          maxLength={120}
          value={matchSummary}
          onChange={(e) => setMatchSummary(e.target.value)}
          placeholder="Optional scoreline tag (e.g. Real Madrid 2 - 1 Barcelona)"
          className="w-full h-10 rounded-xl bg-[#070B1E] border border-blue-500/15 px-3.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-400"
        />

        {mediaPreview && (
          <div className="relative rounded-xl overflow-hidden bg-black border border-blue-500/25">
            {mediaKind === 'image' ? (
              <img src={mediaPreview} alt="Upload preview" className="w-full max-h-80 object-contain" />
            ) : (
              <video src={mediaPreview} controls className="w-full max-h-80" />
            )}
            <button
              type="button"
              onClick={clearMedia}
              className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-black cursor-pointer"
              aria-label="Remove media"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0], 'image')}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/webm"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0], 'video')}
        />

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <ImagePlus className="h-4 w-4" />
            Add Image
          </button>
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="min-h-[46px] rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Video className="h-4 w-4" />
            Add Video
          </button>
        </div>

        <button
          type="submit"
          disabled={posting}
          className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Send className="h-4 w-4" />
          {posting ? 'Publishing...' : 'Post'}
        </button>
      </form>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['All', ...GAME_TITLES] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setFilterGame(g)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              filterGame === g
                ? 'bg-blue-600 text-white'
                : 'bg-[#0D1330] text-slate-300 border border-blue-500/15'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Posts Feed */}
      <div className="space-y-4">
        {visiblePosts.length === 0 ? (
          <div className="lega-surface rounded-2xl p-10 text-center text-sm text-slate-400">
            No posts in this feed yet. Be the first to share a match highlight!
          </div>
        ) : (
          visiblePosts.map((post) => {
            const isLiked = likedIds.has(post.id);
            const comments = commentsMap[post.id] || [];
            const commentsOpen = openCommentsId === post.id;

            return (
              <article key={post.id} className="lega-surface rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(post.authorId)}
                      className="flex items-center gap-3 text-left cursor-pointer min-w-0"
                    >
                      <UserAvatar
                        src={post.authorPhoto}
                        name={post.authorName}
                        verified={post.authorVerified}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{post.authorName}</div>
                        <div className="text-xs text-slate-400">
                          {post.game} · {formatRelativeTime(post.createdAt?.toMillis())}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleReportPost(post)}
                        className="p-2 text-slate-500 hover:text-amber-400 cursor-pointer"
                        aria-label="Report post"
                      >
                        <Flag className="h-4 w-4" />
                      </button>
                      {(isAdmin || currentUser?.uid === post.authorId) && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post)}
                          className="p-2 text-slate-500 hover:text-red-400 cursor-pointer"
                          aria-label="Delete post"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {post.matchSummary && (
                    <div className="text-xs font-bold text-amber-300">{post.matchSummary}</div>
                  )}

                  {post.content && (
                    <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {post.content}
                    </p>
                  )}

                  {post.mediaUrl && post.mediaType === 'image' && (
                    <img
                      src={post.mediaUrl}
                      alt={post.matchSummary || 'Highlight image'}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[460px] object-cover rounded-xl bg-[#070B1E]"
                    />
                  )}
                  {post.mediaUrl && post.mediaType === 'video' && (
                    <video
                      src={post.mediaUrl}
                      controls
                      preload="metadata"
                      className="w-full max-h-[460px] rounded-xl bg-black"
                    />
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-blue-500/15">
                    <button
                      type="button"
                      onClick={() => void handleToggleLike(post)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isLiked ? 'text-rose-400 bg-rose-500/10' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-500' : ''}`} />
                      <span className="font-mono-num">{post.likesCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleComments(post.id)}
                      className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span className="font-mono-num">{post.commentsCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleShare(post)}
                      className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="h-4 w-4" />
                      <span className="font-mono-num">{post.sharesCount}</span>
                    </button>
                  </div>
                </div>

                {commentsOpen && (
                  <div className="px-4 sm:px-5 pb-4 pt-3 bg-[#090F29] border-t border-blue-500/15 space-y-3">
                    {comments.length === 0 ? (
                      <p className="text-xs text-slate-500">No comments yet. Start the conversation!</p>
                    ) : (
                      <div className="space-y-2.5 max-h-60 overflow-y-auto">
                        {comments.map((c) => (
                          <div key={c.id} className="flex items-start gap-2.5">
                            <UserAvatar src={c.authorPhoto} name={c.authorName} size="xs" />
                            <div className="bg-[#0E1639] rounded-xl px-3 py-2 flex-1 min-w-0">
                              <div className="text-xs font-bold text-blue-300">{c.authorName}</div>
                              <p className="text-xs text-slate-200 mt-0.5 break-words">{c.text}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={500}
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddComment(post);
                          }
                        }}
                        placeholder="Write a comment..."
                        className="flex-1 h-10 rounded-xl bg-[#070B1E] border border-blue-500/20 px-3 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddComment(post)}
                        className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                      >
                        Send
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
