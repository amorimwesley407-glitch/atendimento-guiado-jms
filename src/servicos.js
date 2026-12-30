// Regras de negócio: monta os dados que as telas do atendimento guiado precisam.
const config = require('./env');
const { diagnosticar } = require('./diagnostico');
const fonte = config.usarIxc ? require('./ixc') : require('./mock');

const STATUS_CONTRATO = { P: 'Pré-contrato', A: 'Ativo', I: 'Inativo', N: 'Negativado', D: 'Desistiu' };
const STATUS_INTERNET = {
  A: 'Ativo', D: 'Desativado', CM: 'Bloqueio manual', CA: 'Bloqueio automático',
  FA: 'Financeiro em atraso', AA: 'Aguardando assinatura',
};
const STATUS_OS = {
  A: 'Aberta', AN: 'Em análise', EN: 'Encaminhada', AS: 'Assumida', AG: 'Agendada',
  DS: 'Em deslocamento', EX: 'Em execução', F: 'Finalizada', RAG: 'Aguardando reagendamento',
};

// su_ticket.su_status. Solucionado (S) e cancelado (C) contam como fechados
const STATUS_ATENDIMENTO = { N: 'Novo', P: 'Pendente', EP: 'Em progresso', S: 'Solucionado', C: 'Cancelado' };
const ATENDIMENTO_FECHADO = ['S', 'C'];

const soDigitos = (s) => String(s || '').replace(/\D/g, '');

function formatarDocumento(d) {
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d;
}

function dataIso(diasAtras) {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  return d.toISOString().slice(0, 10) + ' 00:00:00';
}

function hojeIso() {
  return new Date().toISOString().slice(0, 10);
}


// ---- Leitura da fibra (regras herdadas do mcp-isp, já validadas no IXC da JMS) ----
const CAMPOS_RX = ['sinal_rx', 'rx', 'rx_power', 'rxpower', 'potencia_rx', 'sinal_onu', 'sinal_olt', 'sinal', 'sinal_ultimo_atendimento'];
const CAMPOS_TX = ['sinal_tx', 'tx', 'tx_power', 'txpower', 'potencia_tx'];
const CAMPOS_QUEDA = ['causa_ultima_queda', 'motivo_desconexao', 'motivo_ultima_desconexao', 'disconnect_reason', 'last_down_cause', 'causa_offline', 'motivo_offline', 'ultimo_evento_onu'];

function normalizarDbm(v) {
  if (v === undefined || v === null || v === '') return null;
  let n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  if (Math.abs(n) > 1000) n /= 100;
  else if (Math.abs(n) > 100) n /= 10;
  if (n === 0) return null; // o IXC usa 0 quando não há leitura válida
  return n >= -60 && n <= 20 ? Math.round(n * 100) / 100 : null;
}

const primeiroDbm = (r, campos) => { for (const c of campos) { const v = normalizarDbm(r?.[c]); if (v !== null) return v; } return null; };
// "-" e "0" no IXC significam "sem informação"
const primeiroTexto = (r, campos) => { for (const c of campos) { const v = String(r?.[c] ?? '').trim(); if (v && !/^[-0]+$/.test(v)) return v.slice(0, 160); } return null; };

function classificarQueda(causa) {
  const v = String(causa || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!v) return null;
  if (/dying[\s_-]*gasp|power[\s_-]*(off|fail)|queda de energia|sem energia/.test(v)) return { tipo: 'DYING_GASP', texto: 'Dying Gasp · perda de energia na ONU' };
  if (/\blosi?\b|loss of signal|signal lost|perda de sinal|sem sinal/.test(v)) return { tipo: 'LOS', texto: 'LOS/LOSi · possível perda de sinal óptico' };
  return { tipo: 'OUTRO', texto: causa };
}

const CAMPOS_DATA_SINAL = ['data_sinal', 'data_ultima_leitura', 'ultima_leitura', 'data_leitura_sinal', 'ultima_atualizacao', 'data_atualizacao'];

