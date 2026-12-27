import {readScoreboard} from './scoreboard.js';
import {filename, lobbyFolder, matchId, getAvatar} from './avatars.js';

const running = new Set();

async function badge(tabId, text, title, color = '#24654B') {
  await Promise.all([
    chrome.action.setBadgeBackgroundColor({tabId, color}),
    chrome.action.setBadgeText({tabId, text}),
    chrome.action.setTitle({tabId, title})
  ]).catch(() => {}); // The source tab can close during downloads.
}

function briefError(message, expectedUrl) {
  if (location.href !== expectedUrl) return;
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.textContent = message;
  box.style.cssText = 'all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;' +
    'background:#202126;color:#fff;border-left:3px solid #ff671a;padding:10px 14px;' +
    'border-radius:6px;font:14px/1.4 system-ui;max-width:min(360px,80vw);overflow-wrap:anywhere';
  document.documentElement.append(box);
  setTimeout(() => box.remove(), 7000);
}

async function report(tab, message, count = '!') {
  await badge(tab.id, String(count), message, '#AF410A');
  if (/^https:\/\/(?:www\.)?faceit\.com\//i.test(tab.url)) {
    await chrome.scripting.executeScript({
      target: {tabId:tab.id}, func: briefError, args: [message, tab.url]
    }).catch(() => {});
  }
}

async function save(stem, image, folder) {
  const id = await chrome.downloads.download({
    url: image.data, filename: folder + '/' + stem + '.' + image.ext,
    conflictAction: 'overwrite', saveAs: false
  });
  // A download ID only confirms Chrome queued it.
  for (let step = 0; step < 120; step++) {
    const [item] = await chrome.downloads.search({id});
    if (item?.state === 'complete') return;
    if (!item || item.state === 'interrupted') throw new Error(item?.error || 'interrupted');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('pending in Chrome Downloads');
}

async function run(tab, match) {
  await badge(tab.id, '…', 'Reading scoreboard', '#485263');
  const [frame] = await chrome.scripting.executeScript({
    target: {tabId:tab.id}, func: readScoreboard, args: [match]
  });
  if (!frame?.result?.rows) return report(tab, frame?.result?.error || 'Could not read players. Reload the scoreboard.');
  const rows = frame.result.rows;
  const folder = lobbyFolder(match, frame.result.teams, rows);
  const seen = new Map();
  const items = rows.map(player => {
    try {
      const base = filename(player.name);
      const key = base.toLowerCase();
      const count = (seen.get(key) || 0) + 1;
      seen.set(key, count);
      return { player, stem: count === 1 ? base : base + '_' + count };
    } catch (error) {
      return { player, error: error.message };
    }
  });
  const results = new Array(items.length);
  let cursor = 0;
  async function fetchNext() {
    while (cursor < items.length) {
      const i = cursor++;
      if (items[i].error) {
        results[i] = { error: items[i].error };
        continue;
      }
      try {
        results[i] = { image: await getAvatar(items[i].player.sources) };
      } catch (error) {
        results[i] = { error: error.message };
      }
    }
  }
  await Promise.all([fetchNext(), fetchNext(), fetchNext()]);
  let saved = 0;
  const errors = [];
  // Save in scoreboard order so Chrome's download list stays tidy and predictable.
  for (let i = 0; i < items.length; i++) {
    const { player, stem } = items[i];
    if (results[i].error) {
      errors.push(player.name + ' (' + results[i].error + ')');
      continue;
    }
    try {
      await save(stem, results[i].image, folder);
      saved++;
      await badge(tab.id, String(saved), saved + '/10 saved to ' + folder);
    } catch (error) {
      errors.push(player.name + ' (' + error.message + ')');
    }
  }
  if (errors.length) {
    const summary = saved + '/10 saved to ' + folder + '. ';
    const brief = errors.slice(0,3).join(', ') + (errors.length > 3 ? ' and ' + (errors.length-3) + ' more.' : '');
    await report(tab, summary + brief, saved);
    if (errors.length > 3) await badge(tab.id, String(saved), summary + errors.join(', '), '#AF410A');
    return;
  }
  await badge(tab.id, '10', '10 avatars saved to ' + folder);
}

chrome.action.onClicked.addListener(async tab => {
  const match = matchId(tab.url);
  if (!match) return report(tab, 'Open a FACEIT CS2 match scoreboard first.');
  if (running.has(match)) return;
  running.add(match);
  try { await run(tab, match); }
  catch (error) { await report(tab, 'Avatar download failed. ' + error.message); }
  finally { running.delete(match); }
});
