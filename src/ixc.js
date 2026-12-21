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
  const r = await requisicao(tabela, corpo, { listar: true });
  if (r && r.type === 'error') throw new Error(`IXC: ${r.message || 'erro na consulta'}`);
  return {
    total: Number(r?.total || 0),
    registros: Array.isArray(r?.registros) ? r.registros : [],
  };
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

module.exports = { listar, getPix, getBoletoBase64, requisicao };
