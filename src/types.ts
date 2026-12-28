import type { Timestamp } from 'firebase/firestore';

export type GameTitle = 'eFootball' | 'EA SPORTS FC' | 'FC Mobile' | 'FIFA Mods' | 'Other';
export type StreamPrivacy = 'public' | 'followers' | 'private';
export type AppTab = 'home' | 'live' | 'fixtures' | 'odds' | 'tournaments' | 'create' | 'assistant' | 'profile' | 'admin';

export const GAME_TITLES: GameTitle[] = [
  'eFootball',
  'EA SPORTS FC',
  'FC Mobile',
  'FIFA Mods',
  'Other',
];

export const TEAM_COLOR_PRESETS = [
  '#2563EB',
  '#DC2626',
  '#7C3AED',
  '#0EA5E9',
  '#F59E0B',
  '#10B981',
  '#EC4899',
  '#F8FAFC',
];

export interface UserPublic {
  uid: string;
  username: string;
  displayName: string;
  photoURL: string;
  bio: string;
  favoriteGame: GameTitle;
  isVerified: boolean;
  isLive: boolean;
  currentStreamId: string;
  postsCount: number;
  followersCount: number;
  followingCount: number;
  wins: number;
  draws: number;
  losses: number;
  role: 'user' | 'admin';
  isBanned: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserPrivate {
  uid: string;
  email: string;
  notificationsEnabled: boolean;
  defaultStreamPrivacy: StreamPrivacy;
  allowInvites: boolean;
  updatedAt: Timestamp | null;
}

export interface LiveRoomSummary {
  streamId: string;
  hostId: string;
  hostName: string;
  hostPhoto: string;
  hostVerified: boolean;
  title: string;
  game: GameTitle;
  privacy: StreamPrivacy;
  allowChat: boolean;
  allowAudio: boolean;
  quality: string;
  sourceType: 'screen' | 'camera';
  startedAt: number;
  viewerCount: number;
  likesCount: number;
}

export interface LiveChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  text: string;
  createdAt: number;
  isHost: boolean;
}

export interface FixtureDoc {
  id: string;
  creatorId: string;
  player1Name: string;
  player1Team: string;
  player1Color: string;
  player1Logo?: string;
  player1Photo?: string;
  player2Name: string;
  player2Team: string;
  player2Color: string;
  player2Logo?: string;
  player2Photo?: string;
  game: GameTitle;
  tournamentId: string;
  tournamentName: string;
  matchDate: string;
  matchTime: string;
  status: 'upcoming' | 'live' | 'finished';
  score1: number;
  score2: number;
  odds1?: string;
  oddsX?: string;
  odds2?: string;
  remindersCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TournamentDoc {
  id: string;
  creatorId: string;
  title: string;
  game: GameTitle;
  format: 'league' | 'knockout';
  entryFee: string;
  maxPlayers: number;
  playersCount: number;
  startDate: string;
  endDate: string;
  status: 'upcoming' | 'ongoing' | 'completed';
  winnerName: string;
  description: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TournamentRegistrationDoc {
  id: string;
  userId: string;
  displayName: string;
  teamName: string;
  teamLogo?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  registeredAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PostDoc {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  authorVerified: boolean;
  content: string;
  game: GameTitle;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
  visibility: 'public' | 'followers';
  matchSummary: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  status: 'active' | 'hidden';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PostCommentDoc {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  text: string;
  createdAt: Timestamp | null;
}

export interface NotificationDoc {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  type: 'live' | 'follow' | 'like' | 'comment' | 'match' | 'tournament' | 'system';
  title: string;
  body: string;
  linkTab: string;
  linkId: string;
  read: boolean;
  createdAt: Timestamp | null;
}

export interface ReportDoc {
  id: string;
  reporterId: string;
  targetType: 'post' | 'comment' | 'stream' | 'user';
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}
