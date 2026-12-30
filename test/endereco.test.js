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
  const completar = { genero: 'M', whatsapp: '11977771111' };
  const pedido = (extra) => ({ atendimento: 'a1', confirmado: true, novo, completar, ...extra });

  const c = await endereco.conferir('2001', { novo }, token);
  assert.deepEqual([c.noContrato, c.confere, c.podeDesfazer, c.outros.length], [false, false, false, 0]);
  assert.match(c.atual, /^Av\. Brasil, 900 · Km 18 · Osasco · 06190-000/);
  await assert.rejects(endereco.trocar('2001', pedido({ atual: 'outro' }), usuario, token), /mudou enquanto/);
  await assert.rejects(endereco.trocar('2001', pedido({ atual: c.atual, confirmado: false }), usuario, token), /Confirme/);
  await assert.rejects(endereco.conferir('2001', { novo: { ...novo, cidade: 'Xique' } }, token), /Não encontrei essa cidade/);
  await assert.rejects(endereco.conferir('2001', { novo: { ...novo, numero: '' } }, token), /número/);

  // Gênero e WhatsApp vazios no cadastro: sem eles o IXC recusa
  assert.deepEqual(c.faltam, { genero: true, whatsapp: true });
  await assert.rejects(endereco.trocar('2001', pedido({ atual: c.atual, completar: undefined }), usuario, token), /gênero/);
  for (const whatsapp of ['', '977771111', '01977771111', '119777711112']) await assert.rejects(endereco.trocar('2001', pedido({ atual: c.atual, completar: { genero: 'M', whatsapp } }), usuario, token), /WhatsApp/);
  assert.equal((await ler('cliente', '1502')).endereco, 'Av. Brasil');
  // Cidade com o estado junto, e cidades de mesmo nome
  const cidade = async (nome, contrato = '2001') => (await endereco.conferirCidade(contrato, { cidade: nome }, token)).cidade;
  for (const nome of ['Osasco', 'osasco sp', 'Osasco - SP', 'Osasco/SP', 'Osasco, sp', 'Osasco (SP)', 'OSASCO-SP']) assert.equal(await cidade(nome), 'Osasco', nome);
  assert.equal(await cidade('sao paulo sp'), 'São Paulo');
  for (const nome of ['Osasco MG', 'Osasco XX', 'Xique', 'SP', '- SP']) await assert.rejects(cidade(nome), /Não encontrei essa cidade/, nome);
  await assert.rejects(cidade(' '), /Informe/);
  await assert.rejects(cidade('Osasco', '9999'), /identidade/);
  const cidades = (await mock.listar('cidade', { query: '0', oper: '!=' })).registros;
  const outra = cidades.find((x) => x.nome === 'Barueri'); const guardada = { ...outra };
  Object.assign(outra, { nome: 'Osasco', uf: '17' });
  assert.deepEqual([await cidade('Osasco'), await cidade('Osasco SP'), await cidade('Osasco MG'), await cidade('Osasco - MG')], ['Osasco', 'Osasco', 'Osasco - MG', 'Osasco - MG']);
  Object.assign(outra, guardada);

  assert.equal((await endereco.trocar('2001', pedido({ atual: c.atual, novo: { ...novo, cidade: 'Osasco - SP' } }), usuario, token)).estado, 'confirmada');
  const cl = await ler('cliente', '1502');
  assert.deepEqual([cl.endereco, cl.numero, cl.cep, cl.cidade, cl.razao], ['Rua Nova', '50', '06030-000', '3653', 'Carlos Pereira']);
  // Corrige o número no mesmo atendimento: voltar ainda leva à casa antiga
  const certo = { ...novo, numero: '55' };
  const d = await endereco.conferir('2001', { novo: certo }, token);
  assert.deepEqual(d.faltam, { genero: false, whatsapp: false });
  assert.deepEqual([d.confere, d.podeDesfazer], [false, true]);
  await endereco.trocar('2001', { ...pedido({ atual: d.atual, completar: { genero: 'F', whatsapp: '11900000000' } }), novo: certo }, usuario, token);
  const completo = await ler('cliente', '1502');
  assert.deepEqual([completo.Sexo, completo.whatsapp], ['M', '(11) 97777-1111'], 'o que já existe não é trocado');
  assert.equal((await ler('cliente', '1502')).numero, '55');
  await endereco.desfazer('2001', pedido(), usuario, token);
  assert.deepEqual([(await ler('cliente', '1502')).endereco, (await ler('cliente', '1502')).complemento], ['Av. Brasil', 'Ap 12']);
  assert.equal((await ler('cliente', '1502')).Sexo, 'M', 'voltar o endereço não apaga o que foi completado');
  await assert.rejects(endereco.desfazer('2001', pedido(), usuario, token), /Não há troca/);

  // Contrato com endereço próprio: o cadastro do cliente fica como está
  const e = await endereco.conferir('1234', { novo }, token);
  assert.equal(e.noContrato, true);
  assert.deepEqual(e.faltam, { genero: false, whatsapp: false }, 'troca no contrato não mexe no cadastro');
  await endereco.trocar('1234', pedido({ atual: e.atual }), usuario, token);
  assert.deepEqual([(await ler('cliente_contrato', '1234')).endereco, (await ler('cliente', '1501')).endereco], ['Rua Nova', 'Rua das Flores']);

  Object.assign(await ler('cliente_contrato', '1235'), { id_cliente: '1502', endereco_padrao_cliente: 'S' });
  const f = await endereco.conferir('2001', { novo }, token);
  assert.deepEqual(f.outros.map((x) => x.id), ['1235']);
  await assert.rejects(endereco.trocar('2001', pedido({ atual: f.atual }), usuario, token), /outros contratos/);
  assert.equal((await endereco.trocar('2001', pedido({ atual: f.atual, outrosConfirmados: true }), usuario, token)).estado, 'confirmada');
});

