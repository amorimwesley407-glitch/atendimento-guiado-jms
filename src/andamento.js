// Atendimentos "em andamento": o cliente pediu para continuar em outro horário.
// Ficam em dados/andamento.json até alguém finalizar. Ao finalizar, os dados do cliente saem do arquivo e
// sobra em dados/atendimentos.jsonl só o que os gráficos usam (sem nome, documento, telefone nem relato).
// Nada disto é gravado no IXC.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./env');

const PASTA = path.join(__dirname, '..', 'dados');
const ARQUIVO = path.join(PASTA, 'andamento.json');
const REGISTRO = path.join(PASTA, 'atendimentos.jsonl');
const MOTIVOS = ['Cliente não está em casa', 'Cliente vai testar depois', 'Aguardando técnico', 'Promessa de pagamento', 'Outro'];
const RESULTADOS = ['Resolvido', 'Virou OS', 'Cliente desistiu', 'Cliente não respondeu'];
const DIAS_MAXIMO = 90;
const VALIDADE_TRAVA = 60 * 60 * 1000; // "fulano está atendendo" esquecido (aba fechada) deixa de valer
// O que o navegador precisa para voltar ao mesmo passo. Nada do IXC: é consultado de novo ao retomar
const CAMPOS_DADOS = ['idAtendimento', 'tela', 'historico', 'selecao', 'checks', 'campos', 'busca', 'cliente', 'contratos', 'contrato',
  'identidadeValidada', 'relato', 'produto', 'situacao', 'motivoCancelamento', 'ativo', 'venda', 'credito', 'registro', 'resultado', 'inicio'];

const recusar = (msg, status = 400) => Object.assign(new Error(msg), { status });
const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const agora = () => new Date().toISOString();

let itens = null;
function lista() {
  if (itens) return itens;
  let lidos;
  try { lidos = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') lidos = [];
    // Arquivo estragado: não sobrescreve, para não perder os retornos. O resto do painel continua funcionando
    else throw recusar(`Não consegui ler dados/andamento.json: ${e.message}. Corrija ou restaure o backup.`, 500);
  }
  if (!Array.isArray(lidos)) throw recusar('dados/andamento.json está num formato inesperado. Corrija ou restaure o backup.', 500);
  itens = lidos;
  return itens;
}

