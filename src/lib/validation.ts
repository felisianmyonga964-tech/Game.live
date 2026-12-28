import type { GameTitle, StreamPrivacy } from '../types.ts';

export const ADMIN_BOOTSTRAP_EMAIL = 'egeboy46@gmail.com';

export const LIMITS = {
  usernameMin: 2,
  usernameMax: 32,
  displayNameMax: 60,
  bioMax: 240,
  streamTitleMax: 120,
  inviteCodeMin: 4,
  inviteCodeMax: 32,
  postContentMax: 1200,
  matchSummaryMax: 120,
  commentMax: 500,
  playerNameMax: 50,
  teamNameMax: 40,
  tournamentTitleMax: 80,
  tournamentDescMax: 400,
  entryFeeMax: 40,
  reportReasonMax: 80,
  reportDetailsMax: 400,
  urlMax: 500,
};

export const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;

export function sanitizeUsername(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '').slice(0, LIMITS.usernameMax);
  if (cleaned.length >= LIMITS.usernameMin) return cleaned;
  return `player_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim().slice(0, LIMITS.urlMax);
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed;
  }
  return '';
}

export function clipText(input: string, maxLen: number): string {
  return input.trim().slice(0, maxLen);
}

export function isValidGame(val: string): val is GameTitle {
  return ['eFootball', 'EA SPORTS FC', 'FC Mobile', 'FIFA Mods', 'Other'].includes(val);
}

export function isValidPrivacy(val: string): val is StreamPrivacy {
  return ['public', 'followers', 'private'].includes(val);
}

export function makeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${random}`;
}

export function formatRelativeTime(msOrSeconds: number | null | undefined): string {
  if (!msOrSeconds) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - msOrSeconds) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function teamInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'FC';
  if (parts.length === 1) return parts[0].slice(0, 3).toUpperCase();
  return (parts[0][0] + parts[1][0] + (parts[2]?.[0] || '')).toUpperCase().slice(0, 3);
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadMediaFile(
  file: File,
): Promise<{ url: string; mediaType: 'image' | 'video' }> {
  const dataBase64 = await readFileAsDataUrl(file);
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mimeType: file.type,
      dataBase64,
    }),
  });
  const data = (await res.json()) as { url?: string; mediaType?: 'image' | 'video'; error?: string };
  if (!res.ok || !data.url || !data.mediaType) {
    throw new Error(data.error || 'Upload failed.');
  }
  return { url: data.url, mediaType: data.mediaType };
}

export function parseFirestoreError(err: unknown): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      return err.message;
    }
  }
  return 'Something went wrong. Please try again.';
}
