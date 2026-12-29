const { test } = require('node:test');
const assert = require('node:assert/strict');
const { agrupar } = require('../src/incidentes');

test('agrupa logins únicos e exclui contratos bloqueados ou inativos', () => {
  const logins = ['N', 'N', 'N', 'S', '', 'N', 'N'].map((online, i) => ({ id: String(i + 1), id_contrato: String(i + 1), online, ativo: 'S' }));
  const contratos = logins.map((l) => ({ id: l.id_contrato, status: l.id === '7' ? 'I' : 'A', status_internet: l.id === '6' ? 'FA' : 'A' }));
  const fibras = logins.map((l) => ({ id_login: l.id, id_transmissor: '2', ponid: '0/2/3', id_caixa_ftth: '201' }));
  const analise = agrupar([...fibras, fibras[0]], logins, contratos);
  const pon = analise.itens.find((g) => g.tipo === 'PON');
  assert.equal(pon.total, 5);
  assert.equal(pon.offline, 3);
  assert.equal(pon.desconhecidos, 1);
  assert.equal(pon.suspeita, true);
  assert.equal(pon.nivel, 'atencao');
});
