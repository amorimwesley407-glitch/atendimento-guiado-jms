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
  navegador = spawn(chrome, ['--headless=new', '--lang=en-US', '--accept-lang=en-US', '--disable-gpu', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, base], { stdio: 'ignore', windowsHide: true });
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
  // Digita de verdade, tecla por tecla, no campo que a pessoa vê
  const digitarBr = async (seletor, teclas, sair = true) => {
    const texto = `${q(seletor)}.closest('.campo-br').querySelector('.campo-br-texto')`;
    await avaliar(`${texto}.focus(); ${texto}.select(); true`);
    for (const t of teclas) await enviar('Input.insertText', { text: t });
    if (sair) await avaliar(`${texto}.blur(); true`);
    return avaliar(`(()=>{const e=${texto};const c=e.closest('.campo-br');return {texto:e.value,valor:c.querySelector('[data-br]').value,aviso:c.querySelector('.campo-br-aviso').textContent}})()`);
  };
  const cobertura = async (id, local, esperado) => {
    await vd(id, local); await clicar('form[data-acao="cobertura"] button');
    await aguardar(async () => esperado.test(await avaliar('document.querySelector("#cobertura-resultado")?.textContent || ""')), String(esperado));
  };
  const coberturaCep = async (id, cep, esperado) => {
    await vd(id, cep); await clicar('form[data-acao="cobertura-cep"] button');
    await aguardar(async () => esperado.test(await avaliar('document.querySelector("#cobertura-resultado")?.textContent || ""')), String(esperado));
  };
  const trocarEndereco = async (conferencia, faltas) => {
    await clicar('[data-acao="end-trocar"]');
    await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'janela do endereço');
    assert.match(await avaliar('document.querySelector("dialog").textContent'), conferencia);
    assert.equal(await existe('dialog [name="genero"]'), Boolean(faltas));
    if (faltas) {
      assert.equal(await avaliar('document.querySelector("dialog [name=whatsapp]").value'), faltas.whatsapp, 'sugere o celular');
      assert.equal(await avaliar('document.querySelector("dialog form").checkValidity()'), false, 'exige o gênero');
      await avaliar(`document.querySelector('dialog [name=genero]').value='${faltas.genero}'`);
    }
    await avaliar('document.querySelectorAll("dialog [type=checkbox]").forEach(e=>e.checked=true)'); await clicar('dialog button[type="submit"]');
    await aguardar(() => avaliar('!document.querySelector("dialog") && /já está no cadastro/.test(document.querySelector("#mudanca-endereco")?.textContent)'), 'endereço trocado');
  };
  const travado = () => avaliar(`document.querySelector('[data-acao="avancar"]').disabled`);
  const amanha = await avaliar(`(()=>{const d=new Date(); d.setDate(d.getDate()+1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})()`);

  await campo('input[name="nome"]', 'Teste browser');
  await campo('input[name="usuario"]', 'teste-browser');
  await campo('input[name="senha"]', 'senha-teste-1234');
  await campo('input[name="confirma"]', 'senha-teste-1234');
  await clicar('form[data-acao="primeiro-acesso"] button[type="submit"]');
  // Sem token do IXC: avisa, e o administrador cadastra na tela de usuários
  await clicar('#falta-token [data-t="usuarios"]');
  await clicar('[data-acao="usr-token"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'janela do token');
  await campo('dialog [name="token"]', 'token-errado'); await clicar('dialog button[type="submit"]');
  await aguardar(() => avaliar('/inválido/.test(document.querySelector("dialog .erro").textContent)'), 'token inválido');
  await campo('dialog [name="token"]', `10:${'a'.repeat(64)}`); await clicar('dialog button[type="submit"]');
  await aguardar(() => avaliar('/Cadastrado[\\s\\S]*usuário nº 10/.test(document.querySelector("main").textContent) && !document.querySelector("#falta-token")'), 'token cadastrado');
  await clicar('[data-acao="usr-token-testar"]'); await aguardar(() => avaliar('/testado/.test(document.querySelector("main").textContent)'), 'token testado');
  assert.equal(await avaliar('document.documentElement.innerHTML.includes("a".repeat(64))'), false, 'o token não volta para a página');
  await clicar('[data-acao="menu"]');
  await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(1);
  await avancar('Consultar a cobertura');
  const existe = seletor => avaliar(`Boolean(${q(seletor)})`);
  assert.deepEqual([await existe('[data-id="vd_nome"]'), await existe('[data-acao="opcao"]'), await travado()], [false, false, true], 'a cobertura vem antes do cadastro');
  await coberturaCep('vd_cep', '0603000', /são 8 números/); assert.equal(await existe('[data-id="vd_nome"]'), false);
  await coberturaCep('vd_cep', '06010-000', /Tem cobertura/);
  for (const [idCampo, valor] of Object.entries({ vd_nome:'Cliente simulado', vd_telefone:'11900000000', vd_endereco:'Rua simulada, 1', vd_bairro:'Centro, Osasco' })) await vd(idCampo, valor);
  await coberturaCep('vd_cep', '06999-000', /Nenhum cliente nosso/);
  assert.deepEqual([await travado(), await existe('[data-id="vd_nome"]'), await existe('[data-acao="opcao"][data-i="0"]'), await existe('[data-acao="opcao"][data-i="2"]')], [true, false, false, true], 'CEP sem clientes: só localização ou verificar');
  assert.match(await avaliar('document.querySelector("main").textContent'), /pode me enviar a localização/);
  await opcao(2); assert.equal(await existe('[data-id="vd_nome"]'), true, 'a equipe precisa dos dados para verificar');
  await coberturaCep('vd_cep', '06040-000', /área grande/); assert.equal(await travado(), true);
  await coberturaCep('vd_cep', '06010-000', /Tem cobertura[\s\S]*CTO 139/); assert.equal(await travado(), false, 'a resposta já vem marcada');
  assert.match(await avaliar('document.querySelector("main").textContent'), /já atendemos essa rua/);
  await vd('vd_cep', '06010-001'); assert.deepEqual([await travado(), await existe('[data-id="vd_nome"]')], [true, false], 'outro CEP pede nova consulta');
  await clicar('[data-acao="cobertura-local"]');
  await cobertura('vd_mapa', 'https://maps.app.goo.gl/abc', /link curto/);
  await cobertura('vd_mapa', '-23.5000, -46.7000', /Sem caixa até 500 m/);
  assert.deepEqual([await existe('[data-id="vd_nome"]'), await existe('[data-acao="opcao"][data-i="0"]')], [false, false], 'sem cobertura: não pede cadastro');
  await avancar('Endereço sem cobertura'); assert.equal(await existe('[data-id="vd_nome"]'), false);
  await opcao(1); assert.equal(await travado(), false, 'não quer aviso: segue sem dados');
  await opcao(0); assert.equal(await existe('[data-id="vd_nome"]'), true); await marcar(1); assert.equal(await travado(), false);
  await clicar('[data-acao="voltar"]'); await titulo('Consultar a cobertura');
  await cobertura('vd_mapa', 'https://maps.google.com/?q=-23.5329,-46.7917', /Tem cobertura[\s\S]*CTO 138/);
  await avancar('Entender o uso');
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
    await avancar('Análise automática'); await avancar('Produto e relato');
    await campo('[data-acao="relato"]', 'Solicitacao financeira simulada');
    await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
    assert.equal(await avaliar(`document.querySelector('[data-acao="opcao"][data-i="10"]').disabled`), false);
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
  await avancar('Análise automática'); await avancar('Produto e relato');
  await campo('[data-acao="relato"]', 'Desbloqueio simulado'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
  await opcao(1); await avancar('Identificar a'); await opcao(3); await avancar('Desbloqueio de confiança');
  // Só depois de liberar aparecem a mensagem e a opção de agendar
  const tem = seletor => avaliar(`Boolean(document.querySelector(${JSON.stringify(seletor)}))`); const lido = seletor => avaliar(`document.querySelector('${seletor}')?.textContent || ''`);
  assert.equal(await tem('[data-acao="opcao"][data-i="0"]'), false); assert.equal(await tem('#mensagem-cliente'), false); assert.equal(await tem('[data-acao="des-uso"]'), false);
  assert.match(await lido('#des-acao'), /Nunca usou/);
  await clicar('[data-acao="desbloquear"]'); await aguardar(() => tem('dialog form'), 'confirmação do desbloqueio');
  await avaliar(`document.querySelector('dialog [name="confirmado"]').click()`); await clicar('dialog button[type="submit"]');
  await aguardar(() => tem('#mensagem-cliente'), 'internet liberada'); assert.match(await lido('#des-acao'), /Ativo[\s\S]*Internet liberada até/); assert.equal(await tem('[data-acao="desbloquear"]'), false);
  assert.match(await lido('#mensagem-cliente'), /prazo de 3 dias/);
  await opcao(0); await marcar(1); await clicar('[data-acao="avancar"]');
  await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'retorno desbloqueio');
  await clicar('dialog button[type="submit"]');
  await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.length===2)`), 'desbloqueio registrado');
  // Já usou no mês passado, restrição do IXC e contrato sem bloqueio: não mostra o botão
  for (const [contrato, esperado, mensagem, opcoes] of [['2201', /Já usou em/, /já foi usado em/, [2, 3, 4]], ['2202', /marcou este contrato com restrição/, /depois do pagamento/, [2, 3, 4]], ['1234', /não está bloqueada/, /^$/, [3, 5]]]) {
    await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]'); await opcao(0); await avancar('Identificação');
    await campo('#busca', contrato); await clicar('form[data-acao="buscar"] button[type="submit"]'); await clicar('[data-acao="validar"]'); await clicar(`[data-acao="contrato"][data-id="${contrato}"]`);
    await avancar('Análise automática'); await avancar('Produto e relato'); await campo('[data-acao="relato"]', 'Desbloqueio simulado'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
    await opcao(1); await avancar('Identificar a'); await opcao(3); await avancar('Desbloqueio de confiança');
    assert.match(await lido('#des-acao'), esperado); assert.match(await lido('#mensagem-cliente'), mensagem); assert.equal(await tem('[data-acao="desbloquear"]'), false);
    assert.deepEqual(await avaliar(`[...document.querySelectorAll('[data-acao="opcao"]')].map(x=>Number(x.dataset.i))`), opcoes);
  }

  // Mudança de endereço: visita, lembrete, conferência e remarcação
  const texto = seletor => avaliar(`${q(seletor)}?.textContent || ''`);
  await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(0); await avancar('Identificação');
  await campo('#busca', '1234'); await clicar('form[data-acao="buscar"] button[type="submit"]');
  await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="1234"]');
  await avancar('Análise automática'); await avancar('Produto e relato');
  await campo('[data-acao="relato"]', 'Vai mudar de casa'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
  await opcao(2); await avancar('O que o cliente quer mudar'); await opcao(0); await avancar('Endereço novo');
  await clicar('[data-acao="cobertura-local"]');
  await cobertura('me_mapa', '-23.5000, -46.7000', /Sem caixa até 500 m/);
  assert.equal(await existe('[data-id="me_endereco"]'), false, 'sem cobertura: não pede o endereço');
  await avancar('Endereço novo sem cobertura');
  await opcao(1); assert.equal(await travado(), false, 'manter o endereço atual não pede dados');
  await opcao(0); assert.deepEqual([await existe('[data-id="me_endereco"]'), await travado()], [true, true], 'o responsável precisa do endereço novo');
  await clicar('[data-acao="voltar"]'); await titulo('Endereço novo e cobertura');
  await cobertura('me_mapa', '-23.5600, -46.8200', /caixa está cheia[\s\S]*CTO 902/);
  assert.equal(await travado(), true, 'exige o endereço');
  await vd('me_endereco', 'Rua Nova'); await vd('me_numero', '50'); await vd('me_bairro', 'Jardim'); await vd('me_cidade', 'Osasco');
  assert.equal(await travado(), true, 'exige o CEP');
  await vd('me_cep', '06030-000'); assert.equal(await travado(), false, 'completar o CEP não apaga a consulta por localização');
  await coberturaCep('me_cep', '06030-000', /caixa está cheia[\s\S]*CTO 902/); assert.equal(await travado(), false);
  await cobertura('me_mapa', '-23.5600, -46.8200', /caixa está cheia/);
  await avancar('Explicar as condições'); assert.match(await texto('main'), /confirmada pelo técnico/); await opcao(0); await marcar(2); await avancar('Combinar a visita');
  // Dia e hora no padrão brasileiro, com o navegador em inglês
  const br = d => d.split('-').reverse().join('/'); const [ano, mes, dd] = amanha.split('-');
  assert.equal(await avaliar('navigator.language'), 'en-US');
  assert.equal(await avaliar(`${q('[data-id="me_dia"]')}.closest('.campo-br').querySelector('.campo-br-texto').placeholder`), 'dd/mm/aaaa');
  assert.deepEqual(await digitarBr('[data-id="me_dia"]', `${dd}${mes}${ano}`), { texto: br(amanha), valor: amanha, aviso: '' });
  assert.deepEqual(await digitarBr('[data-id="me_dia"]', '5/1/2020'), { texto: '05/01/2020', valor: '2020-01-05', aviso: `Escolha a partir de ${br(await avaliar(`${q('[data-id="me_dia"]')}.min`))}.` });
  assert.deepEqual(await digitarBr('[data-id="me_dia"]', '31022027'), { texto: '31/02/2027', valor: '', aviso: 'Essa data não existe.' });
  assert.deepEqual(await digitarBr('[data-id="me_dia"]', '3112', false), { texto: '31/12/', valor: '', aviso: '' }, 'não reclama no meio da digitação');
  assert.match((await digitarBr('[data-id="me_dia"]', '3112')).aviso, /dia, mês e ano/);
  assert.deepEqual(await digitarBr('[data-id="me_dia"]', `${dd}/${mes}/${ano.slice(2)}`), { texto: br(amanha), valor: amanha, aviso: '' });
  assert.deepEqual(await digitarBr('[data-id="me_hora"]', '2560'), { texto: '25:60', valor: '', aviso: 'Esse horário não existe.' });
  assert.deepEqual(await digitarBr('[data-id="me_hora"]', '930'), { texto: '09:30', valor: '09:30', aviso: '' });
  assert.deepEqual(await digitarBr('[data-id="me_hora"]', '10'), { texto: '10:00', valor: '10:00', aviso: '' });
  // Agenda: apagar no meio não perde o que foi digitado, e a data completa abre o dia
  assert.equal((await digitarBr('[data-acao="agenda-data"]', `${dd}${mes}`, false)).texto, `${dd}/${mes}/`);
  await enviar('Input.insertText', { text: ano });
  await aguardar(() => avaliar(`document.querySelector('[data-acao="agenda-ir"][data-n="1"]').getAttribute('aria-pressed') === 'true'`), 'agenda no dia digitado');
  await vd('me_recebe', 'Pessoa de teste'); await vd('me_telefone', '11900000000');
  assert.match(await texto('#mudanca-cliente'), /foi marcada[\s\S]*a partir das 10:00[\s\S]*Rua Nova, 50[\s\S]*não tem custo/);
  assert.equal(await avaliar("Boolean(document.querySelector('#mudanca-os'))"), false, 'a OS abre pelo painel');
  await clicar('[data-acao="os-preparar"]');
  await aguardar(async () => /Antes de abrir a OS: Troque o endereço/.test(await texto('.painel-abrir-os')), 'endereço antes da OS');
  await trocarEndereco(/SaiRua das Flores, 120[\s\S]*EntraRua Nova, 50/);
  await opcao(0); await clicar('[data-acao="check"][data-i="1"]:not(:checked)');
  await clicar('[data-acao="os-preparar"]');
  await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'abertura da OS');
  assert.match(await texto('dialog'), /Endereço novoRua Nova, 50/);
  assert.match(await texto('dialog'), /O atendimento é aberto junto e fica ligado à OS/);
  const formulario = await avaliar("(()=>{const f=document.querySelector('dialog form').elements;return {assunto:f.assunto.selectedOptions[0].textContent,inicio:f.horaInicio.value,fim:f.horaFim.value,relato:f.relato.value,dia:f.dia.value}})()");
  assert.deepEqual([formulario.assunto, formulario.inicio, formulario.fim, formulario.dia], ['Mudança de endereço', '10:00', '10:30', amanha]);
  assert.match(formulario.relato, /MUDANÇA DE ENDEREÇO[\s\S]*Rua Nova, 50[\s\S]*Rua das Flores[\s\S]*CTO 902[\s\S]*ATENÇÃO REDE[\s\S]*-23.56, -46.82/);
  const preencher = async (inicio, fim) => {
    await avaliar("(()=>{const s=document.querySelector('dialog [name=tecnico]');s.value=[...s.options].find(o=>o.value).value;s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('dialog [name=confirmado]').checked=true})()");
    await campo('dialog [name="horaInicio"]', inicio); await campo('dialog [name="horaFim"]', fim);
    await clicar('dialog button[type="submit"]');
    await aguardar(() => avaliar("!document.querySelector('dialog')"), 'gravação da OS');
  };
  assert.equal((await digitarBr('dialog [name="horaFim"]', '9999')).aviso, 'Esse horário não existe.');
  assert.equal(await avaliar("document.querySelector('dialog form').checkValidity()"), false, 'hora errada não envia');
  await campo('dialog [name="protocoloOpa"]', 'OPA20261234567');
  await preencher('11:00', '11:30');
  await aguardar(async () => /a partir das 11:00/.test(await texto('#mudanca-cliente')), 'mensagem com o horário da OS');
  assert.match(await texto('.os-atendimento'), /Ligada ao atendimento #\d+ · Protocolo SIM-\d+/);
  assert.equal(await avaliar("document.querySelector('[data-id=\"me_hora\"]').disabled"), true);
  assert.equal(await avaliar("document.querySelector('[data-acao=\"avancar\"]').disabled"), true, 'mudou o horário: confirma de novo com o cliente');
  const numeroOs = await avaliar("document.querySelector('[data-id=\"os_numero\"]').value");
  assert.match(numeroOs, /^\d+$/);
  await clicar('[data-acao="check"][data-i="1"]:not(:checked)'); await clicar('[data-acao="avancar"]');
  await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'lembrete da mudança');
  assert.match(await texto('dialog'), /conferência da mudança/);
  await clicar('dialog button[type="submit"]');
  const retorno = await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.find(x=>x.motivo==='Aguardando técnico')?.id)`), 'mudança registrada');
  await clicar(`[data-acao="ret-retomar"][data-id="${retorno}"]`);
  await titulo('Conferir a mudança'); assert.match(await texto('main'), /a partir das 11:00/);
  assert.match(await texto('#mudanca-endereco'), /Rua Nova, 50/);
  await opcao(3); await marcar(1); assert.equal(await travado(), true, 'desistiu: volta o endereço antes');
  await clicar('[data-acao="end-desfazer"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'voltar endereço');
  assert.match(await texto('dialog'), /Volta paraRua das Flores, 120/);
  await clicar('dialog [name="confirmado"]'); await clicar('dialog button[type="submit"]');
  await aguardar(async () => /Hoje no IXCRua das Flores, 120/.test(await texto('#mudanca-endereco')), 'endereço antigo de volta');
  await aguardar(async () => !(await travado()), 'pode finalizar');
  await opcao(1); await avancar('Combinar a visita');
  await trocarEndereco(/EntraRua Nova, 50/);
  await clicar('[data-acao="os-remarcar"]');
  await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'remarcação');
  assert.match(await texto('dialog'), /Remarcar OS[\s\S]*11:00 às 11:30/);
  await preencher('14:00', '14:30');
  await aguardar(async () => /14:00/.test(await texto('#mudanca-cliente')), 'mensagem remarcada'); assert.match(await texto('#mudanca-cliente'), /foi remarcada[\s\S]*14:00/);
  await opcao(1); await clicar('[data-acao="check"][data-i="1"]:not(:checked)'); await avancar('Encerrar o atendimento');
  assert.equal(await avaliar("document.querySelector('[data-id=\"opa_protocolo\"]').value"), 'OPA20261234567', 'protocolo digitado na OS já vem na finalização');
  await marcar(1); await avancar('Atendimento finalizado');
  assert.match(await texto('.resumo-txt'), /Protocolo Opa Suite: OPA20261234567/);
  assert.match(await texto('.resumo-txt'), new RegExp(`Visita: .*14:00[\\s\\S]*${numeroOs}`));

  // Visita técnica: o que veio da OS aberta pelo painel fica travado, e o horário muda só remarcando
  await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(0); await avancar('Identificação');
  await campo('#busca', '2001'); await clicar('form[data-acao="buscar"] button[type="submit"]');
  await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="2001"]');
  await avancar('Análise automática'); await avancar('Produto e relato');
  await campo('[data-acao="relato"]', 'Trocar a senha'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
  await opcao(0); await avancar('Qual é o problema?'); await opcao(6); await avancar('Alterar nome ou senha');
  await marcar(1); await opcao(1); await avancar('Agendar visita');
  const campoOs = (id) => avaliar(`(()=>{const e=document.querySelector('[data-id="${id}"]');return [e.readOnly,e.value]})()`);
  assert.deepEqual([await campoOs('os_numero'), await campoOs('os_janela')], [[false, ''], [false, '']], 'antes da OS dá para digitar o que foi aberto no IXC');
  assert.equal(await existe('[data-acao="os-remarcar"]'), false);
  await clicar('[data-acao="os-preparar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'OS da visita');
  await avaliar("(()=>{for(const n of ['login','assunto']){const s=document.querySelector(`dialog [name=${n}]`);s.value=[...s.options].find(o=>o.value).value}})()");
  await avaliar(`(()=>{const d=document.querySelector('dialog [name=dia]');d.value='${amanha}';d.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await preencher('16:00', '16:30');
  const [numeroTravado, numeroVisita] = await campoOs('os_numero');
  assert.deepEqual([numeroTravado, (await campoOs('os_janela'))[0]], [true, true]);
  assert.match(await texto('main'), /Preenchido pelo painel\. Para mudar o horário, use “Remarcar visita”/);
  await clicar('[data-acao="os-remarcar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'remarcar a visita');
  assert.match(await texto('dialog'), /Remarcar OS[\s\S]*16:00 às 16:30/);
  assert.equal(await avaliar("document.querySelector('dialog [name=dia]').value"), amanha);
  await preencher('17:00', '17:30');
  const janelaNova = await campoOs('os_janela');
  assert.equal(janelaNova[0], true); assert.match(janelaNova[1], /17:00 às 17:30/);
  assert.equal((await campoOs('os_numero'))[1], numeroVisita, 'remarcar não abre outra OS');

  // Troca de titularidade, nos dois tipos de caminho
  const ateTitularidade = async (contrato, cpf) => {
    await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
    await opcao(0); await avancar('Identificação');
    await campo('#busca', contrato); await clicar('form[data-acao="buscar"] button[type="submit"]');
    await clicar('[data-acao="validar"]'); await clicar(`[data-acao="contrato"][data-id="${contrato}"]`);
    await avancar('Análise automática'); await avancar('Produto e relato');
    await campo('[data-acao="relato"]', 'Passar para outra pessoa'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
    await opcao(2); await avancar('O que o cliente quer mudar'); await opcao(1); await avancar('Quem será o novo titular');
    await marcar(1);
  };
  const novoTitular = async (atual) => {
    await vd('tt_nome', 'Pessoa Nova'); await vd('tt_telefone', '11900000000'); await vd('tt_nascimento', '20/05/1990');
    await vd('tt_documento', '111.111.111-11'); assert.equal(await travado(), true, 'CPF inválido não segue');
    await vd('tt_documento', '529.982.247-25'); assert.equal(await travado(), false);
    await vd('tt_nascimento', '31/02/1990'); assert.equal(await travado(), true, 'data que não existe não segue');
    await vd('tt_nascimento', '20/05/1990');
  };
  await ateTitularidade('1234'); await opcao(0); await avancar('Boleto em aberto e novo titular');
  const boleto = (grupo, v) => clicar(`[data-acao="tt-boleto"][data-id="${grupo}"][data-v="${v}"]`);
  assert.match(await texto('.dias-usados'), /cobrar 24 de 31 dias = R\$\s92,83/); assert.equal(await existe('[data-id="tt_vencido"]'), false);
  assert.match(await texto('.fala'), /cerca de R\$\s92,83/);
  await opcao(0); assert.match(await texto('.rodape'), /quem paga/); assert.equal(await travado(), true);
  await boleto('tt_vencer', 'ninguem'); await marcar(1); await avancar('Encerrar o atendimento'); assert.match(await texto('.resumo-txt'), /ninguém aceitou/);
  await clicar('[data-acao="voltar"]'); await titulo('Boleto em aberto e novo titular');
  await opcao(0); assert.equal(await travado(), true, 'sem acordo não segue');
  await boleto('tt_vencer', 'antigo'); await novoTitular(); await avancar('Análise de crédito');
  await opcao(1); await avancar('Combinar o contrato novo'); await opcao(0);
  assert.equal(await travado(), true, 'exige plano e vencimento');
  await vd('tt_plano', 'atual'); await vd('tt_vencimento', '10'); assert.match(await texto('.rodape'), /valor do plano/);
  await vd('tt_valor', '99,99'); await marcar(1); assert.equal(await travado(), false);
  assert.match(await texto('#titular-mensagem'), /Pessoa,[\s\S]*R\$\s99,99 por mês[\s\S]*Fidelidade: 12 meses[\s\S]*até R\$ 400,00, proporcional/); assert.doesNotMatch(await texto('#titular-mensagem'), /dias já usados|Taxa/, 'o antigo paga os dias');
  await vd('tt_vencimento', '15'); assert.equal(await travado(), true, 'mudou a condição: confirma de novo'); await marcar(1);
  await avancar('Fazer o contrato novo'); await marcar(4); await vd('tt_contrato', '1234'); assert.equal(await travado(), true, 'contrato novo não pode ser o antigo');
  await vd('tt_contrato', '99001'); assert.match(await texto('.passos-ixc'), /mariana\.souza/);
  await avancar('Cancelar o contrato antigo'); assert.match(await texto('main'), /1234[\s\S]*99001[\s\S]*Não cobrar[\s\S]*92,83[\s\S]*Titular antigo/);
  await marcar(5); await opcao(0); await avancar('Encerrar o atendimento');
  const resumoTroca = await texto('.resumo-txt');
  assert.match(resumoTroca, /Dias usados do boleto a vencer: cerca de R\$\s92,83 · titular antigo[\s\S]*Contrato antigo: 1234[\s\S]*Contrato novo: 99001/);
  assert.doesNotMatch(resumoTroca, /529\.982\.247-25|20\/05\/1990|provado|crédito/, 'CPF inteiro e resultado da análise não vão para o Opa');

  await ateTitularidade('2001'); await opcao(1); await avancar('Endereço do novo titular');
  await coberturaCep('me_cep', '06020-000', /Tem cobertura/);
  await vd('me_endereco', 'Rua Nova'); await vd('me_numero', '70'); await vd('me_bairro', 'Jardim'); await vd('me_cidade', 'Osasco'); await opcao(0);
  await avancar('Boleto em aberto e novo titular');
  await boleto('tt_vencido', 'novo'); assert.equal(await travado(), true, 'falta o boleto a vencer'); await boleto('tt_vencer', 'novo');
  await novoTitular(); await avancar('Análise de crédito'); await opcao(0); await avancar('Combinar o contrato novo');
  await vd('tt_plano', 'Internet 200 Mega'); await vd('tt_vencimento', '5'); await opcao(0); await marcar(1);
  assert.match(await texto('#titular-mensagem'), /Rua Nova, 70[\s\S]*boleto vencido do contrato atual, de R\$\s199,80[\s\S]*dias já usados[\s\S]*19,98/);
  await avancar('Fazer o contrato novo'); await marcar(4); await vd('tt_contrato', '99002'); await avancar('Combinar a visita no endereço novo');
  await vd('me_dia', amanha); await vd('me_hora', '10:00'); await vd('me_recebe', 'Pessoa de teste'); await vd('me_telefone', '11900000000'); await vd('tt_os', '900200');
  assert.match(await texto('#titular-os'), /TROCA DE TITULARIDADE[\s\S]*99002[\s\S]*Rua Nova, 70/); await marcar(2); await opcao(0);
  await clicar('[data-acao="avancar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'lembrete da troca');
  await clicar('dialog button[type="submit"]');
  const troca = await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.find(x=>/Troca de titularidade/.test(x.observacao))?.id)`), 'troca em andamento');
  await clicar(`[data-acao="ret-retomar"][data-id="${troca}"]`); await titulo('Cancelar o contrato antigo');
  assert.match(await texto('main'), /99002[\s\S]*a partir das 10:00[\s\S]*900200/);
  await marcar(5); await opcao(1); await avancar('Consultar a cobertura');

  // Cancelamento com multa: a conta parte de R$ 400 e o painel lembra da troca de titularidade
  await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(0); await avancar('Identificação');
  await campo('#busca', '1235'); await clicar('form[data-acao="buscar"] button[type="submit"]');
  await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="1235"]');
  await avancar('Análise automática'); await avancar('Produto e relato');
  await campo('[data-acao="relato"]', 'Quer cancelar'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
  await opcao(await avaliar(`[...document.querySelectorAll('[data-acao="opcao"]')].find(e=>/Cancel/.test(e.textContent)).dataset.i`)); await avancar('Entender o pedido');
  await opcao(4); await avancar('Registrar o cancelamento');
  await vd('canc_fidelidade', 'sim'); await vd('canc_inicio', await avaliar(`(()=>{const d=new Date();d.setMonth(d.getMonth()-2,1);return d.toLocaleDateString('sv')})()`));
  await clicar('[data-acao="canc-pago"][data-v="0"]');
  assert.match(await texto('#canc-resultado'), /desconto de R\$\s400,00 ÷ 12 × (9|10)\b/);
  await clicar('[data-acao="ir-titularidade"]'); await titulo('Quem será o novo titular');
  await clicar('[data-acao="voltar"]'); await titulo('Registrar o cancelamento');

  // Chip: roteiro próprio, sem os testes da fibra
  const novoTitular2 = async () => {
    await novoTitularDados(); assert.equal(await travado(), true, 'chip exige a linha e o endereço');
    await vd('ch_numero', '11911112222'); await vd('tt_endereco', 'Rua Nova, 80, Centro, Osasco'); assert.equal(await travado(), false);
  };
  const novoTitularDados = async () => { await vd('tt_nome', 'Pessoa Nova'); await vd('tt_telefone', '11900000000'); await vd('tt_nascimento', '20/05/1990'); await vd('tt_documento', '529.982.247-25'); };
  const ateChip = async (motivo) => {
    await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
    await opcao(0); await avancar('Identificação');
    await campo('#busca', '2001'); await clicar('form[data-acao="buscar"] button[type="submit"]');
    await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="2001"]');
    await avancar('Análise automática'); await avancar('Produto e relato');
    await campo('[data-acao="relato"]', 'Chip sem internet'); await clicar('[data-acao="produto"][data-v="Telefonia móvel"]'); await avancar('Motivo do contato');
    await opcao(motivo); await avancar('O que está acontecendo com o chip');
  };
  await ateChip(0); await opcao(0); assert.equal(await travado(), true, 'exige o número da linha');
  await vd('ch_numero', '11900000000'); await avancar('Conferir antes dos testes');
  assert.match(await texto('main'), /vencido há 35 dias\. Com 2 dias de atraso, a linha é bloqueada/);
  await opcao(0); assert.equal(await travado(), true); await marcar(3); await avancar('Testes no celular');
  assert.match(await texto('#chip-mensagem'), /APN é isp\.br/); await opcao(1); await marcar(5); assert.equal(await travado(), true, 'ticket só depois de todos os testes'); await clicar('[data-acao="check"][data-i="5"]');
  await avancar('Abrir ticket na Tip Brasil'); assert.match(await texto('#chip-ticket'), /11900000000[\s\S]*Sem internet[\s\S]*Chip sem internet[\s\S]*Celular reiniciado/);
  await vd('ch_ticket', 'T-123'); await vd('ch_prazo', 'amanhã'); await marcar(2); await opcao(0);
  await clicar('[data-acao="avancar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'lembrete do chip');
  await clicar('dialog button[type="submit"]');
  const chip = await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.find(x=>/ticket T-123/.test(x.observacao))?.id)`), 'chip em andamento');
  await clicar(`[data-acao="ret-retomar"][data-id="${chip}"]`); await titulo('Conferir se o chip funcionou'); assert.match(await texto('main'), /T-123/);
  await opcao(2); await avancar('Trocar o chip'); assert.match(await texto('.fala'), /físico novo custa R\$ 10,00, e o virtual não tem custo/);
  await opcao(0); assert.equal(await travado(), true, 'exige a entrega'); await opcao(1); await marcar(3); await avancar('Conferir se o chip funcionou');
  await opcao(0); await marcar(1); await avancar('Encerrar o atendimento'); assert.match(await texto('.resumo-txt'), /Telefonia móvel[\s\S]*T-123/);
  // Trocar o produto troca os motivos, e o motivo do produto anterior não vale mais
  await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(0); await avancar('Identificação');
  await campo('#busca', '2001'); await clicar('form[data-acao="buscar"] button[type="submit"]');
  await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="2001"]');
  await avancar('Análise automática'); await avancar('Produto e relato');
  await clicar('[data-acao="produto"][data-v="Internet"]'); assert.equal(await travado(), true, 'exige o relato');
  await campo('[data-acao="relato"]', 'Quer mudar'); await avancar('Motivo do contato');
  assert.equal(await existe('[data-acao="opcao"][data-i="3"]'), false, 'motivo do chip não aparece na internet');
  await opcao(2); assert.equal(await travado(), false); await clicar('[data-acao="voltar"]'); await titulo('Produto e relato');
  await clicar('[data-acao="produto"][data-v="Telefonia móvel"]'); await avancar('Motivo do contato');
  assert.equal(await travado(), true); assert.deepEqual([await existe('[data-acao="opcao"][data-i="2"]'), await existe('[data-acao="opcao"][data-i="3"]'), await existe('[data-acao="opcao"][data-i="10"]')], [false, true, false]);
  // Portabilidade vai para o roteiro do chip; internet de casa volta para o suporte certo
  await ateChip(3); await opcao(6); await vd('ch_numero', '11900000000'); await avancar('Portabilidade'); assert.match(await texto('.fala'), /leva até 48 horas/); await clicar('[data-acao="voltar"]'); await titulo('O que está acontecendo com o chip');
  await opcao(8); await avancar('Qual é o problema?'); await opcao(8); await avancar('O que está acontecendo com o chip');

  // Dashboard e monitoramento ficam na lista do nome, não no menu inicial
  await clicar('[data-acao="menu"]');
  assert.deepEqual([await existe('.menu [data-t="dashboard"]'), await existe('.menu [data-t="incidentes"]'), await existe('.menu [data-t="agenda"]')], [false, false, true]);
  for (const [tarefa, nome] of [['dashboard', 'Dashboard operacional'], ['incidentes', 'Monitoramento de infraestrutura']]) {
    await clicar('[data-acao="conta"]'); await clicar(`#lista-conta [data-t="${tarefa}"]`); await titulo(nome); assert.equal(await avaliar('document.querySelector("#lista-conta").hidden'), true);
  }

  // Troca de plano: mesmo contrato, sem regra definida o supervisor confirma, com e sem troca do aparelho
  const atePlano = async (contrato) => {
    await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
    await opcao(0); await avancar('Identificação');
    await campo('#busca', contrato); await clicar('form[data-acao="buscar"] button[type="submit"]');
    await clicar('[data-acao="validar"]'); await clicar(`[data-acao="contrato"][data-id="${contrato}"]`);
    await avancar('Análise automática'); await avancar('Produto e relato');
    await campo('[data-acao="relato"]', 'Trocar o plano'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
    await opcao(2); await avancar('O que o cliente quer mudar'); await opcao(2); await avancar('O que o cliente procura');
    await opcao(0); await avancar('Escolher o plano novo');
  };
  const pl = (id, v) => clicar(`[data-acao="venda"][data-id="${id}"][data-v="${v}"]`);
  await atePlano('1234'); await opcao(0); assert.equal(await travado(), true, 'exige o plano');
  await pl('pl_plano', 'Internet 800 Mega'); assert.match(await texto('.rodape'), /valor de hoje/); await vd('pl_atual', '119,99');
  assert.match(await texto('#plano-compara'), /R\$\s30,00 a mais por mês/); await avancar('Conferir antes de trocar');
  await opcao(0); assert.equal(await travado(), true); assert.equal(await existe('[data-id="pl_multa"]'), false, 'plano mais caro não pergunta multa'); assert.equal(await existe('[data-id="pl_vencido"]'), false);
  await pl('pl_aparelho', 'troca'); await pl('pl_fidelidade', 'recomeca'); await pl('pl_custo', 'nao'); assert.match(await texto('.rodape'), /quem confirmou/); await vd('pl_autorizou', 'Supervisor Teste'); assert.equal(await travado(), false);
  await avancar('Combinar as condições'); await opcao(0); await marcar(1);
  assert.match(await texto('#plano-mensagem'), /Internet 800 Mega[\s\S]*149,99 por mês[\s\S]*12 meses, contados da troca[\s\S]*Aparelho: precisa ser trocado, sem custo[\s\S]*dois valores/); assert.doesNotMatch(await texto('#plano-mensagem'), /Multa pela troca|Supervisor/);
  assert.match(await texto('#plano-estimativa'), /R\$\s127,99[\s\S]*estimativa/, '8 dias no valor novo');
  await avancar('Fazer a troca no IXC'); assert.match(await texto('.passos-ixc'), /1234[\s\S]*Internet 800 Mega/); assert.match(await texto('#plano-ixc'), /com troca de aparelho/);
  await marcar(5); await avancar('Agendar a troca do aparelho'); assert.equal(await travado(), true, 'exige a OS');
  await clicar('[data-acao="os-preparar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'OS do aparelho');
  assert.match(await avaliar('document.querySelector("dialog [name=assunto]").selectedOptions[0].textContent'), /Troca de equipamento/);
  assert.match(await avaliar('document.querySelector("dialog [name=relato]").value'), /TROCA DE APARELHO[\s\S]*Internet 800 Mega/);
  await avaliar(`(()=>{const f=document.querySelector('dialog form');const s=(n,v)=>{const e=f.elements[n];e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))};s('tecnico',[...f.elements.tecnico.options].at(-1).value);s('dia','${amanha}');s('horaInicio','16:00');s('horaFim','16:30');f.elements.confirmado.checked=true})()`);
  await clicar('dialog button[type="submit"]'); await aguardar(() => existe('.os-confirmada'), 'OS do aparelho aberta');
  assert.equal(await existe('[data-acao="os-remarcar"]'), true); await clicar('[data-acao="check"][data-i="0"]'); await opcao(0); assert.equal(await travado(), false);
  await clicar('[data-acao="avancar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'lembrete do plano'); await clicar('dialog button[type="submit"]');
  const plano = await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.find(x=>/Troca de plano/.test(x.observacao))?.id)`), 'plano em andamento');
  await clicar(`[data-acao="ret-retomar"][data-id="${plano}"]`); await titulo('Conferir a velocidade nova'); assert.match(await texto('main'), /Internet 800 Mega/);
  await opcao(0); await marcar(2); await avancar('Encerrar o atendimento'); assert.match(await texto('.resumo-txt'), /Plano novo: Internet 800 Mega[\s\S]*Confirmado por: Supervisor Teste/);

  await atePlano('2001'); await pl('pl_plano', 'outro'); await vd('pl_outro_nome', 'Internet 200 Mega promocional'); await vd('pl_outro_preco', '60'); await vd('pl_atual', '99,90'); await opcao(0);
  assert.match(await texto('#plano-compara'), /39,90 a menos/); await avancar('Conferir antes de trocar'); assert.match(await texto('#plano-supervisor'), /não está na lista/);
  await opcao(0); await pl('pl_aparelho', 'serve'); await pl('pl_vencido', 'pagar'); await pl('pl_fidelidade', 'continua'); await pl('pl_multa', 'sim'); assert.match(await texto('.rodape'), /valor da multa/i);
  await vd('pl_multa_valor', '50'); await vd('pl_autorizou', 'Supervisor Teste'); assert.match(await texto('.rodape'), /só segue depois do pagamento/);
  await opcao(1); assert.equal(await travado(), false); await opcao(0); await pl('pl_vencido', 'pode'); await avancar('Combinar as condições');
  await opcao(0); await marcar(1); assert.match(await texto('#plano-mensagem'), /continua a do contrato[\s\S]*Multa pela troca: R\$\s50,00/); assert.doesNotMatch(await texto('#plano-mensagem'), /Aparelho/);
  await avancar('Fazer a troca no IXC'); await marcar(5); await avancar('Conferir a velocidade nova'); await opcao(3); assert.equal(await travado(), true, 'não havia aparelho para trocar');
  await clicar('[data-acao="voltar"]'); await clicar('[data-acao="voltar"]'); await clicar('[data-acao="voltar"]'); await clicar('[data-acao="voltar"]'); await titulo('Escolher o plano novo');
  await pl('pl_plano', 'Internet 600 Mega'); await avancar('Conferir antes de trocar'); assert.equal(await avaliar('document.querySelector(\'[data-id="pl_autorizou"]\').value'), '', 'outro plano: confirma de novo');

  // Congelamento: datas, supervisor, mensagem, lembrete longo e volta
  const ateCongela = async (contrato) => {
    await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
    await opcao(0); await avancar('Identificação');
    await campo('#busca', contrato); await clicar('form[data-acao="buscar"] button[type="submit"]');
    await clicar('[data-acao="validar"]'); await clicar(`[data-acao="contrato"][data-id="${contrato}"]`);
    await avancar('Análise automática'); await avancar('Produto e relato');
    await campo('[data-acao="relato"]', 'Vai viajar'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
    await opcao(2); await avancar('O que o cliente quer mudar'); await opcao(3); await avancar('Motivo e datas');
  };
  const emN = (n) => avaliar(`(()=>{const d=new Date();d.setDate(d.getDate()+${n});return d.toLocaleDateString('sv')})()`);
  const brDe = (iso) => iso.split('-').reverse().join('/');
  const parar = await emN(2); const voltar = await emN(122); const hojeCg = await emN(0);
  await ateCongela('1234'); await opcao(0); assert.match(await texto('.rodape'), /Marque o motivo/); await pl('cg_motivo', 'Viagem');
  await vd('cg_inicio', voltar); await vd('cg_fim', parar); assert.match(await texto('.rodape'), /dentro de 89 dias|depois do dia de parar/);
  await vd('cg_inicio', parar); assert.equal(await travado(), true); await vd('cg_fim', await emN(31)); assert.match(await texto('.rodape'), /30 dias ou mais/); await vd('cg_fim', voltar); assert.match(await texto('#congela-datas'), /120 dias/);
  await avancar('Conferir antes de congelar'); await opcao(0); assert.equal(await existe('[data-id="cg_vencido"]'), false);
  await pl('cg_antes', 'nao'); await pl('cg_prazo', 'nao'); await pl('cg_fidelidade', 'aumenta'); await vd('cg_autorizou', 'Supervisor Teste'); assert.match(await texto('.rodape'), /Prazo não autorizado/);
  await pl('cg_prazo', 'sim'); assert.equal(await travado(), false); await avancar('Combinar as condições'); await opcao(0); await marcar(1);
  const mensagemPausa = await texto('#congela-mensagem'); assert.match(mensagemPausa, /para em: [\s\S]*só os dias usados[\s\S]*somado no fim[\s\S]*religada na data combinada/); assert.doesNotMatch(mensagemPausa, /Supervisor|R\$/);
  assert.match(await texto('#congela-estimativa'), /25 de 31 dias[\s\S]*R\$\s96,69/);
  // Data futura: não congela antes da hora, só agenda o dia
  await avancar('Congelar o contrato'); assert.match(await texto('#congela-acao'), /Ainda não congele/); assert.equal(await existe('[data-acao="congelar"]'), false);
  await opcao(1); assert.equal(await travado(), true); await opcao(0); await clicar('[data-acao="avancar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'lembrete de congelar');
  assert.equal(await avaliar('document.querySelector("dialog [name=dia]").value'), parar); await clicar('dialog button[type="submit"]');
  const marcado = await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.find(x=>/Congelar o contrato 1234/.test(x.observacao))?.id)`), 'dia de congelar');
  await clicar(`[data-acao="ret-retomar"][data-id="${marcado}"]`); await titulo('Congelar o contrato'); await aguardar(() => existe('#congela-acao'), 'botão do dia');
  // Começa hoje: congela pelo painel, relê o contrato e mostra os boletos
  await ateCongela('1234'); await opcao(0); await pl('cg_motivo', 'Viagem'); await vd('cg_inicio', hojeCg); await vd('cg_fim', voltar); await avancar('Conferir antes de congelar'); await opcao(0);
  await pl('cg_antes', 'nao'); await pl('cg_prazo', 'sim'); await pl('cg_fidelidade', 'aumenta'); await vd('cg_autorizou', 'Supervisor Teste'); await avancar('Combinar as condições'); await opcao(0); await marcar(1); await avancar('Congelar o contrato');
  await opcao(0); assert.match(await texto('.rodape'), /Congele o contrato/);
  await clicar('[data-acao="congelar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'confirmação');
  await avaliar('document.querySelector("dialog [name=confirmado]").checked=true'); await clicar('dialog button[type="submit"]');
  await aguardar(async () => /Contrato congelado até/.test(await texto('#congela-acao')), 'congelado'); assert.match(await texto('.rodape'), /Confira os boletos/);
  assert.match(await texto('#congela-boletos'), /88,96/); assert.doesNotMatch(await texto('#congela-boletos'), /119,90/);
  await pl('cg_boletos', 'nao'); assert.equal(await travado(), true); await pl('cg_boletos', 'sim'); assert.equal(await travado(), false);
  await clicar('[data-acao="avancar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'lembrete da volta');
  assert.equal(await avaliar('document.querySelector("dialog [name=dia]").value'), await emN(119), 'três dias antes da volta'); await clicar('dialog button[type="submit"]');
  const pausa = await aguardar(() => avaliar(`fetch('/api/andamento').then(r=>r.json()).then(d=>d.itens.find(x=>/Congelamento do contrato 1234/.test(x.observacao))?.id)`), 'congelamento em andamento');
  await clicar(`[data-acao="ret-retomar"][data-id="${pausa}"]`); await titulo('Falar com o cliente antes da volta'); assert.ok((await texto('main')).includes(brDe(voltar).slice(0, 5)));
  await opcao(0); assert.equal(await travado(), false, 'voltar na data não pede para religar'); await opcao(1); await avancar('Religar e testar'); await opcao(0); await marcar(2); assert.match(await texto('.rodape'), /Religue primeiro/);
  await clicar('[data-acao="religar"]'); await aguardar(() => avaliar('Boolean(document.querySelector("dialog form"))'), 'confirmação'); await avaliar('document.querySelector("dialog [name=confirmado]").checked=true'); await clicar('dialog button[type="submit"]');
  await aguardar(async () => /Contrato sem congelamento/.test(await texto('#congela-acao')), 'religado'); await avancar('Encerrar o atendimento'); assert.match(await texto('.resumo-txt'), /Motivo: Viagem[\s\S]*Confirmado por: Supervisor Teste/);

  await ateCongela('2001'); await opcao(0); await pl('cg_motivo', 'Outro'); await vd('cg_inicio', parar); await vd('cg_fim', await emN(32)); await avancar('Conferir antes de congelar');
  await opcao(0); await pl('cg_antes', 'sim'); await pl('cg_repetir', 'sim'); await pl('cg_prazo', 'sim'); await pl('cg_vencido', 'pagar'); await pl('cg_fidelidade', 'igual'); await vd('cg_autorizou', 'Supervisor Teste');
  assert.match(await texto('.rodape'), /depois do pagamento/); await opcao(1); assert.equal(await travado(), false);
  await clicar('[data-acao="voltar"]'); await titulo('Motivo e datas'); await opcao(1); await avancar('Religar e testar');

  // Situação no IXC: congelado no prazo, prazo vencido, desativado e não congelado
  await ateCongela('2101'); assert.match(await texto('#congela-situacao'), /Congelado até[\s\S]*quer voltar/);
  await opcao(1); assert.equal(await travado(), false); await avancar('Religar e testar'); assert.match(await texto('main'), /Congelado até/); assert.equal(await existe('#congela-situacao'), false);
  await ateCongela('2102'); assert.match(await texto('#congela-situacao'), /prazo acabou em[\s\S]*não religou sozinho/);
  await ateCongela('2103'); await opcao(0); assert.equal(await travado(), true); assert.match(await texto('.rodape'), /desativado/);
  await opcao(1); assert.equal(await travado(), true); await opcao(4); assert.equal(await travado(), false);
  await ateCongela('1234'); assert.equal(await existe('#congela-situacao'), false); await opcao(1); assert.match(await texto('#congela-situacao'), /não aparece congelado/); assert.equal(await travado(), false);

  // Chip: troca de titular sem endereço nem visita, e cancelamento sem a conta de multa da internet
  const motivoDoChip = async (motivo, proxima) => {
    await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]');
    await opcao(0); await avancar('Identificação');
    await campo('#busca', '1235'); await clicar('form[data-acao="buscar"] button[type="submit"]');
    await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="1235"]');
    await avancar('Análise automática'); await avancar('Produto e relato');
    await campo('[data-acao="relato"]', 'Chip'); await clicar('[data-acao="produto"][data-v="Telefonia móvel"]'); await avancar('Motivo do contato');
    await clicar(`[data-acao="opcao"][data-i="${await avaliar(`[...document.querySelectorAll('[data-acao="opcao"]')].find(e=>e.textContent.includes('${motivo}')).dataset.i`)}"]`); await avancar(proxima);
  };
  await motivoDoChip('Troca de titular do chip', 'Quem será o novo titular');
  assert.equal(await avaliar('document.querySelectorAll(\'[data-acao="opcao"]\').length'), 1, 'sem caminhos de endereço'); assert.match(await texto('.fala'), /número da linha continua o mesmo/);
  await opcao(3); await marcar(1); await avancar('Boleto em aberto e novo titular');
  assert.match(await texto('.fala'), /número da linha.*endereço completo/); await opcao(0); await novoTitular2(); await avancar('Análise de crédito'); await opcao(0); await avancar('Combinar o contrato novo');
  assert.equal(await avaliar('document.querySelectorAll(\'[data-id="tt_plano"] option\').length'), 2, 'planos de internet não aparecem');
  await vd('tt_plano', 'atual'); await vd('tt_valor', '39,99'); await vd('tt_vencimento', '10'); await opcao(0); await marcar(1);
  const mensagemChip = await texto('#titular-mensagem'); assert.match(mensagemChip, /Linha: 11911112222/); assert.doesNotMatch(mensagemChip, /R\$ 400|Endereço/);
  await avancar('Fazer o contrato novo'); assert.match(await texto('main'), /Tip Brasil, passe a linha 11911112222/); assert.doesNotMatch(await texto('main'), /[Ll]ogin/);
  await marcar(4); await vd('tt_contrato', '99003'); await avancar('Cancelar o contrato antigo'); assert.match(await texto('main'), /Linha funcionando no nome do novo titular/);
  await marcar(5); await opcao(0); assert.equal(await travado(), false, 'marcar a opção não apaga as verificações'); await avancar('Encerrar o atendimento');
  await motivoDoChip('Cancelamento', 'Entender o pedido'); assert.equal(await existe('[data-acao="opcao"][data-i="2"]'), false, 'chip não tem mudança de endereço');
  await opcao(4); await avancar('Registrar o cancelamento'); await vd('canc_fidelidade', 'sim');
  assert.match(await texto('#canc-resultado'), /A confirmar pelo financeiro/); assert.doesNotMatch(await texto('#canc-resultado'), /R\$|[Ee]quipamento/); assert.equal(await existe('[data-acao="canc-pago"]'), false);
  await clicar('[data-acao="ir-titularidade"]'); await titulo('Quem será o novo titular');

  // A mesma interface, com a disponibilidade que o servidor informa em modo IXC.
  // As consultas continuam no servidor simulado durante o teste.
  await enviar('Page.addScriptToEvaluateOnNewDocument', { source: `
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const resposta = await fetchOriginal(...args);
      if (!String(args[0]).endsWith('/api/status')) return resposta;
      const dados = await resposta.json();
      dados.gravacaoAtendimento = { habilitada: false, simulada: false };
      dados.gravacaoOs = { habilitada: false, agendaHabilitada: false, simulada: false, mensagem: 'Abertura desligada' };
      return new Response(JSON.stringify(dados), { status: resposta.status, headers: resposta.headers });
    };
  ` });
  await clicar('[data-acao="menu"]');
  await enviar('Page.reload');
  await clicar('[data-acao="tarefa"][data-t="atendimento"]');
  await opcao(0); await avancar('Identificação');
  await campo('#busca', '2001'); await clicar('form[data-acao="buscar"] button[type="submit"]');
  await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="2001"]');
  await avancar('Análise automática'); await avancar('Produto e relato');
  await campo('[data-acao="relato"]', 'Vai mudar de casa'); await clicar('[data-acao="produto"][data-v="Internet"]'); await avancar('Motivo do contato');
  const instalacao = await avaliar(`(()=>{ const e = document.querySelector('[data-acao="opcao"][data-i="10"]'); return { disabled: e.disabled, texto: e.textContent }; })()`);
  assert.equal(instalacao.disabled, true);
  assert.match(instalacao.texto, /Disponível no modo simulado/);
  assert.equal(await avaliar(`document.querySelector('[data-acao="opcao"][data-i="1"]').disabled`), false);
  // Sem a abertura liberada: texto pronto e número digitado
  await opcao(2); await avancar('O que o cliente quer mudar'); await opcao(0); await avancar('Endereço novo');
  await coberturaCep('me_cep', '06020-000', /Tem cobertura/);
  await vd('me_endereco', 'Rua Nova'); await vd('me_numero', '60'); await vd('me_bairro', 'Jardim'); await vd('me_cidade', 'Osasco');
  // Cidade errada para aqui, e não na troca do endereço; com o estado junto é aceita
  const digitar = (valor) => avaliar(`(()=>{const e=document.querySelector('[data-id="me_cidade"]');e.value='${valor}';e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
  await opcao(0); await digitar('Xique'); await clicar('[data-acao="avancar"]');
  await aguardar(async () => /Não encontrei essa cidade/.test(await texto('#erro-cidade'))
    && await avaliar('!document.querySelector("#erro-cidade").hidden'), 'cidade não encontrada');
  await titulo('Endereço novo'); assert.equal(await travado(), true, 'cidade errada não avança');
  await digitar('osasco - sp'); assert.equal(await avaliar('document.querySelector("#erro-cidade").hidden'), true, 'corrigiu: o aviso some');
  await avaliar("document.querySelector('[data-id=\"me_cidade\"]').dispatchEvent(new Event('change',{bubbles:true}))");
  await aguardar(async () => await avaliar("document.querySelector('[data-id=\"me_cidade\"]').value") === 'Osasco', 'nome certo da cidade');
  await avancar('Explicar as condições'); await opcao(0); await marcar(2); await avancar('Combinar a visita');
  await vd('me_dia', amanha); await vd('me_hora', '09:00'); await vd('me_recebe', 'Pessoa de teste'); await vd('me_telefone', '11900000000');
  await trocarEndereco(/SaiAv\. Brasil, 900[\s\S]*EntraRua Nova, 60/, { genero: 'M', whatsapp: '(11) 97777-1111' });
  assert.match(await texto('#mudanca-os'), /Rua Nova, 60[\s\S]*a partir das 09:00/);
  assert.equal(await avaliar("Boolean(document.querySelector('[data-acao=\"os-preparar\"]'))"), false);
  await vd('os_numero', '900100'); await marcar(2); await opcao(1); await avancar('Encerrar o atendimento');
  // Roteiros em finalização: apagados em todas as entradas, e o resto continua aberto
  await enviar('Page.addScriptToEvaluateOnNewDocument', { source: "const f=window.fetch;window.fetch=async(...a)=>{const r=await f(...a);if(!String(a[0]).includes('/api/status'))return r;return new Response(JSON.stringify({...await r.json(),emFinalizacao:['plano','titularidade','congelamento','tv','outros','cancelamento','venda','acordo','credito','desbloqueio','dashboard','incidentes']}),{status:200,headers:{'Content-Type':'application/json'}})}" });
  await avaliar('sessionStorage.clear()'); await enviar('Page.reload'); await esperar(300); await aguardar(() => existe('[data-acao="tarefa"][data-t="atendimento"]'), 'painel com bloqueios');
  const apagadas = () => avaliar("[...document.querySelectorAll('[data-acao=\"opcao\"]:disabled')].map(x=>Number(x.dataset.i)).join()");
  const ateMotivo = async (produto) => {
    if (await existe('[data-acao="menu"]')) await clicar('[data-acao="menu"]');
    await clicar('[data-acao="tarefa"][data-t="atendimento"]'); await opcao(0); await avancar('Identificação');
    await campo('#busca', '1234'); await clicar('form[data-acao="buscar"] button[type="submit"]'); await clicar('[data-acao="validar"]'); await clicar('[data-acao="contrato"][data-id="1234"]');
    await avancar('Análise automática'); await avancar('Produto e relato'); await campo('[data-acao="relato"]', 'Bloqueios'); await clicar(`[data-acao="produto"][data-v="${produto}"]`); await avancar('Motivo do contato');
  };
  const inicio = async () => { if (await existe('[data-acao="menu"]')) await clicar('[data-acao="menu"]'); await clicar('[data-acao="tarefa"][data-t="atendimento"]'); };
  await clicar('[data-acao="conta"]'); assert.equal(await avaliar("[...document.querySelectorAll('#lista-conta button:disabled')].map(x=>x.dataset.t).join()"), 'dashboard,incidentes'); assert.match(await texto('#lista-conta'), /Em finalização/);
  await clicar('[data-acao="conta"]'); await inicio(); assert.equal(await apagadas(), '1', 'Quero contratar');
  await ateMotivo('Telefonia móvel'); await clicar('[data-acao="voltar"]'); await titulo('Produto e relato');
  assert.equal(await avaliar("[...document.querySelectorAll('[data-acao=\"produto\"]:disabled')].map(x=>x.dataset.v).join()"), 'TV / Streaming,Outros');
  await avaliar("document.querySelector('[data-acao=\"produto\"][data-v=\"Outros\"]').click()"); assert.equal(await avaliar("document.querySelector('[data-acao=\"produto\"].sel').dataset.v"), 'Telefonia móvel');
  await avancar('Motivo do contato'); assert.equal(await apagadas(), '4,5,6,8', 'chip: titular, plano, cancelamento e linha nova');
  await opcao(0); await avancar('O que está acontecendo com o chip'); assert.equal(await apagadas(), '7', 'chip: contratar');
  await ateMotivo('Internet'); assert.equal(await apagadas(), '6,10', 'cancelamento, e a instalação que o trecho anterior simula sem liberação');
  await opcao(1); await avancar('Identificar a'); assert.equal(await apagadas(), '2,3,4', 'negociação, desbloqueio e crédito');
  await ateMotivo('Internet'); await opcao(2); await avancar('O que o cliente quer mudar'); assert.equal(await apagadas(), '1,2,3'); assert.match(await texto('main'), /Por enquanto, faça pelo IXC/);
  await avaliar("document.querySelector('[data-acao=\"opcao\"][data-i=\"2\"]').click()"); assert.equal(await travado(), true);
  // A mudança de endereço continua aberta
  await opcao(0); await avancar('Endereço novo');
  await ateMotivo('Internet'); await opcao(7); await avancar('Plano maior'); assert.equal(await apagadas(), '1,3');
  assert.deepEqual(erros, []);
});
