import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DATA_DIR = path.resolve(process.cwd(), '.data');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

type StreamPrivacy = 'public' | 'followers' | 'private';

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  text: string;
  createdAt: number;
  isHost: boolean;
}

interface ViewerInfo {
  peerId: string;
  userId: string;
  displayName: string;
  joinedAt: number;
}

interface LiveRoom {
  streamId: string;
  hostPeerId: string;
  hostId: string;
  hostName: string;
  hostPhoto: string;
  hostVerified: boolean;
  title: string;
  game: string;
  privacy: StreamPrivacy;
  inviteCodeHash: string | null;
  allowChat: boolean;
  allowAudio: boolean;
  quality: string;
  sourceType: 'screen' | 'camera';
  startedAt: number;
  likesCount: number;
  viewers: Map<string, ViewerInfo>;
  chatHistory: ChatMessage[];
}

interface PublicRoomSummary {
  streamId: string;
  hostId: string;
  hostName: string;
  hostPhoto: string;
  hostVerified: boolean;
  title: string;
  game: string;
  privacy: StreamPrivacy;
  allowChat: boolean;
  allowAudio: boolean;
  quality: string;
  sourceType: 'screen' | 'camera';
  startedAt: number;
  viewerCount: number;
  likesCount: number;
}

interface PeerClient {
  peerId: string;
  ws: WebSocket;
  userId: string;
  displayName: string;
  photoURL: string;
  hostingRoomId: string | null;
  watchingRoomId: string | null;
  lastChatAt: number;
  isAlive: boolean;
}

const ALLOWED_MEDIA: Record<string, { ext: string; mediaType: 'image' | 'video' }> = {
  'image/png': { ext: '.png', mediaType: 'image' },
  'image/jpeg': { ext: '.jpg', mediaType: 'image' },
  'image/webp': { ext: '.webp', mediaType: 'image' },
  'image/gif': { ext: '.gif', mediaType: 'image' },
  'video/mp4': { ext: '.mp4', mediaType: 'video' },
  'video/webm': { ext: '.webm', mediaType: 'video' },
};

const ALLOWED_GAMES = new Set(['eFootball', 'EA SPORTS FC', 'FC Mobile', 'FIFA Mods', 'Other']);
const ALLOWED_PRIVACY = new Set<StreamPrivacy>(['public', 'followers', 'private']);
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_FILE_RE = /^[a-zA-Z0-9-]+\.(png|jpg|webp|gif|mp4|webm)$/;