// Aceita "aaaa-mm-dd hh:mm:ss" e "dd/mm/aaaa hh:mm:ss"; devolve ISO ou null
function interpretarData(valor) {
  const raw = String(valor ?? '').trim();
  if (!raw || /^0{4}-0{2}-0{2}/.test(raw) || /^0{2}\/0{2}\/0{4}/.test(raw)) return null;
  const norm = raw.includes('/') ? raw.replace(/^(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1') : raw;
  const t = new Date(norm.replace(' ', 'T'));
  return isNaN(t) ? null : t;
}

function dataDaLeitura(f) {
  for (const c of CAMPOS_DATA_SINAL) {
    const t = interpretarData(f?.[c]);
    if (t) return { campo: c, data: t, texto: String(f[c]) };
  }
  return null;
}

function leituraRecente(t) {
  if (!t) return false;
  const idade = Date.now() - t.getTime();
  return idade >= -3600 * 1000 && idade <= config.leituraFibraMaxHoras * 3600 * 1000;
}

const estaOnline = (l) => ['s', 'sim', 'online', '1', 'true', 'conectado'].includes(String(l.online ?? l.status_online ?? l.conectado ?? '').toLowerCase());
const estadoSessao = (l) => estaOnline(l) ? true : ['n', 'nao', 'não', 'offline', '0', 'false', 'desconectado'].includes(String(l.online ?? l.status_online ?? l.conectado ?? '').trim().toLowerCase()) ? false : null;

function classificarSinal(rx, tx) {
  if (rx == null) return 'atencao';
  if (rx < config.rxCritico || rx > config.rxMaximo || (tx != null && tx <= config.txCritico)) return 'ruim';
  return rx < config.rxMinimoOk || rx > config.rxMaximoOk ? 'atencao' : 'bom';
}

const cadastroFibra = async (id) => (await fonte.listar('radpop_radio_cliente_fibra', { query: id, oper: '=', rp: 1 })).registros[0] || null;

// O login do cadastro já conectou? Só consulta o IXC, não a OLT
async function conexaoDaOnu(idFibra) {
  const f = await cadastroFibra(idFibra);
  if (!f) throw Object.assign(new Error('Cadastro não encontrado no IXC'), { status: 404 });
  const l = idOuNull(f.id_login) && (await fonte.listar('radusuarios', { query: f.id_login, oper: '=', rp: 1 })).registros[0];
  if (!l) throw Object.assign(new Error('O cadastro não está ligado a um login'), { status: 404 });
  const desde = interpretarData(l.ultima_conexao_inicial);
  // Se o contrato não puder ser lido, a conexão e o sinal continuam valendo
  const idContrato = idOuNull(l.id_contrato) || idOuNull(f.id_contrato);
  const c = idContrato && (await fonte.listar('cliente_contrato', { query: idContrato, oper: '=', rp: 1 }).catch(() => null))?.registros[0];
  const ct = c && mapContrato(c);
  return {
    online: estaOnline(l), desde: desde ? desde.toISOString() : null, login: l.login, serial: f.mac || '',
    contrato: ct ? { id: String(ct.id), status: ct.status, texto: ct.statusTexto, acesso: ct.statusInternet, acessoTexto: ct.statusInternetTexto } : null,
  };
}

// Lê o sinal na hora. O IXC pode gravar a leitura no cadastro ou só devolver o texto da OLT: tenta os dois
async function sinalAgora(idFibra) {
  const antes = await cadastroFibra(idFibra);
  if (!antes) throw Object.assign(new Error('Cadastro não encontrado no IXC'), { status: 404 });
  const leituraAnterior = antes.data_sinal;
  const r = await fonte.lerPotencia(idFibra);
  if (r?.type === 'error') throw new Error(`IXC: ${r.message || 'não leu a potência'}`);
  const texto = (typeof r === 'string' ? r : JSON.stringify(r)).replace(/<[^>]*>/g, ' ').replace(/\\[nrt]/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const depois = await cadastroFibra(idFibra);
  let rx = null; let tx = null;
  if (depois?.data_sinal && depois.data_sinal !== leituraAnterior) {
    rx = primeiroDbm(depois, CAMPOS_RX);
    tx = primeiroDbm(depois, CAMPOS_TX);
  }
  // Huawei: "Rx optical power(dBm) : -19.39" é a ONU; "OLT Rx ONT optical power(dBm) : -21.37" é a OLT
  const achar = (re) => normalizarDbm(re.exec(texto)?.[1]);
  if (rx === null) rx = achar(/\bRx\s+optical\s+power\s*\(dBm\)\s*:\s*(-?\d+(?:[.,]\d+)?)/i);
  if (tx === null) tx = achar(/OLT\s+Rx\s+ONT\s+optical\s+power\s*\(dBm\)\s*:\s*(-?\d+(?:[.,]\d+)?)/i);
  return {
    rx, tx, status: classificarSinal(rx, tx), padrao: `${config.rxMaximoOk} a ${config.rxMinimoOk} dBm`,
    resposta: rx === null ? texto.trim().slice(0, 1500) : null, // para ajustar a leitura se vier em outro formato
  };
}

async function fibraDoLogin(loginId, contratoId) {
  for (const [campo, valor] of [['id_login', loginId], ['id_contrato', contratoId]]) {
    if (!valor) continue;
    const r = await fonte.listar('radpop_radio_cliente_fibra', {
      qtype: `radpop_radio_cliente_fibra.${campo}`, query: valor, oper: '=', rp: 2,
    });
    if (r.registros.length === 1) return r.registros[0];
  }
  return null;
}

function mapCliente(c) {
  return {
    id: c.id,
    nome: c.razao || c.fantasia || '',
    documento: c.cnpj_cpf || '',
    telefone: c.telefone_celular || c.whatsapp || c.fone || '',
    email: c.email || '',
    endereco: [c.endereco, c.numero].filter(Boolean).join(', ') + (c.complemento ? ` — ${c.complemento}` : ''),
    bairro: c.bairro || '',
    cidade: c.cidade || '',
    ativo: c.ativo,
  };
}

function clienteParaIdentificacao(cliente) {
  const partes = String(cliente.nome || '').trim().split(/\s+/);
  const nome = [partes[0], ...partes.slice(1).map((p) => `${p[0]}.`)].join(' ');
  const doc = soDigitos(cliente.documento);
  const documento = doc.length === 11 ? `***.${doc.slice(3, 6)}.${doc.slice(6, 9)}-**`
    : doc.length === 14 ? `**.***.${doc.slice(5, 8)}/${doc.slice(8, 12)}-**` : '***';
  return { id: cliente.id, nome, documento };
}

// O dia no Brasil: hojeIso vira o dia às 21h
const hojeNoBrasil = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());

// Congelado (contrato_suspenso = S): o IXC mostra só "Bloqueio manual". A data sozinha não vale: há contratos normais com ela preenchida
function congelamentoDoContrato(c) {
  if (c.contrato_suspenso !== 'S') return null;
  const data = (v) => (/^[12]\d{3}-\d{2}-\d{2}/.test(v || '') ? v.slice(0, 10) : '');
  const inicio = data(c.data_inicial_suspensao); const fim = data(c.data_final_suspensao);
  const passou = Boolean(fim) && fim < hojeNoBrasil(); const br = fim.split('-').reverse().join('/');
  return { inicio, fim, passou, texto: !fim ? 'Congelado, sem data de volta' : passou ? `Congelado, mas o prazo acabou em ${br}` : `Congelado até ${br}` };
}

// Desbloqueio de confiança: não pode em dois meses seguidos. Sem o campo da data, "uso" fica vazio e a tela pergunta
const BLOQUEIO_POR_FATURA = ['FA', 'CA'];
function desbloqueioDoContrato(c) {
  const v = c.dt_ult_des_bloq_conf;
  const ultimo = /^[12]\d{3}-\d{2}-\d{2}/.test(v || '') ? v.slice(0, 10) : '';
  const mes = (s) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7));
  const passados = ultimo ? mes(hojeNoBrasil()) - mes(ultimo) : 99;
  const uso = v === undefined ? '' : passados <= 0 ? 'mes' : passados === 1 ? 'passado' : 'nao';
  return { ultimo, uso, ativo: c.desbloqueio_confianca_ativo === 'S', restricao: c.restricao_auto_desbloqueio === 'S', porFatura: c.contrato_suspenso !== 'S' && BLOQUEIO_POR_FATURA.includes(c.status_internet) };
}

function mapContrato(c) {
  const congelado = congelamentoDoContrato(c);
  return {
    id: c.id,
    idCliente: c.id_cliente,
    plano: c.contrato || '',
    status: c.status,
    statusTexto: STATUS_CONTRATO[c.status] || c.status || '—',
    statusInternet: c.status_internet,
    statusInternetTexto: congelado?.texto || STATUS_INTERNET[c.status_internet] || c.status_internet || '—',
    congelado,
    desbloqueio: desbloqueioDoContrato(c),
    dataAtivacao: c.data_ativacao || '',
    endereco: [c.endereco, c.numero].filter(Boolean).join(', '),
    bairro: c.bairro || '',
  };
}

// No IXC, o contrato tem endereço próprio ou usa o do cadastro do cliente (endereco_padrao_cliente = S; o endereço
// do contrato vem vazio). "repetido": outro contrato em uso aponta para esse mesmo cadastro. Pode ser um segundo
// ponto cadastrado sem o endereço dele, então a tela pede para confirmar
const usaEnderecoDoCliente = (c) => c.endereco_padrao_cliente === 'S' || !String(c.endereco || '').trim();
function enderecoDoContrato(contrato, cliente, contratosDele = []) {
  if (!usaEnderecoDoCliente(contrato)) return { endereco: mapContrato(contrato).endereco, bairro: contrato.bairro || '', enderecoDoCliente: false, enderecoRepetido: false };
  const cl = cliente && mapCliente(cliente);
  const emUso = (c) => !['I', 'D'].includes(c.status);
  const outros = emUso(contrato) ? contratosDele.filter((c) => String(c.id) !== String(contrato.id) && emUso(c) && usaEnderecoDoCliente(c)) : [];
  return { endereco: cl?.endereco || '', bairro: cl?.bairro || '', enderecoDoCliente: Boolean(cl?.endereco), enderecoRepetido: Boolean(cl?.endereco) && outros.length > 0 };
}
const clientePorId = async (id) => (idOuNull(id) ? (await fonte.listar('cliente', { qtype: 'cliente.id', query: id, oper: '=', rp: 1 })).registros[0] || null : null);
const contratosPorCliente = async (id) => (idOuNull(id) ? (await fonte.listar('cliente_contrato', { qtype: 'cliente_contrato.id_cliente', query: id, oper: '=', rp: 50 })).registros : []);

