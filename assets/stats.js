// Statistics computed from a claude.ai data export. Only numbers come out of here: no message text is kept.
// Counted values are exact; token figures are ESTIMATES (about 4 characters per token), because the export has no token counts.

const estTok = n => Math.max(0, Math.round(n / 4));
const len = v => typeof v === 'string' ? v.length : Array.isArray(v) ? v.reduce((n, x) => n + len(x), 0) : v && typeof v === 'object' ? len(v.text) + len(v.content) : 0;

/** Everything that weighs in a message, in characters: text, thinking, tool calls and results, attachment content. */
function weightOf(m) {
  let n = 0;
  if (Array.isArray(m.content) && m.content.length) for (const c of m.content) {
    if (!c) continue;
    n += len(c.text) + len(c.thinking);
    if (c.input !== undefined) n += JSON.stringify(c.input).length;
    if (c.type === 'tool_result') n += len(c.content);
  } else n += len(m.text);
  for (const k of ['attachments', 'files', 'files_v2']) if (Array.isArray(m[k])) for (const a of m[k]) n += a ? len(a.extracted_content) : 0;
  return n;
}

export function toolFamily(name, integ) {
  const n = String(name || '').toLowerCase(), g = String(integ || '').toLowerCase();
  if (/web_?search|websearch|web_fetch|webfetch/.test(n)) return 'web search';
  if (/chrome|browser|computer/.test(n) || g === 'device') return 'browser';
  if (/bash|present_files|create_file|str_replace|file_creation/.test(n) || /file creation/.test(g)) return 'file creation';
  if (n.startsWith('mcp__') || (g && g !== 'none')) return 'connectors';
  return 'other';
}

const day = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