test('IXC: preserva o resto do cadastro, relê e pausa se algo a mais mudar', async (t) => {
  const cliente = { id: '1', razao: 'Teste', tipo_pessoa: 'F', Sexo: '', whatsapp: '', senha: 'segredo', endereco: 'Rua Velha', numero: '1', bairro: 'Centro', cidade: '3653', uf: '4', cep: '06010-000', complemento: '', referencia: 'ao lado', bloco: '', apartamento: '', id_condominio: '0', latitude: '-23.5', longitude: '-46.7', endereco_cob: 'Cobrança', data_nascimento: '1990-05-17', crm_data_novo: '2025-03-07', data_admissao: '0000-00-00', ultima_atualizacao: '1' };
  // Como o IXC real: lê a data pela posição dd/mm/aaaa, venha como vier
  const lerData = (s) => { const [a, m, d] = `${s.slice(6, 10)}-${s.slice(3, 5)}-${s.slice(0, 2)}`.split('-').filter(Boolean).map(Number); return `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
  const comoIxc = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, /data_|_data$/.test(k) && v && !v.startsWith('0000') ? lerData(v) : v]));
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
  const comoAna = (fazer) => m('acesso-ixc').comToken('1:y', fazer);
  for (const nome of ['conferir', 'trocar', 'desfazer', 'conferirCidade']) { const original = endereco[nome]; endereco[nome] = (...a) => comoAna(() => original(...a)); }
  usuarios.registrarConsulta(token, '1', [{ id: '10' }]);
  const trocar = async (n = novo) => endereco.trocar('10', { atendimento: 'a1', confirmado: true, novo: n, completar: { genero: 'F', whatsapp: '(11) 98888-7777' }, atual: (await endereco.conferir('10', { novo: n }, token)).atual }, usuario, token);

  // Desligado por padrão: confere, mas não grava
  assert.equal((await endereco.conferir('10', { novo }, token)).gravacao.habilitada, false);
  await assert.rejects(trocar(), /não foi liberada/);
  Object.assign(config.endereco, { modo: 'teste', clienteTeste: '2' });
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
  assert.deepEqual([enviado.Sexo, enviado.whatsapp], ['F', '(11) 98888-7777']);
  assert.deepEqual([enviado.razao, enviado.endereco_cob, enviado.referencia, enviado.latitude], ['Teste', 'Cobrança', '', '']);
  assert.deepEqual([enviado.data_nascimento, enviado.data_admissao], ['17/05/1990', '0000-00-00']);
  assert.deepEqual([cliente.data_nascimento, cliente.crm_data_novo, cliente.senha], ['1990-05-17', '2025-03-07', 'segredo']);
  Object.assign(cliente, { Sexo: '', tipo_pessoa: 'J' });
  assert.equal((await endereco.conferir('10', { novo }, token)).faltam.genero, false, 'empresa não tem gênero');
  Object.assign(cliente, { Sexo: 'F', tipo_pessoa: 'F' });
  assert.equal((await endereco.desfazer('10', { confirmado: true }, usuario, token)).estado, 'confirmada');
  assert.deepEqual([cliente.endereco, cliente.referencia, cliente.latitude], ['Rua Velha', 'ao lado', '-23.5']);

  // Endereço no próprio contrato: grava só nele. A data vazia vai em branco, senão o IXC pede o motivo do cancelamento
  const contrato = tabelas.cliente_contrato[0];
  Object.assign(contrato, { endereco_padrao_cliente: 'N', endereco: 'Rua Própria', numero: '7', bairro: 'Vila', cep: '06010-000', cidade: '3653', data_cancelamento: '0000-00-00', pago_ate_data: '2026-09-10' });
  const clienteAntes = { ...cliente };
  aoGravar = (p) => {
    if (p.data_cancelamento) return [200, { type: 'error', message: 'É necessário informar o motivo do cancelamento!' }];
    Object.assign(contrato, comoIxc(p), { data_cancelamento: '0000-00-00' }); return [200, { type: 'success' }];
  };
  config.endereco.modo = 'tela';
  assert.equal((await trocar()).estado, 'confirmada');
  assert.equal(gravacoes.at(-1)[1], '/webservice/v1/cliente_contrato/10');
  assert.deepEqual([gravacoes.at(-1)[3].data_cancelamento, gravacoes.at(-1)[3].pago_ate_data], ['', '10/09/2026']);
  assert.deepEqual([contrato.endereco, contrato.pago_ate_data, contrato.endereco_padrao_cliente], ['Rua Nova', '2026-09-10', 'N']);
  assert.deepEqual(cliente, clienteAntes, 'o cadastro do cliente fica igual');
  assert.equal((await endereco.desfazer('10', { confirmado: true }, usuario, token)).estado, 'confirmada');
  assert.deepEqual([contrato.endereco, contrato.numero], ['Rua Própria', '7']);
  config.endereco.modo = 'teste'; Object.assign(contrato, { endereco_padrao_cliente: 'S', endereco: '' });

  aoGravar = (p) => { Object.assign(cliente, comoIxc(p), { senha: 'outra' }); return [200, { type: 'success' }]; };
  const r = await trocar();
  assert.equal(r.estado, 'incerta'); assert.match(r.motivo, /mudou outros dados/);
  assert.match(m('falhas-os').listar()[0].causa, /outros campos: senha/);
  await assert.rejects(trocar({ ...novo, numero: '51' }), /pausada/);
});
