// Cópia diária da pasta dados/. Fica em backups/AAAA-MM-DD e, se BACKUP_PASTA estiver no .env,
// também em <BACKUP_PASTA>/backup-painel-jms/AAAA-MM-DD (outro disco ou pasta da rede).
// O .env não entra: ele tem as chaves do IXC e do Opa.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./env');

const DADOS = path.join(__dirname, '..', 'dados');
const LOCAL = path.join(__dirname, '..', 'backups');
const BANCO = 'atendimentos.sqlite';
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const fuso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const falhas = { local: '', fora: '' };
let emCurso = null;

const pastaFora = () => (config.backup.pasta ? path.join(config.backup.pasta, 'backup-painel-jms') : '');

// Só pastas com nome de data: nada mais é contado nem apagado
function dias(pasta) {
  try { return fs.readdirSync(pasta, { withFileTypes: true }).filter((x) => x.isDirectory() && DIA.test(x.name)).map((x) => x.name).sort(); }
  catch { return []; }
}

// Guarda as cópias mais novas. Conta cópias, não dias: painel parado por meses não perde as antigas
async function limpar(pasta) {
  for (const dia of dias(pasta).slice(0, -config.backup.copias)) await fs.promises.rm(path.join(pasta, dia), { recursive: true, force: true });
}

// O banco está em uso: VACUUM INTO tira uma cópia inteira e coerente. Copiar o arquivo poderia perder os últimos registros
function copiarBanco(destino) {
  const origem = path.join(DADOS, BANCO);
  if (!fs.existsSync(origem)) return;
  const db = new DatabaseSync(origem);
  try { db.exec('PRAGMA busy_timeout=5000'); db.prepare('VACUUM INTO ?').run(destino); } finally { db.close(); }
  const copia = new DatabaseSync(destino);
  try {
    if (copia.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('a cópia do banco não passou na conferência');
  } finally { copia.close(); }
}

// Monta numa pasta temporária e só então dá o nome do dia: cópia pela metade nunca parece completa
async function copiarLocal(dia) {
  const tmp = path.join(LOCAL, `${dia}.tmp`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true, mode: 0o700 });
  try {
    copiarBanco(path.join(tmp, BANCO));
    for (const nome of fs.readdirSync(DADOS)) {
      if (nome.startsWith(BANCO) || nome.endsWith('.tmp')) continue;
      fs.cpSync(path.join(DADOS, nome), path.join(tmp, nome), { recursive: true });
    }
    fs.renameSync(tmp, path.join(LOCAL, dia));
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
  await limpar(LOCAL);
}

// Assíncrono: uma pasta da rede lenta não trava o painel
async function copiarFora(dia) {
  // Não cria a pasta escolhida: disco desligado não pode virar uma cópia falsa neste mesmo disco
  await fs.promises.access(config.backup.pasta).catch(() => { throw new Error('a pasta de BACKUP_PASTA não foi encontrada'); });
  const destino = path.join(pastaFora(), dia);
  const tmp = `${destino}.tmp`;
  await fs.promises.rm(tmp, { recursive: true, force: true });
  await fs.promises.cp(path.join(LOCAL, dia), tmp, { recursive: true });
  await fs.promises.rename(tmp, destino);
  await limpar(pastaFora());
}

async function tentar(qual, fn) {
  try { await fn(); falhas[qual] = ''; return true; }
  catch (e) {
    falhas[qual] = e.message;
    console.log(`  ATENÇÃO: o backup ${qual === 'local' ? 'neste computador' : 'na outra pasta'} falhou: ${e.message}`);
    return false;
  }
}

async function executar() {
  if (!fs.existsSync(DADOS) || !fs.readdirSync(DADOS).length) return estado();
  const dia = fuso.format(new Date());
  if (!dias(LOCAL).includes(dia) && await tentar('local', () => copiarLocal(dia))) console.log(`  Backup:  cópia de ${dia} feita em ${path.join(LOCAL, dia)}`);
  if (config.backup.pasta && dias(LOCAL).includes(dia) && !dias(pastaFora()).includes(dia)) await tentar('fora', () => copiarFora(dia));
  return estado();
}

/** Faz a cópia de hoje onde ela ainda faltar. */
function fazer() {
  if (!emCurso) emCurso = executar().finally(() => { emCurso = null; });
  return emCurso;
}

function estado() {
  const local = dias(LOCAL);
  return {
    local: { pasta: LOCAL, ultimo: local.at(-1) || null, copias: local.length, erro: falhas.local },
    fora: config.backup.pasta ? { pasta: pastaFora(), ultimo: dias(pastaFora()).at(-1) || null, erro: falhas.fora } : null,
  };
}

// Ao abrir o painel e de hora em hora: se uma cópia falhar, a próxima hora tenta de novo
function iniciar() {
  const rodar = () => { fazer().catch((e) => { falhas.local = e.message; console.log(`  ATENÇÃO: o backup falhou: ${e.message}`); }); };
  rodar();
  setInterval(rodar, 60 * 60 * 1000).unref();
}

module.exports = { iniciar, fazer, estado };
