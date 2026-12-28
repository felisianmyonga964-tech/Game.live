import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Camera,
  Eye,
  Flag,
  Flame,
  Heart,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { clipText, formatCompactCount, makeId, sanitizeUrl } from '../lib/validation.ts';
import { signaling } from '../lib/ws.ts';
import {
  GAME_TITLES,
  type GameTitle,
  type LiveChatMessage,
  type LiveRoomSummary,
  type StreamPrivacy,
  type UserPublic,
} from '../types.ts';
import { UserAvatar } from './BrandMark.tsx';

interface LiveStudioProps {
  currentUser: UserPublic | null;
  activeRooms: LiveRoomSummary[];
  initialRoomId: string | null;
  startBroadcastTrigger: number;
  followingIds: Set<string>;
  onToggleFollow: (targetUserId: string, targetName: string) => Promise<void>;
  onRequireAuth: () => void;
  onClearInitialRoom: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

interface FloatingBurst {
  id: string;
  kind: 'heart' | 'fire' | 'trophy' | 'goal';
  left: number;
}

const DEFAULT_ICE: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
};

export function LiveStudio({
  currentUser,
  activeRooms,
  initialRoomId,
  startBroadcastTrigger,
  followingIds,
  onToggleFollow,
  onRequireAuth,
  onClearInitialRoom,
  onToast,
}: LiveStudioProps) {
  const [mode, setMode] = useState<'lobby' | 'setup' | 'hosting' | 'watching'>('lobby');
  const [selectedRoom, setSelectedRoom] = useState<LiveRoomSummary | null>(null);
  const [chatMessages, setChatMessages] = useState<LiveChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);
  const [liveViewerCount, setLiveViewerCount] = useState(0);
  const [liveLikesCount, setLiveLikesCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [connectionState, setConnectionState] = useState<'idle' | 'connecting' | 'connected' | 'failed'>('idle');
  const [inviteModalRoom, setInviteModalRoom] = useState<LiveRoomSummary | null>(null);
  const [inviteEntry, setInviteEntry] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Inappropriate content');
  const [reportDetails, setReportDetails] = useState('');

  const supportsScreenShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function';

  // Setup state
  const [title, setTitle] = useState('');
  const [game, setGame] = useState<GameTitle>(currentUser?.favoriteGame || 'EA SPORTS FC');
  const [privacy, setPrivacy] = useState<StreamPrivacy>('public');
  const [inviteCode, setInviteCode] = useState('');
  const [allowChat, setAllowChat] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [quality, setQuality] = useState<'480p30' | '720p30' | '1080p60'>('720p30');
  const [sourceType, setSourceType] = useState<'screen' | 'camera'>(
    supportsScreenShare ? 'screen' : 'camera',
  );
  const [starting, setStarting] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [setupError, setSetupError] = useState('');
  const [filterGame, setFilterGame] = useState<'All' | GameTitle>('All');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const hostPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPcRef = useRef<RTCPeerConnection | null>(null);
  const iceConfigRef = useRef<RTCConfiguration>(DEFAULT_ICE);
  const hostingRoomIdRef = useRef<string | null>(null);
  const watchingRoomIdRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Fetch ICE server config (STUN + optional server-configured TURN)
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

  useEffect(() => {
    if (startBroadcastTrigger > 0) {
      if (!currentUser) {
        onRequireAuth();
        return;
      }
      if (mode !== 'hosting') {
        setMode('setup');
      }
    }
  }, [startBroadcastTrigger, currentUser, mode, onRequireAuth]);

  const spawnBurst = useCallback((kind: 'heart' | 'fire' | 'trophy' | 'goal') => {
    const id = makeId('b');
    const left = 12 + Math.random() * 76;
    setBursts((prev) => [...prev.slice(-14), { id, kind, left }]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((item) => item.id !== id));
    }, 1900);
  }, []);

  const cleanupHostStream = useCallback(async (updateFirestore = true) => {
    const streamId = hostingRoomIdRef.current;
    hostingRoomIdRef.current = null;

    for (const pc of hostPcsRef.current.values()) {
      pc.close();
    }
    hostPcsRef.current.clear();

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }

    if (streamId) {
      signaling.send({ type: 'room:end', streamId });
      if (updateFirestore && currentUser) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'streams', streamId), {
            status: 'ended',
            endedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', currentUser.uid), {
            isLive: false,
            currentStreamId: '',
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          console.error('Stream end sync failed:', err);
        }
      }
    }
  }, [currentUser]);

  const cleanupViewerStream = useCallback(() => {
    const roomId = watchingRoomIdRef.current;
    watchingRoomIdRef.current = null;
    if (viewerPcRef.current) {
      viewerPcRef.current.close();
      viewerPcRef.current = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    if (roomId) {
      signaling.send({ type: 'room:leave', streamId: roomId });
    }
    setConnectionState('idle');
  }, []);

  const stopBroadcasting = useCallback(async () => {
    await cleanupHostStream(true);
    setSelectedRoom(null);
    setChatMessages([]);
    setMode('lobby');
    onToast('Your live stream has ended.', 'info');
  }, [cleanupHostStream, onToast]);

  const leaveWatching = useCallback(() => {
    cleanupViewerStream();
    setSelectedRoom(null);
    setChatMessages([]);
    setMode('lobby');
  }, [cleanupViewerStream]);

  // Attach local MediaStream once hosting video mounts
  useEffect(() => {
    if (mode === 'hosting' && localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      void localVideoRef.current.play().catch(() => undefined);
    }
  }, [mode]);

  // Clean up media on unmount
  useEffect(() => {
    return () => {
      if (hostingRoomIdRef.current) {
        void cleanupHostStream(true);
      }
      if (watchingRoomIdRef.current) {
        cleanupViewerStream();
      }
    };
  }, [cleanupHostStream, cleanupViewerStream]);

  const createHostPeerForViewer = useCallback(
    async (streamId: string, viewerPeerId: string) => {
      const mediaStream = localStreamRef.current;
      if (!mediaStream) return;

      const existingPc = hostPcsRef.current.get(viewerPeerId);
      if (existingPc) existingPc.close();

      const pc = new RTCPeerConnection(iceConfigRef.current);
      hostPcsRef.current.set(viewerPeerId, pc);

      for (const track of mediaStream.getTracks()) {
        pc.addTrack(track, mediaStream);
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          signaling.send({
            type: 'webrtc:ice-candidate',
            streamId,
            targetPeerId: viewerPeerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          pc.close();
          hostPcsRef.current.delete(viewerPeerId);
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        signaling.send({
          type: 'webrtc:offer',
          streamId,
          targetPeerId: viewerPeerId,
          sdp: offer,
        });
      } catch (err) {
        console.error('WebRTC offer creation failed:', err);
      }
    },
    [],
  );

  // Subscribe to signaling messages
  useEffect(() => {
    const unsubscribe = signaling.subscribe((msg) => {
      const type = msg.type;

      if (type === 'room:created') {
        const room = msg.room as LiveRoomSummary;
        setSelectedRoom(room);
        setLiveViewerCount(room.viewerCount);
        setLiveLikesCount(room.likesCount);
        return;
      }

      if (type === 'room:joined') {
        const room = msg.room as LiveRoomSummary;
        const history = Array.isArray(msg.chatHistory) ? (msg.chatHistory as LiveChatMessage[]) : [];
        setSelectedRoom(room);
        setChatMessages(history);
        setLiveViewerCount(room.viewerCount);
        setLiveLikesCount(room.likesCount);
        if (!msg.isHost) {
          setConnectionState('connecting');
        }
        return;
      }

      if (type === 'room:error') {
        const message = typeof msg.message === 'string' ? msg.message : 'Unable to join broadcast.';
        if (msg.code === 'INVITE_REQUIRED' && inviteModalRoom) {
          onToast(message, 'error');
        } else {
          onToast(message, 'error');
          setMode('lobby');
          setSelectedRoom(null);
        }
        return;
      }

      if (type === 'room:updated') {
        const room = msg.room as LiveRoomSummary;
        if (selectedRoom && room.streamId === selectedRoom.streamId) {
          setSelectedRoom(room);
        }
        return;
      }

      if (type === 'room:stats') {
        const sid = msg.streamId;
        if (sid === hostingRoomIdRef.current || sid === watchingRoomIdRef.current) {
          if (typeof msg.viewerCount === 'number') setLiveViewerCount(msg.viewerCount);
          if (typeof msg.likesCount === 'number') setLiveLikesCount(msg.likesCount);
        }
        return;
      }

      if (type === 'room:ended') {
        if (msg.streamId === watchingRoomIdRef.current) {
          cleanupViewerStream();
          setSelectedRoom(null);
          setChatMessages([]);
          setMode('lobby');
          onToast('The broadcaster ended this live stream.', 'info');
        }
        return;
      }

      if (type === 'webrtc:viewer-joined') {
        const streamId = msg.streamId as string;
        const viewerPeerId = msg.viewerPeerId as string;
        if (streamId === hostingRoomIdRef.current && viewerPeerId) {
          void createHostPeerForViewer(streamId, viewerPeerId);
        }
        return;
      }

      if (type === 'webrtc:viewer-left') {
        const viewerPeerId = msg.viewerPeerId as string;
        const pc = hostPcsRef.current.get(viewerPeerId);
        if (pc) {
          pc.close();
          hostPcsRef.current.delete(viewerPeerId);
        }
        return;
      }

      if (type === 'webrtc:offer') {
        const streamId = msg.streamId as string;
        const fromPeerId = msg.fromPeerId as string;
        const sdp = msg.sdp as RTCSessionDescriptionInit;
        if (streamId !== watchingRoomIdRef.current) return;

        void (async () => {
          if (viewerPcRef.current) viewerPcRef.current.close();
          const pc = new RTCPeerConnection(iceConfigRef.current);
          viewerPcRef.current = pc;

          pc.ontrack = (event) => {
            const [remoteStream] = event.streams;
            if (remoteVideoRef.current && remoteStream) {
              remoteVideoRef.current.srcObject = remoteStream;
              void remoteVideoRef.current.play().catch(() => undefined);
              setConnectionState('connected');
            }
          };

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              signaling.send({
                type: 'webrtc:ice-candidate',
                streamId,
                targetPeerId: fromPeerId,
                candidate: event.candidate.toJSON(),
              });
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'connected') {
              setConnectionState('connected');
            } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
              setConnectionState('failed');
            }
          };

          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            signaling.send({
              type: 'webrtc:answer',
              streamId,
              sdp: answer,
            });
          } catch (err) {
            console.error('WebRTC viewer handshake error:', err);
            setConnectionState('failed');
          }
        })();
        return;
      }

      if (type === 'webrtc:answer') {
        const fromPeerId = msg.fromPeerId as string;
        const sdp = msg.sdp as RTCSessionDescriptionInit;
        const pc = hostPcsRef.current.get(fromPeerId);
        if (pc) {
          void pc.setRemoteDescription(new RTCSessionDescription(sdp)).catch(() => undefined);
        }
        return;
      }

      if (type === 'webrtc:ice-candidate') {
        const streamId = msg.streamId as string;
        const fromPeerId = msg.fromPeerId as string;
        const candidate = msg.candidate as RTCIceCandidateInit;
        if (streamId === hostingRoomIdRef.current) {
          const pc = hostPcsRef.current.get(fromPeerId);
          if (pc && candidate) {
            void pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          }
        } else if (streamId === watchingRoomIdRef.current && viewerPcRef.current && candidate) {
          void viewerPcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
        }
        return;
      }

      if (type === 'chat:message') {
        const streamId = msg.streamId as string;
        if (streamId === hostingRoomIdRef.current || streamId === watchingRoomIdRef.current) {
          const chatMsg = msg.message as LiveChatMessage;
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === chatMsg.id)) return prev;
            return [...prev.slice(-99), chatMsg];
          });
        }
        return;
      }

      if (type === 'chat:deleted') {
        const messageId = msg.messageId as string;
        setChatMessages((prev) => prev.filter((m) => m.id !== messageId));
        return;
      }

      if (type === 'reaction:burst') {
        const streamId = msg.streamId as string;
        if (streamId === hostingRoomIdRef.current || streamId === watchingRoomIdRef.current) {
          if (typeof msg.likesCount === 'number') setLiveLikesCount(msg.likesCount);
          const kind = msg.kind as 'heart' | 'fire' | 'trophy' | 'goal';
          spawnBurst(kind);
        }
      }
    });
    return unsubscribe;
  }, [cleanupViewerStream, createHostPeerForViewer, inviteModalRoom, onToast, selectedRoom, spawnBurst]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const joinRoom = useCallback(
    (room: LiveRoomSummary, suppliedInviteCode?: string) => {
      if (room.privacy === 'private' && !suppliedInviteCode && room.hostId !== currentUser?.uid) {
        setInviteModalRoom(room);
        setInviteEntry('');
        return;
      }
      setInviteModalRoom(null);
      if (watchingRoomIdRef.current) {
        cleanupViewerStream();
      }
      watchingRoomIdRef.current = room.streamId;
      setSelectedRoom(room);
      setChatMessages([]);
      setLiveViewerCount(room.viewerCount);
      setLiveLikesCount(room.likesCount);
      setConnectionState('connecting');
      setMode('watching');
      signaling.send({
        type: 'room:join',
        streamId: room.streamId,
        displayName: currentUser?.displayName || 'Spectator',
        inviteCode: suppliedInviteCode || '',
      });
    },
    [cleanupViewerStream, currentUser],
  );

  useEffect(() => {
    if (!initialRoomId) return;
    const match = activeRooms.find((r) => r.streamId === initialRoomId);
    if (match) {
      joinRoom(match);
      onClearInitialRoom();
    }
  }, [initialRoomId, activeRooms, joinRoom, onClearInitialRoom]);

  const startLiveBroadcast = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setSetupError('');
    const cleanTitle = clipText(title, 120);
    if (!cleanTitle) {
      setSetupError('Add a title for your live match broadcast.');
      return;
    }
    if (privacy === 'private' && clipText(inviteCode, 32).length < 4) {
      setSetupError('Private streams require an invite code of at least 4 characters.');
      return;
    }

    setStarting(true);
    try {
      const constraints =
        quality === '1080p60'
          ? { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } }
          : quality === '480p30'
          ? { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };

      let stream: MediaStream;
      if (sourceType === 'screen') {
        if (!supportsScreenShare) {
          throw new Error(
            'Mobile browsers (like Android Chrome & iOS Safari) do not allow websites to record other apps’ screens. Switch to Camera Live or open this app on a desktop browser (Chrome/Edge/Firefox) to share your screen.',
          );
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: constraints,
          audio: includeAudio,
        });
      } else {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          throw new Error('Camera capture is not supported in this browser.');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { ...constraints, facingMode: 'environment' },
          audio: includeAudio,
        });
      }

      // Optionally mix mic audio into screen share if user enabled audio & screen didn't bring audio track
      if (sourceType === 'screen' && includeAudio && stream.getAudioTracks().length === 0) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          for (const audioTrack of micStream.getAudioTracks()) {
            stream.addTrack(audioTrack);
          }
        } catch {
          // Proceed cleanly without mic if user declines mic permission
        }
      }

      const streamId = makeId('live');
      localStreamRef.current = stream;
      hostingRoomIdRef.current = streamId;
      setMicEnabled(stream.getAudioTracks().length > 0 && stream.getAudioTracks()[0].enabled);

      // Stop broadcast cleanly if OS/browser "Stop sharing" button is pressed
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          void stopBroadcasting();
        };
      }

      // Persist stream metadata to Firestore
      const batch = writeBatch(db);
      batch.set(doc(db, 'streams', streamId), {
        hostId: currentUser.uid,
        hostName: clipText(currentUser.displayName, 60),
        hostPhoto: sanitizeUrl(currentUser.photoURL),
        title: cleanTitle,
        game,
        privacy,
        allowChat,
        allowAudio: includeAudio,
        status: 'live',
        viewerCount: 0,
        likesCount: 0,
        startedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', currentUser.uid), {
        isLive: true,
        currentStreamId: streamId,
        updatedAt: serverTimestamp(),
      });
      if (privacy === 'private') {
        batch.set(doc(db, 'streamSecrets', streamId), {
          hostId: currentUser.uid,
          inviteCode: clipText(inviteCode, 32),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      signaling.send({
        type: 'room:create',
        streamId,
        hostId: currentUser.uid,
        hostName: currentUser.displayName,
        hostPhoto: currentUser.photoURL,
        hostVerified: currentUser.isVerified,
        title: cleanTitle,
        game,
        privacy,
        inviteCode: privacy === 'private' ? clipText(inviteCode, 32) : '',
        allowChat,
        allowAudio: includeAudio,
        quality,
        sourceType,
      });

      setChatMessages([]);
      setLiveViewerCount(0);
      setLiveLikesCount(0);
      setMode('hosting');
      onToast('You are now broadcasting live!', 'success');
    } catch (err) {
      await cleanupHostStream(false);
      const message =
        err instanceof Error ? err.message : 'Permission denied or screen capture unavailable.';
      setSetupError(message);
    } finally {
      setStarting(false);
    }
  };

  const toggleMic = () => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    if (tracks.length === 0) {
      onToast('No audio track attached to this stream.', 'info');
      return;
    }
    const next = !micEnabled;
    for (const t of tracks) t.enabled = next;
    setMicEnabled(next);
  };

  const toggleChatPermission = () => {
    if (!selectedRoom || mode !== 'hosting') return;
    const next = !selectedRoom.allowChat;
    signaling.send({ type: 'room:update', allowChat: next });
    setSelectedRoom({ ...selectedRoom, allowChat: next });
    void updateDoc(doc(db, 'streams', selectedRoom.streamId), {
      allowChat: next,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  };

  const updateLivePrivacy = (nextPrivacy: StreamPrivacy) => {
    if (!selectedRoom || mode !== 'hosting') return;
    signaling.send({ type: 'room:update', privacy: nextPrivacy });
    setSelectedRoom({ ...selectedRoom, privacy: nextPrivacy });
    void updateDoc(doc(db, 'streams', selectedRoom.streamId), {
      privacy: nextPrivacy,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
    onToast(`Stream privacy set to ${nextPrivacy}.`, 'info');
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const roomId = hostingRoomIdRef.current || watchingRoomIdRef.current;
    const trimmed = clipText(chatDraft, 300);
    if (!roomId || !trimmed) return;
    signaling.send({
      type: 'chat:send',
      streamId: roomId,
      text: trimmed,
      senderName: currentUser?.displayName || 'Spectator',
      senderPhoto: currentUser?.photoURL || '',
    });
    setChatDraft('');
  };

  const handleReaction = (kind: 'heart' | 'fire' | 'trophy' | 'goal') => {
    const roomId = hostingRoomIdRef.current || watchingRoomIdRef.current;
    if (!roomId) return;
    signaling.send({ type: 'reaction:send', streamId: roomId, kind });
    if (currentUser) {
      void updateDoc(doc(db, 'streams', roomId), {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedRoom) {
      onRequireAuth();
      return;
    }
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: currentUser.uid,
        targetType: 'stream',
        targetId: selectedRoom.streamId,
        reason: clipText(reportReason, 80),
        details: clipText(reportDetails, 400),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReportOpen(false);
      setReportDetails('');
      onToast('Report submitted to moderators.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  };

  const handleFullscreen = () => {
    if (!videoContainerRef.current) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void videoContainerRef.current.requestFullscreen?.().catch(() => undefined);
    }
  };

  const filteredRooms = activeRooms.filter((r) => filterGame === 'All' || r.game === filterGame);

  // ---- Setup Screen (Go Live Permissions & Privacy Controls) ----
  if (mode === 'setup') {
    return (
      <div className="space-y-6 max-w-3xl mx-auto">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white">
              Start Live Broadcast
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Share your live screen or camera directly over real-time WebRTC.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMode('lobby')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl lega-surface text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close setup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="lega-surface rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-200" htmlFor="stream-title">
              Broadcast title
            </label>
            <input
              id="stream-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. eFootball Division 1 Final · Real Madrid vs Barca"
              className="w-full h-12 rounded-xl bg-[#070B1E] border border-blue-500/25 px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-slate-200" htmlFor="stream-game">
                Game title
              </label>
              <select
                id="stream-game"
                value={game}
                onChange={(e) => setGame(e.target.value as GameTitle)}
                className="w-full h-12 rounded-xl bg-[#070B1E] border border-blue-500/25 px-4 text-sm text-white focus:outline-none focus:border-blue-400"
              >
                {GAME_TITLES.map((g) => (
                  <option key={g} value={g} className="bg-[#0B112B]">
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-slate-200" htmlFor="stream-quality">
                Stream quality
              </label>
              <select
                id="stream-quality"
                value={quality}
                onChange={(e) => setQuality(e.target.value as '480p30' | '720p30' | '1080p60')}
                className="w-full h-12 rounded-xl bg-[#070B1E] border border-blue-500/25 px-4 text-sm text-white focus:outline-none focus:border-blue-400"
              >
                <option value="480p30" className="bg-[#0B112B]">480p · 30fps (Data Saver)</option>
                <option value="720p30" className="bg-[#0B112B]">720p · 30fps (Recommended)</option>
                <option value="1080p60" className="bg-[#0B112B]">1080p · 60fps (Pro HD)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-semibold text-slate-200">Capture source</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setSourceType('screen');
                  setSetupError('');
                }}
                className={`min-h-[64px] rounded-xl p-3.5 text-left border transition-colors cursor-pointer flex items-center gap-3 ${
                  sourceType === 'screen'
                    ? 'bg-blue-600/20 border-blue-400 text-white'
                    : 'bg-[#070B1E] border-blue-500/15 text-slate-300 hover:border-blue-400/40'
                }`}
              >
                <MonitorUp className="h-6 w-6 text-blue-400 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">
                    Screen Share {!supportsScreenShare && '(Desktop only)'}
                  </div>
                  <div className="text-xs text-slate-400">Broadcast your live gameplay screen</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceType('camera');
                  setSetupError('');
                }}
                className={`min-h-[64px] rounded-xl p-3.5 text-left border transition-colors cursor-pointer flex items-center gap-3 ${
                  sourceType === 'camera'
                    ? 'bg-purple-600/20 border-purple-400 text-white'
                    : 'bg-[#070B1E] border-blue-500/15 text-slate-300 hover:border-purple-400/40'
                }`}
              >
                <Camera className="h-6 w-6 text-purple-400 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Camera Live</div>
                  <div className="text-xs text-slate-400">Stream from phone camera (TV/console)</div>
                </div>
              </button>
            </div>
            {!supportsScreenShare && (
              <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5 leading-relaxed">
                This browser does not allow web apps to capture another app&apos;s screen (standard restriction in Android Chrome and iOS Safari). Use <strong>Camera Live</strong> on mobile right now, or open LEGA GAMING LIVE on a PC browser to share your full screen.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-semibold text-slate-200">Privacy controls</span>
            <div className="grid grid-cols-3 gap-2">
              {(['public', 'followers', 'private'] as StreamPrivacy[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setPrivacy(opt)}
                  className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold capitalize border transition-colors cursor-pointer ${
                    privacy === opt
                      ? 'bg-blue-600 border-blue-400 text-white'
                      : 'bg-[#070B1E] border-blue-500/15 text-slate-300 hover:text-white'
                  }`}
                >
                  {opt === 'followers' ? 'Followers' : opt}
                </button>
              ))}
            </div>
            {privacy === 'private' && (
              <div className="pt-2">
                <input
                  type="text"
                  maxLength={32}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Create invite code (min 4 characters)"
                  className="w-full h-11 rounded-xl bg-[#070B1E] border border-purple-500/35 px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-400"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setIncludeAudio((v) => !v)}
              className="min-h-[48px] rounded-xl bg-[#070B1E] border border-blue-500/20 px-4 flex items-center justify-between text-sm text-slate-200 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {includeAudio ? <Mic className="h-4 w-4 text-blue-400" /> : <MicOff className="h-4 w-4 text-slate-500" />}
                Audio / commentary
              </span>
              <span className={`text-xs font-semibold ${includeAudio ? 'text-blue-400' : 'text-slate-500'}`}>
                {includeAudio ? 'On' : 'Off'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAllowChat((v) => !v)}
              className="min-h-[48px] rounded-xl bg-[#070B1E] border border-blue-500/20 px-4 flex items-center justify-between text-sm text-slate-200 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <MessageSquare className={`h-4 w-4 ${allowChat ? 'text-purple-400' : 'text-slate-500'}`} />
                Live viewer chat
              </span>
              <span className={`text-xs font-semibold ${allowChat ? 'text-purple-400' : 'text-slate-500'}`}>
                {allowChat ? 'Enabled' : 'Disabled'}
              </span>
            </button>
          </div>

          {setupError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-4 py-3 text-sm text-red-200">
              {setupError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              disabled={starting}
              onClick={() => void startLiveBroadcast()}
              className="flex-1 min-h-[50px] rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Radio className="h-4 w-4" />
              {starting ? 'Requesting permission...' : 'Start Live Broadcast'}
            </button>
            <button
              type="button"
              onClick={() => setMode('lobby')}
              className="min-h-[50px] px-6 rounded-xl bg-[#10183B] hover:bg-[#172152] text-slate-200 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---- Active Hosting or Watching Room ----
  if ((mode === 'hosting' || mode === 'watching') && selectedRoom) {
    const isHost = mode === 'hosting';
    const isFollowingHost = followingIds.has(selectedRoom.hostId);

    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-4">
          <div
            ref={videoContainerRef}
            className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#040712] border border-blue-500/25 shadow-2xl shadow-blue-950/60"
          >
            {isHost ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full object-contain bg-black"
              />
            ) : (
              <video
                ref={remoteVideoRef}
                autoPlay
                muted={muted}
                playsInline
                className="h-full w-full object-contain bg-black"
              />
            )}

            {/* Connecting Overlay */}
            {!isHost && connectionState !== 'connected' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#06091A]/90 px-6 text-center gap-3">
                <Radio className="h-9 w-9 text-red-500" />
                <p className="text-sm font-semibold text-white">
                  {connectionState === 'failed'
                    ? 'WebRTC stream connection was interrupted.'
                    : 'Connecting to live screen feed...'}
                </p>
                <p className="text-xs text-slate-400 max-w-sm">
                  {connectionState === 'failed'
                    ? 'Ask the host to stay on their tab or check your network connection.'
                    : 'Establishing direct peer-to-peer stream from broadcaster.'}
                </p>
              </div>
            )}

            {/* Top HUD Overlay */}
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
              <div className="flex items-center gap-2 pointer-events-auto">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold tracking-wide text-white shadow">
                  <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/70 backdrop-blur px-2.5 py-1 text-xs font-semibold text-white font-mono-num">
                  <Eye className="h-3.5 w-3.5 text-blue-400" />
                  {formatCompactCount(liveViewerCount)}
                </span>
              </div>

              <div className="flex items-center gap-2 pointer-events-auto">
                {!isHost && (
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="h-9 w-9 rounded-lg bg-black/70 backdrop-blur text-white flex items-center justify-center hover:bg-black/90 cursor-pointer"
                    aria-label={muted ? 'Unmute stream' : 'Mute stream'}
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleFullscreen}
                  className="h-9 w-9 rounded-lg bg-black/70 backdrop-blur text-white flex items-center justify-center hover:bg-black/90 cursor-pointer"
                  aria-label="Toggle fullscreen"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Reaction Burst Overlay */}
            <div className="absolute inset-x-0 bottom-12 top-12 pointer-events-none overflow-hidden">
              {bursts.map((b) => (
                <div
                  key={b.id}
                  style={{ left: `${b.left}%` }}
                  className="absolute bottom-0 animate-float-burst"
                >
                  {b.kind === 'heart' && <Heart className="h-7 w-7 fill-rose-500 text-rose-400" />}
                  {b.kind === 'fire' && <Flame className="h-7 w-7 fill-amber-400 text-orange-500" />}
                  {b.kind === 'trophy' && <Trophy className="h-7 w-7 fill-yellow-400 text-amber-500" />}
                  {b.kind === 'goal' && (
                    <span className="font-display text-xl font-extrabold text-blue-300 drop-shadow">
                      GOAL!
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Host / Stream Info & Controls */}
          <div className="lega-surface rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  src={selectedRoom.hostPhoto}
                  name={selectedRoom.hostName}
                  verified={selectedRoom.hostVerified}
                  isLive
                  size="md"
                />
                <div className="min-w-0">
                  <h2 className="font-display text-2xl font-bold text-white truncate">
                    {selectedRoom.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-semibold text-slate-200">{selectedRoom.hostName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedRoom.game}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{selectedRoom.privacy}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedRoom.sourceType === 'screen' ? 'Screen share' : 'Camera'}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isHost ? (
                  <>
                    <button
                      type="button"
                      onClick={toggleMic}
                      className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                        micEnabled
                          ? 'bg-blue-600/20 border-blue-400/50 text-blue-200'
                          : 'bg-[#070B1E] border-slate-700 text-slate-400'
                      }`}
                    >
                      {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                      {micEnabled ? 'Mic On' : 'Muted'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void stopBroadcasting()}
                      className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5 fill-white" />
                      End Stream
                    </button>
                  </>
                ) : (
                  <>
                    {currentUser?.uid !== selectedRoom.hostId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            onRequireAuth();
                            return;
                          }
                          void onToggleFollow(selectedRoom.hostId, selectedRoom.hostName);
                        }}
                        className={`min-h-[42px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isFollowingHost
                            ? 'bg-slate-800 text-slate-200 border border-slate-600'
                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                        }`}
                      >
                        {isFollowingHost ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                        {isFollowingHost ? 'Following' : 'Follow'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="min-h-[42px] px-3 rounded-xl bg-[#070B1E] border border-blue-500/20 text-slate-300 hover:text-white flex items-center gap-1.5 text-xs cursor-pointer"
                      aria-label="Report stream"
                    >
                      <Flag className="h-4 w-4" />
                      Report
                    </button>
                    <button
                      type="button"
                      onClick={leaveWatching}
                      className="min-h-[42px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Leave
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Host Privacy & Chat Controls */}
            {isHost && (
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-blue-500/15">
                <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5 mr-1">
                  <ShieldCheck className="h-4 w-4 text-blue-400" />
                  Controls:
                </span>
                <button
                  type="button"
                  onClick={toggleChatPermission}
                  className="min-h-[36px] px-3 rounded-lg bg-[#070B1E] border border-blue-500/20 text-xs font-medium text-slate-200 hover:border-blue-400 cursor-pointer"
                >
                  Chat: {selectedRoom.allowChat ? 'Open' : 'Locked'}
                </button>
                {(['public', 'followers', 'private'] as StreamPrivacy[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => updateLivePrivacy(p)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium capitalize border cursor-pointer ${
                      selectedRoom.privacy === p
                        ? 'bg-purple-600/30 border-purple-400 text-white'
                        : 'bg-[#070B1E] border-blue-500/20 text-slate-400 hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}

            {/* Quick Reaction Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-blue-500/15">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleReaction('heart')}
                  className="min-h-[40px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Heart className="h-4 w-4" />
                  <span className="font-mono-num">{formatCompactCount(liveLikesCount)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleReaction('fire')}
                  className="min-h-[40px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Flame className="h-4 w-4" />
                  Fire
                </button>
                <button
                  type="button"
                  onClick={() => handleReaction('trophy')}
                  className="min-h-[40px] px-3 rounded-xl bg-yellow-500/15 hover:bg-yellow-500/25 border border-yellow-500/30 text-yellow-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trophy className="h-4 w-4" />
                  GG
                </button>
                <button
                  type="button"
                  onClick={() => handleReaction('goal')}
                  className="min-h-[40px] px-3 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-200 text-xs font-bold cursor-pointer"
                >
                  GOAL!
                </button>
              </div>
              <span className="text-xs text-slate-400 font-mono-num">
                {activeRooms.length} live {activeRooms.length === 1 ? 'stream' : 'streams'} right now
              </span>
            </div>
          </div>
        </div>

        {/* Live Chat Panel */}
        <aside className="xl:col-span-4 lega-surface rounded-2xl flex flex-col h-[460px] xl:h-[640px] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-blue-500/15 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-blue-400" />
              <h3 className="font-display text-xl font-bold tracking-wide text-white">Live Chat</h3>
            </div>
            <span className="text-xs text-slate-400 font-mono-num">{liveViewerCount} watching</span>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {chatMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-xs px-4">
                <MessageSquare className="h-8 w-8 mb-2 opacity-40" />
                <p>No messages yet. Say hello to {selectedRoom.hostName}!</p>
              </div>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="group flex items-start gap-2.5 text-sm">
                  <UserAvatar src={m.senderPhoto} name={m.senderName} size="xs" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`font-semibold text-xs ${m.isHost ? 'text-amber-400' : 'text-blue-300'}`}>
                        {m.senderName}
                      </span>
                      {m.isHost && <span className="text-[10px] font-bold text-amber-300">Host</span>}
                    </div>
                    <p className="text-slate-200 text-xs leading-relaxed break-words">{m.text}</p>
                  </div>
                  {(isHost || m.senderId === currentUser?.uid) && (
                    <button
                      type="button"
                      onClick={() =>
                        signaling.send({
                          type: 'chat:delete',
                          streamId: selectedRoom.streamId,
                          messageId: m.id,
                        })
                      }
                      className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 p-1 cursor-pointer"
                      aria-label="Delete message"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="p-3 border-t border-blue-500/15 flex items-center gap-2">
            <input
              type="text"
              maxLength={300}
              disabled={!selectedRoom.allowChat}
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder={selectedRoom.allowChat ? 'Type a message...' : 'Chat is locked by host'}
              className="flex-1 h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-400 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!selectedRoom.allowChat || !chatDraft.trim()}
              className="h-11 w-11 shrink-0 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </aside>

        {/* Report Stream Modal */}
        {reportOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <form onSubmit={(e) => void handleSubmitReport(e)} className="lega-surface rounded-2xl p-5 max-w-md w-full space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl font-bold text-white">Report Live Stream</h3>
                <button type="button" onClick={() => setReportOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-11 rounded-xl bg-[#070B1E] border border-blue-500/25 px-3 text-sm text-white"
              >
                <option value="Inappropriate content" className="bg-[#0B112B]">Inappropriate content</option>
                <option value="Cheating or match manipulation" className="bg-[#0B112B]">Cheating or match manipulation</option>
                <option value="Harassment or hate speech" className="bg-[#0B112B]">Harassment or hate speech</option>
                <option value="Spam or misleading stream" className="bg-[#0B112B]">Spam or misleading stream</option>
              </select>
              <textarea
                rows={3}
                maxLength={400}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Add optional details for moderators..."
                className="w-full rounded-xl bg-[#070B1E] border border-blue-500/25 p-3 text-sm text-white placeholder:text-slate-500"
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer"
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ---- Live Lobby ----
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white">
            Live Screen Arena
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-time broadcasts straight from players&apos; screens and mobile devices.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!currentUser) {
              onRequireAuth();
              return;
            }
            setMode('setup');
          }}
          className="min-h-[46px] px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-lg shadow-red-950/50"
        >
          <Radio className="h-4 w-4" />
          Go Live Now
        </button>
      </div>

      {/* Filter Segmented Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['All', ...GAME_TITLES] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setFilterGame(g)}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filterGame === g
                ? 'bg-blue-600 text-white'
                : 'bg-[#0D1330] text-slate-300 hover:text-white border border-blue-500/15'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {filteredRooms.length === 0 ? (
        <div className="lega-surface rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-blue-600/20 to-purple-600/20 border border-blue-500/25 flex items-center justify-center">
            <MonitorUp className="h-8 w-8 text-blue-400" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display text-2xl font-bold text-white">No live broadcasts right now</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Every stream on LEGA GAMING LIVE is a real WebRTC broadcast — no prerecorded loops. Start the first live match and invite your friends!
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onRequireAuth();
                return;
              }
              setMode('setup');
            }}
            className="min-h-[46px] px-6 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Radio className="h-4 w-4" />
            Share Your Screen
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredRooms.map((room) => (
            <button
              key={room.streamId}
              type="button"
              onClick={() => joinRoom(room)}
              className="lega-surface lega-surface-hover rounded-2xl overflow-hidden text-left cursor-pointer group"
            >
              <div className="relative aspect-video bg-gradient-to-br from-blue-950 via-[#0E173B] to-purple-950 lega-pitch-grid flex items-center justify-center">
                <div className="text-center space-y-2 px-4">
                  <div className="mx-auto h-12 w-12 rounded-full bg-red-600/90 flex items-center justify-center shadow-lg shadow-red-950/60 group-hover:scale-105 transition-transform">
                    {room.privacy === 'private' ? (
                      <Lock className="h-5 w-5 text-white" />
                    ) : (
                      <Radio className="h-5 w-5 text-white" />
                    )}
                  </div>
                  <p className="text-xs font-semibold text-blue-200">
                    {room.privacy === 'private' ? 'Private · Invite Code Required' : 'Tap to join live WebRTC feed'}
                  </p>
                </div>

                <div className="absolute top-3 left-3 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    LIVE
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white font-mono-num">
                    <Users className="h-3 w-3 text-blue-400" />
                    {formatCompactCount(room.viewerCount)}
                  </span>
                </div>
                <span className="absolute bottom-3 right-3 text-[11px] font-medium text-slate-200 bg-black/65 px-2 py-0.5 rounded-md font-mono-num">
                  {room.quality}
                </span>
              </div>

              <div className="p-4 flex items-center gap-3">
                <UserAvatar src={room.hostPhoto} name={room.hostName} verified={room.hostVerified} isLive size="sm" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-sm text-white truncate">{room.title}</h3>
                  <div className="text-xs text-slate-400 truncate">
                    {room.hostName} · {room.game}
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Private Invite Code Modal */}
      {inviteModalRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              joinRoom(inviteModalRoom, clipText(inviteEntry, 32));
            }}
            className="lega-surface rounded-2xl p-5 max-w-sm w-full space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Private Broadcast</h3>
              <button
                type="button"
                onClick={() => setInviteModalRoom(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-slate-300">
              Enter the invite code shared by <span className="font-semibold text-white">{inviteModalRoom.hostName}</span>.
            </p>
            <input
              type="text"
              maxLength={32}
              value={inviteEntry}
              onChange={(e) => setInviteEntry(e.target.value)}
              placeholder="Invite code"
              className="w-full h-11 rounded-xl bg-[#070B1E] border border-purple-500/35 px-3.5 text-sm text-white"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setInviteModalRoom(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-sm text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white cursor-pointer"
              >
                Join Stream
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
