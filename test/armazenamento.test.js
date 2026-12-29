const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('migra histórico e retornos uma vez, separa modos e encerra em transação', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-sqlite-'));
  const src = path.join(pasta, 'src');
  const dados = path.join(pasta, 'dados');
  fs.mkdirSync(src); fs.mkdirSync(dados);
  fs.copyFileSync(path.join(__dirname, '../src/armazenamento.js'), path.join(src, 'armazenamento.js'));
  const retorno = { id: 'teste-retorno', modo: 'mock', quando: '2026-12-28T15:00:00Z', idCliente: '1', responsavel: 'ana' };
  const finalizado = { id: 'teste-final', modo: 'mock', quando: '2026-12-28T15:00:00Z', idCliente: '1', usuario: 'ana' };
  fs.writeFileSync(path.join(dados, 'andamento.json'), JSON.stringify([retorno]));
  fs.writeFileSync(path.join(dados, 'atendimentos.jsonl'), [finalizado, { ...finalizado, modo: 'ixc' }].map((x) => JSON.stringify(x)).join('\n'));
  const armazenamento = require(path.join(src, 'armazenamento.js'));
  try {
    assert.deepEqual(armazenamento.listarRetornos('mock'), [retorno]);
    assert.equal(armazenamento.historico('mock', '1', 100).total, 1);
    assert.equal(armazenamento.historico('ixc', '1', 100).total, 1);
    armazenamento.encerrar(retorno, { ...finalizado, id: 'novo-final' });
    armazenamento.fechar();
    assert.equal(armazenamento.listarRetornos('mock').length, 0);
    assert.equal(armazenamento.registrosPeriodo('mock', '2026-12-28', '2026-12-28', 'ana').length, 2);
    assert.ok(fs.existsSync(path.join(dados, 'andamento.json')));
  } finally { armazenamento.fechar(); fs.rmSync(pasta, { recursive: true, force: true }); }
});
