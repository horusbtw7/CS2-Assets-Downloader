import {getHLTV} from './hltv.js';
import {getAvatar} from './avatars.js';

const $ = selector => document.querySelector(selector);
const roster = $('#roster'), footer = $('footer'), empty = $('#empty');
const save = $('#save'), status = $('#status'), secondary = $('#secondary');
const progress = $('progress'), preview = $('#preview');
const send = (type, fields = {}) => chrome.runtime.sendMessage({type,source,...fields});
let board, busy = false, selection = new Set(), cards = [], teams = [];
let pending = null, timer, source, generation = 0;
const key = row => row.id ?? row.name;
const isHLTV = () => source === 'hltv';

function label(button, text, icon) {
  button.replaceChildren();
  if (icon) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + icon);
    svg.append(use);
    button.append(svg);
  }
  button.append(text);
}

function screen(title, description, loading = false) {
  $('#filters').hidden = true;
  $('#quick').disabled = true;
  empty.hidden = false;
  footer.hidden = roster.hidden = true;
  $('#empty h2').textContent = title;
  $('#empty p').textContent = description;
  $('#again').hidden = loading;
  $('#stats').hidden = true;
  $('#reload').disabled = loading;
  document.body.classList.toggle('loading', loading);
}

function redraw() {
  const count = selection.size;
  const total = board.rows.length;
  for (const {row,name, pick, card} of cards) {
    pick.setAttribute('aria-pressed', String(selection.has(name)));
    pick.disabled = busy;
    const failure = pending?.failed?.find(f => f.id === name);
    card.classList.toggle('failed', !!failure);
    pick.querySelector('.check use').setAttribute('href', failure ? '#issue' : '#tick');
    pick.title = [row.name, row.kind, row.country, failure?.reason].filter(Boolean).join(' · ');
  }
  for (const {button, names} of teams) {
    button.disabled = busy;
    const all = names.every(name => selection.has(name));
    button.textContent = (all ? 'Deselect ' : 'Select ') + (teams.length === 2 ? 'team' : 'all');
  }
  for (const filter of document.querySelectorAll('[data-filter]')) {
    filter.disabled = busy;
    const targets = board.rows.filter(r=>filter.dataset.filter==='all' || r.kind===filter.dataset.filter);
    filter.setAttribute('aria-pressed',String(count===targets.length && targets.every(r=>selection.has(key(r)))));
  }
  $('#reload').disabled = $('#quick').disabled = $('#single').disabled = busy;
  progress.hidden = !busy;
  secondary.hidden = busy;
  save.disabled = busy || !count;
  if (busy) {
    const total = pending?.total ?? count;
    const completed = (pending?.saved || 0) + (pending?.failed.length || 0);
    progress.max = total * 2;
    progress.value = completed + (pending?.fetched || 0);
    status.textContent = (pending?.saved || 0) + ' of ' + total + ' saved';
    label(save, (pending?.phase || 'Starting') + '…');
    return;
  }
  if (pending?.failed.length) {
    status.textContent = pending.saved + ' saved · ' + pending.failed.length + ' failed';
    label(secondary, 'Review failures');
    secondary.onclick = () => {
      const failed = pending.failed;
      const details = $('#failures ul');
      details.replaceChildren();
      for (const {name,reason} of failed) {
        const li = document.createElement('li');
        li.textContent = name + ' — ' + reason;
        details.append(li);
      }
      $('#failures').showModal();
    };
    label(save, 'Retry ' + pending.failed.length + ' failed', 'refresh');
    save.onclick = () => download(pending.failed.map(f => f.id), {token:pending.token, batchTime:pending.batchTime});
    return;
  }
  if (pending?.saved) {
    status.textContent = pending.saved + (isHLTV() ? (pending.saved === 1 ? ' file saved' : ' files saved') : (pending.saved === 1 ? ' avatar saved' : ' avatars saved'));
    label(secondary, 'Show in folder', 'folder');
    secondary.title = pending.folder;
    secondary.onclick = () => chrome.downloads.show(pending.downloadId);
  } else {
    status.textContent = count + ' of ' + total + ' selected';
    label(secondary, count === total ? 'Clear all' : 'Select all');
    secondary.title = '';
    secondary.onclick = () => toggle(board.rows.map(key));
  }
  label(save, count === total ? 'Download all ' + total : count ? 'Download ' + count : (isHLTV() ? 'Select files' : 'Select players'), 'down');
  save.onclick = () => download([...selection]);
}

