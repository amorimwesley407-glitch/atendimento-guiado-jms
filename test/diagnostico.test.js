const { test } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/env');
Object.assign(config, { rxMinimoOk: -25, rxMaximoOk: -17, rxCritico: -28, rxMaximo: -8, txCritico: -29, alertaDesconexoes30d: 20 });
const { diagnosticar } = require('../src/diagnostico');

const normal = { id: '1', login: 'teste', online: true, desconexoes30d: 1, fibra: { rx: -20, tx: -21, leituraRecente: true } };
const avaliar = (conexao) => diagnosticar({ contrato: { status: 'A', statusInternet: 'A' }, conexao, financeiro: { vencidos: [] }, consultas: { conexao: 'ok', financeiro: 'ok', os: 'ok' } });

test('classifica sinais críticos, instabilidade e falta de telemetria', () => {
  assert.equal(avaliar([normal]).nivel, 'normal');
  assert.equal(avaliar([{ ...normal, fibra: { ...normal.fibra, rx: -26 } }]).nivel, 'degradado');
  const txCritico = avaliar([{ ...normal, fibra: { ...normal.fibra, rx: null, tx: -30 } }]);
  assert.equal(txCritico.nivel, 'critico');
  assert.equal(txCritico.sugestao, 'optica');
  assert.equal(avaliar([{ ...normal, fibra: { ...normal.fibra, rx: -30, leituraRecente: false } }]).nivel, 'atencao');
  assert.equal(avaliar([{ ...normal, online: null }]).sugestao, null);
});

test('contrato congelado não é tratado como restrição financeira', () => {
  const r = diagnosticar({ contrato: { status: 'A', statusInternet: 'CM', statusInternetTexto: 'Congelado até 10/02/2027', congelado: { texto: 'Congelado até 10/02/2027' } }, conexao: [{ ...normal, online: false }], financeiro: { vencidos: [] }, consultas: { conexao: 'ok', financeiro: 'ok', os: 'ok' } });
  assert.equal(r.sugestao, null); assert.match(r.motivo, /Congelado até/); assert.doesNotMatch(r.acao, /financeiro/);
});

test('múltiplos logins exibem o pior nível sem pré-selecionar procedimento', () => {
  const resultado = avaliar([normal, { ...normal, id: '2', login: 'segundo', online: false, fibra: { ...normal.fibra, classificacaoQueda: { tipo: 'LOS', texto: 'Perda de sinal' } } }]);
  assert.equal(resultado.nivel, 'critico');
  assert.equal(resultado.sugestao, null);
  assert.equal(resultado.logins.length, 2);
});
