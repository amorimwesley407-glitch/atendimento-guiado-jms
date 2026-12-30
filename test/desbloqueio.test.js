const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

function copia(t, env) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-desbloqueio-'));
  fs.cpSync(path.join(__dirname, '../src'), path.join(raiz, 'src'), { recursive: true });
  fs.writeFileSync(path.join(raiz, '.env'), env.join('\n'));
  const m = (n) => require(path.join(raiz, `src/${n}.js`));
  t.after(() => { m('armazenamento').fechar(); fs.rmSync(raiz, { recursive: true, force: true }); });
  const { token, usuario } = m('usuarios').criarPrimeiro({ usuario: 'ana', nome: 'Ana', senha: 'senhaboa123' });
  return { m, token, usuario, liberar: (id, corpo = { confirmado: true }) => m('desbloqueio').liberar(id, corpo, usuario, token) };
}
const hoje = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const diaDoMes = (n) => { const [a, m] = hoje().split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10); };

test('simulado: libera uma vez e recusa quem já usou, tem restrição, está congelado ou sem bloqueio', async (t) => {
  const { m, token, liberar } = copia(t, ['MODO=mock']);
  await assert.rejects(liberar('2001'), /identidade/);
  for (const [cliente, ids] of [['1501', ['1234']], ['1502', ['2001']], ['1503', ['2101', '2103']], ['1504', ['2201', '2202']]]) m('usuarios').registrarConsulta(token, cliente, ids.map((id) => ({ id })));
  await assert.rejects(liberar('2001', {}), /Confirme/);
  for (const [id, motivo] of [['1234', /não está bloqueada/], ['2101', /congelado/], ['2103', /contrato ativo/], ['2201', /no mês passado/], ['2202', /depois do pagamento/]]) await assert.rejects(liberar(id), motivo);
  assert.equal((await liberar('2001')).estado, 'confirmada');
  const { contrato } = await m('servicos').resumoDoContrato('2001');
  assert.equal(contrato.statusInternet, 'A'); assert.deepEqual(contrato.desbloqueio, { ultimo: hoje(), uso: 'mes', ativo: true, restricao: false, porFatura: false });
  await assert.rejects(liberar('2001'), /não está bloqueada/);
});

test('último uso: conta por mês, inclusive na virada do ano, e não adivinha sem a data', (t) => {
  const { m } = copia(t, ['MODO=mock']); const uso = (v) => m('servicos').desbloqueioDoContrato({ status_internet: 'CA', dt_ult_des_bloq_conf: v }).uso;
  assert.deepEqual([`${hoje()} 10:00:00`, diaDoMes(-1), diaDoMes(-2), '0000-00-00 00:00:00', '', undefined].map(uso), ['mes', 'passado', 'nao', 'nao', 'nao', '']);
});

test('IXC: usa o comando oficial com o token da pessoa, confere o contrato e não repete na dúvida', async (t) => {
  const contratos = ['10', '11', '12', '13'].map((id) => ({ id, id_cliente: '1', status: 'A', status_internet: 'CA', contrato_suspenso: 'N', dt_ult_des_bloq_conf: '0000-00-00 00:00:00' }));
  contratos[3].status_internet = 'CM';
  const gravacoes = []; let responder;
  const ixc = http.createServer(async (req, res) => {
    let corpo = ''; for await (const c of req) corpo += c;
    const p = JSON.parse(corpo);
    if (req.url.endsWith('/desbloqueio_confianca')) { gravacoes.push({ rota: `${req.method} ${req.url}`, quem: req.headers.authorization, p }); const [status, r] = responder(p); res.writeHead(status); return res.end(JSON.stringify(r)); }
    const registros = req.url.endsWith('/cliente_contrato') ? contratos.filter((x) => x.id === p.query) : [];
    res.end(JSON.stringify({ total: registros.length, registros }));
  });
  ixc.listen(0, '127.0.0.1'); await once(ixc, 'listening');
  t.after(() => { ixc.close(); ixc.closeAllConnections(); });
  const { m, token, liberar } = copia(t, ['MODO=ixc', `IXC_URL=http://127.0.0.1:${ixc.address().port}`]);
  const config = m('env'); m('usuarios').registrarConsulta(token, '1', contratos.map(({ id }) => ({ id })));
  const pedir = (id) => m('acesso-ixc').comToken('7:abc', () => liberar(id));

  await assert.rejects(pedir('10'), /ainda não ligou/);
  Object.assign(config.desbloqueio, { modo: 'teste', contratoTeste: '10' });
  await assert.rejects(pedir('11'), /em teste/); assert.equal(gravacoes.length, 0);
  responder = () => [200, { type: 'error', message: 'Desbloqueio desabilitado' }];
  const recusa = await pedir('10'); assert.equal(recusa.estado, 'recusada'); assert.match(recusa.motivo, /Desbloqueio desabilitado/);
  const aplicar = (p) => { contratos.find((x) => x.id === p.id).status_internet = 'A'; };
  responder = (p) => { aplicar(p); return [200, { type: 'success' }]; };
  assert.equal((await pedir('10')).estado, 'confirmada');
  assert.deepEqual(gravacoes.at(-1), { rota: 'POST /webservice/v1/desbloqueio_confianca', quem: `Basic ${Buffer.from('7:abc').toString('base64')}`, p: { id: '10' } });

  config.desbloqueio.modo = 'tela'; const antes = gravacoes.length;
  await assert.rejects(pedir('13'), /não é por fatura/); assert.equal(gravacoes.length, antes);
  // Deu erro, mas liberou: vale o que está gravado
  responder = (p) => { aplicar(p); return [500, {}]; };
  assert.equal((await pedir('11')).estado, 'confirmada');
  // Disse que deu certo, mas continua bloqueado: não repete
  responder = () => [200, { type: 'success' }];
  assert.equal((await pedir('12')).estado, 'incerta'); const total = gravacoes.length;
  await assert.rejects(pedir('12'), /não confirmou o pedido anterior/); assert.equal(gravacoes.length, total);
});
