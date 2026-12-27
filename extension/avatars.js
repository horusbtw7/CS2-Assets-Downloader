const servers = new Set(['distribution.faceit-cdn.net', 'assets.faceit-cdn.net']);

export function matchId(input) {
  try {
    const url = new URL(input);
    if (!['https://www.faceit.com', 'https://faceit.com'].includes(url.origin)) return;
    return url.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?cs2\/room\/(\d+-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\/scoreboard\/?$/i)?.[1].toLowerCase();
  } catch { return; }
}

export function filename(name) {
  const stem = name.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_')
    .slice(0, 80).replace(/^[. ]+|[. ]+$/g, '');
  if (!stem) throw new Error('invalid nickname');
  return /^(con|nul|aux|prn|com\d|lpt\d)(\.|$)/i.test(stem) ? '_' + stem : stem;
}

export function lobbyFolder(match, teams = [], rows = []) {
  const shortId = match.match(/^\d+-([\da-f]{8})/i)?.[1] || match.slice(-8);
  const clean = s => {
    try {
      return filename(s).replace(/\s+/g, '_').replace(/_+/g, '_').slice(0, 32).replace(/[. ]+$/g, '');
    } catch { return ''; }
  };
  const validTeams = (Array.isArray(teams) ? teams : []).map(clean).filter(Boolean);
  if (validTeams.length === 2 && validTeams[0].toLowerCase() !== validTeams[1].toLowerCase()) {
    return 'FACEIT/' + validTeams[0] + '_vs_' + validTeams[1] + '_' + shortId;
  }
  const first = rows?.[0]?.name ? clean(rows[0].name) : '';
  return 'FACEIT/' + (first ? first + '_lobby_' + shortId : 'lobby_' + shortId);
}

// Strip CDN resize parameters first. Keep the largest advertised variant as a fallback.
export function candidates(sources) {
  const originals = new Set(), variants = new Set();
  for (const source of sources) {
    try {
      let u = new URL(source);
      if (['https://www.faceit.com','https://faceit.com'].includes(u.origin) && u.pathname === '/_next/image')
        u = new URL(u.searchParams.get('url'));
      if (u.protocol !== 'https:' || u.port || u.username || u.password || !servers.has(u.hostname)) continue;
      const path = u.pathname;
      if (!/^\/(?:images|avatars|users_avatars)\/[a-z0-9_.\/-]+$/i.test(path) ||
          /(?:default|placeholder|no[-_]?avatar|badge|frame|rank|logo|\.svg$)/i.test(path)) continue;
      u.hash = '';
      if (u.search) variants.add(u.href);
      u.search = '';
      originals.add(u.href);
    } catch { /* skip malformed or relative input */ }
  }
  return [...originals, ...variants].slice(0, 6);
}

function format(bytes) {
  const ascii = String.fromCharCode(...bytes);
  if (ascii.startsWith('\xff\xd8\xff')) return 'jpg';
  if (ascii.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
  if (/^GIF8[79]a/.test(ascii)) return 'gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8,12) === 'WEBP') return 'webp';
  if (/^ftypavi[fs]/.test(ascii.slice(4))) return 'avif';
  throw new Error('invalid image');
}

async function readImage(url) {
  const response = await fetch(url, {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const limit = 16 * 1024 * 1024;
  if (+response.headers.get('content-length') > limit) throw new Error('image over 16 MB');
  const blob = await response.blob();
  if (blob.size > limit) throw new Error('image over 16 MB');
  const ext = format(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
  const bitmap = await createImageBitmap(blob).catch(() => { throw new Error('unreadable image'); });
  const {width,height} = bitmap;
  bitmap.close();
  if (Math.min(width,height) < 8) throw new Error('empty avatar');
  // Keep the exact verified bytes. Service workers cannot create blob URLs.
  const mime = 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('image read failed'));
    reader.readAsDataURL(blob.slice(0, blob.size, mime));
  });
  return { data, ext };
}

export async function getAvatar(sources) {
  let reason = 'no custom avatar';
  for (const url of candidates(sources)) {
    try { return await readImage(url); }
    catch (e) { reason = e.name === 'TimeoutError' ? 'CDN timeout' : e.message; }
  }
  throw new Error(reason);
}
