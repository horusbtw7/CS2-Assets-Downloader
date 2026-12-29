import {hltvId, readHLTV, getHLTV} from './hltv.js';
import {readScoreboard} from './scoreboard.js';
import {filename, matchFolder, matchId, getAvatar} from './avatars.js';

// Only lightweight job status lives here. No roster or image is persisted.
const jobs = new Map();

async function badge(tabId, text, title, color = '#24654B') {
  await Promise.all([
    chrome.action.setBadgeBackgroundColor({tabId, color}),
    chrome.action.setBadgeText({tabId, text}),
    chrome.action.setTitle({tabId, title})
  ]).catch(() => {}); // The source tab can close during downloads.
}

async function save(stem, image, folder) {
  const id = await chrome.downloads.download({
    url: image.data, filename: folder + '/' + stem + '.' + image.ext,
    conflictAction: 'uniquify', saveAs: false
  });
  // A download ID only confirms Chrome queued it.
  for (let step = 0; step < 250; step++) {
    const [item] = await chrome.downloads.search({id});
    if (item?.state === 'complete') return id;
    if (!item || item.state === 'interrupted') throw new Error(item?.error || 'interrupted');
    await new Promise(resolve => setTimeout(resolve, 120));
  }
  throw new Error('pending in Chrome Downloads');
}

async function scan(tab, match) {
  const [frame] = await chrome.scripting.executeScript({
    target: {tabId:tab.id}, func: match.startsWith("hltv-") ? readHLTV : readScoreboard, args: [match]
  });
  if (!frame?.result?.rows) throw new Error(frame?.result?.error || 'Reload the scoreboard and try again.');
  return frame.result;
}

// Allocate names across the entire roster so subsets and retries agree.
function entries(rows) {
  const seen = new Set();
  return rows.map(player => {
    try {
      const base = (player.kind ? player.kind + 's/' : '') + filename(player.name);
      let stem = base;
      for (let n = 2; seen.has(stem.toLowerCase()); n++) stem = base + '_' + n;
      seen.add(stem.toLowerCase());
      return {player, stem};
    } catch (e) { return {player, error:e.message}; }
  });
}

async function run(tab, match, job, names) {
  await badge(tab.id, '…', 'Reading scoreboard', '#485263');
  const {rows, teams} = await scan(tab, match);
  const items = entries(rows).filter(({player}) => names.includes(player.id ?? player.name));
  if (items.length !== job.total) throw new Error('Players changed. Refresh the roster and select again.');
  job.folder ??= matchFolder(match, teams, rows, job.batchTime, job.token);
  job.phase = 'Fetching';
  // Keep at most three images in flight. Queue writes in scoreboard order.
  const fetchItem = async ({player, error}) => {
    if (error) return {error};
    try { return {image:await (player.kind ? getHLTV(player) : getAvatar(player.sources))}; }
    catch (e) { return {error:e.message}; }
    finally { job.fetched++; }
  };
  const queue = items.slice(0, 3).map(fetchItem);
  for (const [i, item] of items.entries()) {
    const {image, error} = await queue.shift();
    if (items[i+3]) queue.push(fetchItem(items[i+3]));
    const name = item.player.name;
    job.phase = 'Saving';
    try {
      if (error) throw new Error(error);
      job.downloadId = await save(item.stem, image, job.folder);
      job.saved++;
    } catch (e) {
      job.failed.push({id:item.player.id ?? name, name:item.player.kind ? name + " " + item.player.kind : name, reason:e.message});
    }
    await badge(tab.id, String(job.saved), job.saved + '/' + job.total + ' saved to ' + job.folder);
  }
  if (job.failed.length) {
    const details = job.failed.map(f => f.name + ' (' + f.reason + ')').join(', ');
    const message = job.saved + '/' + job.total + ' saved to ' + job.folder + '. ' + details;
    await badge(tab.id, String(job.saved), message, '#AF410A');
  } else {
    await badge(tab.id, String(job.saved), job.saved + (match.startsWith('hltv-') ? (job.saved === 1 ? ' file' : ' files') : (job.saved === 1 ? ' avatar' : ' avatars')) + ' saved to ' + job.folder);
  }
}

// The service worker owns the whole job even after the popup disconnects.
function start(tab, match, names, retryOf) {
  const prior = jobs.get(match);
  if (prior && !prior.done) return prior;
  for (const [id, old] of jobs) if (old.done && Date.now() - old.started > 600000) jobs.delete(id);
  const job = {started:Date.now(), names, total:names?.length ?? 10, saved:0, fetched:0, failed:[], phase:'Reading'};
  // The popup can outlive an idle MV3 worker. Carry only the timestamp and
  // random batch ID across a retry. Never accept a filesystem path from it.
  if (retryOf) {
    if (!/^[a-f0-9-]{36}$/.test(retryOf.token) || !Number.isSafeInteger(retryOf.batchTime) ||
        (prior && (retryOf.token !== prior.token || !names.every(id=>prior.failed.some(f=>f.id===id)))))
      throw new Error('This retry has expired. Refresh the match to start a new download.');
    job.folder = prior?.folder;
  }
  job.token = retryOf?.token ?? crypto.randomUUID();
  job.batchTime = retryOf?.batchTime ?? job.started;
  jobs.set(match, job);
  run(tab, match, job, names).catch(async e => {
    job.error = e.message;
    await badge(tab.id, '!', e.message, '#AF410A');
  }).finally(() => { job.done = true; });
  return job;
}

// Reset a v2 session override during upgrades. No click-to-download listener
// or remembered mode can bypass the source picker.
chrome.runtime.onInstalled.addListener(() => chrome.action.setPopup({popup:'popup.html'}));

async function handle(message) {
  if (message.type === 'status') return jobs.get(message.match) || {};
  const [tab] = await chrome.tabs.query({active:true, lastFocusedWindow:true});
  const hltv = message.source === 'hltv';
  const match = hltv ? hltvId(tab?.url) : matchId(tab?.url);
  if (hltv && !match) return {wrong:true};
  if (!match) {
    // Offer navigation only for a validated room on the current FACEIT origin.
    const url = tab?.url && new URL(tab.url);
    if (url && !url.username && !url.password) {
      url.search = url.hash = '';
      url.pathname = url.pathname.replace(/(\/room\/[^/]+)(?:\/.*)?$/i, '$1/scoreboard');
      if (matchId(url.href)) {
        if (message.type === 'openStats') await chrome.tabs.update(tab.id, {url:url.href});
        return {wrong:true, room:true};
      }
    }
    return {wrong:true};
  }
  if (message.type === 'scan') {
    const board = await scan(tab, match);
    return {...board, match, job:jobs.get(match)};
  }
  if (message.type === 'save') {
    if (message.match !== match) throw new Error('Match changed. Refresh the roster.');
    const names = message.names;
    if (!Array.isArray(names) || !names.length || names.length > (hltv ? 42 : 10)) throw new Error('Select at least one file.');
    return start(tab, match, names, message.retryOf);
  }
  throw new Error('Unknown action.');
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL('popup.html')) return;
  handle(message).then(respond, e => respond({error:e.message}));
  return true;
});
