// Usage Monitor for Claude (web). Everything runs in this page: the export is read in memory, nothing is uploaded.
// The Content-Security-Policy of the page (connect-src 'none') makes any network request impossible.
import { readZip } from './zip.js';
import { computeStats } from './stats.js';

const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('en-US'), nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const tokFmt = n => n >= 1e9 ? nf1.format(n / 1e9) + ' B' : n >= 1e6 ? nf1.format(n / 1e6) + ' M' : n >= 1e3 ? nf1.format(n / 1e3) + ' k' : nf.format(n);
const size = b => b >= 1e9 ? nf1.format(b / 1e9) + ' GB' : b >= 1e6 ? nf1.format(b / 1e6) + ' MB' : b >= 1e3 ? nf1.format(b / 1e3) + ' kB' : nf.format(b) + ' B';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KEY = 'usage-monitor-stats';
let STATS = null;

async function load(files) {
  $('status').textContent = 'Reading your export locally…';
  let convs = null, arts = null;
  try {
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        for (const e of await readZip(f)) {
          if (/(^|\/)conversations\.json$/.test(e.name)) convs = JSON.parse(new TextDecoder().decode(await e.read()));
          else if (/artifacts\.json$/.test(e.name)) { const j = JSON.parse(new TextDecoder().decode(await e.read())); arts = Array.isArray(j) ? j : j.artifacts || []; }
        }
      } else if (/\.json$/i.test(f.name)) {
        const j = JSON.parse(await f.text());
        if (Array.isArray(j) && j.length && j[0] && 'chat_messages' in j[0]) convs = j; else if (j && Array.isArray(j.artifacts)) arts = j.artifacts;
      }
    }
    if (!convs) { $('status').textContent = 'No conversations.json found. Drop the conversations ZIP (or the JSON inside it).'; return; }
    STATS = computeStats(convs, arts);
    render(STATS);
    $('status').textContent = 'Done: ' + nf.format(STATS.conversations) + ' conversations read on this device. Nothing was sent anywhere.';
    if ($('keep').checked) localStorage.setItem(KEY, JSON.stringify(STATS));
  } catch (err) { $('status').textContent = 'Could not read this file: ' + err.message; }
}

function card(label, value, note, est) {
  return '<div class="card"><span>' + esc(label) + (est ? ' <em class="est">estimate</em>' : '') + '</span><b>' + value + '</b><small>' + note + '</small></div>';
}

function render(S) {
  const span = S.first ? Math.max(1, Math.round((S.last - S.first) / 86400000) + 1) : 0;
  const toolTotal = Object.values(S.tools).reduce((a, b) => a + b, 0);
  $('results').hidden = false;
  $('cards').innerHTML = [
    card('Conversations', nf.format(S.conversations), (S.projects ? S.projects + ' in projects · ' : '') + 'longest: ' + nf.format(S.longest) + ' messages'),
    card('Your messages', nf.format(S.human), nf.format(S.assistant) + ' replies from Claude'),
    card('Active days', nf.format(S.activeDays), span ? 'over ' + nf.format(span) + ' days · ' + nf1.format((S.human + S.assistant) / Math.max(1, S.activeDays)) + ' messages per active day' : '–'),
    card('Period', S.first ? new Date(S.first).toLocaleDateString() + ' → ' + new Date(S.last).toLocaleDateString() : '–', 'first and last message'),
    card('Tokens', tokFmt(S.tokens.input + S.tokens.output), 'input ' + tokFmt(S.tokens.input) + ' · output ' + tokFmt(S.tokens.output) + ' · + ' + tokFmt(S.tokens.context) + ' context re-sent (cache)', true),
    card('Regenerations · edits', nf.format(S.regenerated) + ' · ' + nf.format(S.editedVersions), nf.format(S.editedAfter) + ' message(s) modified after sending'),
    card('Thinking · tool calls', nf.format(S.thinking) + ' · ' + nf.format(toolTotal), Object.entries(S.tools).sort((a, b) => b[1] - a[1]).map(([k, v]) => nf.format(v) + ' ' + k).join(' · ') || 'none'),
    card('Files · artifacts', nf.format(S.files) + ' · ' + nf.format(S.artifacts), size(S.fileBytes) + ' sent' + (S.artifacts ? ' · ' + nf.format(S.artifactViews) + ' artifact views' : '')),
  ].join('');
  calendar(S); daily(S); bars('hours', S.perHour, [...Array(24).keys()].map(h => h % 3 ? '' : h + 'h')); bars('weekdays', S.perWeekday, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
}

function calendar(S) {
  const keys = Object.keys(S.perDay).sort(); if (!keys.length) { $('calendar').innerHTML = ''; return; }
  const start = new Date(keys[0] + 'T00:00:00'); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(keys[keys.length - 1] + 'T00:00:00'), weeks = Math.ceil(((end - start) / 86400000 + 1) / 7), C = 13, G = 3, L = 28, T = 16;
  const vals = keys.map(k => S.perDay[k].h + S.perDay[k].a).sort((a, b) => a - b), q = f => vals[Math.min(vals.length - 1, Math.floor(f * vals.length))];
  const cut = [q(0.25), q(0.5), q(0.75), q(0.92)], shade = ['#26262c', '#1e3a6b', '#2a5aa8', '#3b7bdc', '#5b9bff', '#a9c7ff'];
  const lvl = v => !v ? 0 : v <= cut[0] ? 1 : v <= cut[1] ? 2 : v <= cut[2] ? 3 : v <= cut[3] ? 4 : 5;
  let svg = '', lastM = -1;
  for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++) {
    const dt = new Date(start); dt.setDate(start.getDate() + w * 7 + d); if (dt > end) continue;
    const k = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0'), v = S.perDay[k], n = v ? v.h + v.a : 0, x = L + w * (C + G), y = T + d * (C + G);
    if (d === 0 && dt.getMonth() !== lastM) { lastM = dt.getMonth(); svg += '<text x="' + x + '" y="10">' + dt.toLocaleDateString(undefined, { month: 'short' }) + '</text>'; }
    svg += '<rect x="' + x + '" y="' + y + '" width="' + C + '" height="' + C + '" rx="3" fill="' + shade[lvl(n)] + '"><title>' + esc(dt.toLocaleDateString()) + ': ' + (v ? v.h + ' messages, ' + v.a + ' replies, ~' + tokFmt(v.tok) + ' tokens' : 'no activity') + '</title></rect>';
  }
  ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].forEach((n, d) => { if (n) svg += '<text x="0" y="' + (T + d * (C + G) + 10) + '">' + n + '</text>'; });
  $('calendar').innerHTML = '<svg width="' + (L + weeks * (C + G)) + '" height="' + (T + 7 * (C + G)) + '">' + svg + '</svg>';
}

