// Injected into the top frame's isolated world only on a toolbar click.
export async function readScoreboard(match) {
  function player(cell) {
    const link = cell.querySelector('a[href*="/players/"]');
    const linked = link?.pathname.match(/\/players\/([^/]+)/i)?.[1];
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    const pieces = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!n.parentElement.closest('svg,script,style,[hidden],[aria-hidden="true"]')) {
        const s = n.nodeValue.trim();
        if (s) pieces.push(s);
      }
    }
    // A status badge such as KICKED must never become part of the filename.
    const name = (linked ? decodeURIComponent(linked) : pieces[0] || '')
      .replace(/\s+(?:kicked|left|disconnected|leaver|banned)$/i, '').trim();

    const avatar = [...cell.querySelectorAll('img')].find(img => {
      const label = (img.alt || img.getAttribute('aria-label') || img.title).trim();
      return /^(?:player\s+)?avatar$/i.test(label) ||
        (name && label.replace(/['’]s\s+avatar$/i, '').toLowerCase() === name.toLowerCase());
    }) || cell.querySelector(
      'img[data-testid="avatar"], [data-testid="avatar"] img[alt=""], img[alt=""][src*="/avatars/"], img[alt=""][src*="/users_avatars/"]');
    if (!avatar) return { name, sources: [] };
    const set = (avatar.srcset || avatar.dataset.srcset || '').split(/,\s*(?=https?:|\/)/)
      .map(part => part.trim().split(/\s+/)).sort((a,b) => (parseFloat(b[1])||0) - (parseFloat(a[1])||0));
    const sources = [avatar.dataset.original, ...set.map(([url]) => url),
      avatar.dataset.src, avatar.getAttribute('src'), avatar.currentSrc];
    return { name, sources: [...new Set(sources.filter(Boolean).map(src => {
      try { return new URL(src, location.href).href; } catch { return ''; }
    }))].filter(src => src.startsWith('https:')) };
  }

  function teamName(table) {
    let node = table;
    for (let depth = 0; depth < 3 && node; depth++, node = node.parentElement) {
      let prev = node.previousElementSibling;
      for (let hops = 0; hops < 2 && prev; hops++, prev = prev.previousElementSibling) {
        if (prev.matches?.('table,[role="table"],[role="grid"]') ||
            prev.querySelector?.('table,[role="table"],[role="grid"]')) break;
        const walker = document.createTreeWalker(prev, NodeFilter.SHOW_TEXT);
        const parts = [];
        while (walker.nextNode()) {
          const t = walker.currentNode;
          if (t.parentElement.closest('svg,script,style,button,[hidden],[aria-hidden="true"]')) continue;
          const s = t.nodeValue.trim();
          if (s) parts.push(s);
        }
        if (!parts.length) continue;
        const explicit = parts.find(p => /^team_[A-Za-z0-9._-]+$/i.test(p));
        if (explicit) return explicit;
        const teamLink = prev.querySelector?.('a[href*="/teams/"]')?.textContent.trim();
        if (teamLink) return teamLink;
        if (parts.some(p => /\b(?:most kills|most damage|first kills|views)\b/i.test(p))) continue;
        const heading = prev.querySelector?.('h1,h2,h3,h4,h5,h6,[role="heading"]')?.textContent.trim();
        if (heading && !/^(?:general|advanced|entry|trade|clutch|team avg|stats?|scoreboard)$/i.test(heading))
          return heading;
        if (parts.some(p => /\bteam avg\b/i.test(p))) {
          const clean = parts.find(p => p.length >= 2 && p.length <= 40 &&
            !/^(?:general|advanced|entry|trade|clutch|all|t|ct|sort by\b|team avg\b|avg\b|elo\b|kast\b|rating\b|\d[\d.,:%/-]*$)/i.test(p));
          if (clean) return clean;
        }
      }
    }
    return '';
  }

  // Associate scores only when each team has an explicitly labelled score.
  // Kills, ratings, map counts and the table order are not a scoreboard.
  function teamScores(teams) {
    if (teams.length !== 2 || !teams.every(Boolean) || teams[0] === teams[1]) return;
    const scores = teams.map(team => {
      const values = new Set();
      for (const el of document.querySelectorAll('[data-testid="team-score"], [data-testid="round-score"], [aria-label="Team score" i]')) {
        if (!el.getClientRects().length || el.closest('table,[role="table"]')) continue;
        const score = el.innerText.trim();
        if (!/^\d{1,2}$/.test(score)) continue;
        const block = el.closest('[data-team],section,header') || el.parentElement;
        const names = block.innerText.split(/\s*\n\s*/);
        const matches = teams.filter(name => block.dataset.team === name || names.includes(name));
        if (matches.length === 1 && matches[0] === team) values.add(score);
      }
      return values.size === 1 ? [...values][0] : undefined;
    });
    if (scores.every(s => s !== undefined)) return scores;
  }

  // Only first cells of stat rows qualify. The team summary, header, highlight
  // cards and off-table profiles can all have the very same avatar markup.
  function scan() {
    const groups = [];
    const teams = [];
    for (const table of document.querySelectorAll('table,[role="table"],[role="grid"]')) {
      if (!table.getClientRects().length) continue;
      const headers = [...table.querySelectorAll('th,[role="columnheader"]')]
        .map(h => h.innerText.trim().toUpperCase());
      const stats = headers.filter(h => /^(K|D|A|ADR|K\/D|K\/R|HS|HS %|KAST|MVP[S]?|RATING|SWING)$/.test(h));
      if (stats.length < 2 && !(headers[0] === 'PLAYER' && headers.includes('RANK'))) continue;
      const rows = [];
      for (const row of table.querySelectorAll('tr,[role="row"]')) {
        if (!row.getClientRects().length || row.closest('table,[role="table"],[role="grid"]') !== table) continue;
        const cells = row.querySelectorAll(':scope > td,:scope > [role="cell"],:scope > [role="gridcell"]');
        if (cells.length >= 3) rows.push(player(cells[0]));
      }
      if (rows.length) {
        groups.push(rows);
        teams.push(teamName(table));
      }
    }
    return { groups, teams };
  }

  let groups = [];
  for (let pass = 0; pass < 17; pass++) {
    if (!location.pathname.toLowerCase().endsWith('/' + match + '/scoreboard') &&
        !location.pathname.toLowerCase().endsWith('/' + match + '/scoreboard/'))
      return { error: 'The match changed. Open its scoreboard and click again.' };
    const result = scan();
    groups = result.groups;
    const rows = groups.flat();
    const valid = groups.length === 1 && rows.length === 10 ||
      groups.length === 2 && groups.every(team => team.length === 5);
    if (valid && rows.every(p => p.name) && new Set(rows.map(p => p.name.toLowerCase())).size === 10) {
      if (pass >= 5 || rows.every(p => p.sources.length)) {
        const teams = groups.length === 2 ? result.teams : [];
        return { rows, teams, scores: teamScores(teams) };
      }
    }
    if (pass < 16) await new Promise(resolve => setTimeout(resolve, 300));
  }
  return { error: 'Could not identify 10 distinct players. Try General → Sort by team once both teams load.' };
}
