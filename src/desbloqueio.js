// Desbloqueio de confiança pelo painel, com o token de quem está usando.
// Os dias liberados e a repetição também são controlados pelo IXC (Parâmetros gerais > Contratos 2).
const config = require('./env');
const servicos = require('./servicos');
const falhasOs = require('./falhas-os');
const { comTrava, ler } = require('./congelar');

const COMANDO = 'desbloqueio_confianca';
const erro = (msg, status = 409) => Object.assign(new Error(msg), { status });
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const semResposta = new Set(); // o IXC não confirmou: não repete sozinho, para não gastar o direito do cliente

function situacao(contrato = '') {
  if (!config.usarIxc) return { habilitada: true, simulada: true, mensagem: '' };
  const c = config.desbloqueio;
  let mensagem = '';
  if (!['tela', 'teste'].includes(c.modo)) mensagem = 'O administrador ainda não ligou o desbloqueio pelo painel.';
  else if (c.modo === 'teste' && contrato && contrato !== c.contratoTeste) mensagem = 'O desbloqueio pelo painel está em teste, ligado só para um contrato.';
  return { habilitada: !mensagem, simulada: false, mensagem };
}

function impedimento(c) {
  if (c.status !== 'A') return 'Só dá para liberar contrato ativo.';
  if (c.contrato_suspenso === 'S') return 'Este contrato está congelado. O desbloqueio de confiança não serve para isso.';
  if (c.status_internet === 'A') return 'A internet deste contrato não está bloqueada.';
  if (!servicos.BLOQUEIO_POR_FATURA.includes(c.status_internet)) return 'O bloqueio deste contrato não é por fatura vencida.';
  const { uso, restricao } = servicos.desbloqueioDoContrato(c);
  if (uso === 'mes' || uso === 'passado') return `O desbloqueio de confiança já foi usado ${uso === 'mes' ? 'neste mês' : 'no mês passado'}.`;
  return restricao ? 'O IXC só deixa liberar este contrato depois do pagamento.' : '';
}

async function liberar(contrato, corpo, usuario, token) {
  return comTrava(contrato, corpo, token, async (c) => {
    const s = situacao(contrato);
    if (!s.habilitada) throw erro(s.mensagem, 403);
    const motivo = impedimento(c);
    if (motivo) throw erro(motivo);
    if (semResposta.has(contrato)) throw erro('O IXC não confirmou o pedido anterior. O administrador precisa conferir o contrato antes de tentar de novo.');
    if (!config.usarIxc) { servicos.fonte.desbloquearSimulado(contrato); return { estado: 'confirmada' }; }
    const anotar = (estado, causa) => falhasOs.registrar({ acao: 'desbloquear', estado, contrato, usuario: usuario.usuario, causa });
    let falha = '';
    try {
      const r = await servicos.fonte.requisicao(COMANDO, { id: contrato }, { timeoutMs: 60000 });
      if (r?.type === 'error') {
        anotar('recusada', r.message);
        return { estado: 'recusada', motivo: `O IXC não deixou liberar: ${falhasOs.limpar(r.message) || 'não informou o motivo'}` };
      }
    } catch (e) { falha = [e.message, e.detalhe].filter(Boolean).join(' — '); }
    // Vale o que está gravado, não a resposta. O IXC pode demorar um pouco para mudar o contrato
    for (let i = 0; i < 3; i++) {
      if (i) await espera(1000);
      const depois = await ler(contrato).catch((e) => { falha = falha || e.message; return null; });
      if (depois?.status_internet === 'A') return { estado: 'confirmada' };
    }
    semResposta.add(contrato);
    anotar('incerta', falha || 'O contrato continua bloqueado depois do pedido');
    return { estado: 'incerta', motivo: 'O IXC não confirmou o desbloqueio. Não prometa ao cliente e não tente de novo: avise o administrador para conferir o contrato.' };
  });
}

module.exports = { situacao, liberar };
