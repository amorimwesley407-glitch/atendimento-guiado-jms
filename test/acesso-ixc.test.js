const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const raiz = path.join(__dirname, '..');
const TOKEN = { ana: `76:${'a'.repeat(64)}`, bia: `90:${'b'.repeat(64)}`, parcial: `91:${'c'.repeat(64)}`, ruim: `92:${'d'.repeat(64)}` };
const ANTIGO = `1:${'e'.repeat(64)}`;

test('cada pedido ao IXC leva o token de quem está logado, e sem token nada é chamado', { timeout: 30000 }, async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-acesso-'));
  const chamadas = []; let recusarTudo = false;
  const ixc = http.createServer(async (req, res) => {
    let corpo = ''; for await (const c of req) corpo += c;
    const p = JSON.parse(corpo); const tabela = req.url.split('/')[3];
    const quem = Buffer.from(String(req.headers.authorization).replace('Basic ', ''), 'base64').toString();
    chamadas.push({ quem, tabela, query: p.query });
    if (recusarTudo || quem === TOKEN.ruim) { res.writeHead(401); return res.end('{}'); }
    if (quem === TOKEN.parcial && tabela === 'fn_areceber') return res.end(JSON.stringify({ type: 'error', message: 'Sem permissão' }));
    setTimeout(() => res.end(JSON.stringify({ total: 0, registros: [] })), tabela === 'cliente' ? 30 : 0); // pedidos ao mesmo tempo se cruzam
  });
  ixc.listen(0, '127.0.0.1'); await once(ixc, 'listening');
  const reserva = net.createServer(); reserva.listen(0, '127.0.0.1'); await once(reserva, 'listening');
  const porta = reserva.address().port; await new Promise((r) => { reserva.close(r); });
  for (const nome of ['src', 'public']) fs.cpSync(path.join(raiz, nome), path.join(pasta, nome), { recursive: true });
  fs.copyFileSync(path.join(raiz, 'server.js'), path.join(pasta, 'server.js'));
  const env = (chave) => fs.writeFileSync(path.join(pasta, '.env'), ['MODO=ixc', `PORTA=${porta}`, `IXC_URL=http://127.0.0.1:${ixc.address().port}`, `IXC_TOKEN=${ANTIGO}`, `CHAVE_TOKENS=${chave}`, 'GRAVACAO_ONU=desligada'].join('\n'));
  let processo; let saida = '';
  const ligar = async () => {
    processo = spawn(process.execPath, ['server.js'], { cwd: pasta, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    processo.stdout.on('data', (d) => { saida += d; });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${porta}/api/eu`)).ok) return; } catch { /* ainda subindo */ } await new Promise((r) => { setTimeout(r, 50); }); }
    throw new Error('servidor não subiu');
  };
  const desligar = async () => { if (processo?.exitCode === null) { const saiu = once(processo, 'exit'); processo.kill(); await saiu; } };
  t.after(async () => { await desligar(); ixc.close(); ixc.closeAllConnections(); fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  const base = `http://127.0.0.1:${porta}`;
  const pedir = async (cookie, rota, corpo) => {
    const r = await fetch(base + rota, { method: corpo ? 'POST' : 'GET', headers: { Cookie: cookie, ...(corpo ? { Origin: base, 'X-Painel': '1' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    return { status: r.status, dados: await r.json().catch(() => ({})), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };

  // Sem a chave no .env: não guarda token e mostra a linha pronta
  env(''); await ligar();
  let ana = (await pedir('', '/api/primeiro-acesso', { usuario: 'ana', nome: 'Ana', senha: 'senhaboa123' })).cookie;
  const linha = (await pedir(ana, '/api/usuarios')).dados.linhaChave;
  assert.match(linha, /^CHAVE_TOKENS=[0-9a-f]{64}$/);
  assert.equal((await pedir(ana, '/api/usuarios/ana/token', { token: TOKEN.ana })).status, 409);
  await desligar();
  env(linha.split('=')[1]); await ligar();
  assert.match(saida, /IXC_TOKEN não é mais usado/);
  ana = (await pedir('', '/api/entrar', { usuario: 'ana', senha: 'senhaboa123' })).cookie;

  // Sem token: entra no painel, e o IXC não é chamado nem com o token antigo do .env
  for (const rota of ['/api/clientes?busca=1234', '/api/os', '/api/onus', '/api/teste-conexao']) {
    const r = await pedir(ana, rota);
    assert.deepEqual([r.status, r.dados.semToken], [403, true], rota); assert.match(r.dados.erro, /abra Usuários/);
  }
  assert.equal((await pedir(ana, '/api/cobertura', { cep: '06000000' })).status, 403);
  assert.equal((await pedir(ana, '/api/boletos/1/pdf')).status, 403);
  assert.equal((await pedir(ana, '/api/dashboard')).dados.osAbertas, null);
  assert.equal((await pedir(ana, '/api/andamento')).status, 200);
  assert.equal(chamadas.length, 0);

  // Testa antes de guardar
  assert.match((await pedir(ana, '/api/usuarios/ana/token', { token: 'so-o-hash' })).dados.erro, /inválido/);
  assert.match((await pedir(ana, '/api/usuarios/ana/token', { token: TOKEN.ruim })).dados.erro, /não aceitou/);
  assert.equal((await pedir(ana, '/api/status')).dados.usuario.temToken, false);
  assert.deepEqual((await pedir(ana, '/api/usuarios/ana/token', { token: TOKEN.ana })).dados.teste, { semPermissao: [], semResposta: [] });
  const criada = await pedir(ana, '/api/usuarios', { usuario: 'bia', nome: 'Bia', perfil: 'atendente', tokenIxc: TOKEN.bia });
  assert.equal(criada.dados.usuario.temToken, true);
  assert.equal((await pedir(ana, '/api/usuarios', { usuario: 'caio', nome: 'Caio', perfil: 'atendente', tokenIxc: TOKEN.ruim })).status, 400);
  assert.match((await pedir(ana, '/api/usuarios', { usuario: 'caio', nome: 'Caio', perfil: 'atendente', tokenIxc: TOKEN.bia })).dados.erro, /já cadastrado para Bia/);
  const caio = await pedir(ana, '/api/usuarios', { usuario: 'caio', nome: 'Caio', perfil: 'atendente', tokenIxc: TOKEN.parcial });
  assert.deepEqual([caio.status, caio.dados.teste.semPermissao], [200, ['Contas a receber']], 'token ruim não deixou o usuário pela metade');

  let bia = (await pedir('', '/api/entrar', { usuario: 'bia', senha: criada.dados.senhaTemporaria })).cookie;
  await pedir(bia, '/api/senha', { atual: criada.dados.senhaTemporaria, nova: 'outrasenha123' });
  assert.equal((await pedir(bia, '/api/usuarios/bia/token', { token: TOKEN.bia })).status, 403, 'só o administrador mexe em token');

  // Ao mesmo tempo: cada busca com o seu
  chamadas.length = 0;
  await Promise.all(Array.from({ length: 20 }, (_, i) => pedir(i % 2 ? ana : bia, `/api/clientes?busca=${i % 2 ? '1111' : '2222'}${i}`)));
  assert.ok(chamadas.length >= 20);
  for (const c of chamadas.filter((x) => /^(1111|2222)/.test(x.query))) assert.equal(c.quem, c.query.startsWith('1111') ? TOKEN.ana : TOKEN.bia);
  assert.ok(chamadas.every((c) => c.quem !== ANTIGO));

  // Nada de token na tela, no arquivo ou na janela do servidor
  const arquivo = path.join(pasta, 'dados', 'usuarios.json');
  const lista = (await pedir(ana, '/api/usuarios')).dados;
  assert.equal(lista.usuarios.find((x) => x.usuario === 'bia').idIxc, '90');
  for (const texto of [JSON.stringify(lista), fs.readFileSync(arquivo, 'utf8'), saida]) assert.doesNotMatch(texto, /a{64}|b{64}|c{64}|d{64}|e{64}/);

  // Token vencido no IXC: avisa em português
  recusarTudo = true;
  assert.match((await pedir(bia, '/api/os')).dados.erro, /token do IXC pode estar errado, vencido/);
  recusarTudo = false;

  // Removido: para na hora
  await pedir(ana, '/api/usuarios/bia/token', { remover: true }); chamadas.length = 0;
  assert.match((await pedir(bia, '/api/os')).dados.erro, /Peça ao administrador/);
  assert.equal(chamadas.length, 0);

  // Copiar o token guardado de um para outro, ou trocar a chave, não dá acesso
  await desligar();
  const guardados = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  guardados.find((x) => x.usuario === 'bia').tokenIxc = guardados.find((x) => x.usuario === 'ana').tokenIxc;
  fs.writeFileSync(arquivo, JSON.stringify(guardados));
  await ligar();
  bia = (await pedir('', '/api/entrar', { usuario: 'bia', senha: 'outrasenha123' })).cookie;
  assert.equal((await pedir(bia, '/api/os')).dados.semToken, true);
  await desligar(); env('f'.repeat(64)); await ligar();
  ana = (await pedir('', '/api/entrar', { usuario: 'ana', senha: 'senhaboa123' })).cookie;
  assert.equal((await pedir(ana, '/api/os')).dados.semToken, true);
  assert.equal((await pedir(ana, '/api/usuarios')).dados.usuarios.find((x) => x.usuario === 'ana').tokenIlegivel, true);
});
