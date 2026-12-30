const config = require('./env');

const NIVEIS = { normal: 0, atencao: 1, degradado: 2, critico: 3 };

function avaliarLogin(login) {
  const evidencias = [];
  const registrar = (nivel, texto, sugestao, acao) => evidencias.push({ nivel, texto, sugestao, acao });
  const { fibra } = login;
  const rx = fibra?.leituraRecente ? fibra.rx : null;
  const tx = fibra?.leituraRecente ? fibra.tx : null;
  if (login.online === true) registrar('normal', 'Sessão PPPoE online', 'conectado', 'Investigue o sintoma relatado e faça testes de velocidade por cabo ou Wi-Fi conforme necessário.');
  else if (login.online === false) registrar('degradado', fibra?.classificacaoQueda?.tipo === 'DYING_GASP' ? fibra.classificacaoQueda.texto : 'Sessão PPPoE offline', 'offline', 'Verifique energia, tomada, fonte, LEDs e cabos antes de decidir o encaminhamento.');
  else registrar('atencao', 'Estado da sessão PPPoE não informado', null, 'Confirme a conexão no IXC antes de direcionar o atendimento.');

  if (rx != null && (rx <= config.rxCritico || rx > config.rxMaximo)) registrar('critico', `RX fora do limite crítico (${rx} dBm)`, 'optica', 'Confirme a potência atual e verifique conectores, fibra e necessidade de visita técnica.');
  else if (rx != null && (rx < config.rxMinimoOk || rx > config.rxMaximoOk)) registrar('degradado', `RX fora da faixa JMS (${rx} dBm)`, 'optica', 'Verifique a potência atual e o caminho óptico antes de concluir o diagnóstico.');
  else if (rx != null) registrar('normal', `RX dentro da faixa JMS (${rx} dBm)`);
  if (tx != null && tx <= config.txCritico) registrar('critico', `Potência recebida na OLT crítica (TX ${tx} dBm)`, 'optica', 'Confirme o sinal de retorno na OLT e avalie o caminho óptico.');
  if (login.erroFibra) registrar('atencao', 'Consulta óptica indisponível');
  else if (!fibra || !fibra.leituraRecente || rx == null) registrar('atencao', 'Leitura RX ausente ou antiga; não confirma a condição atual');
  if (login.online === false && fibra?.classificacaoQueda?.tipo === 'LOS') registrar('critico', fibra.classificacaoQueda.texto, 'optica', 'Verifique a perda de sinal, conectores e fibra; encaminhe visita se confirmado.');
  if (login.erroConexoes) registrar('atencao', 'Histórico de sessões indisponível');
  else if (login.desconexoes30d != null && login.desconexoes30d > config.alertaDesconexoes30d) registrar('degradado', `${login.desconexoes30d} sessões PPPoE nos últimos 30 dias (acima do alerta)`, login.online === true ? 'conectado' : login.online === false ? 'offline' : null, 'Cruze os horários das sessões com quedas relatadas; investigue instabilidade.');
  const ordenadas = evidencias.slice().sort((a, b) => NIVEIS[b.nivel] - NIVEIS[a.nivel]);
  const principal = ordenadas.find((e) => e.sugestao && e.nivel === ordenadas[0].nivel) || ordenadas[0];
  return { id: login.id, login: login.login, nivel: ordenadas[0].nivel, motivo: principal.texto, sugestao: principal.sugestao ?? (login.online === true ? 'conectado' : null), acao: principal.acao || 'Confira os dados no IXC antes de orientar o cliente.', evidencias };
}

function diagnosticar({ contrato, conexao, financeiro, consultas }) {
  const logins = conexao.map(avaliarLogin);
  const pior = logins.slice().sort((a, b) => NIVEIS[b.nivel] - NIVEIS[a.nivel])[0];
  const alertas = [];
  for (const login of logins) for (const e of login.evidencias) if (e.nivel !== 'normal') alertas.push(`${logins.length > 1 ? `${login.login}: ` : ''}${e.texto}`);
  if (financeiro.vencidos.length) alertas.push(`${financeiro.vencidos.length} boleto(s) vencido(s)`);
  if (consultas.financeiro === 'indisponivel') alertas.push('Consulta financeira indisponível');
  if (consultas.os === 'indisponivel') alertas.push('Consulta de OS indisponível');
  if (logins.length > 1) alertas.push('O contrato possui múltiplos logins; confirme qual ponto está afetado.');
  const resultado = (nivel, sugestao, motivo, acao) => ({ nivel, sugestao, motivo, acao, alertas, logins });
  // Congelado a pedido do cliente não é cobrança: não sugere o financeiro
  if (contrato.congelado) return resultado('atencao', null, contrato.congelado.texto, 'A internet está parada a pedido do cliente. Para voltar, use Alteração / mudança > Congelar ou descongelar.');
  if (['CA', 'FA', 'CM'].includes(contrato.statusInternet) || contrato.status === 'N') return resultado('degradado', 'restricao', `Acesso com restrição: ${contrato.statusInternetTexto}`, 'Confirme a restrição e direcione ao financeiro.');
  if (consultas.conexao === 'indisponivel') return resultado('atencao', null, 'Consulta de conexão indisponível', 'Atualize os dados ou confirme manualmente no IXC.');
  if (!pior) return resultado('atencao', null, 'Nenhum login vinculado ao contrato', 'Confirme o cadastro e a associação do login no IXC.');
  return resultado(pior.nivel, logins.length > 1 ? null : pior.sugestao, pior.motivo, pior.acao);
}

module.exports = { diagnosticar };
