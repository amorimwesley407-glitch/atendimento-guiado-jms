// Carrega o arquivo .env sem dependências externas.
const fs = require('fs');
const path = require('path');

const ARQUIVO_ENV = path.join(__dirname, '..', '.env');
const infoEnv = { arquivo: ARQUIVO_ENV, encontrado: false, chavesLidas: [], aviso: null };

function carregarEnv(arquivo = ARQUIVO_ENV) {
  if (!fs.existsSync(arquivo)) {
    infoEnv.aviso = 'Arquivo .env não encontrado — usando modo simulado';
    return;
  }
  infoEnv.encontrado = true;
  const bruto = fs.readFileSync(arquivo);
  // Bloco de Notas pode salvar em UTF-16 ("Unicode"): detecta e converte
  let texto;
  if (bruto[0] === 0xff && bruto[1] === 0xfe) texto = bruto.slice(2).toString('utf16le');
  else if (bruto[0] === 0xfe && bruto[1] === 0xff) { infoEnv.aviso = '.env salvo em UTF-16 BE — salve como UTF-8'; return; }
  else texto = bruto.toString('utf8');
  texto = texto.replace(/^\uFEFF/, ''); // remove BOM do UTF-8
  const linhas = texto.split(/\r?\n/);
  for (const linha of linhas) {
    const l = linha.trim();
    if (!l || l.startsWith('#')) continue;
    const i = l.indexOf('=');
    if (i === -1) continue;
    const chave = l.slice(0, i).trim();
    let valor = l.slice(i + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    // O .env tem prioridade sobre variáveis do Windows com o mesmo nome
    process.env[chave] = valor;
    infoEnv.chavesLidas.push(chave);
  }
}

carregarEnv();

const config = {
  modo: (process.env.MODO || 'mock').toLowerCase(),
  porta: Number(process.env.PORTA || 3000),
  // Aceita IXC_URL ou IXC_BASE_URL (mesmo nome do projeto mcp-isp), com ou sem /webservice/v1
  ixcUrl: (process.env.IXC_URL || process.env.IXC_BASE_URL || '').replace(/\/+$/, '').replace(/\/webservice\/v1$/i, ''),
  // Protege os tokens do IXC guardados em dados/usuarios.json (src/acesso-ixc.js). Cada usuário tem o próprio token
  chaveTokens: (process.env.CHAVE_TOKENS || '').trim(),
  ixcIgnorarSsl: (process.env.IXC_IGNORAR_SSL || 'false').toLowerCase() === 'true',
  // Autorização de ONU, sempre presa a um serial e um login:
  // O padrão legado é "tela". Novas instalações usam GRAVACAO_ONU=desligada no .env.example.
  // "tela" = libera por ONU e login | "teste" = fixa no .env | "desligada" = somente leitura.
  gravacaoOnu: {
    modo: (process.env.GRAVACAO_ONU ?? 'tela').trim().toLowerCase(),
    serial: (process.env.ONU_TESTE_SERIAL || '').trim().toUpperCase(),
    login: (process.env.ONU_TESTE_LOGIN || '').trim(),
  },
  // Tamanho máximo do cabo entre a caixa e a casa, em metros, e quanto o cabo costuma ser maior que a linha reta
  coberturaMetros: Number(process.env.COBERTURA_METROS) > 0 ? Number(process.env.COBERTURA_METROS) : 500,
  coberturaFolga: Number(process.env.COBERTURA_FOLGA) >= 1 ? Number(process.env.COBERTURA_FOLGA) : 1.4,
  // Troca do endereço na mudança: "tela" = todos | "teste" = só o cliente ENDERECO_TESTE_CLIENTE | "desligada" = só confere
  endereco: {
    modo: (process.env.GRAVACAO_ENDERECO || 'desligada').trim().toLowerCase(),
    clienteTeste: (process.env.ENDERECO_TESTE_CLIENTE || '').trim(),
  },
  // Congelar o contrato: "tela" = todos | "teste" = só CONGELAMENTO_TESTE_CONTRATO | "desligada" = só orienta
  congelamento: {
    modo: (process.env.GRAVACAO_CONGELAMENTO || 'desligada').trim().toLowerCase(),
    contratoTeste: (process.env.CONGELAMENTO_TESTE_CONTRATO || '').trim(),
  },
  // Desbloqueio de confiança: "tela" = todos | "teste" = só DESBLOQUEIO_TESTE_CONTRATO | "desligada" = só orienta
  desbloqueio: {
    modo: (process.env.GRAVACAO_DESBLOQUEIO || 'desligada').trim().toLowerCase(),
    contratoTeste: (process.env.DESBLOQUEIO_TESTE_CONTRATO || '').trim(),
  },
  os: {
    agendamento: (process.env.IXC_OS_AGENDAMENTO || 'desligado').trim().toLowerCase(),
    modo: (process.env.GRAVACAO_OS || 'desligada').trim().toLowerCase(),
    // Abre um atendimento (su_ticket) junto e liga à OS: desligada | tela
    atendimento: (process.env.GRAVACAO_ATENDIMENTO || 'desligada').trim().toLowerCase(),
    atendimentoSetor: (process.env.IXC_ATENDIMENTO_SETOR || '').trim(),
    setor: (process.env.IXC_OS_SETOR || '').trim(),
    filial: (process.env.IXC_OS_FILIAL || '').trim(),
    origemEndereco: (process.env.IXC_OS_ORIGEM_ENDERECO || '').trim(),
    prioridade: (process.env.IXC_OS_PRIORIDADE || '').trim(),
    tipo: (process.env.IXC_OS_TIPO || '').trim(),
    assuntos: (process.env.IXC_OS_ASSUNTOS || '').split(',').map((s) => s.trim()).filter(Boolean),
    tecnicos: (process.env.IXC_OS_TECNICOS || '').split(',').map((s) => s.trim()).filter(Boolean),
  },
  // Cópia diária da pasta dados/ (src/backup.js)
  backup: {
    pasta: (process.env.BACKUP_PASTA || '').trim(),
    copias: Math.max(1, Math.floor(Number(process.env.BACKUP_COPIAS)) || 30),
  },
  // Opa Suite: só para conferir o protocolo do atendimento (src/opa.js)
  opaUrl: (process.env.OPA_BASE_URL || '').trim().replace(/\/+$/, '').replace(/\/api\/v1$/i, ''),
  opaToken: (process.env.OPA_TOKEN || '').trim(),
  debugApi: (process.env.DEBUG_API || 'false').toLowerCase() === 'true',
  // Endereços pelos quais o painel pode ser aberto. Outro nome no navegador é recusado
  // (protege contra sites que se fazem passar por "localhost"). Na VM, acrescente o nome ou IP dela.
  hostsPermitidos: ['localhost', '127.0.0.1', ...(process.env.PAINEL_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)],
  // Limites de potência óptica (dBm) usados no diagnóstico automático
  // Padrão JMS (mesmo do mcp-isp): RX entre -17 e -25 dBm
  rxMinimoOk: Number(process.env.RX_MINIMO_OK || -25),
  rxMaximoOk: Number(process.env.RX_MAXIMO_OK || -17),
  rxCritico: Number(process.env.RX_CRITICO || -28),
  rxMaximo: Number(process.env.RX_MAXIMO || -8),
  // O IXC da JMS coleta o sinal uma vez por dia (madrugada): 48 h cobre o dia inteiro
  leituraFibraMaxHoras: Number(process.env.IXC_FIBER_MAX_AGE_HOURS || 48),
  // TX = sinal da ONU recebido na OLT; a partir deste valor é crítico (padrão do mcp-isp)
  txCritico: Number(process.env.TX_CRITICO || -29),
  alertaDesconexoes30d: Number(process.env.ALERTA_DESCONEXOES_30D || 20),
};

config.ixcConfigurado = Boolean(config.ixcUrl);
config.usarIxc = config.modo === 'ixc';
// Roteiros em finalização: no IXC real ficam bloqueados até LIBERAR_...=sim. No simulado ficam abertos, salvo LIBERAR_...=nao
config.emFinalizacao = Object.entries({ plano: 'LIBERAR_TROCA_PLANO', titularidade: 'LIBERAR_TITULARIDADE', congelamento: 'LIBERAR_CONGELAMENTO', tv: 'LIBERAR_TV', outros: 'LIBERAR_OUTROS',
  cancelamento: 'LIBERAR_CANCELAMENTO', venda: 'LIBERAR_VENDA', acordo: 'LIBERAR_ACORDO', credito: 'LIBERAR_CREDITO',
  dashboard: 'LIBERAR_DASHBOARD', incidentes: 'LIBERAR_MONITORAMENTO' })
  .filter(([, k]) => { const v = (process.env[k] || '').trim().toLowerCase(); return config.usarIxc ? v !== 'sim' : ['nao', 'não'].includes(v); }).map(([nome]) => nome);
// O desbloqueio de confiança já é feito pelo painel: abre quando o botão dele é ligado
if (config.usarIxc ? !['tela', 'teste'].includes(config.desbloqueio.modo) : process.env.GRAVACAO_DESBLOQUEIO === 'desligada') config.emFinalizacao.push('desbloqueio');
// No modo simulado os tokens são de mentira: não precisa de chave no .env
if (!config.usarIxc && !config.chaveTokens) config.chaveTokens = 'chave-so-para-dados-simulados-do-painel';
// Eram do acesso único, antes de cada usuário ter o seu
config.tokensAntigos = ['IXC_TOKEN', 'IXC_TOKEN_GRAVACAO', 'IXC_TOKEN_OS', 'IXC_TOKEN_ENDERECO'].filter((k) => infoEnv.chavesLidas.includes(k) && process.env[k]);
config.infoEnv = infoEnv;

module.exports = config;
