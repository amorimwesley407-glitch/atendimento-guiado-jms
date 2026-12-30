// Atendimentos "em andamento": o cliente pediu para continuar em outro horário.
// Retornos e histórico ficam em dados/atendimentos.sqlite.
// Nada disto é gravado no IXC.
const crypto = require('crypto');
const config = require('./env');
const armazenamento = require('./armazenamento');
const MOTIVOS = ['Cliente não está em casa', 'Cliente vai testar depois', 'Aguardando técnico', 'Promessa de pagamento', 'Outro'];
const RESULTADOS = ['Resolvido', 'Virou OS', 'Cliente desistiu', 'Cliente não respondeu'];
const DIAS_MAXIMO = 90;
const DIAS_CONGELAMENTO = 270; // o aviso da volta de um congelamento (tela s82) pode ficar para depois
const limiteDias = (dados) => (dados?.tela === 's82' ? DIAS_CONGELAMENTO : DIAS_MAXIMO);
const VALIDADE_TRAVA = 60 * 60 * 1000; // "fulano está atendendo" esquecido (aba fechada) deixa de valer
// O que o navegador precisa para voltar ao mesmo passo. Nada do IXC: é consultado de novo ao retomar
const CAMPOS_DADOS = ['idAtendimento', 'tela', 'historico', 'selecao', 'checks', 'campos',
  'identidadeValidada', 'relato', 'produto', 'situacao', 'motivoCancelamento', 'ativo', 'venda', 'credito', 'titularidade', 'registro', 'resultado', 'inicio'];

const recusar = (msg, status = 400) => Object.assign(new Error(msg), { status });
const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const agora = () => new Date().toISOString();

// Retornos do modo simulado não aparecem com o IXC real, e vice-versa
const doModo = () => armazenamento.listarRetornos(config.modo);
function achar(id) {
  const x = doModo().find((y) => y.id === id);
  if (!x) throw recusar('Este atendimento já foi finalizado e não está mais na lista.', 404);
  return x;
}
function trocar(item) {
  armazenamento.gravarRetorno(item);
  return publico(item);
}

const trava = (x) => (x.atendendo && Date.now() - new Date(x.atendendo.em) < VALIDADE_TRAVA ? x.atendendo : null);
// A lista não leva os dados do atendimento (documento, endereço): só quem retoma recebe
function publico({ dados, eventos, estatistica, ...x }) { return { ...x, atendendo: trava(x) }; }
const evento = (u, tipo, detalhe) => ({ em: agora(), usuario: u.usuario, tipo, ...(detalhe ? { detalhe } : {}) });

function validarQuando(quando, maximo = DIAS_MAXIMO) {
  const d = new Date(quando || '');
  if (isNaN(d)) throw recusar('Informe a data e o horário combinados');
  if (d < Date.now() - 60000) throw recusar('O horário combinado já passou. Escolha outro.');
  if (d > Date.now() + maximo * 86400000) throw recusar(`Escolha uma data dentro de ${maximo} dias`);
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
  if (antigo) conferirTrava(antigo, u);
  if (antigo?.idCliente && String(antigo.idCliente) !== String(corpo.idCliente)) throw recusar('O cliente do retorno não pode ser alterado. Crie um novo atendimento.', 409);
  const mudancas = {
    nome, telefone, motivo: corpo.motivo, observacao: texto(corpo.observacao, 500), quando: validarQuando(corpo.quando, limiteDias(dados)),
    contrato: texto(corpo.contrato, 20) || null, idCliente: texto(corpo.idCliente, 20) || null,
    passo: texto(corpo.passo, 120), versaoFluxo: Number(corpo.versaoFluxo) || 0, dados, estatistica: lerEstatistica(corpo.estatistica),
    responsavel: u.usuario, responsavelNome: u.nome, atendendo: null,
  };
  if (antigo) return trocar({ ...antigo, ...mudancas, eventos: [...antigo.eventos, evento(u, 'reagendou', mudancas.quando)] });
  const item = {
    id: crypto.randomBytes(8).toString('hex'), modo: config.modo, criadoEm: agora(), criadoPor: u.usuario, criadoPorNome: u.nome,
    ...mudancas, tentativas: [], contatos: [], eventos: [evento(u, 'criou', mudancas.quando)],
  };
  armazenamento.gravarRetorno(item);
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
  const dados = Object.fromEntries(CAMPOS_DADOS.filter((k) => k in novo.dados).map((k) => [k, novo.dados[k]]));
  return { ...publico(novo), dados };
}

function identificacaoRetorno(id, corpo, u) {
  const item = achar(id);
  conferirTrava(item, u, corpo.forcar === true);
  return { idCliente: item.idCliente, contrato: item.contrato };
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
    for (const x of doModo()) if (x.atendendo?.usuario === u.usuario) armazenamento.gravarRetorno({ ...x, atendendo: null });
  } catch { /* não pode impedir a pessoa de sair */ }
}

function remarcar(id, corpo, u) {
  const item = achar(id);
  conferirTrava(item, u);
  const quando = validarQuando(corpo.quando, limiteDias(item.dados));
  const naoAtendeu = corpo.naoAtendeu === true;
  return trocar({
    ...item, quando, atendendo: null,
    ...(naoAtendeu ? { tentativas: [...item.tentativas, { em: agora(), usuario: u.usuario, nome: u.nome }], contatos: comContato(item) } : {}),
    eventos: [...item.eventos, evento(u, naoAtendeu ? 'não atendeu' : 'mudou o horário', quando)],
  });
}

