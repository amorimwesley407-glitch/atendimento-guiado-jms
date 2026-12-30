// Congelar (suspensão temporária) e religar o contrato pelo painel, com o token de quem está usando.
// Congelar usa o comando oficial do IXC "Suspender temporariamente": vale na hora e já gera o boleto dos dias usados.
// Religar antes do prazo não tem comando na documentação da API: por enquanto, só no simulado.
const config = require('./env');
const servicos = require('./servicos');
const usuarios = require('./usuarios');
const falhasOs = require('./falhas-os');
const { datasParaGravar } = require('./ixc');

const COMANDO = 'suspender_temporario_29546';
const DIAS_MAXIMO = 180;
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const emCurso = new Set();
const semResposta = new Set(); // o IXC não confirmou: não repete sozinho, para não gerar dois boletos

function situacao(contrato = '') {
  if (!config.usarIxc) return { habilitada: true, simulada: true, mensagem: '', religar: { habilitada: true, mensagem: '' } };
  const c = config.congelamento;
  let mensagem = '';
  if (!['tela', 'teste'].includes(c.modo)) mensagem = 'Congelar pelo painel ainda não foi liberado pelo administrador.';
  else if (c.modo === 'teste' && contrato && contrato !== c.contratoTeste) mensagem = 'Congelar pelo painel está em teste, liberado só para um contrato.';
  return { habilitada: !mensagem, simulada: false, mensagem, religar: { habilitada: false, mensagem: 'Religar pelo painel ainda não está disponível.' } };
}

const ler = async (contrato) => {
  const r = (await servicos.fonte.listar('cliente_contrato', { query: contrato, oper: '=', rp: 1 })).registros[0];
  if (!r || String(r.id) !== contrato) throw erro('Contrato não encontrado.', 404);
  return r;
};

async function comTrava(contrato, corpo, token, fazer) {
  usuarios.exigirConsulta(token, 'contrato', contrato);
  if (corpo?.confirmado !== true) throw erro('Confirme com o cliente antes de continuar.');
  if (emCurso.has(contrato)) throw erro('Já existe um pedido em andamento para este contrato.', 409);
  emCurso.add(contrato);
  try {
    const c = await ler(contrato);
    usuarios.exigirConsulta(token, 'contrato', contrato, c.id_cliente);
    return await fazer(c);
  } finally { emCurso.delete(contrato); }
}

function lerFim(v) {
  const fim = String(v || ''); const d = new Date(`${fim}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fim) || isNaN(d) || d.toISOString().slice(0, 10) !== fim) throw erro('Confira o dia da volta.');
  const dias = Math.round((d - new Date(`${servicos.hojeNoBrasil()}T12:00:00Z`)) / 86400000);
  if (dias < 1) throw erro('O dia da volta precisa ser depois de hoje.');
  if (dias > DIAS_MAXIMO) throw erro(`O congelamento pode ter até ${DIAS_MAXIMO} dias no painel.`);
  return fim;
}

/** Congela a partir de hoje, até o dia da volta */
async function congelar(contrato, corpo, usuario, token) {
  const fim = lerFim(corpo?.fim);
  return comTrava(contrato, corpo, token, async (c) => {
    const s = situacao(contrato);
    if (!s.habilitada) throw erro(s.mensagem, 403);
    if (c.status !== 'A' || c.status_internet === 'D') throw erro('Só dá para congelar contrato ativo.', 409);
    if (c.contrato_suspenso === 'S') throw erro('Este contrato já está congelado no IXC.', 409);
    if (semResposta.has(contrato)) throw erro('O IXC não confirmou o pedido anterior. O administrador precisa conferir o contrato e os boletos antes de tentar de novo.', 409);
    const hoje = servicos.hojeNoBrasil();
    if (!config.usarIxc) { servicos.fonte.congelarSimulado(contrato, hoje, fim); return { estado: 'confirmada' }; }
    const anotar = (estado, causa) => falhasOs.registrar({ acao: 'congelar', estado, contrato, usuario: usuario.usuario, causa });
    // O comando recebe o contrato inteiro, como na documentação. Data vazia vem como 0000-00-00 e precisa ir vazia
    const envio = Object.fromEntries(Object.entries(datasParaGravar({ ...c, data_inicial_suspensao: hoje, data_final_suspensao: fim }))
      .map(([k, v]) => [k, /^0000-00-00/.test(String(v ?? '')) ? '' : v]));
    let falha = '';
    try {
      const r = await servicos.fonte.requisicao(COMANDO, envio, { timeoutMs: 60000 });
      if (r?.type === 'error') {
        anotar('recusada', r.message);
        return { estado: 'recusada', motivo: `O IXC não deixou congelar: ${falhasOs.limpar(r.message) || 'não informou o motivo'}` };
      }
    } catch (e) { falha = [e.message, e.detalhe].filter(Boolean).join(' — '); }
    // Vale o que está gravado, não a resposta
    const depois = await ler(contrato).catch((e) => { falha = falha || e.message; return null; });
    if (depois?.contrato_suspenso === 'S' && String(depois.data_final_suspensao).slice(0, 10) === fim) return { estado: 'confirmada' };
    semResposta.add(contrato);
    anotar('incerta', falha || 'O contrato não aparece congelado com a data pedida');
    return { estado: 'incerta', motivo: 'O IXC não confirmou o congelamento. Não tente de novo: avise o administrador para conferir o contrato e os boletos.' };
  });
}

async function religar(contrato, corpo, usuario, token) {
  return comTrava(contrato, corpo, token, async (c) => {
    const s = situacao(contrato).religar;
    if (!s.habilitada) throw erro(s.mensagem, 403);
    if (c.contrato_suspenso !== 'S') throw erro('Este contrato não está congelado.', 409);
    servicos.fonte.religarSimulado(contrato);
    return { estado: 'confirmada' };
  });
}

module.exports = { situacao, congelar, religar, comTrava, ler };
