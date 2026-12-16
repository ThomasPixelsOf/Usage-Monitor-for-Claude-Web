// Usage Monitor for Claude (web). Everything runs in this page: the export is read in memory, nothing is uploaded.
// The Content-Security-Policy of the page (connect-src 'none') makes any network request impossible.
import { readZip } from './zip.js?v=3';
import { computeStats } from './stats.js?v=3';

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
    if ($('keep').checked) save();
  } catch (err) { $('status').textContent = 'Could not read this file: ' + err.message; }
}

function save() { const copy = JSON.parse(JSON.stringify(STATS)); for (const c of copy.convs || []) c.title = ''; localStorage.setItem(KEY, JSON.stringify(copy)); }      // numbers only: titles are NEVER stored
const dur = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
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
    card('Busiest day', S.busiest ? new Date(S.busiest + 'T12:00:00').toLocaleDateString() : '–', S.busiest ? nf.format(S.perDay[S.busiest].h + S.perDay[S.busiest].a) + ' messages · longest streak ' + nf.format(S.streak || 0) + ' day(s)' : '–'),
    card('Period', S.first ? new Date(S.first).toLocaleDateString() + ' → ' + new Date(S.last).toLocaleDateString() : '–', 'first and last message'),
    card('Tokens', tokFmt(S.tokens.input + S.tokens.output), 'input ' + tokFmt(S.tokens.input) + ' · output ' + tokFmt(S.tokens.output) + ' · + ' + tokFmt(S.tokens.context) + ' context re-sent (cache)', true),
    card('Regenerations · edits', nf.format(S.regenerated) + ' · ' + nf.format(S.editedVersions), nf.format(S.editedAfter) + ' message(s) modified after sending'),
    card('Thinking · tool calls', nf.format(S.thinking) + ' · ' + nf.format(toolTotal), Object.entries(S.tools).sort((a, b) => b[1] - a[1]).map(([k, v]) => nf.format(v) + ' ' + k).join(' · ') || 'none'),
    card('Files · artifacts', (S.files ? nf.format(S.files) : '–') + ' · ' + nf.format(S.artifacts), (S.files ? size(S.fileBytes) + ' sent' : 'files are not included in the export') + (S.artifacts ? ' · ' + nf.format(S.artifactViews) + ' artifact views' : '')),
  ].join('');
  calendar(S); daily(S); cumul(S); months(S); heat(S); habits(S); convTable(S); content(S); toolsTab(S);
  bars('hours', S.perHour, [...Array(24).keys()].map(h => h % 3 ? '' : h + 'h')); bars('weekdays', S.perWeekday, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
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
  const full = !$(id).closest('.two'), max = Math.max(1, ...vals), W = full ? 900 : 440, H = full ? 170 : 150, bw = W / vals.length;      // pleine largeur ou demi-largeur : le texte garde la meme taille
  $(id).innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' + vals.map((v, i) => '<rect x="' + (i * bw + 2) + '" y="' + (H - 18 - v / max * (H - 26)) + '" width="' + (bw - 4) + '" height="' + (v / max * (H - 26)) + '" rx="2" class="bar"><title>' + labels[i] + ' ' + nf.format(v) + ' messages</title></rect>' + (labels[i] ? '<text x="' + (i * bw + bw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + labels[i] + '</text>' : '')).join('') + '</svg>';
}

function lineChart(id, series, fmt) {      // series: [{ name, color, vals: [[date, v]] }]
  const n = series[0].vals.length; if (n < 2) { $(id).innerHTML = '<p class="small">Not enough days.</p>'; return; }
  const W = 900, H = 190, P = 40, max = Math.max(1, ...series.flatMap(s => s.vals.map(v => v[1]))), X = i => P + i / (n - 1) * (W - P - 8), Y = v => H - 20 - v / max * (H - 34);
  let g = ''; for (const f of [0, 0.5, 1]) g += '<line x1="' + P + '" x2="' + (W - 8) + '" y1="' + Y(max * f) + '" y2="' + Y(max * f) + '" class="grid"/><text x="' + (P - 4) + '" y="' + (Y(max * f) + 3) + '" text-anchor="end">' + fmt(max * f) + '</text>';
  for (let i = 0; i < n; i += Math.max(1, Math.round(n / 8))) g += '<text x="' + X(i) + '" y="' + (H - 4) + '" text-anchor="middle">' + series[0].vals[i][0].toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + '</text>';
  for (const s of series) g += '<path d="' + s.vals.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v[1]).toFixed(1)).join('') + '" fill="none" stroke="' + s.color + '" stroke-width="1.6"><title>' + esc(s.name) + '</title></path>';
  $(id).innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg>' + (series.length > 1 ? '<div class="legend">' + series.map(s => '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>').join('') + '</div>' : '');
}
function dayRange(S) { const keys = Object.keys(S.perDay).sort(); if (!keys.length) return []; const d0 = new Date(keys[0] + 'T00:00:00'), d1 = new Date(keys[keys.length - 1] + 'T00:00:00'), out = [];
  for (let d = new Date(d0); d <= d1; d.setDate(d.getDate() + 1)) { const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); out.push([new Date(d), S.perDay[k] || null]); } return out; }
