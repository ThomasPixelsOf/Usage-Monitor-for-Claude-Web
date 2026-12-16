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
    tokens: { input: 0, output: 0, context: 0 }, thinking: 0, tools: {}, files: 0, fileBytes: 0,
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
    for (const m of msgs) if (m && m.uuid) { byId.set(m.uuid, m); tok.set(m.uuid, estTok(weightOf(m))); }
    for (const m of msgs) {
      if (!m) continue;
      const side = m.sender === 'human' ? 'h' : m.sender === 'assistant' ? 'a' : null; if (!side) continue;
      const t = Date.parse(m.created_at);
      if (!isNaN(t)) {
        const k = day(t), d = S.perDay[k] = S.perDay[k] || { h: 0, a: 0, tok: 0 };
        d[side]++; d.tok += tok.get(m.uuid) || 0;
        const dt = new Date(t); S.perHour[dt.getHours()]++; S.perWeekday[(dt.getDay() + 6) % 7]++;
        S.first = S.first ? Math.min(S.first, t) : t; S.last = Math.max(S.last, t);
      }
      if (side === 'h') { S.human++; S.tokens.input += tok.get(m.uuid) || 0; } else { S.assistant++; S.tokens.output += tok.get(m.uuid) || 0; }
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (!b) continue;
        if (b.type === 'thinking') S.thinking++;
        if (b.type === 'tool_use') { const f = toolFamily(b.name, b.integration_name); S.tools[f] = (S.tools[f] || 0) + 1; }
      }
      for (const a of Array.isArray(m.attachments) ? m.attachments : []) if (a) { S.files++; S.fileBytes += Number(a.file_size) || 0; }
      for (const a of Array.isArray(m.files) ? m.files : []) if (a && typeof a === 'object') { S.files++; S.fileBytes += Number(a.size_bytes) || 0; }
      const u = Date.parse(m.updated_at); if (!isNaN(t) && !isNaN(u) && u - t > 5000) S.editedAfter++;
      if (m.parent_message_uuid) { const v = sib.get(m.parent_message_uuid) || { h: 0, a: 0 }; v[side]++; sib.set(m.parent_message_uuid, v); }
    }
    for (const v of sib.values()) { S.regenerated += Math.max(0, v.a - 1); S.editedVersions += Math.max(0, v.h - 1); }
    // context re-sent with each reply: tokens of the branch before the reply's parent message (estimate, counted as cache reads by the API)
    const cum = new Map();
    const branch = id => { const chain = []; let cur = id, base = 0; const seen = new Set();
      while (cur && byId.has(cur) && !seen.has(cur)) { seen.add(cur); if (cum.has(cur)) { base = cum.get(cur); break; } chain.push(cur); cur = byId.get(cur).parent_message_uuid; }
      let total = base; for (let k = chain.length - 1; k >= 0; k--) { total += tok.get(chain[k]) || 0; cum.set(chain[k], total); } return cum.get(id) || base; };
    for (const m of msgs) {
      if (!m || m.sender !== 'assistant') continue;
      const p = byId.get(m.parent_message_uuid), pp = p && p.parent_message_uuid;
      if (pp && byId.has(pp)) S.tokens.context += branch(pp);
    }
  }
  S.projects = S.projects.size;
  S.activeDays = Object.keys(S.perDay).length;
  return S;
}
