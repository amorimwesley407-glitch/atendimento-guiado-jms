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

test('congelado: usa as datas do IXC, avisa o prazo vencido e ignora data de contrato normal', async () => {
  const ler = async (id) => (await servicos.resumoDoContrato(id)).contrato;
  const [noPrazo, passou, normal] = await Promise.all(['2101', '2102', '1234'].map(ler));
  assert.match(noPrazo.statusInternetTexto, /^Congelado até \d{2}\/\d{2}\/\d{4}$/); assert.equal(noPrazo.congelado.passou, false);
  assert.match(passou.statusInternetTexto, /prazo acabou em \d{2}\/\d{2}\/\d{4}$/); assert.equal(passou.congelado.passou, true);
  assert.equal(normal.congelado, null); assert.equal(normal.statusInternetTexto, 'Ativo');
});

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
  assert.equal(fluxo.s04.next, 's70');
  const suporte = fluxo.s70.opcoes.find(o => o.label === 'Suporte técnico');
  assert.deepEqual(['Internet', 'TV / Streaming', 'Telefonia móvel'].map(produto => suporte.next({ produto })), ['s05', 's05', 's63']);
  assert.equal(fluxo.s70.opcoes.find(o => o.label === 'Contratação').next, 's25');
  const motivos = p => fluxo.s70.opcoes.filter(o => !o.so || o.so.includes(p)).map(o => o.label).join('|');
  assert.match(motivos('Internet'), /Alteração \/ mudança[\s\S]*Instalação/); assert.doesNotMatch(motivos('Internet'), /chip/);
  assert.match(motivos('Telefonia móvel'), /Portabilidade[\s\S]*Contratar um chip/); assert.doesNotMatch(motivos('Telefonia móvel'), /mudança|Instalação/);
  assert.equal(fluxo.s19.tipo, 'cobertura');
  assert.equal(fluxo.s22.tipo, 'planos');
  assert.equal(fluxo.s22.opcoes[0].next, 's23');
  assert.equal(fluxo.s25.opcoes.find(o => o.label === 'Plano maior').next, 's72');
  assert.equal(fluxo.s43.opcoes[1].next({ motivoCancelamento: 'preco' }), 's71');
  assert.equal(fluxo.s43.opcoes[1].next({ motivoCancelamento: 'pausa' }), 's78');
  assert.equal(fluxo.s27.tipo, 'instalacao');
  assert.equal(fluxo.s32.tipo, 'acordo');
  assert.equal(fluxo.s47.tipo, 'desbloqueio');
  assert.equal(fluxo.s70.opcoes.find(o => o.label.startsWith('Instalação')).next, 's48');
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

test('lista de ONUs separa PON e modelo em todas as OLTs, mesmo quando a grade do IXC usa outro número', async (t) => {
  const originais = { ...servicos.fonte };
  t.after(() => Object.assign(servicos.fonte, originais));
  const idDaLinha = (d) => Buffer.from(`a:${Object.keys(d).length}:{${Object.entries(d).flat().map((v) => `s:${Buffer.byteLength(v)}:"${v}";`).join('')}}`).toString('base64');
  const linha = (olt, numero, ID, slot, pon, modelo, mac, macDoId = mac) => ({ id: idDaLinha({ ID, CHASSI: '0', MAC: macDoId, FRAME: '0', SLOT: slot, PON: pon, PONID: `0/${slot}/${pon}`, MODELO: modelo }), _celulas: [olt, numero, '0', slot, pon, modelo, mac] });
  const registros = [
    linha('1° OLT OSASCO', '1', '1', '16', '11', 'TPLG-XZ000-G3', '54504C4700000001'),
    linha('3° OLT SMART OSASCO', '1', '3', '6', '4', 'TPLG-XC220-G3v', '54504C4700000003'),
    linha('4° OLT JAGUARÉ', '3', '4', '1', '3', 'ALCL-G1425GA', '414C434C00000004'),
    linha('4° OLT JAGUARÉ', '3', '4', '1', '3', 'ALCL-G1425GA', '414C434C00000005', '54504C4799999999'), // o id fala de outra ONU: não adivinha
  ];
  servicos.fonte.listar = async (tabela) => (tabela === 'radpop_radio'
    ? { total: 3, registros: [{ id: '1', descricao: '1° OLT OSASCO ' }, { id: '3', descricao: '3° OLT  SMART OSASCO ' }, { id: '4', descricao: '4° OLT JAGUARÉ ' }] }
    : { total: registros.length, registros });
  const { onus } = await servicos.onusNaoAutorizadas();
  assert.deepEqual(onus.map((o) => [o.idOlt, o.olt, o.pon, o.modelo, o.outros]), [
    ['1', '1° OLT OSASCO', '0/16/11', 'TPLG-XZ000-G3', null],
    ['3', '3° OLT SMART OSASCO', '0/6/4', 'TPLG-XC220-G3v', null],
    ['4', '4° OLT JAGUARÉ', '0/1/3', 'ALCL-G1425GA', null],
    ['4', '4° OLT JAGUARÉ', null, null, '3 · 0 · 1 · 3 · ALCL-G1425GA'],
  ]);
});
