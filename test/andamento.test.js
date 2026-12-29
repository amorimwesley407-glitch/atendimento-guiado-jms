const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('retorno em uso só pode ser alterado pelo atendente que o retomou', (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-retornos-'));
  const src = path.join(pasta, 'src');
  fs.mkdirSync(src);
  fs.copyFileSync(path.join(__dirname, '../src/andamento.js'), path.join(src, 'andamento.js'));
  fs.copyFileSync(path.join(__dirname, '../src/armazenamento.js'), path.join(src, 'armazenamento.js'));
  fs.writeFileSync(path.join(src, 'env.js'), "module.exports = { modo: 'mock' };");
  const andamento = require(path.join(src, 'andamento.js'));
  const armazenamento = require(path.join(src, 'armazenamento.js'));
  t.after(() => { armazenamento.fechar(); fs.rmSync(pasta, { recursive: true, force: true }); });

  const ana = { usuario: 'ana', nome: 'Ana' };
  const bia = { usuario: 'bia', nome: 'Bia' };
  const corpo = {
    nome: 'Cliente de teste', telefone: '11999999999', motivo: 'Outro',
    quando: new Date(Date.now() + 3600000).toISOString(),
    dados: { tela: 's01', historico: [], idAtendimento: 'atendimento-teste' },
  };
  const retorno = andamento.agendar(corpo, ana);
  andamento.retomar(retorno.id, {}, ana);

  const conflito = { status: 409 };
  const conclusao = { id: retorno.id, idAtendimento: 'atendimento-teste', resultado: 'Resolvido' };
  assert.throws(() => andamento.agendar({ ...corpo, id: retorno.id }, bia), conflito);
  assert.throws(() => andamento.passar(retorno.id, bia, bia), conflito);
  assert.throws(() => andamento.concluir(conclusao, bia), conflito);
  assert.throws(() => andamento.concluir({ ...conclusao, idAtendimento: 'outra-id' }, ana), conflito);
  andamento.retomar(retorno.id, { forcar: true }, bia);
  assert.throws(() => andamento.concluir(conclusao, ana), conflito);
  assert.deepEqual(andamento.concluir(conclusao, bia), { ok: true });
  assert.equal(andamento.listar().itens.length, 0);
});
