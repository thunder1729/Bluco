// StudyAgent relay. The key lives in a Cloudflare secret, never in this file.
// Settings > Variables and Secrets: OPENROUTER_KEY (Secret), ALLOWED_ORIGIN (Text, e.g. https://yourname.github.io)
const hits = new Map(); // best-effort per-visitor limit; resets when the Worker restarts
export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST' };
    const reply = (status, message) => Response.json({ error: { code: status, message } }, { status, headers: cors });
    if (req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return reply(403, 'Origin not allowed');
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return reply(405, 'POST only');
    const ip = req.headers.get('CF-Connecting-IP'), now = Date.now();
    const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
    if (recent.length >= 6) return reply(429, 'Too many requests');
    hits.set(ip, [...recent, now]);
    const raw = await req.text();
    if (raw.length > 30000) return reply(413, 'Too long');
    let messages;
    try { messages = JSON.parse(raw).messages; } catch { return reply(400, 'Bad request'); }
    if (!Array.isArray(messages) || !messages.length || messages.length > 10 ||
        !messages.every(m => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string'))
      return reply(400, 'Bad request');
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.OPENROUTER_KEY, 'Content-Type': 'application/json', 'X-Title': 'StudyAgent' },
      body: JSON.stringify({ model: 'openrouter/free', max_tokens: 3000, messages: messages.map(({ role, content }) => ({ role, content })) })
    });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
};
