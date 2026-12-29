// Cliente da API (webservice) do IXC Provedor — leitura, e gravação só para autorizar ONU (src/autorizar.js).
const https = require('https');
const http = require('http');
const config = require('./env');
const { tokenAtual } = require('./acesso-ixc');

// O IXC está respondendo? Vale a última consulta. Recusa ou "não encontrado" também é resposta;
// só conta como falha não conectar, demorar demais ou dar erro interno (HTTP 5xx).
const saude = { fora: false, ultimaResposta: 0, ultimaConferencia: 0 };
const respondeu = () => { saude.fora = false; saude.ultimaResposta = Date.now(); };
// Uma consulta antiga que estoura o tempo não desfaz a resposta que chegou depois dela
const falhou = (inicio) => { if (saude.ultimaResposta < inicio) { saude.fora = true; saude.ultimaConferencia = Date.now(); } };

/** Diz se o IXC está sem resposta. Só nesse caso, tenta uma leitura pequena por minuto para saber se voltou. */
function semResposta() {
  if (saude.fora && tokenAtual() && Date.now() - saude.ultimaConferencia > 55000) {
    saude.ultimaConferencia = Date.now();
    listar('cliente', { query: '0', oper: '>', rp: 1 }).catch(() => {});
  }
  return saude.fora;
}

