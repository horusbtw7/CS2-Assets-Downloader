import {readImage} from './avatars.js';

export function hltvId(input) {
  try {
    const url = new URL(input);
    if (!['https://www.hltv.org','https://hltv.org'].includes(url.origin)) return;
    const id = url.pathname.match(/^\/matches\/(\d+)(?:\/[^/]+)?\/?$/)?.[1];
    if (id) return 'hltv-' + id;
  } catch { return; }
}

// Executed in the active match tab. Keep all DOM helpers self-contained.
export async function readHLTV(match) {
  const text = el => el?.textContent.trim() || '';
  const isFlag = img => /\/flags\//i.test(img.src || img.dataset.src || '') || img.classList.contains('flag');
  function sources(img) {
    if (!img) return [];
    const set = (img.srcset || img.dataset.srcset || '').split(',')
      .map(s => s.trim().split(/\s+/)).sort((a,b) => parseFloat(b[1]) - parseFloat(a[1]));
    return [...new Set([img.dataset.original, img.dataset.lazySrc, ...set.map(v => v[0]), img.dataset.src, img.currentSrc, img.src]
      .filter(Boolean).map(s => { try { return new URL(s, location.href).href; } catch { return ''; } }))];
  }
  // A match header can advertise a larger version of the same asset. Match
  // the precise logo path, never a team label or a different theme's artwork.
  const variants = new Map();
  for (const img of document.images) {
    for (const source of sources(img)) {
      const url = new URL(source);
      if (url.hostname !== 'img-cdn.hltv.org' || !/^\/(?:teamlogo|playerbodyshot|playerimages?|playerportrait|playerphoto)\//i.test(url.pathname)) continue;
      const list = variants.get(url.pathname) || [];
      list.push(url);
      variants.set(url.pathname,list);
    }
  }
  function bestSources(list) {
    const versions = list.flatMap(value => variants.get(new URL(value).pathname) || []);
    const width = url => Number(url.searchParams.get('w') || url.searchParams.get('h')) || Infinity;
    versions.sort((a,b)=>width(b)-width(a));
    return [...new Set([...versions.map(url=>url.href), ...list])];
  }
  function flagCopy(img) {
    // Preserve a loaded, same-origin flag if a second CDN request is unavailable.
    if (!img?.complete || !img.naturalWidth || img.naturalWidth > 1024 || img.naturalHeight > 1024) return;
    try {
      const url = new URL(img.currentSrc || img.src);
      if (url.origin !== location.origin || !url.pathname.startsWith('/img/static/flags/')) return;
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img,0,0);
      return canvas.toDataURL();
    } catch { return; }
  }
  function playerId(el) {
    const anchor = el?.matches('a[href]') ? el : el?.querySelector('a[href*="/player/"],a[href*="/players/"]');
    const id = el?.dataset.playerId || el?.querySelector('[data-player-id]')?.dataset.playerId ||
      anchor?.pathname.match(/\/players?\/(\d+)(?:\/|$)/)?.[1];
    return /^\d+$/.test(id) ? id : '';
  }

  // HLTV can put portraits in one row and linked nicknames in the next.
  // Pair only inside that lineup column, then join to stats by ID or name.
  function lineup() {
    const people = [];
    function add(photo, label) {
      const found = new Set();
      const inspect = raw => {
        if (!raw) return;
        try {
          const u = new URL(raw,location.href);
          if (u.origin === 'https://img-cdn.hltv.org' && /^\/(?:playerbodyshot|playerimages?|playerportrait|playerphoto)\//i.test(u.pathname)
              && !/placeholder|silhouette|unknown|default/i.test(u.pathname)) found.add(u.href);
        } catch { /* Ignore missing images. */ }
      };
      for (const el of [photo,...photo.querySelectorAll('img,source,[style],[data-src],[data-bg],.player-image,.playerImage,.player-photo,.playerPhoto,.bodyshot')]) {
        for (const src of sources(el)) inspect(src);
        inspect(el.dataset.bg);
        inspect(el.dataset.image);
        inspect(el.dataset.background);
        inspect(el.dataset.backgroundImage);
        const style = getComputedStyle(el).backgroundImage;
        for (const m of style.matchAll(/url\(["']?([^"')]+)["']?\)/g)) inspect(m[1]);
      }
      if (!found.size) return;
      const id = playerId(photo) || playerId(label);
      const nick = text(label.querySelector('.text-ellipsis,.player-nick,.nickname,.nick')) ||
        text(label.querySelector('a[href*="/player/"],a[href*="/players/"]')) || label.dataset.nickname || text(label);
      if (!id && !nick) return;
      const list = [...found];
      list.sort((a,b)=>Number(b.includes('/playerbodyshot/'))-Number(a.includes('/playerbodyshot/')));
      people.push({id,nick:nick.trim().toLowerCase(),sources:list});
    }
    for (const table of document.querySelectorAll('div.players table,.lineup table,.lineups table,#lineups table,table.players,table.lineup')) {
      const rows = [...table.rows];
      const labels = rows.findLast(r=>r.querySelector('.flagAlign,[data-player-id],a[href*="/player/"],a[href*="/players/"]'));
      if (!labels) continue;
      for (const row of rows) {
        for (const [i,cell] of [...row.cells].entries()) {
          if (labels.cells[i] && labels.cells.length===row.cells.length) add(cell,labels.cells[i]);
        }
      }
    }
    for (const cell of document.querySelectorAll(':is(.lineup,.lineups,#lineups,.players) :is([data-player-id],a[href*="/player/"],.player-card,.lineup-player)')) {
      if (!cell.closest('table')) add(cell,cell);
    }
    return player => {
      const byId = player.playerId ? people.filter(p=>p.id===player.playerId) : [];
      const matches = byId.length ? byId : people.filter(p=>
        (!player.playerId || !p.id) && p.nick===player.name.toLowerCase());
      const ids = new Set(matches.map(p=>p.id).filter(Boolean));
      if (ids.size>1) return [];
      return bestSources(matches.flatMap(p=>p.sources));
    };
  }

  function parse(table) {
    const header = table.rows[0];
    if (!header || !/\b(?:K-D|K\/D|ADR|KAST|Rating)\b/i.test([...header.cells].slice(1).map(text).join(' '))) return;
    const first = header.cells[0];
    if (!first) return;
    const link = first.querySelector('a[href*="/team/"],a[href*="/stats/teams/"]');
    const logos = [...first.querySelectorAll('img')].filter(img => !isFlag(img) &&
      sources(img).some(src => /\/(?:teamlogo|teamlogos|team)\/|\/logo\//i.test(src)));
    const logo = logos.find(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') ||
      logos.find(el => getComputedStyle(el).display !== 'none') || (logos.length === 1 ? logos[0] : null);
    const team = text(link) || logo?.alt || text(first);
    if (!team || (!link && !logo) || team.length > 80) return;
    const players = [];
    for (const row of [...table.rows].slice(1)) {
      const cell = row.cells[0];
      const player = cell?.querySelector('a[href*="/player/"],a[href*="/players/"]');
      if (!player) continue;
      const flag = [...cell.querySelectorAll('img')].find(isFlag);
      const name = text(player).match(/['‘]([^'’]+)['’]/)?.[1] ||
        text(player.querySelector('.player-nick,.nick,.nickname,.player-short,b,strong')).replace(/^['‘]|['’]$/g,'') ||
        text(player).split(/\s+/).pop();
      if (!name || name.length > 80 || players.some(p => p.name === name)) continue;
      players.push({kind:'flag',name,team,playerId:playerId(player) || playerId(cell),country:flag?.title || flag?.alt || '',sources:sources(flag),backup:flagCopy(flag)});
    }
    if (players.length < 5 || players.length > 10) return;
    const hints = [];
    for (let p=table; p && p!==document.body; p=p.parentElement) {
      hints.push([p.id,p.className,p.dataset.map,p.dataset.mapId,p.dataset.side].join(' '));
      if (p.matches('#match-stats,.matchstats,.match-stats')) break;
    }
    const context = hints.join(' ').toLowerCase();
    if (!/(?:match[-_]?stats|stats[-_]?table|stats[-_]?content|all[-_]?content|totalstats)/.test(context)) return;
    if (/\b(?:ctstats|tstats|ct-only|t-only|counter-terrorist|terrorist)\b/.test(context)) return;
    const all = /(?:^|[\s_-])(?:all|allmaps|all-maps|overall)(?:$|[\s_-])/.test(context);
    const perMap = /(?:^|[\s_-])(?:map\d+|ancient|anubis|mirage|inferno|nuke|dust2|overpass|train|cache|vertigo|tuscan|cobblestone)(?:$|[\s_-])/.test(context);
    if (!all && perMap) return;
    const rank = (all ? 8 : 0) + (/\btotalstats\b/.test(context) ? 4 : 0) +
      (/\b(?:stats-content|match-stats|matchstats)\b/.test(context) ? 2 : 0);
    return {team,rank,logo:{kind:'logo',name:team,team,sources:bestSources(sources(logo))},players};
  }
  for (let attempt=0; attempt<6; attempt++) {
    if (location.pathname.split('/')[2] !== match.slice(5)) return {error:'The match changed. Refresh the roster.'};
    const groups = new Map();
    for (const table of document.querySelectorAll('table')) {
      const group = parse(table);
      if (!group) continue;
      const old = groups.get(group.team);
      if (!old || group.rank > old.rank) groups.set(group.team,group);
    }
    const ranked = [...groups.values()].sort((a,b)=>b.rank-a.rank);
    const top = ranked.filter(g=>g.rank===ranked[0].rank);
    if (top.length===2) {
      const portraitFor = lineup();
      const rows = top.flatMap(g=>[g.logo,...g.players.flatMap(flag=>[
        {kind:'portrait',name:flag.name,team:flag.team,sources:portraitFor(flag)},flag
      ])]);
      // Stable, unique IDs even when teams share a player nickname or country.
      rows.forEach(r=>{ r.id=JSON.stringify([r.kind,r.team,r.name]); });
      return {teams:top.map(g=>g.team),rows};
    }
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  return {error:'No complete match stats found. Open Match stats → All maps, choose Both and refresh once both teams appear.'};
}

export function hltvSources(row) {
  const list = new Set();
  for (const value of row.sources) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.port || url.username || url.password) continue;
      if (row.kind === 'flag') {
        if (!['www.hltv.org','hltv.org','img-cdn.hltv.org'].includes(url.hostname) ||
            !/^\/img\/static\/flags\/(?:[\w-]+\/)*[\w-]+\.(?:gif|png|svg|webp)$/i.test(url.pathname)) continue;
      } else if (row.kind === 'portrait') {
        if (url.hostname !== 'img-cdn.hltv.org' ||
            !/^\/(?:playerbodyshot|playerimages?|playerportrait|playerphoto)\/[\w./-]+\.(?:png|webp|jpe?g|avif)$/i.test(url.pathname)) continue;
        // Strip the lineup crop, background and sizing together. If the CDN
        // needs its signature, fall back to the exact advertised source.
        list.add(url.origin + url.pathname);
      } else {
        if (url.hostname !== 'img-cdn.hltv.org' ||
            !/^\/(?:teamlogo|teamlogos|team|logo)\/[\w./-]+\.(?:png|svg|webp|jpg|jpeg|gif)$/i.test(url.pathname)) continue;
        if (url.searchParams.has('w') || url.searchParams.has('h')) {
          const original = new URL(url);
          original.searchParams.delete('w');
          original.searchParams.delete('h');
          list.add(url.origin + url.pathname);
          list.add(original.href);
        }
      }
      list.add(url.href);
    } catch { /* Skip malformed URLs. */ }
  }
  return [...list].slice(0,5);
}

export async function getHLTV(row) {
  let reason = row.kind + ' unavailable';
  for (const url of hltvSources(row)) {
    try { return await readImage(url, row.kind !== 'portrait'); } catch (e) { reason=e.message; }
  }
  if (row.kind === 'flag' && row.backup?.startsWith('data:image/png;base64,')) return readImage(row.backup);
  throw new Error(reason);
}