function mesesDesde(data) {
  if (!data || data.startsWith('0000')) return null;
  const d = new Date(data);
  if (isNaN(d)) return null;
  const agora = new Date();
  return (agora.getFullYear() - d.getFullYear()) * 12 + (agora.getMonth() - d.getMonth());
}

async function buscarClientes(termo) {
  const digitos = soDigitos(termo);
  if (!digitos) return [];
  const encontrados = new Map();

  // Documento: o IXC costuma guardar formatado; tenta as duas formas
  if (digitos.length === 11 || digitos.length === 14) {
    for (const valor of [formatarDocumento(digitos), digitos]) {
      const r = await fonte.listar('cliente', { qtype: 'cliente.cnpj_cpf', query: valor, oper: '=', rp: 20 });
      r.registros.forEach((c) => encontrados.set(c.id, c));
      if (encontrados.size) break;
    }
  }

  // Número do contrato
  if (!encontrados.size && digitos.length <= 9) {
    const rc = await fonte.listar('cliente_contrato', { qtype: 'cliente_contrato.id', query: digitos, oper: '=', rp: 1 });
    const contrato = rc.registros[0];
    if (contrato) {
      const r = await fonte.listar('cliente', { qtype: 'cliente.id', query: contrato.id_cliente, oper: '=', rp: 1 });
      r.registros.forEach((c) => encontrados.set(c.id, c));
    }
  }

  return [...encontrados.values()].map(mapCliente);
}

async function contratosDoCliente(idCliente) {
  const lista = await contratosPorCliente(idCliente);
  // Sem o cadastro, a lista de contratos continua valendo; só o endereço fica em branco
  const cliente = lista.some(usaEnderecoDoCliente) ? await clientePorId(idCliente).catch(() => null) : null;
  return lista.map((c) => ({ ...mapContrato(c), ...enderecoDoContrato(c, cliente, lista) }));
}

async function financeiroDoContrato(idContrato, idCliente) {
  const consulta = {
    qtype: 'fn_areceber.id_contrato', query: idContrato, oper: '=', rp: 200,
    sortname: 'fn_areceber.data_vencimento', sortorder: 'desc',
  };
  // Alguns boletos ficam ligados só ao cliente (sem contrato). Busca também por cliente
  // e mantém os do contrato atual ou sem contrato.
  const [porContrato, porCliente] = await Promise.all([
    fonte.listar('fn_areceber', consulta),
    idCliente ? fonte.listar('fn_areceber', { ...consulta, qtype: 'fn_areceber.id_cliente', query: idCliente }) : { registros: [] },
  ]);
  const registros = [...porContrato.registros];
  const ids = new Set(registros.map((b) => b.id));
  for (const b of porCliente.registros) {
    const doContrato = !b.id_contrato || String(b.id_contrato) === '0' || String(b.id_contrato) === String(idContrato);
    if (doContrato && !ids.has(b.id)) registros.push(b);
  }

  const hoje = hojeIso();
  const statusEncontrados = {};
  registros.forEach((b) => { statusEncontrados[b.status] = (statusEncontrados[b.status] || 0) + 1; });

  const todos = registros
    .filter((b) => b.status !== 'C')
    .map((b) => {
      const valorAberto = Number(b.valor_aberto ?? b.valor ?? 0);
      const pago = b.status === 'R' || (b.status !== 'A' && valorAberto === 0);
      return {
        id: b.id,
        vencimento: b.data_vencimento,
        valor: Number(b.valor || 0),
        valorAberto,
        status: b.status,
        pago,
        dataPagamento: b.pagamento_data || b.data_pagamento || b.baixa_data || '',
        valorPago: Number(b.pagamento_valor || b.valor_recebido || 0) || null,
        statusTexto: pago ? 'Pago' : b.status === 'A' ? (b.data_vencimento < hoje ? 'Vencido' : 'A vencer') : b.status === 'P' ? 'Pago parcialmente' : b.status,
        linhaDigitavel: b.linha_digitavel || '',
        // Período que o boleto cobre: a troca de titularidade cobra só os dias usados
        inicio: String(b.data_inicial || '').startsWith('0000') ? '' : b.data_inicial || '',
        fim: String(b.data_final || '').startsWith('0000') ? '' : b.data_final || '',
      };
    })
    .sort((x, y) => String(y.vencimento).localeCompare(String(x.vencimento)));
  const abertos = todos.filter((b) => !b.pago && (b.status === 'A' || b.status === 'P')).sort((x, y) => x.vencimento.localeCompare(y.vencimento));
  const pagos = todos.filter((b) => b.pago);
  return {
    abertos,
    vencidos: abertos.filter((b) => b.vencimento < hoje),
    ultimosPagos: pagos.slice(0, 3),
    totalRegistros: registros.length,
    statusEncontrados,
  };
}

// Conta as sessões dos últimos 30 dias pelo "total" do IXC e baixa só as 5 mais recentes
async function sessoesDoLogin(login) {
  const consulta = {
    qtype: 'radacct.username', query: login, oper: '=', rp: 5,
    sortname: 'radacct.radacctid', sortorder: 'desc',
    grid: [{ TB: 'radacct.acctstarttime', OP: '>=', P: dataIso(30) }],
  };
  let r = await fonte.listar('radacct', consulta);
  // Se o IXC não informar o total, volta a contar pelos registros
  if (!r.total && r.registros.length) r = await fonte.listar('radacct', { ...consulta, rp: 500 });
  return {
    total: r.total || r.registros.length,
    eventos: r.registros.slice(0, 5).map((s) => ({
      inicio: s.acctstarttime, fim: s.acctstoptime, causa: s.acctterminatecause || '',
    })),
  };
}

