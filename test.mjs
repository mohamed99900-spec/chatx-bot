const realFetch = globalThis.fetch;
const sent = [];
globalThis.fetch = async (url, init) => {
  const u = typeof url === 'string' ? url : url.url;
  if (u.includes('api.telegram.org')) {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ ok: true, result: {} }), { headers: { 'content-type': 'application/json' } });
  }
  return realFetch(url, init);
};
const mod = await import('./worker.js');
const env = { BOT_TOKEN: 'TEST', BOT_USERNAME: 'chatx_test_bot', WEBHOOK_SECRET: 's3cr3t' };
const qs = process.argv.slice(2);
for (const q of qs) {
  const t0 = Date.now();
  const upd = { message: { message_id: 1, chat: { id: 42, type: 'private' }, from: { is_bot: false }, text: q } };
  await mod.default.fetch(new Request('https://bot.example/?s=s3cr3t', { method: 'POST', body: JSON.stringify(upd) }), env);
  const last = sent[sent.length - 1] || {};
  const t = (last.text || '').replace(/<[^>]+>/g, '');
  console.log('\n=== Q:', q, '|', (Date.now() - t0) + 'ms |', t.length, 'chars');
  console.log(t.slice(0, 700));
}
