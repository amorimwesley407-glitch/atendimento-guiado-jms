const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

test('pelo túnel: primeiro acesso recusado, só HTTPS e sessão Secure; no próprio computador nada muda', { timeout: 15000 }, async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-tunel-'));
  let processo;
  t.after(async () => {
    if (processo && processo.exitCode === null) { const saiu = once(processo, 'exit'); processo.kill(); await saiu; }
    fs.rmSync(pasta, { recursive: true, force: true });
  });
  for (const x of ['src', 'public', 'server.js']) fs.cpSync(path.join(__dirname, '..', x), path.join(pasta, x), { recursive: true });
  const reserva = net.createServer().listen(0, '127.0.0.1');
  await once(reserva, 'listening');
  const { port } = reserva.address();
  await new Promise((r) => { reserva.close(r); });
  processo = spawn(process.execPath, ['server.js'], { cwd: pasta, env: { ...process.env, MODO: 'mock', PORTA: String(port), PAINEL_HOSTS: 'painel.exemplo', BACKUP_PASTA: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => { processo.stdout.on('data', (d) => { if (String(d).includes('Painel:')) resolve(); }); });

  const pedir = (metodo, caminho, headers, corpo) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: metodo, path: caminho, headers: { 'X-Painel': '1', ...headers } }, (res) => {
      let texto = ''; res.on('data', (d) => { texto += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, texto }));
    });
    req.on('error', reject); req.end(corpo && JSON.stringify(corpo));
  });
  const tunel = { Host: 'painel.exemplo', Origin: 'https://painel.exemplo', 'X-Forwarded-Proto': 'https', 'CF-Connecting-IP': '203.0.113.9' };
  const local = { Host: `localhost:${port}`, Origin: `http://localhost:${port}` };
  const admin = { usuario: 'chefe', nome: 'Chefe', senha: 'senhaboa123' };

  assert.equal(JSON.parse((await pedir('GET', '/api/eu', tunel)).texto).daqui, false);
  assert.equal((await pedir('POST', '/api/primeiro-acesso', tunel, admin)).status, 403);
  // Mesmo se o túnel estiver configurado para trocar o Host por localhost
  assert.equal((await pedir('POST', '/api/primeiro-acesso', { ...local, 'CF-Connecting-IP': '203.0.113.9' }, admin)).status, 403);

  const criou = await pedir('POST', '/api/primeiro-acesso', local, admin);
  assert.equal(criou.status, 200);
  assert.doesNotMatch(criou.headers['set-cookie'][0], /Secure/);

  const entrou = await pedir('POST', '/api/entrar', tunel, admin);
  assert.equal(entrou.status, 200);
  assert.match(entrou.headers['set-cookie'][0], /; Secure/);
  assert.ok(entrou.headers['strict-transport-security']);

  const aberto = { ...tunel, Origin: 'http://painel.exemplo', 'X-Forwarded-Proto': 'http' };
  const desvio = await pedir('GET', '/?a=1', aberto);
  assert.deepEqual([desvio.status, desvio.headers.location], [308, 'https://painel.exemplo/?a=1']);
  assert.equal((await pedir('POST', '/api/entrar', aberto, admin)).status, 403);
  assert.equal((await pedir('GET', '/', { ...aberto, Host: 'outro.site' })).status, 403);
});