function daily(S) {
  const keys = Object.keys(S.perDay).sort(); if (keys.length < 2) { $('daily').innerHTML = ''; return; }
  const d0 = new Date(keys[0] + 'T00:00:00'), d1 = new Date(keys[keys.length - 1] + 'T00:00:00'), n = Math.round((d1 - d0) / 86400000) + 1, W = 900, H = 180, P = 32;
  const pts = []; for (let i = 0; i < n; i++) { const dt = new Date(d0); dt.setDate(d0.getDate() + i); const k = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0'), v = S.perDay[k]; pts.push([dt, v ? v.h + v.a : 0]); }
  const max = Math.max(1, ...pts.map(p => p[1])), X = i => P + i / Math.max(1, n - 1) * (W - P - 8), Y = v => H - 20 - v / max * (H - 34);
  const path = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
  let ticks = ''; for (const f of [0, 0.5, 1]) ticks += '<line x1="' + P + '" x2="' + (W - 8) + '" y1="' + Y(max * f) + '" y2="' + Y(max * f) + '" class="grid"/><text x="' + (P - 4) + '" y="' + (Y(max * f) + 3) + '" text-anchor="end">' + nf.format(Math.round(max * f)) + '</text>';
  for (let i = 0; i < n; i += Math.max(1, Math.round(n / 8))) ticks += '<text x="' + X(i) + '" y="' + (H - 4) + '" text-anchor="middle">' + pts[i][0].toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + '</text>';
  $('daily').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' + ticks + '<path d="' + path + ' L' + X(n - 1) + ' ' + Y(0) + ' L' + X(0) + ' ' + Y(0) + 'Z" class="area"/><path d="' + path + '" class="line"/></svg>';
}

function bars(id, vals, labels) {
  const max = Math.max(1, ...vals), W = 420, H = 140, bw = W / vals.length;
  $(id).innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' + vals.map((v, i) => '<rect x="' + (i * bw + 2) + '" y="' + (H - 18 - v / max * (H - 26)) + '" width="' + (bw - 4) + '" height="' + (v / max * (H - 26)) + '" rx="2" class="bar"><title>' + labels[i] + ' ' + nf.format(v) + ' messages</title></rect>' + (labels[i] ? '<text x="' + (i * bw + bw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + labels[i] + '</text>' : '')).join('') + '</svg>';
}

function download(name, type, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

$('pick').addEventListener('change', e => load([...e.target.files]));
const dz = $('drop');
['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
dz.addEventListener('drop', e => load([...e.dataTransfer.files]));
$('keep').addEventListener('change', () => { if ($('keep').checked && STATS) localStorage.setItem(KEY, JSON.stringify(STATS)); if (!$('keep').checked) localStorage.removeItem(KEY); });
$('clear').addEventListener('click', () => { localStorage.removeItem(KEY); STATS = null; $('results').hidden = true; $('keep').checked = false; $('status').textContent = 'Cleared. Nothing is kept on this device.'; });
$('exp-json').addEventListener('click', () => STATS && download('claude-usage-stats.json', 'application/json', JSON.stringify(STATS, null, 1)));
$('exp-csv').addEventListener('click', () => STATS && download('claude-usage-per-day.csv', 'text/csv', 'date,your_messages,claude_replies,estimated_tokens\n' + Object.keys(STATS.perDay).sort().map(k => [k, STATS.perDay[k].h, STATS.perDay[k].a, STATS.perDay[k].tok].join(',')).join('\n')));
const saved = localStorage.getItem(KEY);
if (saved) { try { STATS = JSON.parse(saved); $('keep').checked = true; render(STATS); $('status').textContent = 'Statistics kept on this device (numbers only). Untick « Keep » or click Clear to remove them.'; } catch (e) { localStorage.removeItem(KEY); } }