function hashSecret(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function timingSafeMatch(candidate: string, expectedHash: string): boolean {
  const candidateHash = Buffer.from(hashSecret(candidate), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (candidateHash.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(candidateHash, expectedBuf);
}

interface StoredAdminPasscode {
  salt: string;
  hash: string;
  updatedAt: number;
}

const adminSessions = new Map<string, number>();
const adminAttemptWindows = new Map<string, { count: number; resetAt: number }>();
const ADMIN_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const ADMIN_MAX_ATTEMPTS = 8;
const ADMIN_WINDOW_MS = 10 * 60 * 1000;

function readStoredAdminPasscode(): StoredAdminPasscode | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminPasscode>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash, updatedAt: Number(parsed.updatedAt) || 0 };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPasscodeScrypt(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasscodeConstantTime(candidate: string, salt: string, expectedHex: string): boolean {
  const candidateBuf = crypto.scryptSync(candidate, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (candidateBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

function isRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const entry = adminAttemptWindows.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    adminAttemptWindows.set(ipKey, { count: 1, resetAt: now + ADMIN_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > ADMIN_MAX_ATTEMPTS;
}

function issueAdminSession(): { token: string; expiresAt: number } {
  const now = Date.now();
  for (const [k, exp] of adminSessions.entries()) {
    if (exp <= now) adminSessions.delete(k);
  }
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + ADMIN_SESSION_TTL_MS;
  adminSessions.set(token, expiresAt);
  return { token, expiresAt };
}

function hasValidAdminSession(req: express.Request): boolean {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const exp = adminSessions.get(token);
  if (!exp || exp <= Date.now()) {
    if (token) adminSessions.delete(token);
    return false;
  }
  return true;
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function sanitizeUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim().slice(0, 500);
  if (
    trimmed === '' ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed;
  }
  return '';
}

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/gif') {
    return buf.subarray(0, 4).toString('ascii') === 'GIF8';
  }
  if (mimeType === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'video/webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (mimeType === 'video/mp4') {
    return buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

const peers = new Map<string, PeerClient>();
const rooms = new Map<string, LiveRoom>();

// Server-side Gemini AI helper (strictly uses process.env.GEMINI_API_KEY)
let cachedAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

const aiRateWindows = new Map<string, { count: number; resetAt: number }>();
const AI_MAX_PER_WINDOW = 25;
const AI_WINDOW_MS = 60 * 1000;

function isAiRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const entry = aiRateWindows.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    aiRateWindows.set(ipKey, { count: 1, resetAt: now + AI_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > AI_MAX_PER_WINDOW;
}

const AI_LANGUAGES = new Set([
  'Kiswahili',
  'English',
  'Français',
  'Español',
  'Português',
  'العربية',
  'Auto',
]);

const AI_TONES = new Set(['Hype Gaming', 'Kirafiki', 'Kitaalamu', 'Rasmi', 'Friendly', 'Professional', 'Formal']);

const AI_EDIT_ACTIONS: Record<string, string> = {
  proofread: 'Fix spelling, grammar, punctuation, and clarity while keeping the exact meaning and voice.',
  rewrite: 'Rewrite the text so it reads smoothly, naturally, and engagingly.',
  translate: 'Translate the text accurately and naturally into the target language.',
  shorten: 'Make the text concise and punchy while keeping the key message.',
  expand: 'Expand the text with richer detail and smooth flow while staying faithful to the original idea.',
  caption: 'Turn this into an energetic football-gaming social media post or match day caption with clean formatting.',
};

function mapAiErrorStatus(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return { status: 429, message: 'AI quota reached. Please wait a moment and try again.' };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return { status: 403, message: 'AI service key is invalid or not configured in Settings > Secrets.' };
  }
  return { status: 502, message: 'AI service could not complete the request. Please try again.' };
}

function toPublicRoom(room: LiveRoom): PublicRoomSummary {
  return {
    streamId: room.streamId,
    hostId: room.hostId,
    hostName: room.hostName,
    hostPhoto: room.hostPhoto,
    hostVerified: room.hostVerified,
    title: room.title,
    game: room.game,
    privacy: room.privacy,
    allowChat: room.allowChat,
    allowAudio: room.allowAudio,
    quality: room.quality,
    sourceType: room.sourceType,
    startedAt: room.startedAt,
    viewerCount: room.viewers.size,
    likesCount: room.likesCount,
  };
}

function getPublicRoomList(): PublicRoomSummary[] {
  return Array.from(rooms.values())
    .sort((a, b) => b.viewers.size - a.viewers.size || b.startedAt - a.startedAt)
    .map(toPublicRoom);
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: Record<string, unknown>): void {
  const raw = JSON.stringify(payload);
  for (const peer of peers.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(raw);
    }
  }
}

function broadcastRoom(room: LiveRoom, payload: Record<string, unknown>, includeHost = true): void {
  const raw = JSON.stringify(payload);
  if (includeHost) {
    const hostPeer = peers.get(room.hostPeerId);
    if (hostPeer && hostPeer.ws.readyState === WebSocket.OPEN) {
      hostPeer.ws.send(raw);
    }
  }
  for (const viewerPeerId of room.viewers.keys()) {
    const viewerPeer = peers.get(viewerPeerId);
    if (viewerPeer && viewerPeer.ws.readyState === WebSocket.OPEN) {
      viewerPeer.ws.send(raw);
    }
  }
}

function removeViewerFromRoom(peer: PeerClient): void {
  const roomId = peer.watchingRoomId;
  if (!roomId) return;
  peer.watchingRoomId = null;
  const room = rooms.get(roomId);
  if (!room) return;
  if (room.viewers.delete(peer.peerId)) {
    const hostPeer = peers.get(room.hostPeerId);
    if (hostPeer) {
      sendJson(hostPeer.ws, {
        type: 'webrtc:viewer-left',
        streamId: roomId,
        viewerPeerId: peer.peerId,
      });
    }
    broadcastRoom(room, {
      type: 'room:stats',
      streamId: roomId,
      viewerCount: room.viewers.size,
      likesCount: room.likesCount,
    });
    broadcastAll({
      type: 'rooms:list',
      rooms: getPublicRoomList(),
    });
  }
}

function closeHostedRoom(peer: PeerClient, reason = 'ended'): void {
  const roomId = peer.hostingRoomId;
  if (!roomId) return;
  peer.hostingRoomId = null;
  const room = rooms.get(roomId);
  if (!room || room.hostPeerId !== peer.peerId) return;

  broadcastRoom(
    room,
    {
      type: 'room:ended',
      streamId: roomId,
      reason,
    },
    false,
  );
  for (const viewerPeerId of room.viewers.keys()) {
    const vp = peers.get(viewerPeerId);
    if (vp) vp.watchingRoomId = null;
  }
  rooms.delete(roomId);
  broadcastAll({
    type: 'rooms:list',
    rooms: getPublicRoomList(),
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeStreams: rooms.size });
  });

  app.get('/api/live/rooms', (_req, res) => {
    res.json({ rooms: getPublicRoomList() });
  });

  app.get('/api/ice-servers', (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    if (process.env.TURN_URL) {
      iceServers.push({
        urls: process.env.TURN_URL,
        ...(process.env.TURN_USERNAME ? { username: process.env.TURN_USERNAME } : {}),
        ...(process.env.TURN_CREDENTIAL ? { credential: process.env.TURN_CREDENTIAL } : {}),
      });
    }
    res.json({ iceServers });
  });

  app.get('/api/admin/status', (req, res) => {
    const viaEnv = Boolean((process.env.ADMIN_PASSCODE || '').trim());
    const stored = readStoredAdminPasscode();
    res.json({
      configured: viaEnv || Boolean(stored),
      viaEnv,
      claimed: Boolean(stored),
      unlocked: hasValidAdminSession(req),
    });
  });

  app.post('/api/admin/setup', express.json({ limit: '4kb' }), (req, res) => {
    const viaEnv = (process.env.ADMIN_PASSCODE || '').trim();
    if (viaEnv) {
      res.status(409).json({ error: 'Admin passcode is managed by environment secret.' });
      return;
    }
    if (readStoredAdminPasscode()) {
      res.status(409).json({ error: 'Admin passcode has already been set. Please unlock with it.' });
      return;
    }
    const body = req.body as { passcode?: unknown };
    const passcode = typeof body?.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'Passcode must be between 4 and 64 characters.' });
      return;
    }
    const { salt, hash } = hashPasscodeScrypt(passcode);
    const payload: StoredAdminPasscode = { salt, hash, updatedAt: Date.now() };
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(payload, null, 2), { mode: 0o600 });
    const session = issueAdminSession();
    res.status(201).json({ unlocked: true, ...session });
  });

  app.post('/api/admin/verify', express.json({ limit: '4kb' }), (req, res) => {
    const ipKey = req.ip || 'unknown';
    if (isRateLimited(ipKey)) {
      res.status(429).json({ error: 'Too many passcode attempts. Try again in a few minutes.' });
      return;
    }
    const body = req.body as { passcode?: unknown };
    const candidate = typeof body?.passcode === 'string' ? body.passcode.trim() : '';
    if (!candidate) {
      res.status(400).json({ error: 'Enter the admin passcode.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    let ok = false;
    if (envPasscode) {
      ok = timingSafeMatch(candidate, hashSecret(envPasscode));
    } else {
      const stored = readStoredAdminPasscode();
      if (!stored) {
        res.status(409).json({ error: 'No admin passcode configured yet. Set one up first.' });
        return;
      }
      ok = verifyPasscodeConstantTime(candidate, stored.salt, stored.hash);
    }

    if (!ok) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    adminAttemptWindows.delete(ipKey);
    const session = issueAdminSession();
    res.json({ unlocked: true, ...session });
  });

  app.post('/api/admin/lock', (req, res) => {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) adminSessions.delete(token);
    }
    res.json({ unlocked: false });
  });

  app.post('/api/ai/edit', express.json({ limit: '32kb' }), async (req, res) => {
    const ipKey = req.ip || 'unknown';
    if (isAiRateLimited(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI service is not configured yet on this server.' });
      return;
    }

    const body = req.body as {
      text?: unknown;
      action?: unknown;
      targetLanguage?: unknown;
      tone?: unknown;
    };

    const text = sanitizeText(body?.text, 4000);
    if (!text) {
      res.status(400).json({ error: 'Enter text to edit or translate.' });
      return;
    }

    const actionKey = typeof body?.action === 'string' ? body.action.trim().toLowerCase() : 'proofread';
    const actionGuide = AI_EDIT_ACTIONS[actionKey] || AI_EDIT_ACTIONS.proofread;

    const rawLang = typeof body?.targetLanguage === 'string' ? body.targetLanguage.trim() : 'Kiswahili';
    const targetLanguage = AI_LANGUAGES.has(rawLang) ? rawLang : 'Kiswahili';

    const rawTone = typeof body?.tone === 'string' ? body.tone.trim() : 'Kirafiki';
    const tone = AI_TONES.has(rawTone) ? rawTone : 'Kirafiki';

    const languageRule =
      targetLanguage === 'Auto'
        ? 'Keep the same language as the input text.'
        : `Write the final edited text strictly in ${targetLanguage}.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: text,
        system_instruction: `You are LEGA AI, an expert multilingual text editor and translator for the LEGA GAMING LIVE football gaming community.
Task: ${actionGuide}
Language: ${languageRule}
Tone: ${tone}.
Output rule: Return ONLY the final edited or translated text with no extra preamble, notes, or quotes.`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const result = (interaction.output_text || '').trim();
      if (!result) {
        res.status(502).json({ error: 'AI returned an empty response. Please try again.' });
        return;
      }

      res.json({ result });
    } catch (err) {
      console.error('AI edit error:', err);
      const mapped = mapAiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai/chat', express.json({ limit: '64kb' }), async (req, res) => {
    const ipKey = req.ip || 'unknown';
    if (isAiRateLimited(ipKey)) {
      res.status(429).json({ error: 'Too many messages. Please wait a moment.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI assistant is not configured yet on this server.' });
      return;
    }

    const body = req.body as {
      messages?: unknown;
      language?: unknown;
    };

    const rawLang = typeof body?.language === 'string' ? body.language.trim() : 'Kiswahili';
    const language = AI_LANGUAGES.has(rawLang) ? rawLang : 'Kiswahili';

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Send a message to start chatting.' });
      return;
    }

    const sanitizedTurns = body.messages
      .slice(-20)
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as { role?: unknown; text?: unknown };
        const role = rec.role === 'model' ? 'model' : 'user';
        const text = sanitizeText(rec.text, 2000);
        if (!text) return null;
        return { role, text };
      })
      .filter((item): item is { role: 'user' | 'model'; text: string } => item !== null);

    if (sanitizedTurns.length === 0) {
      res.status(400).json({ error: 'Message text cannot be empty.' });
      return;
    }

    const inputSteps = sanitizedTurns.map((turn) =>
      turn.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] },
    );

    const languageInstruction =
      language === 'Auto'
        ? 'Reply naturally in the exact language the user writes in.'
        : `Reply clearly in ${language} unless the user explicitly asks to translate into another language.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputSteps,
        system_instruction: `You are LEGA AI, a friendly, sharp assistant inside LEGA GAMING LIVE (a football gaming community for eFootball, EA SPORTS FC, FC Mobile, and FIFA Mods).
You help users:
- Edit, proofread, shorten, rewrite, and translate text (posts, captions, bios, messages, match announcements, league rules).
- Draft hype Match Day announcements, tournament descriptions, and team names.
- Give practical football gaming tips and explain how to use LEGA GAMING LIVE features (Go Live screen sharing, Match Day Board, Fixtures, Editable League Tables, Posts, Profile photo uploads).
${languageInstruction}
Keep responses clear, helpful, and concise.`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = (interaction.output_text || '').trim();
      if (!reply) {
        res.status(502).json({ error: 'AI returned an empty reply. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      console.error('AI chat error:', err);
      const mapped = mapAiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/uploads', express.json({ limit: '28mb' }), (req, res) => {
    const body = req.body as { mimeType?: unknown; dataBase64?: unknown };
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';
    const dataBase64 = typeof body?.dataBase64 === 'string' ? body.dataBase64 : '';

    const mediaSpec = ALLOWED_MEDIA[mimeType];
    if (!mediaSpec || !dataBase64) {
      res.status(400).json({ error: 'Unsupported file type or empty payload.' });
      return;
    }

    const stripped = dataBase64.includes(',') ? dataBase64.split(',')[1] || '' : dataBase64;
    if (!/^[A-Za-z0-9+/=]+$/.test(stripped)) {
      res.status(400).json({ error: 'Invalid base64 encoding.' });
      return;
    }

    const buffer = Buffer.from(stripped, 'base64');
    const maxBytes = mediaSpec.mediaType === 'image' ? 5 * 1024 * 1024 : 20 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > maxBytes) {
      res.status(413).json({
        error: mediaSpec.mediaType === 'image' ? 'Images must be under 5 MB.' : 'Videos must be under 20 MB.',
      });
      return;
    }

    if (!hasValidMagicBytes(buffer, mimeType)) {
      res.status(400).json({ error: 'File contents do not match declared format.' });
      return;
    }

    const safeName = `${crypto.randomUUID()}${mediaSpec.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid destination path.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({
      url: `/uploads/${safeName}`,
      mediaType: mediaSpec.mediaType,
      size: buffer.length,
    });
  });

  app.get('/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename || '');
    if (!SAFE_FILE_RE.test(filename)) {
      res.status(400).send('Invalid file name');
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const peerId = crypto.randomUUID();
    const peer: PeerClient = {
      peerId,
      ws,
      userId: `guest_${peerId.slice(0, 8)}`,
      displayName: 'Spectator',
      photoURL: '',
      hostingRoomId: null,
      watchingRoomId: null,
      lastChatAt: 0,
      isAlive: true,
    };
    peers.set(peerId, peer);

    sendJson(ws, {
      type: 'connected',
      peerId,
      rooms: getPublicRoomList(),
    });

    ws.on('pong', () => {
      peer.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'identity:set') {
        const uid = sanitizeText(msg.userId, 128);
        if (SAFE_ID_RE.test(uid)) peer.userId = uid;
        const name = sanitizeText(msg.displayName, 60);
        if (name) peer.displayName = name;
        peer.photoURL = sanitizeUrl(msg.photoURL);
        sendJson(ws, { type: 'rooms:list', rooms: getPublicRoomList() });
        return;
      }

      if (type === 'rooms:request') {
        sendJson(ws, { type: 'rooms:list', rooms: getPublicRoomList() });
        return;
      }

      if (type === 'room:create') {
        const requestedId = sanitizeText(msg.streamId, 128);
        const streamId = SAFE_ID_RE.test(requestedId) ? requestedId : `stream_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const title = sanitizeText(msg.title, 120) || 'Live Football Gaming Match';
        const gameRaw = sanitizeText(msg.game, 32);
        const game = ALLOWED_GAMES.has(gameRaw) ? gameRaw : 'EA SPORTS FC';
        const privacyRaw = sanitizeText(msg.privacy, 16) as StreamPrivacy;
        const privacy: StreamPrivacy = ALLOWED_PRIVACY.has(privacyRaw) ? privacyRaw : 'public';
        const allowChat = msg.allowChat !== false;
        const allowAudio = Boolean(msg.allowAudio);
        const quality = sanitizeText(msg.quality, 16) || '720p30';
        const sourceType = msg.sourceType === 'camera' ? 'camera' : 'screen';
        const inviteCode = sanitizeText(msg.inviteCode, 32);
        const hostId = SAFE_ID_RE.test(sanitizeText(msg.hostId, 128)) ? sanitizeText(msg.hostId, 128) : peer.userId;
        const hostName = sanitizeText(msg.hostName, 60) || peer.displayName || 'Streamer';
        const hostPhoto = sanitizeUrl(msg.hostPhoto || peer.photoURL);
        const hostVerified = Boolean(msg.hostVerified);

        if (peer.hostingRoomId) {
          closeHostedRoom(peer, 'replaced');
        }
        removeViewerFromRoom(peer);

        const room: LiveRoom = {
          streamId,
          hostPeerId: peer.peerId,
          hostId,
          hostName,
          hostPhoto,
          hostVerified,
          title,
          game,
          privacy,
          inviteCodeHash: privacy === 'private' && inviteCode.length >= 4 ? hashSecret(inviteCode) : null,
          allowChat,
          allowAudio,
          quality,
          sourceType,
          startedAt: Date.now(),
          likesCount: 0,
          viewers: new Map(),
          chatHistory: [],
        };

        rooms.set(streamId, room);
        peer.hostingRoomId = streamId;
        peer.userId = hostId;
        peer.displayName = hostName;
        peer.photoURL = hostPhoto;

        sendJson(ws, {
          type: 'room:created',
          room: toPublicRoom(room),
        });

        broadcastAll({
          type: 'rooms:list',
          rooms: getPublicRoomList(),
        });

        if (privacy !== 'private') {
          broadcastAll({
            type: 'notification:live',
            room: toPublicRoom(room),
          });
        }
        return;
      }

      if (type === 'room:update') {
        const roomId = peer.hostingRoomId;
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room || room.hostPeerId !== peer.peerId) return;

        const nextTitle = sanitizeText(msg.title, 120);
        if (nextTitle) room.title = nextTitle;
        if (typeof msg.allowChat === 'boolean') room.allowChat = msg.allowChat;
        if (typeof msg.allowAudio === 'boolean') room.allowAudio = msg.allowAudio;
        const nextPrivacy = sanitizeText(msg.privacy, 16) as StreamPrivacy;
        if (ALLOWED_PRIVACY.has(nextPrivacy)) {
          room.privacy = nextPrivacy;
          if (nextPrivacy === 'private') {
            const code = sanitizeText(msg.inviteCode, 32);
            if (code.length >= 4) room.inviteCodeHash = hashSecret(code);
          } else {
            room.inviteCodeHash = null;
          }
        }

        broadcastRoom(room, {
          type: 'room:updated',
          room: toPublicRoom(room),
        });
        broadcastAll({
          type: 'rooms:list',
          rooms: getPublicRoomList(),
        });
        return;
      }

      if (type === 'room:end') {
        closeHostedRoom(peer, 'ended');
        return;
      }

      if (type === 'room:join') {
        const streamId = sanitizeText(msg.streamId, 128);
        const room = rooms.get(streamId);
        if (!room) {
          sendJson(ws, { type: 'room:error', streamId, message: 'This live broadcast has ended or does not exist.' });
          return;
        }
        if (room.privacy === 'private' && room.inviteCodeHash) {
          const suppliedCode = sanitizeText(msg.inviteCode, 32);
          if (!suppliedCode || !timingSafeMatch(suppliedCode, room.inviteCodeHash)) {
            sendJson(ws, { type: 'room:error', streamId, code: 'INVITE_REQUIRED', message: 'Enter the valid invite code to watch this private stream.' });
            return;
          }
        }

        if (peer.watchingRoomId && peer.watchingRoomId !== streamId) {
          removeViewerFromRoom(peer);
        }

        if (room.hostPeerId !== peer.peerId) {
          room.viewers.set(peer.peerId, {
            peerId: peer.peerId,
            userId: peer.userId,
            displayName: sanitizeText(msg.displayName, 60) || peer.displayName,
            joinedAt: Date.now(),
          });
          peer.watchingRoomId = streamId;
        }

        sendJson(ws, {
          type: 'room:joined',
          room: toPublicRoom(room),
          chatHistory: room.chatHistory,
          isHost: room.hostPeerId === peer.peerId,
        });

        if (room.hostPeerId !== peer.peerId) {
          const hostPeer = peers.get(room.hostPeerId);
          if (hostPeer) {
            sendJson(hostPeer.ws, {
              type: 'webrtc:viewer-joined',
              streamId,
              viewerPeerId: peer.peerId,
              viewerName: peer.displayName,
            });
          }
        }

        broadcastRoom(room, {
          type: 'room:stats',
          streamId,
          viewerCount: room.viewers.size,
          likesCount: room.likesCount,
        });
        broadcastAll({
          type: 'rooms:list',
          rooms: getPublicRoomList(),
        });
        return;
      }

      if (type === 'room:leave') {
        removeViewerFromRoom(peer);
        return;
      }

      if (type === 'webrtc:offer') {
        const streamId = sanitizeText(msg.streamId, 128);
        const targetPeerId = sanitizeText(msg.targetPeerId, 128);
        const room = rooms.get(streamId);
        if (!room || room.hostPeerId !== peer.peerId) return;
        const target = peers.get(targetPeerId);
        if (!target || target.watchingRoomId !== streamId) return;
        sendJson(target.ws, {
          type: 'webrtc:offer',
          streamId,
          fromPeerId: peer.peerId,
          sdp: msg.sdp,
        });
        return;
      }

      if (type === 'webrtc:answer') {
        const streamId = sanitizeText(msg.streamId, 128);
        const room = rooms.get(streamId);
        if (!room || !room.viewers.has(peer.peerId)) return;
        const host = peers.get(room.hostPeerId);
        if (!host) return;
        sendJson(host.ws, {
          type: 'webrtc:answer',
          streamId,
          fromPeerId: peer.peerId,
          sdp: msg.sdp,
        });
        return;
      }

      if (type === 'webrtc:ice-candidate') {
        const streamId = sanitizeText(msg.streamId, 128);
        const targetPeerId = sanitizeText(msg.targetPeerId, 128);
        const room = rooms.get(streamId);
        if (!room) return;
        const isHost = room.hostPeerId === peer.peerId;
        const isViewer = room.viewers.has(peer.peerId);
        if (!isHost && !isViewer) return;

        const targetId = isHost ? targetPeerId : room.hostPeerId;
        const target = peers.get(targetId);
        if (!target) return;
        sendJson(target.ws, {
          type: 'webrtc:ice-candidate',
          streamId,
          fromPeerId: peer.peerId,
          candidate: msg.candidate,
        });
        return;
      }

      if (type === 'chat:send') {
        const streamId = sanitizeText(msg.streamId, 128);
        const room = rooms.get(streamId);
        if (!room || !room.allowChat) return;
        const isMember = room.hostPeerId === peer.peerId || room.viewers.has(peer.peerId);
        if (!isMember) return;
        const now = Date.now();
        if (now - peer.lastChatAt < 350) return;
        const text = sanitizeText(msg.text, 300);
        if (!text) return;
        peer.lastChatAt = now;

        const chatMsg: ChatMessage = {
          id: crypto.randomUUID(),
          senderId: peer.userId,
          senderName: sanitizeText(msg.senderName, 60) || peer.displayName,
          senderPhoto: sanitizeUrl(msg.senderPhoto || peer.photoURL),
          text,
          createdAt: now,
          isHost: room.hostPeerId === peer.peerId,
        };
        room.chatHistory.push(chatMsg);
        if (room.chatHistory.length > 100) {
          room.chatHistory.splice(0, room.chatHistory.length - 100);
        }
        broadcastRoom(room, {
          type: 'chat:message',
          streamId,
          message: chatMsg,
        });
        return;
      }

      if (type === 'chat:delete') {
        const streamId = sanitizeText(msg.streamId, 128);
        const messageId = sanitizeText(msg.messageId, 128);
        const room = rooms.get(streamId);
        if (!room) return;
        const idx = room.chatHistory.findIndex((m) => m.id === messageId);
        if (idx === -1) return;
        const target = room.chatHistory[idx];
        if (room.hostPeerId === peer.peerId || target.senderId === peer.userId) {
          room.chatHistory.splice(idx, 1);
          broadcastRoom(room, {
            type: 'chat:deleted',
            streamId,
            messageId,
          });
        }
        return;
      }

      if (type === 'reaction:send') {
        const streamId = sanitizeText(msg.streamId, 128);
        const room = rooms.get(streamId);
        if (!room) return;
        if (room.hostPeerId !== peer.peerId && !room.viewers.has(peer.peerId)) return;
        const allowedKinds = new Set(['heart', 'fire', 'trophy', 'goal']);
        const kind = typeof msg.kind === 'string' && allowedKinds.has(msg.kind) ? msg.kind : 'heart';
        room.likesCount += 1;
        broadcastRoom(room, {
          type: 'reaction:burst',
          streamId,
          kind,
          likesCount: room.likesCount,
          viewerCount: room.viewers.size,
        });
      }
    });

    ws.on('close', () => {
      removeViewerFromRoom(peer);
      closeHostedRoom(peer, 'disconnected');
      peers.delete(peerId);
    });
  });

  const heartbeat = setInterval(() => {
    for (const peer of peers.values()) {
      if (!peer.isAlive) {
        peer.ws.terminate();
        continue;
      }
      peer.isAlive = false;
      peer.ws.ping();
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LEGA GAMING LIVE server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
