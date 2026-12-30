import { BLUEPRINT_LIMITS } from '../types';

export function extractYouTubeVideoId(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return id.slice(0, BLUEPRINT_LIMITS.youtubeIdMax);
    }

    if (host.endsWith('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v.slice(0, BLUEPRINT_LIMITS.youtubeIdMax);

      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) =>
        ['embed', 'shorts', 'live', 'v'].includes(p),
      );
      if (markerIdx !== -1 && parts[markerIdx + 1]) {
        return parts[markerIdx + 1].slice(0, BLUEPRINT_LIMITS.youtubeIdMax);
      }
    }
  } catch {
    return '';
  }
  return '';
}

export function buildTaskTargetKey(
  type: 'views' | 'likes' | 'subs',
  rawUrl: string,
  youtubeId?: string,
): string {
  const cleanId = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 96);

  const videoId = youtubeId?.trim() || extractYouTubeVideoId(rawUrl);
  if (type !== 'subs' && videoId) {
    return `${type}_v_${cleanId(videoId)}`.slice(0, 120);
  }

  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);

    if (host.endsWith('youtube.com') && parts.length > 0) {
      if (parts[0].startsWith('@')) {
        return `${type}_h_${cleanId(parts[0].slice(1))}`.slice(0, 120);
      }
      if (['channel', 'c', 'user'].includes(parts[0].toLowerCase()) && parts[1]) {
        return `${type}_${parts[0].toLowerCase()}_${cleanId(parts[1])}`.slice(0, 120);
      }
      if (parts[0].toLowerCase() === 'watch' && parsed.searchParams.get('v')) {
        return `${type}_v_${cleanId(parsed.searchParams.get('v') ?? '')}`.slice(0, 120);
      }
      return `${type}_p_${cleanId(parts.join('_'))}`.slice(0, 120);
    }

    if (host === 'youtu.be' && parts[0]) {
      return `${type}_v_${cleanId(parts[0])}`.slice(0, 120);
    }
  } catch {
    // Fallback below
  }

  if (videoId) {
    return `${type}_v_${cleanId(videoId)}`.slice(0, 120);
  }
  return `${type}_u_${cleanId(rawUrl)}`.slice(0, 120);
}

export function sanitizeCampaignUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const withScheme =
    trimmed.startsWith('http://')
      ? trimmed.replace('http://', 'https://')
      : trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, BLUEPRINT_LIMITS.campaignUrlMax);
  } catch {
    return '';
  }
}

export function isValidYouTubeUrl(url: string): boolean {
  if (!url || !BLUEPRINT_LIMITS.urlPattern.test(url)) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    return host === 'youtu.be' || host.endsWith('youtube.com');
  } catch {
    return false;
  }
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLast7DateKeys(): { dateKey: string; label: string }[] {
  const dayNames = [
    'الأحد',
    'الاثنين',
    'الثلاثاء',
    'الأربعاء',
    'الخميس',
    'الجمعة',
    'السبت',
  ];
  const result: { dateKey: string; label: string }[] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    result.push({
      dateKey: getLocalDateKey(d),
      label: i === 0 ? 'اليوم' : dayNames[d.getDay()],
    });
  }
  return result;
}

export function generateReferralCode(uid: string): string {
  const cleaned = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const padded = (cleaned + 'YOUTUX00').slice(0, 8);
  return padded;
}

export function truncate(text: string, maxLen: number): string {
  return text.trim().slice(0, maxLen);
}

export function formatNumber(num: number): string {
  return new Intl.NumberFormat('en-US').format(num);
}

export function formatDateTime(ts: Date | null | undefined): string {
  if (!ts) return 'الآن';
  return new Intl.DateTimeFormat('ar-EG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts);
}
