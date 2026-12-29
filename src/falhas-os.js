// Por que uma abertura ou um agendamento de OS não deu certo no IXC. Fica em dados/falhas-os.jsonl
const fs = require('node:fs');
const path = require('node:path');

const ARQUIVO = path.join(__dirname, '..', 'dados', 'falhas-os.jsonl');

// Só a mensagem do IXC, sem HTML e sem CPF, CNPJ, telefone ou senha
function limpar(texto) {
  return String(texto ?? '').replace(/<[^>]*>/g, ' ')
    .replace(/((?:senha|password|token|secret)["']?\s*[:=]\s*)("[^"]*"|\S+)/gi, '$1***')
    .replace(/\(?\d[\d.\-/() ]{8,}\d/g, (t) => (/^\d{4}-\d{2}-\d{2}/.test(t) || t.replace(/\D/g, '').length < 10 ? t : '***'))
    .replace(/\s+/g, ' ').trim().slice(0, 500);
}

// Não pode atrapalhar o atendimento: se não conseguir anotar, avisa na janela e segue
function registrar({ acao, estado, contrato, osId, usuario, causa }) {
  const linha = { quando: new Date().toISOString(), acao, estado, contrato, osId: osId || null, usuario, causa: limpar(causa) || 'O IXC não informou o motivo' };
  console.log(`  FALHA NA OS (${acao}, ${estado}) contrato ${contrato}${osId ? `, OS ${osId}` : ''}: ${linha.causa}`);
  try {
    fs.mkdirSync(path.dirname(ARQUIVO), { recursive: true, mode: 0o700 });
    fs.appendFileSync(ARQUIVO, `${JSON.stringify(linha)}\n`, { mode: 0o600 });
  } catch (e) { console.log(`  ATENÇÃO: não consegui anotar a falha da OS: ${e.message}`); }
}

function listar(limite = 20) {
  let texto = '';
  try { texto = fs.readFileSync(ARQUIVO, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return texto.split('\n').filter(Boolean).slice(-limite).reverse()
    .flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

module.exports = { registrar, listar, limpar };
