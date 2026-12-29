const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

test('backup diário copia o banco em uso, tenta de novo a pasta de fora e guarda só as cópias mais novas', async (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-backup-'));
  const fora = path.join(raiz, 'outro-disco');
  const dados = path.join(raiz, 'dados');
  fs.cpSync(path.join(__dirname, '../src'), path.join(raiz, 'src'), { recursive: true });
  fs.writeFileSync(path.join(raiz, '.env'), `MODO=mock\nBACKUP_PASTA=${fora}\nBACKUP_COPIAS=3\n`);
  const armazenamento = require(path.join(raiz, 'src/armazenamento.js'));
  t.after(() => { armazenamento.fechar(); fs.rmSync(raiz, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(dados, 'fotos'), { recursive: true });
  fs.writeFileSync(path.join(dados, 'usuarios.json'), '[]');
  fs.writeFileSync(path.join(dados, 'fotos/ana.jpg'), 'foto');
  armazenamento.gravarRetorno({ id: 'r1', modo: 'mock', quando: '2026-12-29T15:00:00Z', responsavel: 'ana' }); // fica no -wal, banco aberto
  for (const d of ['2020-01-01', '2020-01-02', '2020-01-03', 'minha-pasta']) fs.mkdirSync(path.join(raiz, 'backups', d), { recursive: true });
  const backup = require(path.join(raiz, 'src/backup.js'));

  const semDisco = await backup.fazer();
  const hoje = semDisco.local.ultimo;
  assert.match(hoje, /^20\d\d-/);
  assert.notEqual(hoje, '2020-01-03');
  assert.equal(semDisco.local.erro, '');
  assert.match(semDisco.fora.erro, /não foi encontrada/);
  assert.equal(fs.existsSync(fora), false, 'não cria a pasta de um disco desligado');
  assert.deepEqual(fs.readdirSync(path.join(raiz, 'backups')).sort(), ['2020-01-02', '2020-01-03', hoje, 'minha-pasta']);

  fs.mkdirSync(fora);
  const completo = await backup.fazer();
  assert.equal(completo.fora.ultimo, hoje);
  assert.equal(completo.fora.erro, '');
  const copia = path.join(fora, 'backup-painel-jms', hoje);
  assert.deepEqual(fs.readdirSync(copia).sort(), ['atendimentos.sqlite', 'fotos', 'usuarios.json']);
  assert.equal(fs.readFileSync(path.join(copia, 'fotos/ana.jpg'), 'utf8'), 'foto');
  const db = new DatabaseSync(path.join(copia, 'atendimentos.sqlite'));
  try { assert.equal(db.prepare('SELECT id FROM retornos').get().id, 'r1'); } finally { db.close(); }

  // Restaurar: a cópia no lugar de dados/ abre normalmente
  armazenamento.fechar();
  fs.renameSync(dados, `${dados}-antiga`);
  fs.cpSync(copia, dados, { recursive: true });
  assert.equal(armazenamento.listarRetornos('mock')[0].id, 'r1');
});

test('backup com o banco estragado avisa e não deixa cópia pela metade', async (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-backup-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, '../src'), path.join(raiz, 'src'), { recursive: true });
  fs.writeFileSync(path.join(raiz, '.env'), 'MODO=mock\nBACKUP_PASTA=\n');
  fs.mkdirSync(path.join(raiz, 'dados'));
  fs.writeFileSync(path.join(raiz, 'dados/atendimentos.sqlite'), 'isto não é um banco'.repeat(100));
  const e = await require(path.join(raiz, 'src/backup.js')).fazer();
  assert.ok(e.local.erro);
  assert.equal(e.local.ultimo, null);
  assert.deepEqual(fs.readdirSync(path.join(raiz, 'backups')), []);
});