function toggle(names) {
  pending = null;
  const remove = names.every(name => selection.has(name));
  for (const name of names) remove ? selection.delete(name) : selection.add(name);
  redraw();
}

async function loadPhoto({row, card}) {
  const img = card.querySelector('img'), zoom = card.querySelector('.zoom');
  try {
    const image = await (row.kind ? getHLTV(row) : getAvatar(row.sources));
    if (!card.isConnected) return;
    img.src = image.data;
    await img.decode();
    img.hidden = zoom.hidden = false;
    card.querySelector('.fallback').remove();
    zoom.onclick = () => {
      $('#preview img').src = image.data;
      $('#preview img').alt = row.name;
      $('#preview h2').textContent = row.name;
      $('#preview p').textContent = [row.country, image.width ? image.width + ' × ' + image.height : 'Vector', image.ext.toUpperCase()].filter(Boolean).join(' · ');
      $('#single').onclick = () => {
        preview.close();
        download([key(row)]);
      };
      preview.showModal();
    };
  } catch (e) {
    card.querySelector('.photo').classList.add('missing');
    if (row.kind) card.querySelector('.photo').setAttribute('data-note',row.kind==='portrait'?'No photo':'–');
    card.querySelector('.photo').title = 'Preview unavailable · ' + e.message;
  }
}

function render(data) {
  board = data;
  roster.replaceChildren();
  cards = [];
  teams = [];
  selection = new Set(data.rows.map(key));
  const split = data.teams.length === 2;
  $('#filters').hidden = !isHLTV();
  for (const button of document.querySelectorAll('[data-filter]')) {
    const type = button.dataset.filter;
    const n = data.rows.filter(r=>type==='all'||r.kind===type).length;
    button.textContent = ({all:'All',logo:'Logos',portrait:'Portraits',flag:'Flags'})[type] + ' ' + n;
  }
  const groups = isHLTV() ? data.teams.map(team=>data.rows.filter(row=>row.team===team)) : split ? [data.rows.slice(0,5), data.rows.slice(5)] : [data.rows];
  for (const [i, group] of groups.entries()) {
    const section = document.createElement('section');
    section.className = 'team';
    const head = document.createElement('div');
    head.className = 'team-head';
    const title = document.createElement('h2');
    title.textContent = split ? data.teams[i] || 'Team ' + (i+1) : 'All players';
    title.title = title.textContent;
    head.append(title);
    if (data.scores) {
      const score = document.createElement('span');
      score.className = 'score';
      score.textContent = data.scores[i];
      score.title = 'Team score';
      head.append(score);
    }
    const button = document.createElement('button');
    const names = group.map(key);
    button.onclick = () => toggle(names);
    head.append(button);
    teams.push({button,names});
    const grid = document.createElement('div');
    grid.className = 'grid';
    section.append(head,grid);
    roster.append(section);
    for (const row of group) {
      const card = $('#card').content.firstElementChild.cloneNode(true);
      const pick = card.querySelector('.pick');
      if (row.kind) card.classList.add(row.kind);
      pick.querySelector('.name').textContent = row.kind === 'logo' ? 'Logo' : row.name;
      pick.setAttribute('aria-label', [row.name,row.kind,row.country].filter(Boolean).join(' '));
      pick.onclick = () => toggle([key(row)]);
      const zoom = card.querySelector('.zoom');
      zoom.title = 'Preview ' + row.name + (row.kind ? ' ' + row.kind : '');
      zoom.setAttribute('aria-label', zoom.title);
      if (row.kind === 'logo') head.prepend(card);
      else if (row.kind === 'flag') grid.lastElementChild.append(card);
      else if (row.kind === 'portrait') {
        const player = document.createElement('div');
        player.className='player';
        player.append(card);
        grid.append(player);
      } else grid.append(card);
      cards.push({name:key(row), row, pick, card});
    }
  }
  empty.hidden = true;
  footer.hidden = roster.hidden = false;
  document.body.classList.remove('loading');
  // Keep full-size previews out of runtime messages and bound simultaneous reads.
  const queue = cards.slice();
  async function next() {
    while (queue.length && board === data) await loadPhoto(queue.shift());
  }
  for (let i=0; i<4; i++) next();
}

