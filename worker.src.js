/* 课题组学生端 · Cloudflare Worker
 * 绑定：KV 命名空间 LAB；机密变量 PI_KEY；可选文本变量 TZ_NAME（默认 Europe/London）
 * 学生只能用自己的专属令牌读写自己的周报和待办，并读取资料页。
 */
const STUDENT_HTML = __STUDENT_HTML__;

const MAX_BODY = 600000;
const LIM = { rep: 10000, todoText: 300, todos: 300, name: 100, handbook: 100000, lib: 300, libStr: 600 };

function cors(extra) {
  return Object.assign({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-PI-Key',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Max-Age': '86400'
  }, extra || {});
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: cors({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }) });
}
function fail(status, msg) { return json({ error: msg }, status); }

async function sha256hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
}
async function safeEqual(a, b) {
  const x = await sha256hex(String(a)), y = await sha256hex(String(b));
  let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
const SID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function pad(n) { return n < 10 ? '0' + n : '' + n; }
function curWeek(env) {
  const tz = (env && env.TZ_NAME) || 'Europe/London';
  let parts;
  try { parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()); }
  catch (e) { parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()); }
  const g = {}; parts.forEach(function (p) { g[p.type] = p.value; });
  const d = new Date(Date.UTC(+g.year, +g.month - 1, +g.day));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
