const { test } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/env');

config.modo = 'mock';
config.usarIxc = false;
const servicos = require('../src/servicos');
const { validarFluxo } = require('../src/validar-fluxo');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('todos os destinos do fluxo são válidos', () => {
  const resultado = validarFluxo();
  assert.deepEqual(resultado.erros, []);
  assert.deepEqual(resultado.avisos, []);
  assert.ok(resultado.telas > 0);
});

test('fluxos unificados preservam comercial, renegociação, desbloqueio e instalação integrada', () => {
  const contexto = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/flows.js'), 'utf8'), contexto);
  const fluxo = contexto.window.FLUXO;
  assert.equal(fluxo.s01.opcoes.find(o => o.label === 'Quero contratar').next, 's19');
  assert.equal(fluxo.s04.opcoes.find(o => o.label === 'Contratação').next, 's25');
  assert.equal(fluxo.s19.tipo, 'cobertura');
  assert.equal(fluxo.s22.tipo, 'planos');
  assert.equal(fluxo.s27.tipo, 'instalacao');
  assert.equal(fluxo.s32.tipo, 'acordo');
  assert.equal(fluxo.s47.tipo, 'desbloqueio');
  assert.equal(fluxo.s04.opcoes.find(o => o.label.startsWith('Instalação')).next, 's48');
  assert.equal(fluxo.s48.tipo, 'assinaturaInstalacao');
  assert.equal(fluxo.s48.next, 's49');
  assert.equal(fluxo.s49.tipo, 'visita');
  assert.equal(fluxo.s49.next, 's46');
});

test('contratos simulados mantêm os diagnósticos esperados', async () => {
  for (const [id, diagnostico] of [['1234', 'conectado'], ['1235', 'optica'], ['2001', 'restricao']]) {
    const resumo = await servicos.resumoDoContrato(id);
    assert.equal(resumo.diagnostico.sugestao, diagnostico);
    assert.equal(resumo.consultas.conexao, 'ok');
  }
});

test('a prévia de identificação contém apenas nome e documento mascarados e o ID', () => {
  const cliente = { id: '1', nome: 'Ana Maria da Silva', documento: '12345678900', telefone: '11999999999', endereco: 'Rua de Teste', email: 'teste@example.com' };
  assert.deepEqual(servicos.clienteParaIdentificacao(cliente), { id: '1', nome: 'Ana M. d. S.', documento: '***.456.789-**' });
  assert.equal(servicos.clienteParaIdentificacao({ ...cliente, documento: '12345678000199' }).documento, '**.***.678/0001-**');
});

test('falha de conexão, financeiro e OS é distinta de consulta vazia', async (t) => {
  const listar = servicos.fonte.listar;
  const falhas = new Set(['radusuarios', 'fn_areceber', 'su_oss_chamado']);
  t.after(() => { servicos.fonte.listar = listar; });
  servicos.fonte.listar = async (tabela, opcoes) => {
    if (falhas.has(tabela)) throw new Error('Falha simulada');
    return listar(tabela, opcoes);
  };
  const resumo = await servicos.resumoDoContrato('1234');
  assert.equal(resumo.diagnostico.sugestao, null);
  assert.equal(resumo.consultas.conexao, 'indisponivel');
  assert.equal(resumo.consultas.financeiro, 'indisponivel');
  assert.equal(resumo.consultas.os, 'indisponivel');
  assert.equal(resumo.avisos.length, 3);
});