function fail(error) {
  busy = false;
  screen('Couldn’t read this match', error || 'Reload the match and try again.');
}
function track(job) {
  if (job?.wrong) return fail('Switch back to the match to download.');
  if (job?.error) return fail(job.error);
  if (!job?.total) return fail('Download status unavailable. Check Chrome Downloads.');
  pending = job;
  busy = !job.done;
  redraw();
  const current = generation;
  if (busy) timer = setTimeout(async () => {
    try { const job=await send('status',{match:board.match}); if (current===generation) track(job); }
    catch { if (current===generation) fail('Check Chrome Downloads for the latest progress.'); }
  }, 180);
}

async function download(names, retryOf) {
  if (busy) return;
  busy = true;
  selection = new Set(names);
  pending = null;
  redraw();
  const current = generation;
  try { const job=await send('save',{match:board.match,names,retryOf}); if (current===generation) track(job); }
  catch (e) { if (current===generation) fail(e.message); }
}

async function refresh(initial = false) {
  const current = ++generation;
  clearTimeout(timer);
  pending = board = null;
  screen(isHLTV() ? 'Reading match stats…' : 'Reading scoreboard…', 'Looking for both teams on this tab.', true);
  try {
    const data = await send('scan');
    if (current!==generation) return;
    if (data.wrong) {
      if (isHLTV()) return screen('Open an HLTV match', 'Choose a match on HLTV.org with player statistics, then open the extension again.');
      if (!data.room) return screen('Open a FACEIT scoreboard', 'Choose Stats in a CS2 match, then click the extension again.');
      screen('Open this match’s scoreboard', 'The player avatars are on the Stats page. Open it, then click the extension again.');
      $('#again').hidden = true;
      $('#stats').hidden = false;
      return;
    }
    if (data.error) return fail(data.error);
    render(data);
    if (data.job && (!data.job.done || (initial && !data.job.error && Date.now()-data.job.started < 120000))) {
      if (data.job.names && (!data.job.done || data.job.failed.length)) selection = new Set(data.job.names);
      track(data.job);
    } else redraw();
  } catch (e) { if (current===generation) fail(e.message); }
}

$('#reload').onclick = $('#again').onclick = () => refresh();
$('#stats').onclick = async () => {
  const result = await send('openStats');
  if (result?.room) window.close();
  else refresh();
};
$('#quick').onclick = () => download(board.rows.map(key));
for (const button of document.querySelectorAll('[data-filter]')) {
  button.onclick = () => {
    pending = null;
    selection = new Set(board.rows.filter(r=>button.dataset.filter==='all' || button.dataset.filter===r.kind).map(key));
    redraw();
  };
}

function choose(site) {
  source = site;
  document.body.classList.toggle('hltv',isHLTV());
  $('#chooser').hidden = true;
  $('header').hidden = $('main').hidden = false;
  $('#siteMark').src = isHLTV() ? 'hltv.png' : 'faceit.svg';
  $('h1').innerHTML = isHLTV() ? '<strong>HLTV</strong> Match assets' : '<strong>FACEIT</strong> Avatars';
  refresh(true);
}
$('#faceit').onclick = () => choose('faceit');
$('#hltv').onclick = () => choose('hltv');
$('#back').onclick = () => {
  generation++;
  clearTimeout(timer);
  board = pending = null;
  busy = false;
  roster.replaceChildren();
  cards = teams = [];
  $('#chooser').hidden = false;
  $('main').hidden = $('header').hidden = footer.hidden = true;
  document.body.className = '';
};
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.dismiss').onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
}
preview.onclose = () => $('#preview img').removeAttribute('src');
