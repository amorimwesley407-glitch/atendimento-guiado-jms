// Atendimento Guiado JMS — servidor local (Node.js 18+, sem dependências).
// Uso: node server.js   →   http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./src/env');
const servicos = require('./src/servicos');
const autorizar = require('./src/autorizar');
const { validarFluxo } = require('./src/validar-fluxo');

const PUBLICO = path.join(__dirname, 'public');
const INICIO = new Date().toLocaleString('pt-BR');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

// Tabelas que o modo de depuração pode listar (somente leitura)
const TABELAS_DEBUG = ['cliente', 'cliente_contrato', 'radusuarios', 'radpop_radio_cliente_fibra', 'radacct', 'fn_areceber', 'su_oss_chamado', 'su_oss_assunto'];

function json(res, status, dados) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(dados));
}

// Nada que identifique o cliente vai para a janela: CPF, CNPJ e telefone viram ***
function mascarar(texto) {
  return String(texto).replace(/\(?\d[\d.\-/() ]{8,}\d/g, (t) => (t.replace(/\D/g, '').length >= 10 ? '***' : t));
}

// Na URL, esconde o valor de todos os parâmetros (busca, valor...) e mantém só os nomes
function urlParaLog(url) {
  const nomes = [...url.searchParams.keys()];
  return url.pathname + (nomes.length ? `?${nomes.map((n) => `${n}=***`).join('&')}` : '');
}

function log(...a) {
  console.log(new Date().toLocaleTimeString('pt-BR'), ...a.map(mascarar));
}

const rotas = [
  ['GET', /^\/api\/status$/, async () => ({
    modo: config.usarIxc ? 'ixc' : 'mock',
    ixcConfigurado: config.ixcConfigurado,
    ixcUrl: config.usarIxc ? config.ixcUrl : null,
    debug: config.debugApi,
    pid: process.pid,
    iniciadoEm: INICIO,
    env: {
      arquivo: config.infoEnv.arquivo,
      encontrado: config.infoEnv.encontrado,
      modoLido: config.modo,
      chavesLidas: config.infoEnv.chavesLidas,
      ixcUrlPreenchido: Boolean(config.ixcUrl),
      ixcTokenPreenchido: Boolean(config.ixcToken),
      aviso: config.infoEnv.aviso,
    },
    fluxo: validarFluxo(),
    gravacaoOnu: autorizar.situacao(),
  })],

  ['GET', /^\/api\/teste-conexao$/, async () => {
    const inicio = Date.now();
    const r = await servicos.fonte.listar('cliente', { qtype: 'cliente.id', query: '1', oper: '>=', rp: 1 });
    return { ok: true, modo: config.usarIxc ? 'ixc' : 'mock', totalClientes: r.total, tempoMs: Date.now() - inicio };
  }],

  ['GET', /^\/api\/clientes$/, async (q) => {
    const termo = q.get('busca') || '';
    if (termo.replace(/\D/g, '').length < 3) throw Object.assign(new Error('Informe CPF/CNPJ ou número do contrato'), { status: 400 });
    return { clientes: await servicos.buscarClientes(termo) };
  }],

  ['GET', /^\/api\/clientes\/(\d+)\/contratos$/, async (q, m) => ({ contratos: await servicos.contratosDoCliente(m[1]) })],

  ['GET', /^\/api\/contratos\/(\d+)\/resumo$/, async (q, m) => servicos.resumoDoContrato(m[1])],

  ['GET', /^\/api\/contratos\/(\d+)\/financeiro$/, async (q, m) => servicos.financeiroDoContrato(m[1], q.get('cliente'))],

  ['GET', /^\/api\/os$/, async (q) => servicos.osEmAberto({
    status: q.get('status') || '', ordem: q.get('ordem') || 'asc', pagina: Number(q.get('pagina')) || 1,
  })],

  ['GET', /^\/api\/onus$/, async () => servicos.onusNaoAutorizadas()],

  ['GET', /^\/api\/onus\/historico$/, async () => autorizar.historico()],

  ['GET', /^\/api\/onus\/conexao\/(\d+)$/, async (q, m) => servicos.conexaoDaOnu(m[1])],

  ['GET', /^\/api\/onus\/opcoes$/, async (q) => {
    const idOlt = q.get('olt') || '';
    const pon = q.get('pon') || '';
    if (!/^\d+$/.test(idOlt) || !/^[\d/-]{3,12}$/.test(pon)) throw Object.assign(new Error('OLT ou PON não identificada'), { status: 400 });
    return servicos.opcoesAutorizacao({ idOlt, pon });
  }],

  ['GET', /^\/api\/caixas$/, async (q) => {
    const termo = (q.get('busca') || '').trim();
    if (!termo) throw Object.assign(new Error('Digite o código ou o nome da caixa'), { status: 400 });
    return servicos.buscarCaixas(termo.slice(0, 60));
  }],

  ['GET', /^\/api\/caixas\/(\d+)\/portas$/, async (q, m) => servicos.portasOcupadas(m[1])],

  ['GET', /^\/api\/logins$/, async (q) => {
    const termo = (q.get('busca') || '').trim();
    if (termo.length < 3) throw Object.assign(new Error('Digite pelo menos 3 letras do login'), { status: 400 });
    return q.get('sugerir') ? servicos.sugerirLogins(termo.slice(0, 80)) : servicos.buscarLogins(termo.slice(0, 80));
  }],

  ['GET', /^\/api\/logins\/(\d+)$/, async (q, m) => servicos.loginPorId(m[1])],

  ['GET', /^\/api\/boletos\/(\d+)\/pix$/, async (q, m) => servicos.pixDoBoleto(m[1])],

  ['GET', /^\/api\/debug\/([a-z_]+)$/, async (q, m) => {
    if (!config.debugApi) throw Object.assign(new Error('Modo de depuração desligado (DEBUG_API=false)'), { status: 403 });
    const tabela = m[1];
    if (!TABELAS_DEBUG.includes(tabela)) throw Object.assign(new Error('Tabela não permitida'), { status: 400 });
    const campo = q.get('campo') || 'id';
    return servicos.fonte.listar(tabela, {
      qtype: `${tabela}.${campo}`, query: q.get('valor') || '', oper: q.get('oper') || '=', rp: Math.min(Number(q.get('rp') || 5), 50),
    });
  }],
];

// Só aceita gravação pedida pela própria página do painel. O cabeçalho próprio obriga o navegador
// a pedir permissão quando a origem é outro site, e o servidor nunca a concede.
function pedidoDoPainel(req) {
  const host = `(localhost|127\\.0\\.0\\.1):${config.porta}`;
  return new RegExp(`^${host}$`).test(req.headers.host || '')
    && new RegExp(`^http://${host}$`).test(req.headers.origin || '')
    && req.headers['x-painel'] === '1';
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let t = '';
    req.on('data', (c) => { t += c; if (t.length > 10000) { reject(new Error('Pedido grande demais')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(t)); } catch { reject(new Error('Pedido inválido')); } });
    req.on('error', reject);
  });
}