async function conexaoDoContrato(idContrato, idCliente) {
  let rl = await fonte.listar('radusuarios', {
    qtype: 'radusuarios.id_contrato', query: idContrato, oper: '=', rp: 10,
  });
  // Fallback: alguns cadastros só ligam o login ao cliente
  if (!rl.registros.length && idCliente) {
    const porCliente = await fonte.listar('radusuarios', { qtype: 'radusuarios.id_cliente', query: idCliente, oper: '=', rp: 20 });
    rl = { registros: porCliente.registros.filter((l) => !l.id_contrato || String(l.id_contrato) === String(idContrato) || porCliente.registros.length === 1) };
  }
  // Logins em paralelo e, em cada um, fibra e sessões também em paralelo
  return Promise.all(rl.registros.map(async (l) => {
    const item = {
      id: l.id,
      login: l.login,
      online: estadoSessao(l),
      ip: l.ip || '',
      mac: l.mac || l.onu_mac || '',
      ultimaConexao: l.ultima_conexao_inicial || '',
      ultimaDesconexao: l.ultima_conexao_final || '',
      fibra: null,
      desconexoes30d: null,
      ultimosEventos: [],
    };

    const lerFibra = async () => {
      const f = await fibraDoLogin(l.id, idContrato);
      if (f) {
        const dl = dataDaLeitura(f);
        const recente = leituraRecente(dl?.data);
        const causa = primeiroTexto(f, CAMPOS_QUEDA);
        const rxLido = primeiroDbm(f, CAMPOS_RX);
        const txLido = primeiroDbm(f, CAMPOS_TX);
        item.fibra = {
          id: f.id,
          idOlt: idOuNull(f.id_transmissor),
          pon: f.ponid || '',
          idCaixa: idOuNull(f.id_caixa_ftth),
          // Só a leitura recente entra no diagnóstico; a antiga é exibida como referência
          rx: recente ? rxLido : null,
          tx: recente ? txLido : null,
          rxUltimo: rxLido,
          txUltimo: txLido,
          leituraRecente: recente,
          dataLeitura: dl ? dl.data.toISOString() : '',
          dataLeituraCampo: dl ? dl.campo : null,
          causaQueda: causa,
          classificacaoQueda: classificarQueda(causa),
          onu: f.mac || f.onu_tipo || '',
        };
        const rx = item.fibra.rx;
        const tx = item.fibra.tx;
        item.fibra.status = classificarSinal(rx, tx);
      }
    };
    const lerSessoes = async () => {
      const r = await sessoesDoLogin(l.login);
      item.desconexoes30d = r.total;
      item.ultimosEventos = r.eventos;
    };

    await Promise.all([
      lerFibra().catch((e) => { item.erroFibra = e.message; }),
      lerSessoes().catch((e) => { item.erroConexoes = e.message; }),
    ]);
    return item;
  }));
}

const cacheAssuntos = new Map();
function nomeAssunto(idAssunto) {
  if (!idAssunto || String(idAssunto) === '0') return null;
  // Guarda a promessa: 50 OS com o mesmo assunto fazem uma consulta só
  if (!cacheAssuntos.has(idAssunto)) {
    cacheAssuntos.set(idAssunto, fonte
      .listar('su_oss_assunto', { qtype: 'su_oss_assunto.id', query: idAssunto, oper: '=', rp: 1 })
      .then((r) => r.registros[0]?.assunto || null)
      .catch(() => { cacheAssuntos.delete(idAssunto); return null; }));
  }
  return cacheAssuntos.get(idAssunto);
}

// Nomes dos funcionários, lidos de uma vez e guardados por 10 minutos (1 minuto se a consulta falhar)
let funcionarios = { ate: 0, nomes: null };
function nomesDosFuncionarios() {
  if (Date.now() > funcionarios.ate) {
    const minha = funcionarios = { ate: Date.now() + 600000 };
    minha.nomes = fonte.listar('funcionarios', { query: '1', oper: '>=', rp: 1000 })
      .then((r) => new Map(r.registros.map((x) => [String(x.id), String(x.funcionario || '').trim()])))
      .catch(() => { minha.ate = Date.now() + 60000; return null; });
  }
  return funcionarios.nomes;
}
const nomeTecnico = async (id) => (id && String(id) !== '0' ? (await nomesDosFuncionarios())?.get(String(id)) || `Técnico #${id}` : null);

// Visitas marcadas em um dia, por técnico. Da visita vão o assunto, o bairro e o login; nome do cliente e rua, não
async function agendaDoDia(dia) {
  const campo = 'su_oss_chamado.data_agenda';
  const [r, nomes] = await Promise.all([
    fonte.listar('su_oss_chamado', {
      qtype: 'su_oss_chamado.id', query: '1', oper: '>=', rp: 500,
      grid: [{ TB: campo, OP: '>=', P: `${dia} 00:00:00` }, { TB: campo, OP: '<=', P: `${dia} 23:59:59` }],
    }),
    nomesDosFuncionarios(),
  ]);
  if (r.formato) throw new Error('O IXC respondeu a agenda em um formato inesperado');
  const tecnicos = new Map();
  const horaDe = (v) => /^\d{4}-\d\d-\d\d[ T](\d\d:\d\d)/.exec(String(v || '').startsWith('0000') ? '' : v || '')?.[1] || '';
  const doDia = r.registros.filter((o) => String(o.data_agenda).startsWith(dia));
  const assuntos = await Promise.all(doDia.map((o) => nomeAssunto(o.id_assunto)));
  for (const [i, o] of doDia.entries()) {
    const nome = (await nomeTecnico(o.id_tecnico)) || '';
    if (!tecnicos.has(nome)) tecnicos.set(nome, []);
    tecnicos.get(nome).push({
      id: String(o.id), hora: horaDe(o.data_agenda), fim: horaDe(o.data_agenda_final), status: o.status, statusTexto: STATUS_OS[o.status] || o.status,
      idLogin: idOuNull(o.id_login), assunto: assuntos[i] || 'Sem assunto', bairro: String(o.bairro || '').trim(),
    });
  }
  return {
    dia,
    tecnicos: [...tecnicos].map(([nome, visitas]) => ({ nome, visitas: visitas.sort((a, b) => a.hora.localeCompare(b.hora)) })),
    cadastrados: nomes && [...nomes.values()].filter((n) => /^\d/.test(n)), // para avisar se um nome da lista mudou no IXC
    incompleta: r.total > r.registros.length,
  };
}

function diasDesde(data) {
  const t = interpretarData(data);
  if (!t) return null;
  return Math.max(0, Math.floor((Date.now() - t.getTime()) / 86400000));
}

async function osAbertasDoCliente(idCliente) {
  const r = await fonte.listar('su_oss_chamado', {
    qtype: 'su_oss_chamado.id_cliente', query: idCliente, oper: '=', rp: 20,
    sortname: 'su_oss_chamado.id', sortorder: 'desc',
    grid: [{ TB: 'su_oss_chamado.status', OP: '!=', P: 'F' }],
  });
  if (r.formato) throw new Error('Formato de OS inesperado');
  return Promise.all(r.registros.map(mapOs));
}