// Grava num arquivo temporário e troca. Só passa a valer na memória se gravou no disco
function salvar(nova) {
  fs.mkdirSync(PASTA, { recursive: true });
  const tmp = `${ARQUIVO}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(nova, null, 1));
  fs.renameSync(tmp, ARQUIVO);
  itens = nova;
}

// Retornos do modo simulado não aparecem com o IXC real, e vice-versa
const doModo = () => lista().filter((x) => x.modo === config.modo);
function achar(id) {
  const x = doModo().find((y) => y.id === id);
  if (!x) throw recusar('Este atendimento já foi finalizado e não está mais na lista.', 404);
  return x;
}
function trocar(item) {
  salvar(lista().map((x) => (x.id === item.id ? item : x)));
  return publico(item);
}

const trava = (x) => (x.atendendo && Date.now() - new Date(x.atendendo.em) < VALIDADE_TRAVA ? x.atendendo : null);
// A lista não leva os dados do atendimento (documento, endereço): só quem retoma recebe
function publico({ dados, eventos, estatistica, ...x }) { return { ...x, atendendo: trava(x) }; }
const evento = (u, tipo, detalhe) => ({ em: agora(), usuario: u.usuario, tipo, ...(detalhe ? { detalhe } : {}) });

function validarQuando(quando) {
  const d = new Date(quando || '');
  if (isNaN(d)) throw recusar('Informe a data e o horário combinados');
  if (d < Date.now() - 60000) throw recusar('O horário combinado já passou. Escolha outro.');
  if (d > Date.now() + DIAS_MAXIMO * 86400000) throw recusar(`Escolha uma data dentro de ${DIAS_MAXIMO} dias`);
  return d.toISOString();
}

function listar() {
  return { itens: doModo().map(publico).sort((a, b) => a.quando.localeCompare(b.quando)), motivos: MOTIVOS, resultados: RESULTADOS };
}

function lerEstatistica(e) {
  const x = e && typeof e === 'object' ? e : {};
  const a = x.avaliacao && typeof x.avaliacao === 'object' ? x.avaliacao : null;
  const um = (v, lista) => (lista.includes(v) ? v : null);
  return {
    ligacao: texto(x.ligacao, 80), // só quando a JMS ligou: Cobrança, Pós-venda…
    protocoloOpa: /^[\w./-]{1,40}$/.test(x.protocoloOpa || '') ? x.protocoloOpa : null,
    avaliacao: a && {
      os: /^\d{1,15}$/.test(a.os || '') ? a.os : null, funciona: um(a.funciona, ['sim', 'nao']), tecnico: um(a.tecnico, ['bom', 'ruim', 'nao_sabe']), resultado: texto(a.resultado, 80),
    },
    motivo: texto(x.motivo, 80), produto: texto(x.produto, 80), inicio: isNaN(new Date(x.inicio || '')) ? null : new Date(x.inicio).toISOString(),
  };
}

// Cria, ou reagenda o que foi retomado (corpo.id)
function agendar(corpo, u) {
  const nome = texto(corpo.nome, 100);
  const telefone = texto(corpo.telefone, 30);
  if (nome.length < 2) throw recusar('Informe o nome do cliente');
  if (telefone.replace(/\D/g, '').length < 8) throw recusar('Informe um telefone com DDD');
  if (!MOTIVOS.includes(corpo.motivo)) throw recusar('Escolha o motivo');
  const recebidos = corpo.dados && typeof corpo.dados === 'object' ? corpo.dados : {};
  const dados = Object.fromEntries(CAMPOS_DADOS.filter((k) => k in recebidos).map((k) => [k, recebidos[k]]));
  if (typeof dados.tela !== 'string' || !Array.isArray(dados.historico)) throw recusar('Não consegui guardar o ponto do atendimento');
  const antigo = corpo.id ? achar(corpo.id) : null;
  const mudancas = {
    nome, telefone, motivo: corpo.motivo, observacao: texto(corpo.observacao, 500), quando: validarQuando(corpo.quando),
    contrato: texto(corpo.contrato, 20) || null, idCliente: texto(corpo.idCliente, 20) || null,
    passo: texto(corpo.passo, 120), versaoFluxo: Number(corpo.versaoFluxo) || 0, dados, estatistica: lerEstatistica(corpo.estatistica),
    responsavel: u.usuario, responsavelNome: u.nome, atendendo: null,
  };
  if (antigo) return trocar({ ...antigo, ...mudancas, eventos: [...antigo.eventos, evento(u, 'reagendou', mudancas.quando)] });
  const item = {
    id: crypto.randomBytes(8).toString('hex'), modo: config.modo, criadoEm: agora(), criadoPor: u.usuario, criadoPorNome: u.nome,
    ...mudancas, tentativas: [], contatos: [], eventos: [evento(u, 'criou', mudancas.quando)],
  };
  salvar([...lista(), item]);
  return publico(item);
}

// Para medir se o combinado foi cumprido: vale o primeiro contato de cada horário
function comContato(item) {
  if (item.contatos.some((c) => c.previsto === item.quando)) return item.contatos;
  return [...item.contatos, { previsto: item.quando, em: agora() }];
}

function conferirTrava(item, u, forcar) {
  const t = trava(item);
  if (t && t.usuario !== u.usuario && !forcar) throw recusar(`${t.nome} está atendendo este cliente agora.`, 409);
}

function retomar(id, corpo, u) {
  const item = achar(id);
  conferirTrava(item, u, corpo.forcar === true);
  const novo = { ...item, atendendo: { usuario: u.usuario, nome: u.nome, em: agora() }, contatos: comContato(item), eventos: [...item.eventos, evento(u, 'retomou')] };
  trocar(novo);
  return { ...publico(novo), dados: novo.dados };
}

// Saiu do atendimento sem finalizar nem reagendar: continua na lista, no ponto guardado
function soltar(id, u) {
  const item = doModo().find((x) => x.id === id);
  if (item?.atendendo?.usuario === u.usuario) trocar({ ...item, atendendo: null });
  return { ok: true };
}
function soltarDe(u) {
  if (!u) return;
  try {
    if (lista().some((x) => x.atendendo?.usuario === u.usuario)) salvar(lista().map((x) => (x.atendendo?.usuario === u.usuario ? { ...x, atendendo: null } : x)));
  } catch { /* não pode impedir a pessoa de sair */ }
}

function remarcar(id, corpo, u) {
  const item = achar(id);
  conferirTrava(item, u);
  const quando = validarQuando(corpo.quando);
  const naoAtendeu = corpo.naoAtendeu === true;
  return trocar({
    ...item, quando, atendendo: null,
    ...(naoAtendeu ? { tentativas: [...item.tentativas, { em: agora(), usuario: u.usuario, nome: u.nome }], contatos: comContato(item) } : {}),
    eventos: [...item.eventos, evento(u, naoAtendeu ? 'não atendeu' : 'mudou o horário', quando)],
  });
}

function passar(id, para, u) {
  const item = achar(id);
  return trocar({ ...item, responsavel: para.usuario, responsavelNome: para.nome, eventos: [...item.eventos, evento(u, 'passou', para.usuario)] });
}

// ---------- registro para os gráficos ----------
let registrados = null;
function registrar(linha) {
  if (!registrados) {
    registrados = new Set();
    let t = '';
    try { t = fs.readFileSync(REGISTRO, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    for (const l of t.split('\n')) { try { registrados.add(JSON.parse(l).id); } catch { /* linha vazia ou cortada */ } }
    if (t && !t.endsWith('\n')) fs.appendFileSync(REGISTRO, '\n'); // queda de energia no meio da última linha
  }
  if (registrados.has(linha.id)) return; // clique repetido ou nova tentativa depois de falha de rede
  fs.mkdirSync(PASTA, { recursive: true });
  fs.appendFileSync(REGISTRO, `${JSON.stringify(linha)}\n`);
  registrados.add(linha.id);
}

const doRetorno = (item) => (item ? { criadoEm: item.criadoEm, motivo: item.motivo, tentativas: item.tentativas.length, contatos: item.contatos } : null);

// Primeiro o registro, depois tira da lista: se algo falhar no meio, o cliente não some
function encerrar(item, linha) {
  registrar(linha);
  if (item) salvar(lista().filter((x) => x.id !== item.id));
  return { ok: true };
}

// Finalizado pela lista, sem voltar ao roteiro
function finalizar(id, corpo, u) {
  const item = achar(id);
  conferirTrava(item, u);
  if (!RESULTADOS.includes(corpo.resultado)) throw recusar('Escolha o resultado');
  return encerrar(item, {
    id: texto(item.dados.idAtendimento, 40) || item.id, quando: agora(), modo: config.modo, usuario: u.usuario, ...item.estatistica,
    resultado: corpo.resultado, contrato: item.contrato, idCliente: item.idCliente, retorno: doRetorno(item),
  });
}

// Finalizado pelo roteiro, com ou sem retorno
function concluir(corpo, u) {
  const id = texto(corpo.idAtendimento, 40);
  const resultado = texto(corpo.resultado, 80);
  if (!id || !resultado) throw recusar('Atendimento sem resultado');
  const item = corpo.id ? doModo().find((x) => x.id === corpo.id) : null;
  return encerrar(item, {
    id, quando: agora(), modo: config.modo, usuario: u.usuario, ...lerEstatistica(corpo.estatistica),
    resultado, contrato: texto(corpo.contrato, 20) || null, idCliente: texto(corpo.idCliente, 20) || null, retorno: doRetorno(item),
  });
}

// Atendimentos já finalizados de um cliente, do mais novo para o mais antigo, e os retornos ainda abertos
const HISTORICO_MAXIMO = 100;
function historicoDoCliente(idCliente) {
  let t = '';
  try { t = fs.readFileSync(REGISTRO, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw recusar('Não consegui ler o histórico (dados/atendimentos.jsonl).', 500); }
  const id = String(idCliente);
  const itens = [];
  for (const l of t.split('\n')) {
    let x;
    try { x = JSON.parse(l); } catch { continue; } // linha vazia ou cortada
    if (x && String(x.idCliente || '') === id && x.modo === config.modo) {
      itens.push({ quando: x.quando, usuario: x.usuario, contrato: x.contrato, motivo: x.ligacao || x.motivo || '', ligacao: Boolean(x.ligacao), resultado: x.resultado, protocoloOpa: x.protocoloOpa || null, avaliacao: x.avaliacao || null });
    }
  }
  itens.sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
  const abertos = doModo().filter((x) => String(x.idCliente || '') === id).sort((a, b) => a.quando.localeCompare(b.quando))
    .map(({ quando, motivo, contrato, responsavelNome }) => ({ quando, motivo, contrato, responsavelNome }));
  return { total: itens.length, itens: itens.slice(0, HISTORICO_MAXIMO), abertos };
}

module.exports = { historicoDoCliente, listar, agendar, retomar, soltar, soltarDe, remarcar, passar, finalizar, concluir };
