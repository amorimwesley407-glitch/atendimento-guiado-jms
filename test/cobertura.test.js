const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/env');

config.modo = 'mock';
config.usarIxc = false;
config.coberturaMetros = 500;
config.coberturaFolga = 1.4;
const servicos = require('../src/servicos');
const { consultar, consultarCep, lerLocal, metrosEntre, limparCache } = require('../src/cobertura');

beforeEach(limparCache);

test('lê a localização nos formatos que o cliente ou o mapa mandam', () => {
  const casa = { lat: -23.5329, lng: -46.7917 };
  for (const texto of ['-23.5329, -46.7917', '-23.5329,-46.7917', '-23,5329; -46,7917', '-23,5329, -46,7917', '(-23.5329, -46.7917)', '−23.5329 −46.7917',
    'https://maps.google.com/?q=-23.5329,-46.7917', 'https://www.google.com/maps/search/?api=1&query=-23.5329%2C-46.7917',
    'https://www.google.com/maps/search/-23.5329,+-46.7917?entry=tts', 'Casa: https://maps.google.com/maps?q=-23.5329%2C-46.7917&z=17&hl=pt-BR',
    'https://www.google.com/maps/place/Rua+X/@-23.6001,-46.9001,17z/data=!3m1!4b1!4m6!3m5!1s0x94:0x1!8m2!3d-23.5329!4d-46.7917!16s']) assert.deepEqual(lerLocal(texto), casa, texto);
  const graus = lerLocal('23°31\'58.4"S 46°47\'30.1"W');
  assert.ok(metrosEntre(graus, casa) < 5);
});

test('recusa o que não é o ponto exato da casa', () => {
  assert.throws(() => lerLocal(''), /Cole a localização/);
  assert.throws(() => lerLocal(undefined), /Cole a localização/);
  assert.throws(() => lerLocal('https://maps.app.goo.gl/AbC123'), /link curto/);
  assert.throws(() => lerLocal('https://www.google.com/maps/@-23.5329,-46.7917,17z'), /localização exata/); // só o centro da tela
  for (const cep of ['06030-000', '0603000', '06.030-000']) assert.throws(() => lerLocal(cep), /parece um CEP/);
  assert.throws(() => lerLocal('Rua das Flores, 120, 06000-000'), /localização exata/);
  assert.throws(() => lerLocal('23.5329, 46.7917'), /não fica no Brasil/);
});

test('distância confere com a medida conhecida', () => {
  assert.ok(Math.abs(metrosEntre({ lat: -23, lng: -46 }, { lat: -24, lng: -46 }) - 111195) < 100);
});

test('tem, cheia, não tem e fora da região', async () => {
  const tem = await consultar('-23.5329, -46.7917');
  assert.equal(tem.situacao, 'tem');
  assert.equal(tem.caixa.nome, 'CTO 138 - Rua das Flores');
  assert.ok(tem.caixa.livres > 0 && tem.caixas.every((c) => c.metros <= 500) && tem.semLocal > 0);
  const cheia = await consultar('-23.5600, -46.8200');
  assert.deepEqual([cheia.situacao, cheia.caixa.livres], ['cheia', 0]);
  const nao = await consultar('-23.5000, -46.7000');
  assert.equal(nao.situacao, 'nao');
  assert.ok(nao.caixa.metros > 500);
  assert.equal((await consultar('-3.7319, -38.5267')).situacao, 'conferir');
});

test('o limite de 500 metros é de cabo: perto, em dúvida e longe', async () => {
  // 1 metro = 1/111195 grau de latitude; ao sul da CTO 902 não há outra caixa
  assert.equal((await consultar(`${-23.56 - 355 / 111195}, -46.8200`)).situacao, 'cheia'); // 355 m x 1,4 = 497 m de cabo
  const limite = await consultar(`${-23.56 - 360 / 111195}, -46.8200`);
  assert.equal(limite.situacao, 'limite'); assert.ok(limite.caixa.cabo > 500);
  assert.equal((await consultar(`${-23.56 - 498 / 111195}, -46.8200`)).situacao, 'limite');
  assert.equal((await consultar(`${-23.56 - 502 / 111195}, -46.8200`)).situacao, 'nao');
});

test('falha nas portas não vira caixa cheia, e falha nas caixas não vira falta de cobertura', async (t) => {
  const listar = servicos.fonte.listar;
  t.after(() => { servicos.fonte.listar = listar; });
  servicos.fonte.listar = async (tabela, o) => { if (tabela === 'radpop_radio_cliente_fibra') throw new Error('falha'); return listar(tabela, o); };
  const r = await consultar('-23.5600, -46.8200');
  assert.deepEqual([r.situacao, r.caixa.livres], ['tem', null]);
  limparCache();
  servicos.fonte.listar = async () => { throw new Error('falha'); };
  await assert.rejects(consultar('-23.5600, -46.8200'), /Não consegui ler as caixas/);
});

test('a lista de caixas é lida uma vez, mesmo com consultas juntas', async (t) => {
  const listar = servicos.fonte.listar; let leituras = 0;
  t.after(() => { servicos.fonte.listar = listar; });
  servicos.fonte.listar = async (tabela, o) => { if (tabela === 'rad_caixa_ftth') leituras++; return listar(tabela, o); };
  await Promise.all([consultar('-23.5329, -46.7917'), consultar('-23.5600, -46.8200')]);
  await consultar('-23.5329, -46.7917');
  assert.equal(leituras, 1);
});

test('pelo CEP: tem, cheia, área grande e sem clientes', async () => {
  const tem = await consultarCep('06010000');
  assert.deepEqual([tem.situacao, tem.cep, tem.caixa.nome, tem.caixa.clientes], ['tem', '06010-000', 'CTO 139 - Rua das Acácias', 1]);
  assert.deepEqual([(await consultarCep('06030-000')).situacao, (await consultarCep('06040-000')).situacao, (await consultarCep('06999-000')).situacao], ['cheia', 'amplo', 'semDado']);
  for (const v of ['', '0601', null, '060100000']) await assert.rejects(consultarCep(v), /8 números/);
});

test('pelo CEP: conta o contrato que usa o endereço do cadastro do cliente', async (t) => {
  const listar = servicos.fonte.listar;
  t.after(() => { servicos.fonte.listar = listar; });
  servicos.fonte.listar = async (tabela, o) => {
    const r = await listar(tabela, o);
    return tabela === 'radusuarios' ? { ...r, registros: r.registros.map((l) => (l.id === '3003' ? { ...l, id_caixa_ftth: '201' } : l)) } : r;
  };
  const r = await consultarCep('06190-000');
  assert.deepEqual([r.caixa.nome, r.caixa.clientes], ['CTO 201 - Km 18', 1]);
});

test('pelo CEP: filtro ignorado pelo IXC e falha não viram resposta errada', async (t) => {
  const listar = servicos.fonte.listar;
  t.after(() => { servicos.fonte.listar = listar; });
  // O IXC devolve todo mundo quando não conhece o filtro
  servicos.fonte.listar = async (tabela, o) => (/\.cep$/.test(o.qtype || '') ? listar(tabela, { query: '', oper: '!=' }) : listar(tabela, o));
  assert.equal((await consultarCep('06999-000')).situacao, 'semDado');
  servicos.fonte.listar = async (tabela, o) => { if (tabela === 'cliente') throw new Error('falha'); return listar(tabela, o); };
  await assert.rejects(consultarCep('06010-000'), /Não consegui consultar esse CEP/);
});
