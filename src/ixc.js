// Cliente da API (webservice) do IXC Provedor — somente leitura nesta etapa.
const https = require('https');
const http = require('http');
const config = require('./env');

function credencial() {
  // O token pode vir no formato "ID:HASH" ou só o HASH (com IXC_USUARIO_ID separado).
  const t = config.ixcToken.includes(':') ? config.ixcToken : `${config.ixcUsuarioId}:${config.ixcToken}`;
  return 'Basic ' + Buffer.from(t).toString('base64');
}

function requisicao(caminho, corpo, { listar = false, timeoutMs = 20000 } = {}) {
  // Listagens usam GET com corpo JSON + header ixcsoft:listar (forma já validada no IXC da JMS pelo mcp-isp)
  return new Promise((resolve, reject) => {
    if (!config.ixcConfigurado) {
      return reject(new Error('IXC não configurado: preencha IXC_URL e IXC_TOKEN no arquivo .env'));
    }
    const url = new URL(`${config.ixcUrl}/webservice/v1/${caminho}`);
    const dados = JSON.stringify(corpo || {});
    const lib = url.protocol === 'http:' ? http : https;
    const opcoes = {
      method: listar ? 'GET' : 'POST',
      hostname: url.hostname,
      port: url.port || undefined,
      path: url.pathname + url.search,
      headers: {
        Authorization: credencial(),
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(dados),
        ...(listar ? { ixcsoft: 'listar' } : {}),
      },
      timeout: timeoutMs,
    };
    if (url.protocol === 'https:' && config.ixcIgnorarSsl) opcoes.rejectUnauthorized = false;

    const req = lib.request(opcoes, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8');
        if (res.statusCode >= 400) {
          return reject(new Error(`IXC respondeu HTTP ${res.statusCode}: ${texto.slice(0, 300)}`));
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
    req.on('error', reject);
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

// Listagem só com grid_param, sem qtype (forma que a documentação usa para ONUs por OLT)
async function listarPorGrid(tabela, grid) {
  return lerLista(await requisicao(tabela, { grid_param: JSON.stringify(grid) }, { listar: true }));
}

function lerLista(r) {
  if (r && r.type === 'error') throw new Error(`IXC: ${r.message || 'erro na consulta'}`);
  // "registros" costuma ser lista, mas pode vir como objeto ({"1": {...}, "2": {...}})
  const bruto = r?.registros;
  const registros = (Array.isArray(bruto) ? bruto : Object.values(bruto && typeof bruto === 'object' ? bruto : {}))
    .filter((x) => x && typeof x === 'object');
  const total = Number(r?.total || 0);
  return { total, registros, formato: total && !registros.length ? descreverFormato(r) : null };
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

module.exports = { listar, listarPorGrid, getPix, getBoletoBase64, requisicao };
