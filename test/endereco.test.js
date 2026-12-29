const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

// Cada parte usa uma cópia do src/ com o próprio .env e o próprio banco
function copia(t, env) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-endereco-'));
  fs.cpSync(path.join(__dirname, '../src'), path.join(raiz, 'src'), { recursive: true });
  fs.writeFileSync(path.join(raiz, '.env'), env.join('\n'));
  const m = (n) => require(path.join(raiz, `src/${n}.js`));
  const usuarios = m('usuarios');
  t.after(() => { m('armazenamento').fechar(); fs.rmSync(raiz, { recursive: true, force: true }); });
  const { token, usuario } = usuarios.criarPrimeiro({ usuario: 'ana', nome: 'Ana', senha: 'senhaboa123' });
  return { m, usuarios, token, usuario, endereco: m('endereco') };
}
const novo = { rua: 'Rua Nova', numero: '50', bairro: 'Jardim', cidade: 'osasco', cep: '06030000', complemento: 'casa 2' };

test('simulado: troca no cadastro ou no contrato, corrige, avisa outros contratos e volta', async (t) => {
  const { m, usuarios, token, usuario, endereco } = copia(t, ['MODO=mock']);
  const mock = m('mock');
  const ler = async (tabela, id) => (await mock.listar(tabela, { query: id, oper: '=' })).registros[0];
  await assert.rejects(endereco.conferir('2001', { novo }, token), /identidade/);
  usuarios.registrarConsulta(token, '1502', [{ id: '2001' }]); usuarios.registrarConsulta(token, '1501', [{ id: '1234' }]);
  const pedido = (extra) => ({ atendimento: 'a1', confirmado: true, novo, ...extra });

  const c = await endereco.conferir('2001', { novo }, token);
  assert.deepEqual([c.noContrato, c.confere, c.podeDesfazer, c.outros.length], [false, false, false, 0]);
  assert.match(c.atual, /^Av\. Brasil, 900 · Km 18 · Osasco · 06190-000/);
  await assert.rejects(endereco.trocar('2001', pedido({ atual: 'outro' }), usuario, token), /mudou enquanto/);
  await assert.rejects(endereco.trocar('2001', pedido({ atual: c.atual, confirmado: false }), usuario, token), /Confirme/);
  await assert.rejects(endereco.conferir('2001', { novo: { ...novo, cidade: 'Xique' } }, token), /Não encontrei essa cidade/);
  await assert.rejects(endereco.conferir('2001', { novo: { ...novo, numero: '' } }, token), /número/);

  assert.equal((await endereco.trocar('2001', pedido({ atual: c.atual }), usuario, token)).estado, 'confirmada');
  const cl = await ler('cliente', '1502');
  assert.deepEqual([cl.endereco, cl.numero, cl.cep, cl.cidade, cl.razao], ['Rua Nova', '50', '06030-000', '3653', 'Carlos Pereira']);
  // Corrige o número no mesmo atendimento: voltar ainda leva à casa antiga
  const certo = { ...novo, numero: '55' };
  const d = await endereco.conferir('2001', { novo: certo }, token);
  assert.deepEqual([d.confere, d.podeDesfazer], [false, true]);
  await endereco.trocar('2001', { ...pedido({ atual: d.atual }), novo: certo }, usuario, token);
  assert.equal((await ler('cliente', '1502')).numero, '55');
  await endereco.desfazer('2001', pedido(), usuario, token);
  assert.deepEqual([(await ler('cliente', '1502')).endereco, (await ler('cliente', '1502')).complemento], ['Av. Brasil', 'Ap 12']);
  await assert.rejects(endereco.desfazer('2001', pedido(), usuario, token), /Não há troca/);

  // Contrato com endereço próprio: o cadastro do cliente fica como está
  const e = await endereco.conferir('1234', { novo }, token);
  assert.equal(e.noContrato, true);
  await endereco.trocar('1234', pedido({ atual: e.atual }), usuario, token);
  assert.deepEqual([(await ler('cliente_contrato', '1234')).endereco, (await ler('cliente', '1501')).endereco], ['Rua Nova', 'Rua das Flores']);

  Object.assign(await ler('cliente_contrato', '1235'), { id_cliente: '1502', endereco_padrao_cliente: 'S' });
  const f = await endereco.conferir('2001', { novo }, token);
  assert.deepEqual(f.outros.map((x) => x.id), ['1235']);
  await assert.rejects(endereco.trocar('2001', pedido({ atual: f.atual }), usuario, token), /outros contratos/);
  assert.equal((await endereco.trocar('2001', pedido({ atual: f.atual, outrosConfirmados: true }), usuario, token)).estado, 'confirmada');
});

