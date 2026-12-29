const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const pasta = path.join(__dirname, '..', 'dados');
const fuso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
let banco;

function transacao(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const resultado = fn(); db.exec('COMMIT'); return resultado; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

function lerLegado(nome) {
  try { return fs.readFileSync(path.join(pasta, nome), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
}

function salvarRetorno(db, item) {
  db.prepare(`INSERT INTO retornos (modo, id, quando, cliente, responsavel, dados) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(modo, id) DO UPDATE SET quando=excluded.quando, cliente=excluded.cliente, responsavel=excluded.responsavel, dados=excluded.dados`)
    .run(item.modo, item.id, item.quando, item.idCliente ? String(item.idCliente) : null, item.responsavel || '', JSON.stringify(item));
}

function salvarFinalizado(db, item) {
  const data = new Date(item.quando);
  const dia = Number.isNaN(data.getTime()) ? '' : fuso.format(data);
  db.prepare(`INSERT INTO finalizados (modo, id, dia, quando, cliente, usuario, dados) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(modo, id) DO NOTHING`).run(item.modo, String(item.id), dia, item.quando || '', item.idCliente ? String(item.idCliente) : null, item.usuario || '', JSON.stringify(item));
}

function migrar(db) {
  if (db.prepare('SELECT 1 FROM metadados WHERE chave = ?').get('legado-v1')) return;
  const bruto = lerLegado('andamento.json');
  const retornos = bruto ? JSON.parse(bruto) : [];
  if (!Array.isArray(retornos)) throw new Error('Formato inválido de andamento.json. Restaure o backup antes de migrar.');
  const linhas = lerLegado('atendimentos.jsonl').split(/\r?\n/).filter((l) => l.trim());
  transacao(db, () => {
    if (db.prepare('SELECT 1 FROM metadados WHERE chave = ?').get('legado-v1')) return;
    for (const item of retornos) salvarRetorno(db, item);
    for (const linha of linhas) {
      let item;
      try { item = JSON.parse(linha); } catch { console.warn('Linha inválida do histórico preservada no arquivo legado.'); continue; }
      if (item?.id && item.modo) salvarFinalizado(db, item);
    }
    db.prepare('INSERT INTO metadados (chave) VALUES (?)').run('legado-v1');
  });
}

function abrir() {
  if (banco) return banco;
  fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(pasta, 'atendimentos.sqlite'));
  try {
    db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS metadados (chave TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS retornos (modo TEXT NOT NULL, id TEXT NOT NULL, quando TEXT NOT NULL, cliente TEXT, responsavel TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY(modo,id));
      CREATE INDEX IF NOT EXISTS retornos_cliente ON retornos(modo,cliente,quando);
      CREATE TABLE IF NOT EXISTS finalizados (modo TEXT NOT NULL, id TEXT NOT NULL, dia TEXT NOT NULL, quando TEXT NOT NULL, cliente TEXT, usuario TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY(modo,id));
      CREATE INDEX IF NOT EXISTS finalizados_periodo ON finalizados(modo,dia,usuario);
      CREATE INDEX IF NOT EXISTS finalizados_cliente ON finalizados(modo,cliente,quando);
      CREATE TABLE IF NOT EXISTS incidentes (modo TEXT NOT NULL, id TEXT NOT NULL, chave TEXT NOT NULL, estado TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY(modo,id));
      CREATE UNIQUE INDEX IF NOT EXISTS incidentes_abertos ON incidentes(modo,chave) WHERE estado='confirmado';
      CREATE TABLE IF NOT EXISTS aberturas_os (modo TEXT NOT NULL, atendimento TEXT NOT NULL, contrato TEXT NOT NULL, estado TEXT NOT NULL, os_id TEXT, dados TEXT NOT NULL, PRIMARY KEY(modo,atendimento,contrato));
      CREATE TABLE IF NOT EXISTS tickets_guiados (modo TEXT NOT NULL, atendimento TEXT NOT NULL, contrato TEXT NOT NULL, ticket_id TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY(modo,atendimento,contrato));
      CREATE TABLE IF NOT EXISTS agendamentos_os (modo TEXT NOT NULL, os_id TEXT NOT NULL, estado TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY(modo,os_id));
      CREATE TABLE IF NOT EXISTS trocas_endereco (id INTEGER PRIMARY KEY AUTOINCREMENT, modo TEXT NOT NULL, contrato TEXT NOT NULL, estado TEXT NOT NULL, dados TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS trocas_endereco_contrato ON trocas_endereco(modo,contrato);`);
    migrar(db);
    banco = db;
    return db;
  } catch (e) { db.close(); throw e; }
}

const ler = (linhas) => linhas.map((x) => JSON.parse(x.dados));
const listarRetornos = (modo) => ler(abrir().prepare('SELECT dados FROM retornos WHERE modo=? ORDER BY quando').all(modo));
const gravarRetorno = (item) => salvarRetorno(abrir(), item);
function encerrar(item, linha) {
  const db = abrir();
  transacao(db, () => {
    salvarFinalizado(db, linha);
    if (item) db.prepare('DELETE FROM retornos WHERE modo=? AND id=?').run(item.modo, item.id);
  });
}
function historico(modo, cliente, limite) {
  const db = abrir();
  const total = db.prepare('SELECT COUNT(*) AS total FROM finalizados WHERE modo=? AND cliente=?').get(modo, cliente).total;
  return { total, itens: ler(db.prepare('SELECT dados FROM finalizados WHERE modo=? AND cliente=? ORDER BY quando DESC LIMIT ?').all(modo, cliente, limite)) };
}
function registrosPeriodo(modo, inicio, fim, usuario) {
  const db = abrir();
  const sql = 'SELECT dados FROM finalizados WHERE modo=? AND dia BETWEEN ? AND ?';
  return ler(usuario ? db.prepare(sql + ' AND usuario=?').all(modo, inicio, fim, usuario) : db.prepare(sql).all(modo, inicio, fim));
}
function fechar() { if (banco) { banco.close(); banco = null; } }

module.exports = { abrir, listarRetornos, gravarRetorno, encerrar, historico, registrosPeriodo, fechar };