function cumul(S) { let c = 0; lineChart('cumul', [{ name: 'Messages', color: '#4c8dff', vals: dayRange(S).map(([d, v]) => [d, c += v ? v.h + v.a : 0]) }], v => nf.format(Math.round(v))); }
function months(S) { const ks = Object.keys(S.perMonth).sort(); bars('months', ks.map(k => S.perMonth[k]), ks.map(k => new Date(k + '-01T12:00:00').toLocaleDateString(undefined, { month: 'short', year: '2-digit' }))); }
function heat(S) {
  const max = Math.max(1, ...S.heat.flat()), C = 22, G = 3, L = 34, T = 16, days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let g = ''; for (let h = 0; h < 24; h += 3) g += '<text x="' + (L + h * (C + G)) + '" y="11">' + h + 'h</text>';
  S.heat.forEach((row, d) => { g += '<text x="0" y="' + (T + d * (C + G) + 15) + '">' + days[d] + '</text>'; row.forEach((v, h) => { const a = v / max; g += '<rect x="' + (L + h * (C + G)) + '" y="' + (T + d * (C + G)) + '" width="' + C + '" height="' + C + '" rx="4" fill="' + (v ? 'rgba(76,141,255,' + (0.15 + a * 0.85).toFixed(2) + ')' : '#26262c') + '"><title>' + days[d] + ' ' + h + 'h–' + (h + 1) + 'h: ' + nf.format(v) + ' messages</title></rect>'; }); });
  $('heat').innerHTML = '<svg class="heat" width="' + (L + 24 * (C + G)) + '" height="' + (T + 7 * (C + G)) + '">' + g + '</svg>';
}
function habits(S) {
  $('habit-cards').innerHTML = [
    card('Sessions', nf.format(S.sessions.count), 'separated by pauses of more than 30 min'),
    card('Average session', dur(S.sessions.avgMs), 'longest: ' + dur(S.sessions.maxMs)),
    card('Longest streak', nf.format(S.streak || 0) + ' day(s)', 'consecutive active days'),
    card('Claude reply time', S.replyMedianMs ? (S.replyMedianMs < 60000 ? Math.round(S.replyMedianMs / 1000) + ' s' : dur(S.replyMedianMs)) : '–', 'median, from your message to the reply'),
  ].join('');
}
let SORT = { k: 'first', d: -1 };
function convTable(S) {
  const show = $('show-titles').checked, rows = (S.convs || []).map(c => ({ ...c, dur: c.last && c.first ? c.last - c.first : 0 })).sort((a, b) => { const x = a[SORT.k], y = b[SORT.k]; return (typeof x === 'string' ? x.localeCompare(y) : (x || 0) - (y || 0)) * SORT.d; });
  $('conv-table').querySelector('tbody').innerHTML = rows.map(c => '<tr><td>' + (c.first ? new Date(c.first).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '–') + '</td><td>' + (show && c.title ? esc(c.title) : '<span class="muted">hidden</span>') + (c.project ? ' <em class="est">project</em>' : '') + '</td><td class="n">' + nf.format(c.msgs) + '</td><td class="n">' + (c.dur ? dur(c.dur) : '–') + '</td><td class="n">' + tokFmt(c.tok) + '</td><td class="n">' + nf.format(c.tools) + '</td><td class="n">' + nf.format(c.files) + '</td><td class="n">' + nf.format(c.regen) + '</td></tr>').join('');
}
function content(S) {
  $('content-cards').innerHTML = [
    card('Average message', nf.format(Math.round(S.humanChars / Math.max(1, S.human))) + ' chars', '≈ ' + tokFmt(S.tokens.input / Math.max(1, S.human)) + ' tokens per message', true),
    card('Average reply', nf.format(Math.round(S.assistantChars / Math.max(1, S.assistant))) + ' chars', '≈ ' + tokFmt(S.tokens.output / Math.max(1, S.assistant)) + ' tokens per reply', true),
    card('Context re-sent', tokFmt(S.tokens.context), 'previous messages sent again with each reply (cache reads)', true),
    card('Tokens per active day', tokFmt((S.tokens.input + S.tokens.output) / Math.max(1, S.activeDays)), 'input + output', true),
  ].join('');
  const r = dayRange(S); lineChart('tokday', [{ name: 'Input', color: '#4c8dff', vals: r.map(([d, v]) => [d, v ? v.ti || 0 : 0]) }, { name: 'Output', color: '#3dd68c', vals: r.map(([d, v]) => [d, v ? v.to || 0 : 0]) }, { name: 'Context re-sent', color: '#f5a623', vals: r.map(([d, v]) => [d, v ? v.tc || 0 : 0]) }], tokFmt);
}
function list(id, obj, unit) { const e = Object.entries(obj).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...e.map(x => x[1])); $(id).innerHTML = e.length ? e.slice(0, 30).map(([k, v]) => '<div><span style="flex:1">' + esc(k) + '<i style="width:' + (v / max * 100).toFixed(0) + '%"></i></span><b>' + nf.format(v) + '</b></div>').join('') : '<p class="small">None.</p>'; }
function toolsTab(S) {
  const tt = Object.values(S.tools).reduce((a, b) => a + b, 0);
  $('tool-cards').innerHTML = [card('Tool calls', nf.format(tt), Object.entries(S.tools).map(([k, v]) => nf.format(v) + ' ' + k).join(' · ') || 'none'), card('Thinking blocks', nf.format(S.thinking), 'extended thinking used'), card('Files sent', S.files ? nf.format(S.files) : '–', S.files ? size(S.fileBytes) + ' in total' : 'not included in the official export'), card('Artifacts', nf.format(S.artifacts), nf.format(S.artifactsPublic) + ' public · ' + nf.format(S.artifactViews) + ' views')].join('');
  list('toolnames', S.toolNames || {}); if (S.files) list('filetypes', S.fileTypes || {}); else $('filetypes').innerHTML = '<p class="small">Attachments are not included in the official claude.ai export.</p>';
}
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b)); document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 't-' + b.dataset.t)); }));
$('conv-table').querySelectorAll('th').forEach(th => th.addEventListener('click', () => { SORT = { k: th.dataset.k, d: SORT.k === th.dataset.k ? -SORT.d : -1 }; if (STATS) convTable(STATS); }));
$('show-titles').addEventListener('change', () => STATS && convTable(STATS));