function passar(id, para, u) {
  const item = achar(id);
  conferirTrava(item, u);
  return trocar({ ...item, responsavel: para.usuario, responsavelNome: para.nome, eventos: [...item.eventos, evento(u, 'passou', para.usuario)] });
}

// ---------- registro para os gráficos ----------
const doRetorno = (item) => (item ? { criadoEm: item.criadoEm, motivo: item.motivo, tentativas: item.tentativas.length, contatos: item.contatos } : null);

// Histórico e remoção do retorno fazem parte da mesma transação.
function encerrar(item, linha) {
  armazenamento.encerrar(item, linha);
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
  if (item) {
    conferirTrava(item, u);
    const idOriginal = texto(item.dados.idAtendimento, 40);
    if (idOriginal && idOriginal !== id) throw recusar('O identificador do atendimento não corresponde ao retorno.', 409);
    if (item.idCliente && String(item.idCliente) !== String(corpo.idCliente)) throw recusar('O cliente não corresponde ao retorno.', 409);
  }
  return encerrar(item, {
    id, quando: agora(), modo: config.modo, usuario: u.usuario, ...lerEstatistica(corpo.estatistica),
    resultado, contrato: texto(corpo.contrato, 20) || null, idCliente: texto(corpo.idCliente, 20) || null, retorno: doRetorno(item),
  });
}

// Atendimentos já finalizados de um cliente, do mais novo para o mais antigo, e os retornos ainda abertos
const HISTORICO_MAXIMO = 100;
function historicoDoCliente(idCliente) {
  const id = String(idCliente);
  const registro = armazenamento.historico(config.modo, id, HISTORICO_MAXIMO);
  const itens = registro.itens.map((x) => ({ quando: x.quando, usuario: x.usuario, contrato: x.contrato, motivo: x.ligacao || x.motivo || '', ligacao: Boolean(x.ligacao), resultado: x.resultado, protocoloOpa: x.protocoloOpa || null, avaliacao: x.avaliacao || null }));
  const abertos = doModo().filter((x) => String(x.idCliente || '') === id).sort((a, b) => a.quando.localeCompare(b.quando))
    .map(({ quando, motivo, contrato, responsavelNome }) => ({ quando, motivo, contrato, responsavelNome }));
  return { total: registro.total, itens, abertos };
}

const fusoJms = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const horaJms = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' });
function diaJms(valor) {
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? '' : fusoJms.format(data);
}

function indicadores({ inicio = diaJms(Date.now()), fim = inicio, usuario = '', agoraMs = Date.now() } = {}) {
  const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  if (!dataValida(inicio) || !dataValida(fim) || fim < inicio || Date.parse(fim) - Date.parse(inicio) > 365 * 86400000) throw recusar('Escolha um período válido de até 366 dias.');
  const serie = new Map();
  for (let dia = Date.parse(inicio); dia <= Date.parse(fim); dia += 86400000) serie.set(new Date(dia).toISOString().slice(0, 10), { dia: new Date(dia).toISOString().slice(0, 10), total: 0, resolvidos: 0 });
  const horas = inicio === fim ? Array.from({ length: 24 }, (_, h) => ({ hora: h, total: 0, resolvidos: 0 })) : [];
  const motivos = new Map();
  const resultados = new Map();
  const equipe = new Map();
  let finalizados = 0, resolvidos = 0, duracaoMs = 0, amostraDuracao = 0;
  const contar = (mapa, chave) => mapa.set(chave, (mapa.get(chave) || 0) + 1);
  const vistos = new Set();
  for (const x of armazenamento.registrosPeriodo(config.modo, inicio, fim, usuario)) {
    if (usuario && x.usuario !== usuario) continue;
    const dia = diaJms(x.quando);
    const ponto = serie.get(dia);
    if (!ponto || (x.id && vistos.has(x.id))) continue;
    if (x.id) vistos.add(x.id);
    const pontoHora = horas[Number(horaJms.format(new Date(x.quando)))];
    finalizados++; ponto.total++;
    if (pontoHora) pontoHora.total++;
    if (['Resolvido', 'Resolvido e confirmado'].includes(x.resultado)) {
      resolvidos++; ponto.resolvidos++;
      if (pontoHora) pontoHora.resolvidos++;
    }
    contar(motivos, x.ligacao || x.motivo || 'Sem motivo registrado');
    contar(resultados, x.resultado || 'Sem resultado registrado');
    contar(equipe, x.usuario || 'Sem atendente');
    const duracao = Date.parse(x.quando) - Date.parse(x.inicio);
    if (!x.retorno && Number.isFinite(duracao) && duracao >= 0) { duracaoMs += duracao; amostraDuracao++; }
  }
  const retornos = doModo().filter((x) => !usuario || x.responsavel === usuario);
  const ordenar = (mapa) => [...mapa].map(([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'pt-BR'));
  return {
    inicio, fim, usuario, finalizados, resolvidos, taxaResolucao: finalizados ? resolvidos / finalizados : null,
    tempoMedioMin: amostraDuracao ? duracaoMs / amostraDuracao / 60000 : null, amostraDuracao,
    retornosPendentes: retornos.length, retornosAtrasados: retornos.filter((x) => Date.parse(x.quando) < agoraMs).length,
    serie: [...serie.values()], horas, motivos: ordenar(motivos), resultados: ordenar(resultados), equipe: ordenar(equipe),
  };
}

module.exports = { RESULTADOS, historicoDoCliente, indicadores, listar, agendar, identificacaoRetorno, retomar, soltar, soltarDe, remarcar, passar, finalizar, concluir };