function requisicao(caminho, corpo, { listar = false, timeoutMs = 20000, metodo = 'POST', dependeDaOlt = false } = {}) {
  // Listagens usam GET com corpo JSON + header ixcsoft:listar (forma já validada no IXC da JMS pelo mcp-isp)
  return new Promise((resolve, reject) => {
    if (!config.ixcConfigurado) {
      return reject(new Error('IXC não configurado: preencha IXC_URL no arquivo .env'));
    }
    // Sempre o token de quem fez o pedido. Nunca o de outra pessoa
    const token = tokenAtual();
    if (!token) return reject(Object.assign(new Error('Falta o seu token do IXC. Peça ao administrador para cadastrar.'), { status: 403, semToken: true }));
    const url = new URL(`${config.ixcUrl}/webservice/v1/${caminho}`);
    const dados = JSON.stringify(corpo || {});
    const lib = url.protocol === 'http:' ? http : https;
    const opcoes = {
      method: listar ? 'GET' : metodo,
      hostname: url.hostname,
      port: url.port || undefined,
      path: url.pathname + url.search,
      headers: {
        Authorization: `Basic ${Buffer.from(token).toString('base64')}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(dados),
        ...(listar ? { ixcsoft: 'listar' } : {}),
      },
      timeout: timeoutMs,
    };
    if (url.protocol === 'https:' && config.ixcIgnorarSsl) opcoes.rejectUnauthorized = false;

    const inicio = Date.now();
    const req = lib.request(opcoes, (res) => {
      if (res.statusCode < 500) respondeu(); else if (!dependeDaOlt) falhou(inicio);
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8');
        if (res.statusCode >= 400) {
          const recusado = [401, 403].includes(res.statusCode) ? '. O seu token do IXC pode estar errado, vencido ou sem permissão: fale com o administrador' : '';
          return reject(Object.assign(new Error(`IXC respondeu HTTP ${res.statusCode}${recusado}`), { ixcStatus: res.statusCode, detalhe: texto.slice(0, 2000) })); // detalhe: só para o registro de falhas
        }
        try {
          resolve(JSON.parse(texto));
        } catch {
          // Algumas rotas (ex.: get_boleto) podem devolver texto puro
          resolve(texto);
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Tempo esgotado ao consultar o IXC')));
    req.on('error', (e) => { if (!dependeDaOlt) falhou(inicio); reject(e); });
    req.write(dados);
    req.end();
  });
}

/**
 * Lista registros de uma tabela do IXC.
 * filtros extras vão em grid_param: [{TB:'tabela.campo', OP:'=', P:'valor'}]
 */
async function listar(tabela, { qtype, query, oper = '=', page = 1, rp = 100, sortname, sortorder = 'desc', grid = [] } = {}) {
  const corpo = {
    qtype: qtype || `${tabela}.id`,
    query: String(query ?? ''),
    oper,
    page: String(page),
    rp: String(rp),
    sortname: sortname || `${tabela}.id`,
    sortorder,
  };
  if (grid.length) corpo.grid_param = JSON.stringify(grid);
  return lerLista(await requisicao(tabela, corpo, { listar: true }));
}

// Listagem só com grid_param, sem qtype (forma que a documentação usa para ONUs por OLT).
// Em fh_onu_nao_autorizadas, filtrar por id_olt faz o IXC consultar a OLT na hora (o "Consultar todas" da tela)
async function listarPorGrid(tabela, grid, { rp = 1000, timeoutMs = 20000 } = {}) {
  return lerLista(await requisicao(tabela, { grid_param: JSON.stringify(grid), page: '1', rp: String(rp) }, { listar: true, timeoutMs, dependeDaOlt: true })); // demora da OLT não é o IXC fora do ar
}

// Células da grade podem trazer HTML (ícones, links): fica só o texto
function limparCelula(v) {
  if (v === null || v === undefined || typeof v === 'object') return '';
  return String(v).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function lerLista(r) {
  if (r && r.type === 'error') throw new Error(`IXC: ${r.message || 'erro na consulta'}`);
  if (!r || typeof r !== 'object' || Array.isArray(r) || (!('registros' in r) && !('rows' in r) && !('total' in r))) throw new Error('O IXC devolveu uma resposta de listagem inválida.');
  // "registros" costuma ser lista, mas pode vir como objeto ({"1": {...}, "2": {...}})
  const bruto = r?.registros;
  const registros = (Array.isArray(bruto) ? bruto : Object.values(bruto && typeof bruto === 'object' ? bruto : {}))
    .filter((x) => x && typeof x === 'object');
  // Formato de grade (ONUs não autorizadas): rows: [{ id, cell: [valores sem nome] }]
  if (!registros.length && Array.isArray(r?.rows)) {
    for (const linha of r.rows) {
      if (Array.isArray(linha?.cell)) registros.push({ id: linha.id, _celulas: linha.cell.map(limparCelula) });
      else if (linha?.cell && typeof linha.cell === 'object') registros.push({ ...linha.cell, id: linha.id ?? linha.cell.id });
    }
  }
  const total = r.total == null ? registros.length : Number(r.total);
  if (!Number.isFinite(total) || total < 0) throw new Error('O IXC devolveu um total de registros inválido.');
  return { total, totalInformado: r.total != null, registros, formato: total && !registros.length ? descreverFormato(r) : null };
}

// Descreve a resposta sem mostrar nenhum valor: só nomes de campos e tipos
function descreverFormato(r) {
  if (!r || typeof r !== 'object') return typeof r;
  const tipo = (v) => {
    if (Array.isArray(v)) return `lista(${v.length})${v[0] && typeof v[0] === 'object' ? ` de {${Object.keys(v[0]).join(', ')}}` : ''}`;
    return v && typeof v === 'object' ? `{${Object.keys(v).slice(0, 40).join(', ')}}` : v === null ? 'null' : typeof v;
  };
  return Object.entries(r).map(([k, v]) => `${k}: ${tipo(v)}`).join(' | ');
}

async function getPix(idAreceber) {
  return requisicao('get_pix', { id_areceber: String(idAreceber) });
}

async function getBoletoBase64(idAreceber) {
  return requisicao('get_boleto', {
    boletos: String(idAreceber),
    juro: '',
    multa: '',
    atualiza_boleto: '',
    tipo_boleto: 'arquivo',
    base64: 'S',
    layout_impressao: '',
  });
}

// Gravar na OLT demora: espera até 2 minutos
function gravar(metodo, caminho, corpo) {
  return requisicao(caminho, corpo, { metodo, timeoutMs: 120000, dependeDaOlt: true });
}

// Botão "Potência/Resumo ONU": só lê, mas consulta a OLT na hora e pode demorar
const lerPotencia = (idFibra) => requisicao('botao_rel_22991', { id: String(idFibra) }, { timeoutMs: 60000, dependeDaOlt: true });

// O IXC devolve aaaa-mm-dd, mas só entende dd/mm/aaaa (com ou sem hora) na gravação: reenviar como veio estraga a data (visto no cadastro de teste em 2026-12-28)
const datasParaGravar = (registro) => Object.fromEntries(Object.entries(registro).map(([k, v]) => {
  const d = !k.includes('senha') && /^(\d{4})-(\d{2})-(\d{2})( \d{2}:\d{2}:\d{2})?$/.exec(String(v ?? ''));
  return [k, d && d[1] !== '0000' ? `${d[3]}/${d[2]}/${d[1]}${d[4] || ''}` : v];
}));

module.exports = { datasParaGravar, semResposta, listar, gravar, lerPotencia, listarPorGrid, getPix, getBoletoBase64, requisicao };
