const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: esperar } = require('node:timers/promises');

const chrome = process.env.JMS_CHROME;

async function aguardar(fn, descricao, limite = 10000) {
  const fim = Date.now() + limite;
  do {
    const resultado = await fn();
    if (resultado) return resultado;
    await esperar(100);
  } while (Date.now() < fim);
  throw new Error(`Tempo esgotado: ${descricao}`);
}

async function encerrar(processo) {
  if (!processo || processo.exitCode !== null || processo.signalCode !== null) return;
  const saiu = once(processo, 'exit');
  processo.kill();
  await saiu;
}

// Usa o Chrome DevTools Protocol, sem dependencias adicionais. O servidor e o perfil
// do navegador sao temporarios, com dados simulados e sem o .env do projeto.
test('navegador conclui venda, registra acordo e agenda desbloqueio', { skip: !chrome, timeout: 90000 }, async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-browser-'));
  let servidor, navegador, ws;
  t.after(async () => {
    ws?.close();
    await encerrar(navegador);
    await encerrar(servidor);
    fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  for (const nome of ['src', 'public']) fs.cpSync(path.join(__dirname, '..', nome), path.join(pasta, nome), { recursive: true });
  fs.copyFileSync(path.join(__dirname, '../server.js'), path.join(pasta, 'server.js'));
  const reserva = net.createServer();
  reserva.listen(0, '127.0.0.1');
  await once(reserva, 'listening');
  const porta = reserva.address().port;
  await new Promise(resolve => reserva.close(resolve));
  const base = `http://127.0.0.1:${porta}`;
  servidor = spawn(process.execPath, ['server.js'], { cwd: pasta, env: { ...process.env, MODO: 'mock', PORTA: String(porta), GRAVACAO_ONU: 'desligada' }, stdio: 'ignore', windowsHide: true });
  await aguardar(async () => { try { return (await fetch(base + '/api/eu')).ok; } catch { return false; } }, 'servidor');
  const perfil = path.join(pasta, 'chrome');
  navegador = spawn(chrome, ['--headless=new', '--disable-gpu', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, base], { stdio: 'ignore', windowsHide: true });
  const arquivoPorta = path.join(perfil, 'DevToolsActivePort');
  const portaChrome = await aguardar(() => fs.existsSync(arquivoPorta) && fs.readFileSync(arquivoPorta, 'utf8').split('\n')[0], 'Chrome DevTools', 15000);
  const alvo = await aguardar(async () => { try { return (await (await fetch(`http://127.0.0.1:${portaChrome}/json/list`)).json()).find(x => x.type === 'page' && x.url.startsWith(base)); } catch { return false; } }, 'aba do painel');
  ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await once(ws, 'open');
  let id = 0;
  const pendentes = new Map();
  const erros = [];
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Page.javascriptDialogOpening') enviar('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    if (!m.id || !pendentes.has(m.id)) return;
    const { resolve, reject } = pendentes.get(m.id);
    pendentes.delete(m.id);
    if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
  });
  function enviar(method, params = {}) {
    const n = ++id;
    return new Promise((resolve, reject) => { pendentes.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
  }
  await enviar('Runtime.enable');
  await enviar('Page.enable');
  async function avaliar(expression) {
    const r = await enviar('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const campo = async (selector, valor) => {
    await aguardar(() => avaliar(`Boolean(${q(selector)})`), selector);
    await avaliar(`(()=>{const e=${q(selector)}; e.value=${JSON.stringify(valor)}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  };
  const clicar = async (selector) => {
    await aguardar(() => avaliar(`Boolean(${q(selector)} && !${q(selector)}.disabled)`), selector);
    await avaliar(`${q(selector)}.click(); true`);
  };
  const titulo = async texto => aguardar(() => avaliar(`document.querySelector('main h1')?.textContent.includes(${JSON.stringify(texto)})`), texto);
  const opcao = i => clicar(`[data-acao="opcao"][data-i="${i}"]`);
  const avancar = async (texto) => { await clicar('[data-acao="avancar"]'); await titulo(texto); };
  const marcar = async quantidade => { for (let i = 0; i < quantidade; i++) await clicar(`[data-acao="check"][data-i="${i}"]:not(:checked)`); };
  const vd = (idCampo, valor) => campo(`[data-id="${idCampo}"]`, valor);
  const amanha = await avaliar(`(()=>{const d=new Date(); d.setDate(d.getDate()+1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})()`);

  await campo('input[name="nome"]', 'Teste browser');
  await campo('input[name="usuario"]', 'teste-browser');
  await campo('input[name="senha"]', 'senha-teste-1234');
  await campo('input[name="confirma"]', 'senha-teste-1234');
  await clicar('form[data-acao="primeiro-acesso"] button[type="submit"]');
  await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(1);
  await avancar('Consultar a cobertura');
  for (const [idCampo, valor] of Object.entries({ vd_nome:'Cliente simulado', vd_telefone:'11900000000', vd_endereco:'Rua simulada, 1', vd_bairro:'Centro, Osasco' })) await vd(idCampo, valor);
  await opcao(0); await avancar('Entender o uso');
  await clicar('[data-acao="venda"][data-id="vd_local"][data-v="Casa"]');
  await avancar('Apresentar os planos');
  await clicar('[data-acao="venda"][data-id="vd_plano"][data-v="Internet 600 Mega"]');
  await opcao(0); await avancar('Consultar a');
  await vd('vd_documento', '52998224725');
  await opcao(0); await avancar('Confirmar os dados');
  await vd('vd_vencimento', '5'); await marcar(3); await avancar('Agendar a');
  await vd('vd_dia', amanha);
  await clicar('[data-acao="venda"][data-id="vd_periodo"][data-v="manha"]');
  await vd('vd_os', '123456'); await marcar(3); await avancar('Encerrar o atendimento');
  await opcao(2); await marcar(1); await avancar('Atendimento finalizado');
  assert.match(await avaliar('document.querySelector(".resumo-txt").textContent'), /Internet 600 Mega/);
  assert.doesNotMatch(await avaliar('document.querySelector(".resumo-txt").textContent'), /52998224725/);
  await aguardar(() => avaliar(`fetch('/api/dashboard').then(r=>r.json()).then(d=>d.finalizados===1)`), 'venda registrada');

  async function iniciarFinanceiro() {
    await clicar('[data-acao="novo"]'); await opcao(0); await avancar('Identificação');
    await campo('#busca', '2001'); await clicar('form[data-acao="buscar"] button[type="submit"]');
    await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="2001"]');
    await avancar('Análise automática'); await avancar('Identifique a necessidade');
    await campo('[data-acao="relato"]', 'Solicitacao financeira simulada');
    await clicar('[data-acao="produto"][data-v="Internet"]');
    assert.equal(await avaliar(`document.querySelector('[data-acao="opcao"][data-i="6"]').disabled`), false);
    await opcao(1); await avancar('Identificar a');
  }
  await iniciarFinanceiro(); await opcao(2); await avancar('Renegociar as faturas');
  await vd('neg_valor', '50,00'); await vd('neg_data', amanha);
  await vd('neg_autorizou', 'Supervisor de teste');
  await opcao(0); await marcar(3);
  await vd('neg_valor', '51,00');
  assert.equal(await avaliar(`document.querySelector('[data-id="neg_autorizou"]').value`), '');
  assert.equal(await avaliar(`document.querySelector('[data-acao="avancar"]').disabled`), true);
  await vd('neg_autorizou', 'Supervisor de teste'); await marcar(3);
  await clicar('[data-acao="avancar"]');
  await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'retorno acordo');
  await clicar('dialog button[type="submit"]');
  await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.length===1)`), 'acordo registrado');
  await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  // O menu abre o novo roteiro diretamente.
  await opcao(0); await avancar('Identificação');
  await campo('#busca', '2001'); await clicar('form[data-acao="buscar"] button[type="submit"]');
  await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="2001"]');
  await avancar('Análise automática'); await avancar('Identifique a necessidade');
  await campo('[data-acao="relato"]', 'Desbloqueio simulado'); await clicar('[data-acao="produto"][data-v="Internet"]');
  await opcao(1); await avancar('Identificar a'); await opcao(3); await avancar('Desbloqueio de confiança');
  await clicar('[data-acao="des-uso"][data-v="mes"]');
  assert.equal(await avaliar(`Boolean(document.querySelector('[data-acao="opcao"][data-i="0"]'))`), false);
  await clicar('[data-acao="des-uso"][data-v="nao"]');
  await opcao(0); await marcar(2); await clicar('[data-acao="avancar"]');
  await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'retorno desbloqueio');
  await clicar('dialog button[type="submit"]');
  await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.length===2)`), 'desbloqueio registrado');

  // A mesma interface, com a disponibilidade que o servidor informa em modo IXC.
  // As consultas continuam no servidor simulado durante o teste.
  await enviar('Page.addScriptToEvaluateOnNewDocument', { source: `
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const resposta = await fetchOriginal(...args);
      if (!String(args[0]).endsWith('/api/status')) return resposta;
      const dados = await resposta.json();
      dados.gravacaoAtendimento = { habilitada: false, simulada: false };
      return new Response(JSON.stringify(dados), { status: resposta.status, headers: resposta.headers });
    };
  ` });
  await enviar('Page.reload');
  await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(0); await avancar('Identificação');
  await campo('#busca', '2001'); await clicar('form[data-acao="buscar"] button[type="submit"]');
  await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="2001"]');
  await avancar('Análise automática'); await avancar('Identifique a necessidade');
  const instalacao = await avaliar(`(()=>{ const e = document.querySelector('[data-acao="opcao"][data-i="6"]'); return { disabled: e.disabled, texto: e.textContent }; })()`);
  assert.equal(instalacao.disabled, true);
  assert.match(instalacao.texto, /Disponível no modo simulado/);
  assert.equal(await avaliar(`document.querySelector('[data-acao="opcao"][data-i="1"]').disabled`), false);
  assert.deepEqual(erros, []);
});
