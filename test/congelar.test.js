const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

function copia(t, env) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-congelar-'));
  fs.cpSync(path.join(__dirname, '../src'), path.join(raiz, 'src'), { recursive: true });
  fs.writeFileSync(path.join(raiz, '.env'), env.join('\n'));
  const m = (n) => require(path.join(raiz, `src/${n}.js`));
  t.after(() => { m('armazenamento').fechar(); fs.rmSync(raiz, { recursive: true, force: true }); });
  const { token, usuario } = m('usuarios').criarPrimeiro({ usuario: 'ana', nome: 'Ana', senha: 'senhaboa123' });
  return { m, token, usuario, congelar: m('congelar') };
}
const diaBrasil = (n = 0) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + n * 86400000));
const br = (s) => s.split('-').reverse().join('/');

test('simulado: congela, gera só os dias usados, não repete e religa', async (t) => {
  const { m, token, usuario, congelar } = copia(t, ['MODO=mock']); const servicos = m('servicos');
  const pedido = { confirmado: true, fim: diaBrasil(90) };
  await assert.rejects(congelar.congelar('1234', pedido, usuario, token), /identidade/);
  m('usuarios').registrarConsulta(token, '1501', [{ id: '1234' }]); m('usuarios').registrarConsulta(token, '1503', [{ id: '2103' }]);
  await assert.rejects(congelar.congelar('1234', { ...pedido, confirmado: false }, usuario, token), /Confirme/);
  for (const fim of ['', '2027-02-31', diaBrasil(), diaBrasil(181)]) await assert.rejects(congelar.congelar('1234', { ...pedido, fim }, usuario, token), /dia da volta|até 180/);
  await assert.rejects(congelar.congelar('2103', pedido, usuario, token), /contrato ativo/);
  assert.equal((await congelar.congelar('1234', pedido, usuario, token)).estado, 'confirmada');
  const r = await servicos.resumoDoContrato('1234');
  assert.equal(r.contrato.congelado.fim, pedido.fim); assert.equal(r.financeiro.abertos.length, 1); assert.ok(r.financeiro.abertos[0].valor < 119.9);
  await assert.rejects(congelar.congelar('1234', pedido, usuario, token), /já está congelado/);
  assert.equal((await congelar.religar('1234', { confirmado: true }, usuario, token)).estado, 'confirmada');
  assert.equal((await servicos.resumoDoContrato('1234')).contrato.congelado, null);
  await assert.rejects(congelar.religar('1234', { confirmado: true }, usuario, token), /não está congelado/);
});

test('IXC: usa o comando oficial com o token da pessoa, confere o que ficou gravado e não repete na dúvida', async (t) => {
  const novo = (id) => ({ id, id_cliente: '1', status: 'A', status_internet: 'A', contrato_suspenso: 'N', contrato: 'Plano', data_ativacao: '2025-03-07', data_cancelamento: '0000-00-00', data_inicial_suspensao: '2026-01-01', data_final_suspensao: '0000-00-00' });
  const contratos = ['10', '11', '12'].map(novo); const gravacoes = []; let responder;
  const ixc = http.createServer(async (req, res) => {
    let corpo = ''; for await (const c of req) corpo += c;
    const p = JSON.parse(corpo);
    if (req.method !== 'GET') { gravacoes.push({ rota: `${req.method} ${req.url}`, quem: req.headers.authorization, p }); const [status, r] = responder(p); res.writeHead(status); return res.end(JSON.stringify(r)); }
    const registros = req.url.endsWith('/cliente_contrato') ? contratos.filter((x) => x.id === p.query) : [];
    res.end(JSON.stringify({ total: registros.length, registros }));
  });
  ixc.listen(0, '127.0.0.1'); await once(ixc, 'listening');
  t.after(() => { ixc.close(); ixc.closeAllConnections(); });
  const { m, token, usuario, congelar } = copia(t, ['MODO=ixc', `IXC_URL=http://127.0.0.1:${ixc.address().port}`]);
  const config = m('env'); m('usuarios').registrarConsulta(token, '1', contratos.map(({ id }) => ({ id })));
  const fim = diaBrasil(90); const pedir = (id) => m('acesso-ixc').comToken('7:abc', () => congelar.congelar(id, { confirmado: true, fim }, usuario, token));

  await assert.rejects(pedir('10'), /não foi liberado/);
  Object.assign(config.congelamento, { modo: 'teste', contratoTeste: '10' });
  await assert.rejects(pedir('11'), /em teste/); assert.equal(gravacoes.length, 0);

  // O IXC recusa: mostra o motivo e pode tentar de novo
  responder = () => [200, { type: 'error', message: 'Contrato sem financeiro recebido' }];
  const recusa = await pedir('10'); assert.equal(recusa.estado, 'recusada'); assert.match(recusa.motivo, /sem financeiro recebido/);

  const aplicar = (p) => Object.assign(contratos.find((x) => x.id === p.id), { contrato_suspenso: 'S', status_internet: 'CM', data_final_suspensao: p.data_final_suspensao.split('/').reverse().join('-') });
  responder = (p) => { aplicar(p); return [200, { type: 'success', message: 'ok' }]; };
  assert.equal((await pedir('10')).estado, 'confirmada');
  const { rota, quem, p } = gravacoes.at(-1);
  assert.equal(rota, 'POST /webservice/v1/suspender_temporario_29546');
  assert.equal(quem, `Basic ${Buffer.from('7:abc').toString('base64')}`);
  assert.deepEqual([p.id, p.data_inicial_suspensao, p.data_final_suspensao, p.data_ativacao, p.data_cancelamento], ['10', br(diaBrasil()), br(fim), '07/03/2025', '']);

  config.congelamento.modo = 'tela';
  // Deu erro, mas congelou: vale o que está gravado
  responder = (corpo) => { aplicar(corpo); return [500, {}]; };
  assert.equal((await pedir('11')).estado, 'confirmada');
  // Disse que deu certo, mas não congelou: não repete
  responder = () => [200, { type: 'success' }];
  assert.equal((await pedir('12')).estado, 'incerta'); const total = gravacoes.length;
  await assert.rejects(pedir('12'), /não confirmou o pedido anterior/); assert.equal(gravacoes.length, total);
  // Religar não tem comando conhecido no IXC
  await assert.rejects(m('acesso-ixc').comToken('7:abc', () => congelar.religar('10', { confirmado: true }, usuario, token)), /ainda não está disponível/); assert.equal(gravacoes.length, total);
});