function download(name, type, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

$('pick').addEventListener('change', e => load([...e.target.files]));
const dz = $('drop');
['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
dz.addEventListener('drop', e => load([...e.dataTransfer.files]));
$('keep').addEventListener('change', () => { if ($('keep').checked && STATS) save(); if (!$('keep').checked) localStorage.removeItem(KEY); });
$('clear').addEventListener('click', () => { localStorage.removeItem(KEY); STATS = null; $('results').hidden = true; $('keep').checked = false; $('status').textContent = 'Cleared. Nothing is kept on this device.'; });
$('exp-json').addEventListener('click', () => { if (!STATS) return; const copy = JSON.parse(JSON.stringify(STATS)); for (const c of copy.convs || []) c.title = ''; download('claude-usage-stats.json', 'application/json', JSON.stringify(copy, null, 1)); });      // export without titles
$('exp-csv').addEventListener('click', () => STATS && download('claude-usage-per-day.csv', 'text/csv', 'date,your_messages,claude_replies,estimated_tokens\n' + Object.keys(STATS.perDay).sort().map(k => [k, STATS.perDay[k].h, STATS.perDay[k].a, STATS.perDay[k].tok].join(',')).join('\n')));
const saved = localStorage.getItem(KEY);
if (saved) { try { STATS = JSON.parse(saved); if (!STATS.heat || !STATS.convs || !STATS.sessions) throw new Error('old format');      // statistiques gardees par une ancienne version : on les ignore
 $('keep').checked = true; render(STATS); $('status').textContent = 'Statistics kept on this device (numbers only). Untick « Keep » or click Clear to remove them.'; } catch (e) { localStorage.removeItem(KEY); } }