async function mapOs(o) {
  const abertura = o.data_abertura || o.data_cadastro || '';
  const agenda = o.data_agenda && !/^0{4}/.test(o.data_agenda) ? o.data_agenda : '';
  return {
    id: o.id,
    idCliente: o.id_cliente && String(o.id_cliente) !== '0' ? o.id_cliente : null,
    status: o.status,
    statusTexto: STATUS_OS[o.status] || o.status,
    assunto: (await nomeAssunto(o.id_assunto)) || (o.id_assunto && o.id_assunto !== '0' ? `Assunto #${o.id_assunto}` : 'Sem assunto'),
    descricao: String(o.mensagem || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    abertura,
    diasAberta: diasDesde(abertura),
    agenda,
    tecnico: agenda ? await nomeTecnico(o.id_tecnico) : null,
    idLogin: idOuNull(o.id_login),
  };
}

// Últimas OS finalizadas do cliente, para o pós-venda. Vale a data de fechamento do IXC, quando informada
async function osFinalizadasDoCliente(idCliente) {
  const r = await fonte.listar('su_oss_chamado', {
    qtype: 'su_oss_chamado.id_cliente', query: idCliente, oper: '=', rp: 5,
    sortname: 'su_oss_chamado.id', sortorder: 'desc',
    grid: [{ TB: 'su_oss_chamado.status', OP: '=', P: 'F' }],
  });
  if (r.formato) throw new Error('Formato de OS inesperado');
  return Promise.all(r.registros.map(async (o) => {
    const fim = [o.data_fechamento, o.data_final].find((d) => d && !/^0{4}/.test(d)) || '';
    return { ...(await mapOs(o)), fechamento: fim };
  }));
}

// OS em aberto de todos os clientes, 50 por página
async function osEmAberto({ status = '', ordem = 'asc', pagina = 1 } = {}) {
  const porPagina = 50;
  const filtro = STATUS_OS[status] && status !== 'F' ? { OP: '=', P: status } : { OP: '!=', P: 'F' };
  const r = await fonte.listar('su_oss_chamado', {
    qtype: 'su_oss_chamado.id', query: '1', oper: '>=', rp: porPagina, page: Math.max(1, pagina),
    sortname: 'su_oss_chamado.id', sortorder: ordem === 'desc' ? 'desc' : 'asc',
    grid: [{ TB: 'su_oss_chamado.status', ...filtro }],
  });
  return {
    total: r.total || r.registros.length,
    pagina: Math.max(1, pagina),
    porPagina,
    status: Object.entries(STATUS_OS).filter(([k]) => k !== 'F').map(([valor, texto]) => ({ valor, texto })),
    os: await Promise.all(r.registros.map(mapOs)),
  };
}

function mapAtendimento(t) {
  return (async () => {
    const abertura = t.data_criacao || t.data_abertura || '';
    return {
      id: t.id,
      protocolo: t.protocolo || '',
      idCliente: t.id_cliente && String(t.id_cliente) !== '0' ? t.id_cliente : null,
      status: t.su_status,
      statusTexto: STATUS_ATENDIMENTO[t.su_status] || t.su_status || '—',
      assunto: (await nomeAssunto(t.id_assunto)) || t.titulo || 'Sem assunto',
      descricao: String(t.menssagem || t.mensagem || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      abertura,
      diasAberto: diasDesde(abertura),
    };
  })();
}

async function eventosCliente(idCliente) {
  const avisos = [];
  const seguro = async (nome, fn) => {
    try { return await fn(); } catch { avisos.push(`Não foi possível consultar ${nome}.`); return []; }
  };
  const [abertas, fechadas, tickets] = await Promise.all([
    seguro('OS em aberto', () => osAbertasDoCliente(idCliente)),
    seguro('OS finalizadas', () => osFinalizadasDoCliente(idCliente)),
    seguro('atendimentos do IXC', async () => {
      const r = await fonte.listar('su_ticket', { qtype: 'su_ticket.id_cliente', query: idCliente, oper: '=', rp: 20, sortname: 'su_ticket.id', sortorder: 'desc' });
      if (r.formato) throw new Error('Formato inesperado');
      return Promise.all(r.registros.map(mapAtendimento));
    }),
  ]);
  const eventos = [
    ...[...abertas, ...fechadas].map((o) => ({ tipo: 'os', quando: o.fechamento || o.abertura || '', titulo: `OS #${o.id} · ${o.statusTexto}`, detalhe: o.assunto, referencia: [o.idLogin && `Login #${o.idLogin}`, o.agenda && `Agenda: ${o.agenda}`, o.tecnico].filter(Boolean).join(' · ') })),
    ...tickets.map((t) => ({ tipo: 'ixc', quando: t.abertura, titulo: `Atendimento IXC #${t.id} · ${t.statusTexto}`, detalhe: t.assunto, referencia: t.protocolo ? `Protocolo ${t.protocolo}` : '' })),
  ];
  return { eventos, avisos };
}

// Atendimentos (tickets) em aberto de todos os clientes, 50 por página
async function atendimentosEmAberto({ status = '', ordem = 'asc', pagina = 1 } = {}) {
  const porPagina = 50;
  const abertos = Object.keys(STATUS_ATENDIMENTO).filter((k) => !ATENDIMENTO_FECHADO.includes(k));
  const grid = abertos.includes(status)
    ? [{ TB: 'su_ticket.su_status', OP: '=', P: status }]
    : ATENDIMENTO_FECHADO.map((s) => ({ TB: 'su_ticket.su_status', OP: '!=', P: s }));
  const r = await fonte.listar('su_ticket', {
    qtype: 'su_ticket.id', query: '1', oper: '>=', rp: porPagina, page: Math.max(1, pagina),
    sortname: 'su_ticket.id', sortorder: ordem === 'desc' ? 'desc' : 'asc', grid,
  });
  return {
    total: r.total || r.registros.length,
    pagina: Math.max(1, pagina),
    porPagina,
    status: abertos.map((valor) => ({ valor, texto: STATUS_ATENDIMENTO[valor] })),
    atendimentos: await Promise.all(r.registros.map(mapAtendimento)),
  };
}

// ONUs que a OLT enxerga e ainda não foram autorizadas (somente consulta)
const CAMPOS_SERIAL = ['mac', 'onu_mac', 'serial', 'sn', 'onu_sn', 'onu_serial', 'phy_id', 'phyid', 'mac_serial'];
const CAMPOS_PON = ['ponid', 'pon_id', 'pon', 'porta_pon', 'ponno', 'interface'];
const CAMPOS_MODELO = ['onu_tipo', 'tipo_onu', 'onutype', 'onu_type', 'modelo', 'equipamento'];
const CAMPOS_DATA_ONU = ['data', 'data_hora', 'data_cadastro', 'data_busca', 'ultima_atualizacao'];

// A grade do IXC não diz o nome das colunas: reconhece pelo formato só o que é inconfundível
// (serial, PON, data, nome da OLT) e devolve o resto como veio, em "outros"
const PADRAO_SERIAL = /\b(?:[0-9A-F]{16}|[A-Z]{4}-?[0-9A-F]{8}|(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2})\b/i;
const PADRAO_PON = /^\d{1,2}[/-]\d{1,2}(?:[/-]\d{1,2}){0,2}$/;
const PADRAO_DATA = /^(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})(?: \d{2}:\d{2}(?::\d{2})?)?$/;

// O id da linha traz os dados da ONU com nome (base64 de array do PHP): ID da OLT, PONID, MODELO e MAC.
// Só vale se o serial for o mesmo da linha e a OLT existir
function dadosDoIdDaOnu(o, serial, nomes) {
  const partes = [...Buffer.from(String(o.id || ''), 'base64').toString('utf8').matchAll(/s:\d+:"([^"]*)";/g)].map((x) => x[1]);
  const d = {};
  for (let i = 0; i + 1 < partes.length; i += 2) d[partes[i]] = partes[i + 1].trim();
  const confere = serial && d.MAC === serial && nomes.has(d.ID) && (!o.id_olt || String(o.id_olt) === d.ID) && PADRAO_PON.test(d.PONID || '');
  return confere ? d : null;
}

function onuDasCelulas(o, nomes) {
  const resto = o._celulas.filter((v) => v && v !== '-' && v !== String(o.id));
  const retirar = (teste) => {
    const i = resto.findIndex(teste);
    return i < 0 ? null : resto.splice(i, 1)[0];
  };
  const nomesOlt = new Set([...nomes.values()].filter(Boolean));
  const serial = retirar((v) => PADRAO_SERIAL.test(v));
  const doId = dadosDoIdDaOnu(o, serial, nomes);
  if (doId) {
    return { id: o.id, idOlt: doId.ID, serial, olt: nomes.get(doId.ID), data: retirar((v) => PADRAO_DATA.test(v)), pon: doId.PONID, modelo: doId.MODELO || null, outros: null };
  }
  const olt = retirar((v) => nomesOlt.has(v)) || (o.id_olt && nomes.get(String(o.id_olt))) || null;
  const data = retirar((v) => PADRAO_DATA.test(v));
  let pon = retirar((v) => PADRAO_PON.test(v));
  let modelo = null;
  // Huawei no IXC da JMS: [id da OLT, frame, slot, porta, modelo]. Só separa se o id bater com a OLT da linha
  if (!pon && olt && resto.length === 5 && resto.slice(0, 4).every((v) => /^\d+$/.test(v))
    && nomes.get(resto[0]) === olt) {
    pon = resto.slice(1, 4).join('/');
    modelo = resto[4];
    resto.length = 0;
  }
  return {
    id: o.id,
    idOlt: [...nomes].find(([, n]) => olt && n === olt)?.[0] || null,
    serial: serial && serial.match(PADRAO_SERIAL)[0],
    olt,
    data,
    pon,
    modelo,
    outros: resto.join(' · ') || null,
  };
}

// Consulta cada OLT, como o botão "Consultar todas" do IXC. Demora (o IXC entra em cada OLT) e pesa nas
// OLTs: o resultado vale para todos os usuários por um tempo, e pedidos ao mesmo tempo esperam a mesma consulta
const INTERVALO_CONSULTA_OLTS = 45000;
let consultaOlts = null;
function onusNaoAutorizadas({ consultar = false } = {}) {
  if (!consultar) return lerOnusPendentes(false);
  if (!consultaOlts || Date.now() - consultaOlts.quando > INTERVALO_CONSULTA_OLTS) {
    const atual = { quando: Date.now() };
    atual.promessa = lerOnusPendentes(true).catch((e) => { if (consultaOlts === atual) consultaOlts = null; throw e; });
    consultaOlts = atual;
  }
  return consultaOlts.promessa;
}

async function porPartes(itens, simultaneos, fn) {
  const fila = [...itens];
  const resultados = [];
  await Promise.all(Array.from({ length: Math.min(simultaneos, fila.length) }, async () => {
    while (fila.length) resultados.push(await fn(fila.shift()));
  }));
  return resultados;
}

async function lerOnusPendentes(consultarOlts) {
  // Consultando as OLTs, a lista guardada no IXC não interessa: só os nomes das OLTs
  const geral = consultarOlts ? { total: 0, registros: [] } : await fonte.listar('fh_onu_nao_autorizadas', { query: '1', oper: '>=', rp: 200 });
  const nomes = new Map();
  const avisos = [];
  if (consultarOlts || geral.total || geral.registros.length) {
    try {
      // radpop_radio também devolve login e senha da OLT: só id e nome saem daqui
      const olts = await fonte.listar('radpop_radio', { query: '1', oper: '>=', rp: 200 });
      olts.registros.forEach((o) => nomes.set(String(o.id), String(o.descricao || '').replace(/\s+/g, ' ').trim()));
    } catch (e) {
      avisos.push(`Não foi possível ler as OLTs: ${e.message}`);
    }
  }

  if (consultarOlts && !nomes.size) throw new Error(avisos[0] || 'O IXC não devolveu nenhuma OLT');
  let registros = geral.registros;
  if (consultarOlts || (!registros.length && geral.total)) {
    // OLT por OLT: é assim que o IXC vai até a OLT ver as ONUs novas
    const partes = await porPartes([...nomes.keys()], 4, (id) => fonte
      .listarPorGrid('fh_onu_nao_autorizadas', [{ TB: 'id_olt', OP: '=', P: id }], { timeoutMs: 60000 })
      .then((x) => x.registros.map((o) => ({ ...o, id_olt: o.id_olt || id })))
      .catch((e) => { if (!/nenhuma onu/i.test(e.message)) avisos.push(`${nomes.get(id) || `OLT #${id}`}: ${e.message}`); return []; }));
    // Se o IXC ignorar o filtro, a mesma ONU volta em todas as OLTs
    registros = [...new Map(partes.flat().map((o) => [String(o.id), o])).values()];
  }
  const onus = registros.map((o) => {
    if (o._celulas) return onuDasCelulas(o, nomes);
    const idOlt = String(o.id_olt || o.id_transmissor || '');
    return {
      id: o.id,
      idOlt: idOlt || null,
      serial: primeiroTexto(o, CAMPOS_SERIAL),
      olt: nomes.get(idOlt) || (idOlt ? `OLT #${idOlt}` : null),
      pon: primeiroTexto(o, CAMPOS_PON),
      modelo: primeiroTexto(o, CAMPOS_MODELO),
      data: primeiroTexto(o, CAMPOS_DATA_ONU),
    };
  });
  return {
    total: Math.max(geral.total, onus.length),
    onus,
    avisos,
    oltsConsultadasEm: consultarOlts ? new Date().toISOString() : null,
    // Total informado sem nenhuma ONU: descreve a resposta (só nomes de campos, sem valores)
    formatoRecebido: !onus.length ? geral.formato : null,
    // Só os nomes dos campos, para ajustar a leitura se o IXC usar outros
    camposRecebidos: onus.some((o) => !o.serial && !o.outros) ? Object.keys(registros[0]) : null,
  };
}

// Conta os valores de um campo, do mais usado para o menos usado
function maisUsados(registros, campo) {
  const n = new Map();
  for (const r of registros) {
    const v = String(r[campo] ?? '').trim();
    if (v && v !== '0') n.set(v, (n.get(v) || 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([valor, qtd]) => ({ valor, qtd }));
}

// Dados do formulário de autorização. Só leitura: nada é gravado no IXC nem na OLT.
// VLAN, perfil e caixa são sugeridos pelo que as ONUs da mesma PON já usam.
async function opcoesAutorizacao({ idOlt, pon }) {
  const avisos = [];
  const vazio = { total: 0, registros: [] };
  const seguro = (nome, promessa) => promessa.catch((e) => { avisos.push(`${nome}: ${e.message}`); return vazio; });
  const [vizinhas, perfis, caixas, projetos] = await Promise.all([
    seguro('ONUs da PON', fonte.listar('radpop_radio_cliente_fibra', {
      qtype: 'radpop_radio_cliente_fibra.ponid', query: pon, oper: '=', rp: 256,
      grid: [{ TB: 'radpop_radio_cliente_fibra.id_transmissor', OP: '=', P: idOlt }],
    })),
    seguro('Perfis', fonte.listar('radpop_radio_cliente_fibra_perfil', { query: '1', oper: '>=', rp: 1000 })),
    seguro('Caixas', fonte.listar('rad_caixa_ftth', { qtype: 'rad_caixa_ftth.id_transmissor', query: idOlt, oper: '=', rp: 3000 })),
    seguro('Projetos', fonte.listar('df_projeto', { query: '1', oper: '>=', rp: 1000 })),
  ]);
  const naPon = (campo, id) => maisUsados(vizinhas.registros, campo).find((x) => x.valor === String(id))?.qtd || 0;
  const ordenar = (a, b) => b.naPon - a.naPon || a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true });
  if (caixas.total > caixas.registros.length) avisos.push(`Caixas: mostrando ${caixas.registros.length} de ${caixas.total}`);
  return {
    vizinhas: vizinhas.registros.length,
    vlans: maisUsados(vizinhas.registros, 'vlan'),
    // O campo "comando" do perfil não sai daqui
    perfis: perfis.registros.map((x) => ({ id: String(x.id), nome: x.nome || `Perfil #${x.id}`, naPon: naPon('id_perfil', x.id) })).sort(ordenar),
    caixas: caixas.registros.map(mapCaixa),
    projetos: projetos.registros.map((x) => ({ id: String(x.id), nome: x.nome || `Projeto #${x.id}` })),
    projetoDaPon: maisUsados(vizinhas.registros, 'id_projeto')[0]?.valor || null,
    avisos,
  };
}

const idOuNull = (v) => (v && String(v) !== '0' ? String(v) : null);

function mapCaixa(x) {
  return {
    id: String(x.id), nome: x.descricao || `Caixa #${x.id}`, capacidade: Number(x.capacidade) || null,
    idProjeto: idOuNull(x.id_projeto), idOlt: idOuNull(x.id_transmissor),
  };
}

// Busca em todas as OLTs, para a caixa que está sem transmissor (ou com outro) no cadastro
async function buscarCaixas(termo) {
  const buscas = [fonte.listar('rad_caixa_ftth', { qtype: 'rad_caixa_ftth.descricao', query: termo, oper: 'L', rp: 20 })];
  if (/^\d+$/.test(termo)) buscas.push(fonte.listar('rad_caixa_ftth', { query: termo, oper: '=', rp: 1 }));
  const achadas = (await Promise.all(buscas)).flatMap((r) => r.registros.map(mapCaixa));
  return { caixas: [...new Map(achadas.map((c) => [c.id, c])).values()] };
}

// Portas em uso: pelas ONUs cadastradas e pelos logins com porta reservada
async function portasEmUso(idCaixa) {
  const [onus, reservas] = await Promise.all([
    fonte.listar('radpop_radio_cliente_fibra', { qtype: 'radpop_radio_cliente_fibra.id_caixa_ftth', query: idCaixa, oper: '=', rp: 256 }),
    // Nem toda versão do IXC tem a caixa no login: se falhar, vale só o cadastro das ONUs
    fonte.listar('radusuarios', { qtype: 'radusuarios.id_caixa_ftth', query: idCaixa, oper: '=', rp: 256 }).catch(() => ({ registros: [] })),
  ]);
  const ocupadas = onus.registros.filter((x) => idOuNull(x.porta_ftth)).map((x) => ({
    porta: String(x.porta_ftth), idLogin: idOuNull(x.id_login), idContrato: idOuNull(x.id_contrato), onu: x.nome || x.mac || `cadastro #${x.id}`,
  }));
  for (const l of reservas.registros) {
    if (String(l.id_caixa_ftth) !== String(idCaixa) || !idOuNull(l.ftth_porta)) continue;
    if (ocupadas.some((x) => x.idLogin === String(l.id))) continue;
    ocupadas.push({ porta: String(l.ftth_porta), idLogin: String(l.id), idContrato: idOuNull(l.id_contrato), login: l.login, onu: null });
  }
  return { ocupadas, semPorta: onus.registros.filter((x) => !idOuNull(x.porta_ftth)).length };
}

// Quem ocupa cada porta da caixa
async function portasOcupadas(idCaixa) {
  const { ocupadas } = await portasEmUso(idCaixa);
  // Nome do login e situação do contrato; se uma consulta falhar, a porta continua ocupada
  const um = async (tabela, id) => (id ? (await fonte.listar(tabela, { query: id, oper: '=', rp: 1 }).catch(() => ({ registros: [] }))).registros[0] : null);
  await Promise.all(ocupadas.map(async (x) => {
    if (!x.login) {
      const l = await um('radusuarios', x.idLogin);
      x.login = l?.login || null;
      x.idContrato = x.idContrato || idOuNull(l?.id_contrato);
    }
    const c = await um('cliente_contrato', x.idContrato);
    x.statusContrato = c ? STATUS_CONTRATO[c.status] || c.status : null;
  }));
  return { ocupadas };
}

// Busca pelo login PPPoE. Igual ao digitado: já devolve cliente, contrato e ONU atual.
// Só parecido: devolve a lista para escolher.
async function buscarLogins(termo) {
  const exato = await fonte.listar('radusuarios', { qtype: 'radusuarios.login', query: termo, oper: '=', rp: 2 });
  if (exato.registros.length === 1) return { login: await detalharLogin(exato.registros[0]) };
  const r = exato.registros.length ? exato
    : await fonte.listar('radusuarios', { qtype: 'radusuarios.login', query: termo, oper: 'L', rp: 20, sortname: 'radusuarios.login', sortorder: 'asc' });
  return { opcoes: r.registros.map((l) => ({ id: String(l.id), login: l.login })), total: Math.max(r.total, r.registros.length) };
}

// Lista enquanto digita: primeiro os que começam com o texto, depois os que contêm
async function sugerirLogins(termo) {
  const base = { qtype: 'radusuarios.login', query: termo, sortname: 'radusuarios.login', sortorder: 'asc' };
  const [aPartir, contem] = await Promise.all([
    // ">=" em ordem alfabética traz os que começam com o texto sem depender do limite da outra busca
    fonte.listar('radusuarios', { ...base, oper: '>=', rp: 12 }).catch(() => ({ registros: [] })),
    fonte.listar('radusuarios', { ...base, oper: 'L', rp: 12 }),
  ]);
  const t = termo.toLowerCase();
  const comecam = aPartir.registros.filter((l) => String(l.login).toLowerCase().startsWith(t));
  const todos = new Map([...comecam, ...contem.registros].map((l) => [String(l.id), { id: String(l.id), login: l.login }]));
  return { opcoes: [...todos.values()].slice(0, 12), total: Math.max(contem.total, todos.size) };
}

// Só o nome do login de cada id, para as listas de OS. 5 consultas por vez; guardado por 10 minutos
const cacheLogins = { ate: 0, nomes: new Map() };
async function nomesDosLogins(ids) {
  if (Date.now() > cacheLogins.ate) Object.assign(cacheLogins, { ate: Date.now() + 600000, nomes: new Map() });
  const { nomes } = cacheLogins;
  const saida = {};
  const fila = [...new Set(ids)];
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (fila.length) {
      const id = fila.pop();
      if (!nomes.has(id)) {
        nomes.set(id, fonte.listar('radusuarios', { query: id, oper: '=', rp: 1 })
          .then((r) => ({ login: r.registros[0]?.login || null }))
          .catch(() => { nomes.delete(id); return { falhou: true }; }));
      }
      saida[id] = await nomes.get(id);
    }
  }));
  return saida;
}

async function loginPorId(id) {
  const r = await fonte.listar('radusuarios', { query: id, oper: '=', rp: 1 });
  if (!r.registros[0]) throw Object.assign(new Error('Login não encontrado'), { status: 404 });
  return { login: await detalharLogin(r.registros[0]) };
}

async function detalharLogin(l) {
  const um = async (tabela, campo, id) => (idOuNull(id)
    ? (await fonte.listar(tabela, { qtype: `${tabela}.${campo}`, query: id, oper: '=', rp: 1 })).registros[0] : null);
  const [cliente, contrato, onus] = await Promise.all([
    um('cliente', 'id', l.id_cliente),
    um('cliente_contrato', 'id', l.id_contrato),
    fonte.listar('radpop_radio_cliente_fibra', { qtype: 'radpop_radio_cliente_fibra.id_login', query: l.id, oper: '=', rp: 5 }).then((r) => r.registros),
  ]);
  const onu = onus[0];
  // Só o nome sai daqui: radpop_radio também tem login e senha da OLT
  const olt = onu && (await um('radpop_radio', 'id', onu.id_transmissor).catch(() => null))?.descricao;
  const doCliente = contrato && usaEnderecoDoCliente(contrato);
  const contratosDele = doCliente ? await contratosPorCliente(contrato.id_cliente).catch(() => []) : [];
  const ct = contrato && mapContrato(contrato);
  const cl = cliente && mapCliente(cliente);
  const end = contrato ? enderecoDoContrato(contrato, cliente, contratosDele) : { endereco: cl?.endereco || '', enderecoDoCliente: Boolean(cl?.endereco) };
  return {
    id: String(l.id),
    login: l.login,
    online: estaOnline(l),
    cliente: cl?.nome || null,
    ...end,
    contrato: ct && { id: ct.id, plano: ct.plano, statusTexto: ct.statusTexto },
    qtdOnus: onus.length,
    atual: onu ? {
      id: String(onu.id), olt: olt ? olt.trim() : null, pon: onu.ponid || '', modelo: onu.onu_tipo || '', idPerfil: idOuNull(onu.id_perfil), vlan: idOuNull(onu.vlan),
      serial: onu.mac || `cadastro #${onu.id}`, idProjeto: idOuNull(onu.id_projeto), idOlt: idOuNull(onu.id_transmissor),
      idCaixa: idOuNull(onu.id_caixa_ftth), porta: idOuNull(onu.porta_ftth),
    } : null,
  };
}

async function resumoDoContrato(idContrato) {
  const rc = await fonte.listar('cliente_contrato', { qtype: 'cliente_contrato.id', query: idContrato, oper: '=', rp: 1 });
  const bruto = rc.registros[0];
  if (!bruto) throw Object.assign(new Error('Contrato não encontrado'), { status: 404 });
  const contrato = mapContrato(bruto);
  contrato.mesesDeContrato = mesesDesde(contrato.dataAtivacao);
  // Para o cancelamento. 0 ou vazio = não informado no IXC
  contrato.taxaInstalacao = Number(bruto.taxa_instalacao) || null;
  contrato.mesesFidelidade = Number(bruto.fidelidade) || null;

  const avisos = [];
  const consultas = {};
  const seguro = async (chave, nome, fn, padrao) => {
    try {
      const resultado = await fn();
      consultas[chave] = 'ok';
      return resultado;
    } catch (e) {
      consultas[chave] = 'indisponivel';
      avisos.push(`${nome}: ${e.message}`);
      return padrao;
    }
  };

  const lerEndereco = async () => {
    if (!usaEnderecoDoCliente(bruto)) return enderecoDoContrato(bruto);
    const [cliente, contratosDele] = await Promise.all([clientePorId(contrato.idCliente), contratosPorCliente(contrato.idCliente)]);
    return enderecoDoContrato(bruto, cliente, contratosDele);
  };

  const [financeiro, conexao, os, endereco] = await Promise.all([
    seguro('financeiro', 'Financeiro', () => financeiroDoContrato(idContrato, contrato.idCliente), { abertos: [], vencidos: [], ultimosPagos: [] }),
    seguro('conexao', 'Conexão', () => conexaoDoContrato(idContrato, contrato.idCliente), []),
    seguro('os', 'Ordens de serviço', () => osAbertasDoCliente(contrato.idCliente), []),
    seguro('endereco', 'Endereço', lerEndereco, {}),
  ]);

  return {
    contrato: { ...contrato, ...endereco },
    financeiro,
    conexao,
    os,
    consultas,
    diagnostico: diagnosticar({ contrato, conexao, financeiro, consultas }),
    avisos,
    consultadoEm: new Date().toISOString(),
  };
}

async function pixDoBoleto(idAreceber) {
  const r = await fonte.getPix(idAreceber);
  // Formatos variam entre versões do IXC: procura o "copia e cola" no retorno
  const procurar = (o) => {
    if (!o || typeof o !== 'object') return null;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string' && /^000201/.test(v)) return v;
      if (typeof v === 'object') { const x = procurar(v); if (x) return x; }
    }
    return null;
  };
  const codigo = procurar(r);
  if (!codigo) {
    const msg = (r && (r.message || r.mensagem)) || 'O IXC não devolveu um código Pix para este boleto';
    throw new Error(msg);
  }
  return { copiaECola: codigo };
}

async function pdfDoBoleto(idAreceber) {
  const r = await fonte.getBoletoBase64(idAreceber);
  const b64 = typeof r === 'string' ? r : (r?.base64 || r?.arquivo || '');
  if (!b64 || b64.length < 50) throw new Error((r && r.message) || 'O IXC não devolveu o PDF do boleto');
  return Buffer.from(b64.replace(/^data:application\/pdf;base64,/, ''), 'base64');
}

// O modo simulado não tem IXC para cair
const ixcSemResposta = () => Boolean(fonte.semResposta?.());

module.exports = {
  ixcSemResposta, usaEnderecoDoCliente, estadoSessao, eventosCliente,
  hojeNoBrasil, desbloqueioDoContrato, BLOQUEIO_POR_FATURA, buscarClientes, clienteParaIdentificacao, mapCliente, contratosDoCliente, resumoDoContrato, financeiroDoContrato,
  pixDoBoleto, pdfDoBoleto, agendaDoDia, osEmAberto, osFinalizadasDoCliente, clientePorId, atendimentosEmAberto, onusNaoAutorizadas,
  conexaoDaOnu, sinalAgora, opcoesAutorizacao, buscarCaixas, portasOcupadas, portasEmUso, buscarLogins, sugerirLogins, nomesDosLogins, loginPorId, fonte,
};