function validWeek(w) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w || '')) return false;
  const d = new Date(w + 'T00:00:00Z');
  return !isNaN(d) && d.getUTCDay() === 1;
}
function str(v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }
function uid() { const a = new Uint8Array(6); crypto.getRandomValues(a); return 't' + Array.from(a).map(function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw { status: 413, msg: '内容太大' };
  try { return JSON.parse(text || '{}'); } catch (e) { throw { status: 400, msg: '请求格式不对' }; }
}
async function kvGet(env, key) {
  const t = await env.LAB.get(key);
  if (t == null) return null;
  try { return JSON.parse(t); } catch (e) { return null; }
}
async function kvPut(env, key, obj) {
  const text = JSON.stringify(obj);
  try { await env.LAB.put(key, text); }
  catch (e) { await new Promise(function (r) { setTimeout(r, 1100); }); await env.LAB.put(key, text); }
}

async function studentFor(request, env) {
  const m = /^Bearer\s+(\S+)$/.exec(request.headers.get('Authorization') || '');
  if (!m || !TOKEN_RE.test(m[1])) return null;
  const sid = await env.LAB.get('tok:' + await sha256hex(m[1]));
  if (!sid) return null;
  const rec = await kvGet(env, 'stu:' + sid);
  if (!rec) return null;
  return { sid: sid, rec: rec };
}
function newRec(name) { return { name: name || '', tok: null, reports: {}, todos: [], seen: 0 }; }
function publicRec(rec) { return { reports: rec.reports, todos: rec.todos }; }

/* ---------- 学生接口 ---------- */
async function apiMe(request, env) {
  const s = await studentFor(request, env);
  if (!s) return fail(401, 'invalid');
  const now = Date.now();
  if (now - (s.rec.seen || 0) > 3600000) { s.rec.seen = now; await kvPut(env, 'stu:' + s.sid, s.rec); }
  const res = (await kvGet(env, 'res')) || { handbook: '', library: [], u: 0 };
  return json({ name: s.rec.name, week: curWeek(env), now: now, reports: s.rec.reports, todos: s.rec.todos, resources: res });
}
async function apiReport(request, env) {
  const s = await studentFor(request, env);
  if (!s) return fail(401, 'invalid');
  const b = await readJson(request);
  const wk = str(b.week, 10);
  if (!validWeek(wk)) return fail(400, '周次不对');
  if (wk !== curWeek(env)) return fail(403, '只能修改本周的周报');
  const r = { done: str(b.done, LIM.rep), stuck: str(b.stuck, LIM.rep), next: str(b.next, LIM.rep), u: Date.now(), by: 's' };
  if (!r.done.trim() && !r.stuck.trim() && !r.next.trim()) delete s.rec.reports[wk]; else s.rec.reports[wk] = r;
  await kvPut(env, 'stu:' + s.sid, s.rec);
  return json({ ok: true, u: r.u });
}
async function apiTodo(request, env) {
  const s = await studentFor(request, env);
  if (!s) return fail(401, 'invalid');
  const b = await readJson(request);
  const todos = s.rec.todos;
  const now = Date.now();
  if (b.op === 'add') {
    const text = str(b.text, LIM.todoText).trim();
    if (!text) return fail(400, '内容为空');
    if (todos.length >= LIM.todos) return fail(400, '待办太多了');
    let id = typeof b.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(b.id) ? b.id : uid();
    if (todos.some(function (t) { return t.id === id; })) return json({ ok: true, id: id });
    todos.push({ id: id, text: text, done: false, by: 's', dts: now });
    await kvPut(env, 'stu:' + s.sid, s.rec);
    return json({ ok: true, id: id });
  }
  const t = todos.filter(function (x) { return x.id === b.id; })[0];
  if (!t) return fail(404, '找不到这条待办');
  if (b.op === 'toggle') { t.done = !!b.done; t.dts = now; }
  else if (b.op === 'del') {
    if (t.by !== 's') return fail(403, '这条待办是老师布置的，不能删除');
    s.rec.todos = todos.filter(function (x) { return x !== t; });
  } else return fail(400, '操作不对');
  await kvPut(env, 'stu:' + s.sid, s.rec);
  return json({ ok: true });
}

/* ---------- 老师接口 ---------- */
async function isPi(request, env) {
  if (!env.PI_KEY) return false;
  const k = request.headers.get('X-PI-Key') || '';
  return k.length > 0 && await safeEqual(k, env.PI_KEY);
}
async function apiPiDump(env) {
  const out = {};
  let cursor;
  do {
    const l = await env.LAB.list({ prefix: 'stu:', cursor: cursor });
    for (const k of l.keys) {
      const rec = await kvGet(env, k.name);
      if (rec) out[k.name.slice(4)] = { name: rec.name, reports: rec.reports, todos: rec.todos, seen: rec.seen || 0, active: !!rec.tok };
    }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  const res = await kvGet(env, 'res');
  return json({ students: out, res: { u: res ? res.u : 0 }, week: curWeek(env) });
}
function cleanTodoList(arr) {
  return (Array.isArray(arr) ? arr : []).slice(0, LIM.todos).map(function (t) {
    return { id: str(t && t.id, 40), text: str(t && t.text, LIM.todoText), done: !!(t && t.done), by: t && t.by === 's' ? 's' : 'p', dts: Number(t && t.dts) || 0 };
  }).filter(function (t) { return t.id && SID_RE.test(t.id) && t.text.trim(); });
}
async function apiPiPush(request, env) {
  const b = await readJson(request);
  const reportStamps = {};
  const now = Date.now();
  for (const sid of (Array.isArray(b.revoke) ? b.revoke : [])) {
    if (!SID_RE.test(sid || '')) continue;
    const rec = await kvGet(env, 'stu:' + sid);
    if (rec && rec.tok) { await env.LAB.delete('tok:' + rec.tok); rec.tok = null; await kvPut(env, 'stu:' + sid, rec); }
  }
  for (const sid of (Array.isArray(b.purge) ? b.purge : [])) {
    if (!SID_RE.test(sid || '')) continue;
    const rec = await kvGet(env, 'stu:' + sid);
    if (rec && rec.tok) await env.LAB.delete('tok:' + rec.tok);
    if (rec) await env.LAB.delete('stu:' + sid);
  }
  for (const s of (Array.isArray(b.students) ? b.students : [])) {
    if (!s || !SID_RE.test(s.sid || '') || !TOKEN_RE.test(s.token || '')) continue;
    const key = 'stu:' + s.sid;
    const rec = (await kvGet(env, key)) || newRec();
    const before = JSON.stringify(rec);
    const hash = await sha256hex(s.token);
    if (rec.tok && rec.tok !== hash) await env.LAB.delete('tok:' + rec.tok);
    if (rec.tok !== hash || (await env.LAB.get('tok:' + hash)) !== s.sid) await env.LAB.put('tok:' + hash, s.sid);
    rec.tok = hash;
    rec.name = str(s.name, LIM.name);
    // 待办：学生自己加的保留（除非老师删了），老师布置的以老师为准，完成状态按时间戳取新的
    const deleted = Array.isArray(s.deleted) ? s.deleted.map(String) : [];
    const incoming = cleanTodoList(s.todos);
    const old = {}; rec.todos.forEach(function (t) { old[t.id] = t; });
    const next = [];
    rec.todos.forEach(function (t) {
      if (t.by !== 's' || deleted.indexOf(t.id) >= 0) return;
      const inc = incoming.filter(function (x) { return x.id === t.id; })[0];
      if (inc && inc.dts > (t.dts || 0)) { t.done = inc.done; t.dts = inc.dts; }
      next.push(t);
    });
    incoming.forEach(function (t) {
      if (t.by === 's') return;
      const o = old[t.id];
      if (o && (o.dts || 0) > t.dts) { t.done = o.done; t.dts = o.dts; }
      next.push(t);
    });
    rec.todos = next.slice(0, LIM.todos);
    // 老师代录的周报
    reportStamps[s.sid] = {};
    for (const r of (Array.isArray(s.reports) ? s.reports : [])) {
      const wk = str(r && r.week, 10);
      if (!validWeek(wk)) continue;
      const done = str(r.done, LIM.rep), stuck = str(r.stuck, LIM.rep), nx = str(r.next, LIM.rep);
      if (!done.trim() && !stuck.trim() && !nx.trim()) { delete rec.reports[wk]; continue; }
      const cur = rec.reports[wk];
      if (cur && cur.done === done && cur.stuck === stuck && cur.next === nx) { reportStamps[s.sid][wk] = cur.u; continue; }
      rec.reports[wk] = { done: done, stuck: stuck, next: nx, u: now, by: 'p' };
      reportStamps[s.sid][wk] = now;
    }
    if (JSON.stringify(rec) !== before) await kvPut(env, key, rec);
  }
  if (b.resources && typeof b.resources === 'object') {
    const lib = (Array.isArray(b.resources.library) ? b.resources.library : []).slice(0, LIM.lib).map(function (x) {
      return { cat: str(x && x.cat, LIM.libStr), title: str(x && x.title, LIM.libStr), link: str(x && x.link, LIM.libStr), note: str(x && x.note, LIM.libStr) };
    }).filter(function (x) { return x.title.trim(); });
    const res = { handbook: str(b.resources.handbook, LIM.handbook), library: lib, lang: b.resources.lang === 'en' ? 'en' : 'zh', u: now };
    const cur = await kvGet(env, 'res');
    if (!cur || cur.lang !== res.lang || cur.handbook !== res.handbook || JSON.stringify(cur.library) !== JSON.stringify(res.library)) await kvPut(env, 'res', res);
  }
  return json({ ok: true, reports: reportStamps });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    try {
      if (request.method === 'GET' && (path === '/' || path === '/index.html')) {
        return new Response(STUDENT_HTML, { headers: {
          'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
          'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        } });
      }
      if (path === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } });
      if (!env.LAB) return fail(500, 'KV 没有绑定：请在 Worker 设置里添加名为 LAB 的 KV 绑定');
      if (request.method === 'GET' && path === '/api/me') return await apiMe(request, env);
      if (request.method === 'PUT' && path === '/api/report') return await apiReport(request, env);
      if (request.method === 'POST' && path === '/api/todo') return await apiTodo(request, env);
      if (path.indexOf('/api/pi/') === 0) {
        if (!env.PI_KEY) return fail(500, '还没有设置 PI_KEY');
        if (!(await isPi(request, env))) return fail(401, '密钥不对');
        if (request.method === 'GET' && path === '/api/pi/ping') return json({ ok: true, week: curWeek(env) });
        if (request.method === 'GET' && path === '/api/pi/dump') return await apiPiDump(env);
        if (request.method === 'POST' && path === '/api/pi/push') return await apiPiPush(request, env);
      }
      return fail(404, 'not found');
    } catch (e) {
      if (e && e.status) return fail(e.status, e.msg);
      return fail(500, '服务器出错了');
    }
  }
};
