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

// Chrome resolves this single relative folder against the user's download root.
export function matchFolder(match, teams, rows, started, token = crypto.randomUUID()) {
  const clean = name => {
    try { return filename(name).replace(/\s+/g,' ').slice(0,34).trim(); }
    catch { return ''; }
  };
  const pair = teams.map(clean).filter(Boolean);
  const label = pair.length === 2 && pair[0].toLowerCase() !== pair[1].toLowerCase()
    ? pair.join(' vs ')
    : (clean(rows[0]?.name) || 'Match') + ' lobby ' + match.split('-')[1];
  const d = new Date(started);
  const pad = v => String(v).padStart(2,'0');
  const date = [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
  const time = [d.getHours(),d.getMinutes(),d.getSeconds()].map(pad).join('-');
  return label + ' - ' + date + ' ' + time + ' ' + token.slice(0,6);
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

export async function readImage(url, allowVector = false) {
  const response = await fetch(url, {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const limit = 16 * 1024 * 1024;
  if (+response.headers.get('content-length') > limit) throw new Error('image over 16 MB');
  const blob = await response.blob();
  if (blob.size > limit) throw new Error('image over 16 MB');
  // Only static SVG artwork from allowlisted HLTV image paths is accepted.
  // Keep its original bytes. Reject active content and external references.
  if (allowVector && (blob.type.includes('svg') || /\.svg(?:\?|$)/i.test(url))) {
    const xml = (await blob.text()).replace(/<!--[\s\S]*?-->/g,'').trim().replace(/^<\?xml\s+[^?]*\?>\s*/i,'');
    if (/^<svg[\s>]/i.test(xml)) {
      if (!/(?:<\/svg\s*>|\/>)\s*$/i.test(xml)) throw new Error('incomplete SVG');
      const tags = xml.matchAll(/<\s*([\w:-]+)/g);
      for (const [,tag] of tags) {
        if (!/^(?:svg|g|path|circle|ellipse|line|rect|polygon|polyline|use|defs|style|title|desc|metadata|symbol|text|tspan|linearGradient|radialGradient|stop|pattern|clipPath|mask|filter|fe[A-Za-z]+)$/i.test(tag))
          throw new Error('unsupported SVG element');
      }
      if (/<[?!]|<\s*[\w-]+:|<\s*(?:script|foreignObject|a|iframe|image|animate\w*|set|embed|object|audio|video)\b|\s(?:on\w+|xml:base)\s*=|(?:href|src)\s*=\s*["'](?!#)|@import|url\s*\(\s*["']?(?!#|["']#)|&#|javascript:/i.test(xml))
        throw new Error('unsupported SVG content');
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error('image read failed'));
        reader.readAsDataURL(blob.slice(0,blob.size,'image/svg+xml'));
      });
      return {data,ext:'svg'};
    }
  }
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
  return { data, ext, width, height };
}

export async function getAvatar(sources) {
  let reason = 'no custom avatar';
  for (const url of candidates(sources)) {
    try { return await readImage(url); }
    catch (e) { reason = e.name === 'TimeoutError' ? 'CDN timeout' : e.message; }
  }
  throw new Error(reason);
}