test('IXC: preserva o resto do cadastro, relê e pausa se algo a mais mudar', async (t) => {
  const cliente = { id: '1', razao: 'Teste', senha: 'segredo', endereco: 'Rua Velha', numero: '1', bairro: 'Centro', cidade: '3653', uf: '4', cep: '06010-000', complemento: '', referencia: 'ao lado', bloco: '', apartamento: '', id_condominio: '0', latitude: '-23.5', longitude: '-46.7', endereco_cob: 'Cobrança', data_nascimento: '1990-05-17', crm_data_novo: '2025-03-07', data_admissao: '0000-00-00', ultima_atualizacao: '1' };
  // Como o IXC real: lê a data pela posição dd/mm/aaaa, venha como vier
  const lerData = (s) => { const [a, m, d] = `${s.slice(6, 10)}-${s.slice(3, 5)}-${s.slice(0, 2)}`.split('-').filter(Boolean).map(Number); return `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
  const comoIxc = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, /data_/.test(k) && !v.startsWith('0000') ? lerData(v) : v]));
  assert.equal(lerData('2025-03-07'), '0003-07-05'); // o estrago visto no cadastro de teste
  const tabelas = { cliente: [cliente], cliente_contrato: [{ id: '10', id_cliente: '1', status: 'A', endereco_padrao_cliente: 'S', endereco: '' }], cidade: [{ id: '3653', nome: 'Osasco', uf: '4' }] };
  let aoGravar; const gravacoes = [];
  const ixc = http.createServer(async (req, res) => {
    let corpo = ''; for await (const c of req) corpo += c;
    const p = JSON.parse(corpo);
    if (req.method !== 'GET') { gravacoes.push([req.method, req.url, req.headers.authorization, p]); const [status, r] = aoGravar(p); res.writeHead(status); return res.end(JSON.stringify(r)); }
    const registros = (tabelas[req.url.split('/')[3]] || []).filter((x) => String(x[p.qtype.split('.')[1]]).toLowerCase() === p.query.toLowerCase());
    res.end(JSON.stringify({ total: registros.length, registros }));
  });
  ixc.listen(0, '127.0.0.1'); await once(ixc, 'listening');
  t.after(() => { ixc.close(); ixc.closeAllConnections(); });
  const { m, usuarios, token, usuario, endereco } = copia(t, ['MODO=ixc', `IXC_URL=http://127.0.0.1:${ixc.address().port}`, 'IXC_TOKEN=1:x']);
  const config = m('env');
  usuarios.registrarConsulta(token, '1', [{ id: '10' }]);
  const trocar = async (n = novo) => endereco.trocar('10', { atendimento: 'a1', confirmado: true, novo: n, atual: (await endereco.conferir('10', { novo: n }, token)).atual }, usuario, token);

  // Desligado por padrão: confere, mas não grava
  assert.equal((await endereco.conferir('10', { novo }, token)).gravacao.habilitada, false);
  await assert.rejects(trocar(), /não foi liberada/);
  Object.assign(config.endereco, { modo: 'teste', token: '1:y', clienteTeste: '2' });
  await assert.rejects(trocar(), /só para um cliente/);
  assert.equal(gravacoes.length, 0);
  config.endereco.clienteTeste = '1';

  aoGravar = () => [200, { type: 'error', message: 'Preencha o campo X' }];
  assert.equal((await trocar()).estado, 'recusada');
  assert.equal(cliente.endereco, 'Rua Velha');
  aoGravar = () => [200, { type: 'success' }]; // disse que gravou, mas não gravou
  assert.equal((await trocar()).estado, 'incerta');
  assert.match(m('falhas-os').listar()[0].causa, /não guardou como pedido: endereco/);
  assert.doesNotMatch(JSON.stringify(m('falhas-os').listar()), /Rua Nova|Rua Velha/);

  aoGravar = (p) => { Object.assign(cliente, comoIxc(p), { ultima_atualizacao: '2' }); return [200, { type: 'success' }]; };
  assert.equal((await trocar()).estado, 'confirmada');
  const [metodo, url, credencial, enviado] = gravacoes.at(-1);
  assert.deepEqual([metodo, url], ['PUT', '/webservice/v1/cliente/1']);
  assert.equal(credencial, `Basic ${Buffer.from('1:y').toString('base64')}`);
  assert.deepEqual([enviado.razao, enviado.endereco_cob, enviado.referencia, enviado.latitude], ['Teste', 'Cobrança', '', '']);
  assert.deepEqual([enviado.data_nascimento, enviado.data_admissao], ['17/05/1990', '0000-00-00']);
  assert.deepEqual([cliente.data_nascimento, cliente.crm_data_novo, cliente.senha], ['1990-05-17', '2025-03-07', 'segredo']);
  assert.equal((await endereco.desfazer('10', { confirmado: true }, usuario, token)).estado, 'confirmada');
  assert.deepEqual([cliente.endereco, cliente.referencia, cliente.latitude], ['Rua Velha', 'ao lado', '-23.5']);

  // Endereço no próprio contrato: parado no uso normal até ser testado de verdade
  const contrato = tabelas.cliente_contrato[0]; Object.assign(contrato, { endereco_padrao_cliente: 'N', endereco: 'Rua Própria' });
  config.endereco.modo = 'tela';
  await assert.rejects(trocar(), /endereço próprio/);
  config.endereco.modo = 'teste'; Object.assign(contrato, { endereco_padrao_cliente: 'S', endereco: '' });

  aoGravar = (p) => { Object.assign(cliente, comoIxc(p), { senha: 'outra' }); return [200, { type: 'success' }]; };
  const r = await trocar();
  assert.equal(r.estado, 'incerta'); assert.match(r.motivo, /mudou outros dados/);
  assert.match(m('falhas-os').listar()[0].causa, /outros campos: senha/);
  await assert.rejects(trocar({ ...novo, numero: '51' }), /pausada/);
});
