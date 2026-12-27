// A stand-in for the providers that read documents (OpenAI and compatible, Gemini, Anthropic, Ollama): a real HTTP server
// on this machine that checks the request as they do and answers what the test says.
import http from 'node:http';

export const EVENTS = (list) => JSON.stringify({ events: list });
export const event = (over = {}) => ({ title: 'Parents meeting', date: '2026-10-13', end_date: '2026-10-13', start_time: '17:30', end_time: '', location: 'School', notes: '', repeat: 'none', repeat_until: '', quote: 'the meeting', ...over });

/** `reply(req)`: { status?, text? (the model's words), body? (the whole answer), hang? } ; `req`: { api, path, headers, body }. */
export async function fakeAi() {
  const seen = [];
  let reply = () => ({ text: EVENTS([event()]) });
  const wrap = (api, text) => ({
    openai: { choices: [{ message: { role: 'assistant', content: text } }] },
    gemini: { candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text }] } }] },
    anthropic: { content: [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text }] },
    ollama: { message: { role: 'assistant', content: text }, done: true },
  }[api]);
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const path = req.url;
      const api = path.endsWith(':generateContent') ? 'gemini' : path.endsWith('/messages') ? 'anthropic' : /^\/api\/(?:chat|show|tags)$/.test(path) ? 'ollama' : 'openai';
      const call = { api, path, headers: req.headers, body: raw ? JSON.parse(raw) : null };
      seen.push(call);
      const r = reply(call);
      if (r.hang) return;
      res.writeHead(r.status ?? 200, { 'content-type': 'application/json', ...(r.headers ?? {}) });
      res.end(r.raw ?? JSON.stringify(r.body ?? wrap(api, r.text ?? '')));
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`, seen,
    answer: (fn) => { reply = typeof fn === 'function' ? fn : () => fn; },
    close: () => { server.closeAllConnections(); return new Promise((r) => { server.close(r); }); },
  };
}