async function tratarApi(req, res, url) {
  const mAut = url.pathname.match(/^\/api\/onus\/autorizar\/([123]|desautorizar|apagar|caixa|liberar|sinal)$/);
  if (mAut && req.method === 'POST') {
    if (!pedidoDoPainel(req)) return json(res, 403, { erro: 'Pedido recusado: não veio do painel' });
    try {
      if (mAut[1] === 'liberar') {
        const g = await autorizar.liberar(await lerCorpo(req));
        log(`GRAVAÇÃO liberada pela tela: ONU ${g.serial}, login ${g.login}`);
        return json(res, 200, g);
      }
      if (mAut[1] === 'sinal') return json(res, 200, await autorizar.sinal(await lerCorpo(req)));
      const r = await autorizar.executar(mAut[1], await lerCorpo(req));
      log(`GRAVAÇÃO etapa ${mAut[1]}: ${r.ok ? 'ok' : 'NÃO CONFIRMADA'} — ${r.mensagem}`);
      return json(res, 200, r);
    } catch (e) {
      log('ERRO', url.pathname, e.message);
      return json(res, e.status || 502, { erro: e.message });
    }
  }

  // Boleto em PDF (resposta binária)
  const mPdf = url.pathname.match(/^\/api\/boletos\/(\d+)\/pdf$/);
  if (req.method === 'GET' && mPdf) {
    try {
      const pdf = await servicos.pdfDoBoleto(mPdf[1]);
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="boleto-${mPdf[1]}.pdf"` });
      return res.end(pdf);
    } catch (e) {
      log('ERRO', url.pathname, e.message);
      return json(res, 502, { erro: e.message });
    }
  }

  for (const [metodo, padrao, fn] of rotas) {
    const m = url.pathname.match(padrao);
    if (m && req.method === metodo) {
      try {
        const dados = await fn(url.searchParams, m);
        return json(res, 200, dados);
      } catch (e) {
        log('ERRO', url.pathname, e.message);
        return json(res, e.status || 502, { erro: e.message });
      }
    }
  }
  json(res, 404, { erro: 'Rota não encontrada' });
}

function servirArquivo(res, url) {
  let caminho = decodeURIComponent(url.pathname);
  if (caminho === '/') caminho = '/index.html';
  const arquivo = path.normalize(path.join(PUBLICO, caminho));
  if (!arquivo.startsWith(PUBLICO)) { res.writeHead(403); return res.end(); }
  fs.readFile(arquivo, (err, dados) => {
    if (err) { res.writeHead(404); return res.end('Não encontrado'); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(dados);
  });
}

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) {
    const inicio = Date.now();
    res.on('finish', () => log(req.method, urlParaLog(url), res.statusCode, `${Date.now() - inicio}ms`));
    return tratarApi(req, res, url);
  }
  servirArquivo(res, url);
});

servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log('');
    console.log(`  ERRO: a porta ${config.porta} já está em uso — provavelmente o painel já está aberto em outra janela.`);
    console.log('  Feche as outras janelas pretas do painel (ou finalize "node.exe" no Gerenciador de Tarefas)');
    console.log('  e rode o iniciar.bat de novo. Enquanto isso, quem responde é a instância ANTIGA.');
    console.log('');
  } else {
    console.log('  ERRO ao iniciar o servidor:', e.message);
  }
  process.exit(1);
});

// Escuta só na própria máquina: ninguém da rede acessa o painel nem o token.
servidor.listen(config.porta, '127.0.0.1', () => {
  console.log('');
  console.log('  Atendimento Guiado JMS');
  console.log(`  Painel:  http://localhost:${config.porta}`);
  console.log(`  Modo:    ${config.usarIxc ? 'IXC (dados reais) — ' + config.ixcUrl : 'MOCK (dados simulados)'}`);
  console.log(`  .env:    ${config.infoEnv.encontrado ? config.infoEnv.arquivo : 'NÃO ENCONTRADO'} · MODO lido = "${config.modo}"`);
  if (config.infoEnv.aviso) console.log(`  ATENÇÃO: ${config.infoEnv.aviso}`);
  if (config.usarIxc && !config.ixcConfigurado) {
    console.log('  ATENÇÃO: MODO=ixc mas IXC_URL/IXC_TOKEN não estão preenchidos no .env');
  }
  if (config.ixcIgnorarSsl) console.log('  ATENÇÃO: verificação de certificado SSL do IXC desligada (IXC_IGNORAR_SSL=true)');
  const g = autorizar.situacao();
  console.log(`  Gravar:  ${g.ativa ? `TESTE LIGADO — só a ONU ${g.serial} com o login ${g.login}` : g.podeLiberar ? 'só quando liberado na tela, uma ONU por vez' : 'desligado (somente leitura)'}`);
  if (config.gravacaoOnu.modo === 'teste' && !g.ativa) console.log('  ATENÇÃO: GRAVACAO_ONU=teste sem ONU_TESTE_SERIAL e ONU_TESTE_LOGIN no .env. A liberação será pela tela.');
  const fluxo = validarFluxo();
  if (fluxo.erros.length) {
    console.log(`  ERRO:    ${fluxo.erros.length} problema(s) em public/flows.js — o atendente vai travar nestes pontos:`);
    fluxo.erros.forEach((e) => console.log(`             - ${e}`));
  } else {
    console.log(`  Fluxo:   ${fluxo.telas} telas conferidas, sem erros`);
  }
  fluxo.avisos.forEach((a) => console.log(`  Aviso:   ${a}`));
  console.log('');
});