export function computeStats(conversations, artifacts) {
  const S = {
    conversations: conversations.length, projects: new Set(), human: 0, assistant: 0, first: 0, last: 0,
    perDay: {}, perHour: Array(24).fill(0), perWeekday: Array(7).fill(0),
    tokens: { input: 0, output: 0, context: 0 }, thinking: 0, tools: {}, toolNames: {}, files: 0, fileBytes: 0, fileTypes: {},
    heat: Array.from({ length: 7 }, () => Array(24).fill(0)), perMonth: {}, convs: [], times: [], replyMs: [], humanChars: 0, assistantChars: 0,
    regenerated: 0, editedVersions: 0, editedAfter: 0, longest: 0, convPerDay: {},
    artifacts: Array.isArray(artifacts) ? artifacts.length : 0, artifactViews: 0, artifactsPublic: 0,
  };
  for (const a of artifacts || []) { S.artifactViews += Number(a.view_count) || 0; if (String(a.visibility || '').toLowerCase() === 'public') S.artifactsPublic++; }
  for (const c of conversations) {
    if (c.project_uuid) S.projects.add(c.project_uuid);
    const msgs = Array.isArray(c.chat_messages) ? c.chat_messages : [];
    S.longest = Math.max(S.longest, msgs.length);
    const ct = Date.parse(c.created_at); if (!isNaN(ct)) S.convPerDay[day(ct)] = (S.convPerDay[day(ct)] || 0) + 1;
    const byId = new Map(), tok = new Map(), sib = new Map();
    const C = { id: c.uuid, title: c.name || '', created: Date.parse(c.created_at) || 0, updated: Date.parse(c.updated_at) || 0, msgs: msgs.length, h: 0, a: 0, tok: 0, tools: 0, files: 0, regen: 0, first: 0, last: 0, project: !!c.project_uuid };
    for (const m of msgs) if (m && m.uuid) { byId.set(m.uuid, m); tok.set(m.uuid, estTok(weightOf(m))); }
    for (const m of msgs) {
      if (!m) continue;
      const side = m.sender === 'human' ? 'h' : m.sender === 'assistant' ? 'a' : null; if (!side) continue;
      const t = Date.parse(m.created_at);
      if (!isNaN(t)) {
        const k = day(t), d = S.perDay[k] = S.perDay[k] || { h: 0, a: 0, tok: 0 };
        d[side]++; d.tok += tok.get(m.uuid) || 0; d[side === 'h' ? 'ti' : 'to'] = (d[side === 'h' ? 'ti' : 'to'] || 0) + (tok.get(m.uuid) || 0);
        const dt = new Date(t); S.perHour[dt.getHours()]++; S.perWeekday[(dt.getDay() + 6) % 7]++; S.heat[(dt.getDay() + 6) % 7][dt.getHours()]++;
        const mk = k.slice(0, 7); S.perMonth[mk] = (S.perMonth[mk] || 0) + 1; S.times.push(t); C.first = C.first ? Math.min(C.first, t) : t; C.last = Math.max(C.last, t);
        if (side === 'a' && m.parent_message_uuid && byId.has(m.parent_message_uuid)) { const pt = Date.parse(byId.get(m.parent_message_uuid).created_at); if (!isNaN(pt) && t >= pt && t - pt < 3600000) S.replyMs.push(t - pt); }
        S.first = S.first ? Math.min(S.first, t) : t; S.last = Math.max(S.last, t);
      }
      const w = weightOf(m); C.tok += tok.get(m.uuid) || 0;
      if (side === 'h') { S.human++; C.h++; S.humanChars += w; S.tokens.input += tok.get(m.uuid) || 0; } else { S.assistant++; C.a++; S.assistantChars += w; S.tokens.output += tok.get(m.uuid) || 0; }
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (!b) continue;
        if (b.type === 'thinking') S.thinking++;
        if (b.type === 'tool_use') { const f = toolFamily(b.name, b.integration_name); S.tools[f] = (S.tools[f] || 0) + 1; const tn = String(b.name || 'unknown').slice(0, 40); S.toolNames[tn] = (S.toolNames[tn] || 0) + 1; C.tools++; }
      }
      for (const a of Array.isArray(m.attachments) ? m.attachments : []) if (a) { S.files++; C.files++; S.fileBytes += Number(a.file_size) || 0; const ft = String(a.file_type || 'other').toLowerCase().slice(0, 20) || 'other'; S.fileTypes[ft] = (S.fileTypes[ft] || 0) + 1; }
      for (const a of Array.isArray(m.files) ? m.files : []) if (a && typeof a === 'object') { S.files++; C.files++; S.fileBytes += Number(a.size_bytes) || 0; const ft = String(a.file_kind || 'file').toLowerCase().slice(0, 20); S.fileTypes[ft] = (S.fileTypes[ft] || 0) + 1; }
      const u = Date.parse(m.updated_at); if (!isNaN(t) && !isNaN(u) && u - t > 5000) S.editedAfter++;
      if (m.parent_message_uuid) { const v = sib.get(m.parent_message_uuid) || { h: 0, a: 0 }; v[side]++; sib.set(m.parent_message_uuid, v); }
    }
    for (const v of sib.values()) { S.regenerated += Math.max(0, v.a - 1); C.regen += Math.max(0, v.a - 1); S.editedVersions += Math.max(0, v.h - 1); }
    S.convs.push(C);
    // context re-sent with each reply: tokens of the branch before the reply's parent message (estimate, counted as cache reads by the API)
    const cum = new Map();
    const branch = id => { const chain = []; let cur = id, base = 0; const seen = new Set();
      while (cur && byId.has(cur) && !seen.has(cur)) { seen.add(cur); if (cum.has(cur)) { base = cum.get(cur); break; } chain.push(cur); cur = byId.get(cur).parent_message_uuid; }
      let total = base; for (let k = chain.length - 1; k >= 0; k--) { total += tok.get(chain[k]) || 0; cum.set(chain[k], total); } return cum.get(id) || base; };
    for (const m of msgs) {
      if (!m || m.sender !== 'assistant') continue;
      const p = byId.get(m.parent_message_uuid), pp = p && p.parent_message_uuid;
      if (pp && byId.has(pp)) { const cx = branch(pp), t = Date.parse(m.created_at); S.tokens.context += cx; if (!isNaN(t)) { const d = S.perDay[day(t)]; if (d) d.tc = (d.tc || 0) + cx; } }
    }
  }
  S.projects = S.projects.size;
  S.activeDays = Object.keys(S.perDay).length;
  // SESSIONS : une pause de plus de 30 minutes separe deux sessions (toutes conversations confondues)
  S.times.sort((a, b) => a - b); const ses = []; let st = 0, prev = 0;
  for (const t of S.times) { if (!st || t - prev > 1800000) { if (st) ses.push(prev - st); st = t; } prev = t; } if (st) ses.push(prev - st);
  S.sessions = { count: ses.length, avgMs: ses.length ? ses.reduce((a, b) => a + b, 0) / ses.length : 0, maxMs: ses.length ? Math.max(...ses) : 0 };
  // SERIES : jours consecutifs actifs ; jour le plus charge
  const days = Object.keys(S.perDay).sort(); let best = 0, cur = 0, last = null;
  for (const d of days) { const t = new Date(d + 'T12:00:00').getTime(); cur = last !== null && Math.round((t - last) / 86400000) === 1 ? cur + 1 : 1; best = Math.max(best, cur); last = t; }
  S.streak = best;
  S.busiest = days.reduce((b, d) => !b || S.perDay[d].h + S.perDay[d].a > S.perDay[b].h + S.perDay[b].a ? d : b, null);
  const r = S.replyMs.slice().sort((a, b) => a - b); S.replyMedianMs = r.length ? r[Math.floor(r.length / 2)] : 0;
  delete S.times; delete S.replyMs;
  return S;
}
