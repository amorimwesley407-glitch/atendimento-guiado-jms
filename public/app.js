/* Atendimento Guiado JMS — motor das telas (sem frameworks). */
(function () {
  'use strict';

  const FLUXO = window.FLUXO;
  const ETAPAS = window.ETAPAS;
  const MENU = window.MENU || [];
  const VLANS = window.VLANS || [];
  const app = document.getElementById('app');
  if (!FLUXO || !ETAPAS) {
    app.innerHTML = '<main class="conteudo"><div class="erro"><b>O arquivo public/flows.js está com erro e não abriu.</b> Veja a linha indicada na janela preta do painel, corrija e recarregue a página.</div></main>';
    return;
  }

  // ---------- utilidades ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataBr = (s) => {
    if (!s || s.startsWith('0000')) return '—';
    const [d, h] = String(s).split(' ');
    const [a, m, dd] = d.split('-');
    return `${dd}/${m}/${a}${h ? ' ' + h.slice(0, 5) : ''}`;
  };
  const dataHoraBr = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return isNaN(d) ? dataBr(iso) : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const textoPotencia = (f) => {
    if (!f) return 'Sem cadastro de fibra no IXC';
    if (f.leituraRecente) return `${f.rx ?? '—'} / ${f.tx ?? '—'} dBm`;
    if (f.rxUltimo == null && f.txUltimo == null) return 'Sem leitura registrada no IXC';
    return `${f.rxUltimo ?? '—'} / ${f.txUltimo ?? '—'} dBm · leitura antiga (${dataHoraBr(f.dataLeitura)})`;
  };
  const textoOS = (o) => `<b>${esc(o.id)} · ${esc(o.assunto)}</b><br><small>${esc(o.statusTexto)} · aberta em ${esc(dataBr(o.abertura))}${o.diasAberta == null ? '' : o.diasAberta === 0 ? ' (hoje)' : ` (há ${o.diasAberta} dia${o.diasAberta === 1 ? '' : 's'})`}${o.agenda ? ` · agenda ${esc(dataBr(o.agenda))}` : ''}</small>`;
  const textoPagos = (fin) => fin.ultimosPagos.length
    ? fin.ultimosPagos.map((b) => `Venc. ${esc(dataBr(b.vencimento))}${b.dataPagamento ? ` · pago em ${esc(dataBr(b.dataPagamento))}` : ''}`).join('<br>')
    : 'Nenhum pagamento encontrado neste contrato';
  const textoSessoes = (l) => l?.desconexoes30d == null ? '—'
    : `${l.desconexoes30d} conexão(ões) PPPoE<br><small>Cada nova conexão indica que o equipamento caiu e reconectou (ou foi reiniciado)</small>`;
  const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const mascararDoc = (d) => {
    const x = String(d || '');
    const dig = x.replace(/\D/g, '');
    if (dig.length === 11) return `***.${dig.slice(3, 6)}.${dig.slice(6, 9)}-**`;
    if (dig.length === 14) return `**.***.${dig.slice(5, 8)}/${dig.slice(8, 12)}-**`;
    return '***';
  };
  const mascararNome = (n) => {
    const p = String(n || '').trim().split(/\s+/);
    return p.length > 1 ? `${p[0]} ${p.slice(1).map((x) => x[0] + '.').join(' ')}` : p[0] || '';
  };

  function guardar(chave, valor) { try { localStorage.setItem(chave, valor); } catch (e) { /* sem armazenamento */ } }
  function ler(chave) { try { return localStorage.getItem(chave); } catch (e) { return null; } }

  async function api(caminho) {
    const r = await fetch(caminho, { headers: { Accept: 'application/json' } });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dados.erro || `Erro ${r.status}`);
    return dados;
  }

  async function apiGravar(caminho, corpo) {
    const r = await fetch(caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1' }, body: JSON.stringify(corpo) });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dados.erro || `Erro ${r.status}`);
    return dados;
  }

  async function copiar(texto, botao) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch (e) {
      const t = document.createElement('textarea');
      t.value = texto; document.body.appendChild(t); t.select();
      document.execCommand('copy'); t.remove();
    }
    if (botao) {
      const antes = botao.textContent;
      botao.textContent = 'Copiado ✓';
      botao.classList.add('ok');
      setTimeout(() => { botao.textContent = antes; botao.classList.remove('ok'); }, 1400);
    }
  }

  // ---------- estado ----------
  function estadoInicial() {
    return {
      tarefa: null, lista: null, aut: null, hist: null, // tarefa null = menu inicial
      tela: 's01', historico: [], selecao: {}, checks: {}, campos: {},
      busca: '', clientes: null, cliente: null, contratos: null, contrato: null,
      identidadeValidada: false, resumo: null, carregando: false, erro: null,
      relato: '', produto: null, situacao: null, boletoId: null, pix: {}, registro: [],
      resultado: null, inicio: new Date(), finalizado: false,
    };
  }
  let st = estadoInicial();
  let modo = { modo: '...', ixcConfigurado: false };

  // ---------- rascunho (sobrevive ao F5) ----------
  // sessionStorage: fica só nesta aba e some quando ela é fechada, porque contém dados do cliente.
  const CHAVE_RASCUNHO = 'jms_rascunho';
  const VALIDADE_RASCUNHO = 12 * 3600 * 1000;
  let podeSalvar = false; // só depois de saber o modo e tentar recuperar o rascunho anterior
  let recuperado = false;

  // Muda quando o flows.js muda: as opções são guardadas pela posição e ficariam trocadas
  const versaoFluxo = (() => {
    const txt = JSON.stringify(FLUXO, (k, v) => (typeof v === 'function' ? String(v) : v));
    let h = 0;
    for (let i = 0; i < txt.length; i++) h = (h * 31 + txt.charCodeAt(i)) | 0;
    return h;
  })();

  function apagarRascunho() { try { sessionStorage.removeItem(CHAVE_RASCUNHO); } catch (e) { /* sem armazenamento */ } }

  function salvarRascunho() {
    if (!podeSalvar) return;
    if (st.tarefa !== 'atendimento' || (st.tela === 's01' && !st.historico.length)) return apagarRascunho();
    // Dados do IXC (resumo, Pix, lista da busca) não são guardados: são consultados de novo
    const { resumo, pix, clientes, lista, aut, carregando, erro, ...dados } = st;
    try {
      sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify({
        salvoEm: Date.now(), modo: modo.modo, versaoFluxo, tinhaResumo: !!resumo, dados,
      }));
    } catch (e) { /* sem armazenamento */ }
  }

  function recuperarRascunho() {
    let r = null;
    try { r = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO)); } catch (e) { /* inválido */ }
    if (!r) return;
    const valido = r.dados && r.modo === modo.modo && r.versaoFluxo === versaoFluxo
      && Date.now() - r.salvoEm < VALIDADE_RASCUNHO && FLUXO[r.dados.tela];
    if (!valido) return apagarRascunho();
    st = { ...estadoInicial(), ...r.dados, tarefa: 'atendimento' };
    if (st.cliente && !st.contratos) { st.cliente = null; st.identidadeValidada = false; } // recarregou no meio da busca
    recuperado = true;
    if (r.tinhaResumo && !st.finalizado) carregarResumo(false);
  }

  const tela = () => FLUXO[st.tela];
  const falaDe = (t) => {
    const txt = typeof t.fala === 'function' ? t.fala(st) : t.fala || '';
    return txt
      .replace(/\{atendente\}/g, ler('jms_atendente') || '[nome do atendente]')
      .replace(/\{primeiroNome\}/g, primeiroNome(st.cliente?.nome) || 'cliente')
      .replace(/\{nome\}/g, st.cliente?.nome || '[nome]');
  };

  // ---------- regras de avanço ----------
  function checksObrigatorios(t) { return t.checks && !t.checksOpcionais ? t.checks : []; }

  function podeAvancar() {
    const t = tela();
    if (st.carregando) return [false, 'Aguarde a consulta…'];
    if (t.tipo === 'identificacao') {
      if (!st.cliente) return [false, 'Localize o cadastro do cliente.'];
      if (!st.identidadeValidada) return [false, 'Valide a identidade antes de exibir dados.'];
      if (!st.contrato) return [false, 'Selecione o contrato.'];
      return [true, 'Identidade validada. Prossiga.'];
    }
    if (t.tipo === 'resumo' && !st.resumo) return [false, 'Aguarde a análise do contrato.'];
    if (t.tipo === 'motivo') {
      if (!st.relato.trim()) return [false, 'Descreva o relato do cliente.'];
      if (!st.produto) return [false, 'Selecione o produto relacionado.'];
    }
    if (t.tipo === 'segundaVia' && !st.boletoId) return [false, 'Selecione o boleto.'];
    if (t.opcoes && st.selecao[st.tela] == null) return [false, 'Selecione uma opção para seguir.'];
    const obrig = checksObrigatorios(t);
    const marcados = st.checks[st.tela] || [];
    if (obrig.length && obrig.some((_, i) => !marcados[i])) return [false, 'Conclua as verificações antes de avançar.'];
    return [true, t.tipo === 'resumo' ? 'Confira os dados e prossiga.' : 'Tudo certo. Pode avançar.'];
  }

  function proximaTela() {
    const t = tela();
    let next = t.next;
    if (t.opcoes) {
      const op = t.opcoes[st.selecao[st.tela]];
      next = op.next;
      if (t.salvarComo) st[t.salvarComo] = op.valor;
      if (op.resultado) st.resultado = op.resultado;
    }
    if (t.resultadoSugerido && !st.resultado) st.resultado = t.resultadoSugerido;
    return typeof next === 'function' ? next(st) : next;
  }

  function registrarPasso() {
    const t = tela();
    const passo = { num: t.num, titulo: t.titulo, escolha: null, campos: [], checks: [] };
    if (t.opcoes && st.selecao[st.tela] != null) passo.escolha = t.opcoes[st.selecao[st.tela]].label;
    (t.campos || []).forEach((c) => { const v = st.campos[c.id]; if (v) passo.campos.push(`${c.label}: ${v}`); });
    (t.checks || []).forEach((c, i) => { if ((st.checks[st.tela] || [])[i]) passo.checks.push(c); });
    if (t.tipo === 'motivo') passo.campos.push(`Produto: ${st.produto}`, `Relato: ${st.relato}`);
    if (t.tipo === 'segundaVia' && st.boletoId) passo.campos.push(`Boleto: ${st.boletoId}`);
    st.registro = st.registro.filter((p) => p.num !== t.num);
    st.registro.push(passo);
  }

  function avancar() {
    const [ok] = podeAvancar();
    if (!ok) return;
    registrarPasso();
    const t = tela();
    const next = proximaTela();
    if (t.tipo === 'finalizacao' && !next) {
      st.resultado = t.opcoes[st.selecao[st.tela]].label;
      st.textoFinal = textoResumo();
      st.finalizado = true;
      return render();
    }
    if (!next || !FLUXO[next]) {
      alert(`Esta opção aponta para uma tela que não existe (${next || 'sem destino'}). Avise o responsável pelo arquivo flows.js.`);
      return;
    }
    st.historico.push(st.tela);
    st.tela = next;
    if (FLUXO[next].tipo === 'finalizacao' && st.resultado) {
      const idx = FLUXO[next].opcoes.findIndex((o) => o.label === st.resultado);
      if (idx >= 0) st.selecao[next] = idx;
    }
    render();
    window.scrollTo(0, 0);
    carregarSeNecessario();
  }

  function voltar() {
    if (!st.historico.length) return irPara(null);
    st.tela = st.historico.pop();
    render();
  }

  // Abre uma tarefa do menu, sempre do zero (null = menu inicial)
  function irPara(tarefa) {
    st = estadoInicial();
    st.tarefa = tarefa;
    recuperado = false;
    apagarRascunho();
    if (tarefa === 'os' || tarefa === 'onus') carregarLista(); // já desenha a tela
    else render();
    window.scrollTo(0, 0);
  }

  const emAndamento = () => st.tarefa === 'atendimento' && !st.finalizado && st.historico.length > 0;
  function sairPara(tarefa) {
    if (!emAndamento() || confirm('Há um atendimento em andamento. Sair vai descartá-lo. Continuar?')) irPara(tarefa);
  }

  // ---------- carregamento de dados ----------
  async function carregarResumo(forcar) {
    if (!st.contrato) return;
    if (st.resumo && !forcar) return;
    const pedido = st;
    const idContrato = st.contrato.id;
    // Se o atendente trocou de contrato ou de atendimento durante a consulta, descarta a resposta
    const mudou = () => st !== pedido || st.contrato?.id !== idContrato;
    const descartar = () => { if (st === pedido) { st.carregando = false; render(); } };
    st.carregando = true; st.erro = null; render();
    try {
      const resumo = await api(`/api/contratos/${idContrato}/resumo`);
      if (mudou()) return descartar();
      st.resumo = resumo;
      // pré-seleciona a sugestão do diagnóstico
      const idx = FLUXO.s06.opcoes.findIndex((o) => o.valor === st.resumo.diagnostico.sugestao);
      if (idx >= 0 && st.selecao.s06 == null) st.selecao.s06 = idx;
    } catch (e) {
      if (mudou()) return descartar();
      st.erro = e.message;
    }
    st.carregando = false; render();
  }

  async function carregarLista(mudancas = {}) {
    const pedido = st;
    const lista = { status: '', ordem: 'asc', pagina: 1, dados: null, ...st.lista, ...mudancas, erro: null, carregando: true };
    st.lista = lista;
    render();
    try {
      const q = new URLSearchParams({ status: lista.status, ordem: lista.ordem, pagina: lista.pagina });
      lista.dados = await api(st.tarefa === 'onus' ? '/api/onus' : `/api/os?${q}`);
      lista.atualizadoEm = new Date();
      lista.falhou = null;
      lista.novas = new Set();
    } catch (e) { lista.dados = null; lista.erro = e.message; }
    lista.carregando = false;
    if (st === pedido && st.lista === lista) render(); // ignora resposta de filtro antigo
  }

  // ---------- ONUs: atualização automática ----------
  const chaveOnu = (o) => `${o.idOlt}|${o.serial}`;
  const TITULO = document.title;
  const avisarNoTitulo = () => {
    const n = st.tarefa === 'onus' ? st.lista?.novas?.size || 0 : 0;
    document.title = n && document.hidden ? `(${n}) ONU nova · ${TITULO}` : TITULO;
  };

  // Atualiza sem redesenhar a tela inteira: o filtro e o cursor ficam como estão
  async function atualizarOnus() {
    const l = st.lista;
    if (st.tarefa !== 'onus' || st.aut || !l?.dados || l.carregando || l.auto === false) return;
    const antes = new Set(l.dados.onus.map(chaveOnu));
    let dados = null;
    try { dados = await api('/api/onus'); } catch (e) { l.falhou = e.message; }
    if (st.lista !== l) return;
    if (dados) {
      const agora = dados.onus.map(chaveOnu);
      l.novas = new Set(agora.filter((k) => !antes.has(k) || l.novas.has(k)));
      Object.assign(l, { dados, atualizadoEm: new Date(), falhou: null });
    }
    avisarNoTitulo();
    if (!st.aut) desenharOnus();
  }
  setInterval(atualizarOnus, 60000);
  document.addEventListener('visibilitychange', avisarNoTitulo);

  function desenharOnus() {
    const alvo = app.querySelector('#lista-onus');
    if (alvo) alvo.innerHTML = listaOnus();
    const seletor = app.querySelector('[data-acao="onu-olt"]');
    if (seletor && seletor.options.length !== oltsDaLista().length + 1) seletor.innerHTML = opcoesOlt();
  }

  function carregarSeNecessario() {
    const t = tela();
    if (['resumo', 'diagnostico', 'semConexao', 'quedas', 'financeiro', 'financeiroInfo', 'segundaVia'].includes(t.tipo)) carregarResumo(false);
  }

  async function buscarCliente() {
    const termo = st.busca.trim();
    if (!termo) return;
    Object.assign(st, { carregando: true, erro: null, clientes: null, cliente: null, contratos: null, contrato: null, identidadeValidada: false, resumo: null });
    render();
    try {
      const r = await api(`/api/clientes?busca=${encodeURIComponent(termo)}`);
      st.clientes = r.clientes;
      if (r.clientes.length === 1) await selecionarCliente(0, false);
    } catch (e) { st.erro = e.message; }
    st.carregando = false; render();
  }

  async function selecionarCliente(i, renderizar = true) {
    st.cliente = st.clientes[i];
    st.contratos = null; st.contrato = null; st.resumo = null; st.identidadeValidada = false;
    if (renderizar) { st.carregando = true; render(); }
    try {
      const r = await api(`/api/clientes/${st.cliente.id}/contratos`);
      st.contratos = r.contratos;
      if (r.contratos.length === 1) st.contrato = r.contratos[0];
    } catch (e) { st.erro = e.message; }
    if (renderizar) { st.carregando = false; render(); }
  }

  async function pegarPix(id, botao) {
    try {
      if (!st.pix[id]) {
        botao.textContent = 'Gerando…';
        st.pix[id] = (await api(`/api/boletos/${id}/pix`)).copiaECola;
      }
      await copiar(st.pix[id], botao);
      setTimeout(render, 1500);
    } catch (e) {
      botao.textContent = 'Copiar Pix';
      alert('Não foi possível obter o Pix: ' + e.message);
    }
  }

  // ---------- componentes ----------
  function linhas(rows) {
    return `<dl class="linhas">${rows.map(([k, v, cls]) => `<div><dt>${esc(k)}</dt><dd class="${cls || ''}">${v}</dd></div>`).join('')}</dl>`;
  }

  function opcoesHtml(t, chave = st.tela, sugerida = null) {
    if (!t.opcoes) return '';
    return `<div class="painel"><h3>${esc(t.opcoesTitulo || 'Opções')}</h3><div class="opcoes ${t.opcoes.length > 6 ? 'duas' : ''}">
      ${t.opcoes.map((o, i) => `
        <button class="opcao ${st.selecao[chave] === i ? 'sel' : ''}" data-acao="opcao" data-i="${i}">
          <span class="radio"></span>
          <span><b>${esc(o.label)}</b>${sugerida === o.valor ? ' <em class="selo">Sugestão automática</em>' : ''}<small>${esc(o.desc || '')}</small></span>
        </button>`).join('')}
    </div></div>`;
  }

  function checksHtml(t) {
    if (!t.checks) return '';
    const m = st.checks[st.tela] || [];
    return `<div class="painel"><h3>${t.checksOpcionais ? 'Verificar e ajustar se necessário' : 'Verificações'}</h3>
      ${t.checks.map((c, i) => `<label class="check"><input type="checkbox" data-acao="check" data-i="${i}" ${m[i] ? 'checked' : ''}> ${esc(c)}</label>`).join('')}
    </div>`;
  }

  function camposHtml(t) {
    if (!t.campos) return '';
    return `<div class="painel"><h3>Registro</h3>
      ${t.campos.map((c) => `<label class="campo"><span>${esc(c.label)}</span>
        <input type="text" data-acao="campo" data-id="${c.id}" value="${esc(st.campos[c.id] || '')}" placeholder="${esc(c.placeholder || '')}"></label>`).join('')}
    </div>`;
  }

  function avisoHtml(t) {
    return t.aviso ? `<div class="aviso">${esc(t.aviso)}</div>` : '';
  }

  function infoHtml(t) {
    if (!t.info) return '';
    const rows = typeof t.info === 'function' ? t.info(st) : t.info;
    return `<div class="painel"><h3>Dados</h3>${linhas(rows.map(([k, v]) => [k, esc(v)]))}</div>`;
  }

  function carregandoHtml(msg = 'Consultando o IXC…') {
    return `<div class="painel carregando"><span class="spin"></span> ${esc(msg)}</div>`;
  }

  function erroHtml() {
    return st.erro ? `<div class="erro"><b>Erro na consulta:</b> ${esc(st.erro)}</div>` : '';
  }

  function avisosResumo() {
    const a = st.resumo?.avisos || [];
    return a.length ? `<div class="aviso">Algumas consultas falharam e os dados podem estar incompletos:<br>${a.map(esc).join('<br>')}</div>` : '';
  }

  // ---------- painéis com dados do IXC ----------
  function painelContrato() {
    const r = st.resumo; const c = r.contrato;
    const login = r.conexao[0];
    const fin = r.financeiro;
    const rx = login?.fibra?.rx;
    const corRx = login?.fibra?.status || '';
    return `
      <div class="painel"><h3>Resumo do contrato <button class="mini" data-acao="atualizar">↻ Atualizar dados</button></h3>
        ${linhas([
          ['Contrato', esc(`${c.id} · ${c.plano}`)],
          ['Status do contrato', esc(c.statusTexto), c.status === 'A' ? 'bom' : 'atencao'],
          ['Status de acesso', esc(c.statusInternetTexto), c.statusInternet === 'A' ? 'bom' : 'ruim'],
          ['Tempo de contrato', c.mesesDeContrato != null ? `${c.mesesDeContrato} meses` : '—'],
          ['Endereço', esc(c.endereco || '—')],
        ])}
      </div>
      <div class="painel"><h3>Financeiro e conexão</h3>
        ${linhas([
          ['Boletos em aberto', `${fin.abertos.length}${fin.vencidos.length ? ` · <b>${fin.vencidos.length} vencido(s)</b>` : ''}`, fin.vencidos.length ? 'ruim' : 'bom'],
          ['Últimos pagamentos', textoPagos(fin)],
          ['Conexão / login', login ? `${login.online ? 'Online' : 'Offline'} · ${esc(login.login)}` : 'Sem login vinculado', login?.online ? 'bom' : 'ruim'],
          ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra)), corRx],
          ['Data da leitura óptica', esc(login?.fibra?.dataLeitura ? dataHoraBr(login.fibra.dataLeitura) : 'Não informada pelo IXC')],
          ['Conexões nos últimos 30 dias', textoSessoes(login), login?.desconexoes30d > 20 ? 'ruim' : ''],
          ['OS em andamento', r.os.length ? r.os.map(textoOS).join('<br>') : 'Nenhuma', r.os.length ? 'atencao' : ''],
        ])}
      </div>`;
  }

  function painelConsultas() {
    const r = st.resumo; const login = r.conexao[0];
    return `<div class="painel"><h3>Consultas automáticas <button class="mini" data-acao="atualizar">↻</button></h3>
      ${linhas([
        ['Ocorrência na região', 'Verificar no IXC (etapa 2)', 'atencao'],
        ['Status financeiro', r.financeiro.vencidos.length ? `${r.financeiro.vencidos.length} vencido(s)` : 'Em dia', r.financeiro.vencidos.length ? 'ruim' : 'bom'],
        ['Acesso', esc(r.contrato.statusInternetTexto), r.contrato.statusInternet === 'A' ? 'bom' : 'ruim'],
        ['Sessão PPPoE', login ? (login.online ? 'Online' : 'Offline') : '—', login?.online ? 'bom' : 'ruim'],
        ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra)), login?.fibra?.status || ''],
        ['Causa da última queda (ONU)', esc(login?.fibra?.classificacaoQueda?.texto || 'Não informada pelo IXC')],
        ['Conexões nos últimos 30 dias', textoSessoes(login)],
        ['OS em andamento', r.os.length ? r.os.map(textoOS).join('<br>') : 'Nenhuma', r.os.length ? 'atencao' : ''],
      ])}
      <p class="motivo-diag"><b>Leitura do sistema:</b> ${esc(r.diagnostico.motivo)}</p>
      ${r.diagnostico.alertas.map((a) => `<p class="alerta">⚠ ${esc(a)}</p>`).join('')}
    </div>`;
  }

  function painelUltimoEvento() {
    const login = st.resumo.conexao[0];
    const ev = login?.ultimosEventos?.[0];
    return `<div class="painel"><h3>Último evento detectado</h3>
      ${linhas([
        ['Conexão', login ? (login.online ? 'Online' : 'Offline') : '—', login?.online ? 'bom' : 'ruim'],
        ['Última desconexão', esc(dataBr(login?.ultimaDesconexao || ev?.fim))],
        ['Motivo na ONU', esc(login?.fibra?.classificacaoQueda?.texto || 'Não informado pelo IXC'), login?.fibra?.classificacaoQueda ? 'ruim' : ''],
        ['Causa da sessão (RADIUS)', esc(ev?.causa || '—')],
        ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra))],
      ])}
    </div>`;
  }

  function painelQuedas() {
    const login = st.resumo.conexao[0];
    const evs = login?.ultimosEventos || [];
    return `<div class="painel"><h3>Histórico de conexão</h3>
      ${linhas([
        ['Conexões nos últimos 30 dias', textoSessoes(login)],
        ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra))],
      ])}
      <table class="tabela"><thead><tr><th>Início</th><th>Fim</th><th>Causa</th></tr></thead><tbody>
        ${evs.length ? evs.map((e) => `<tr><td>${esc(dataBr(e.inicio))}</td><td>${esc(dataBr(e.fim))}</td><td>${esc(e.causa)}</td></tr>`).join('') : '<tr><td colspan="3">Sem registros</td></tr>'}
      </tbody></table>
      <p class="dica">Lost-Carrier: perda de comunicação · User-Request: sessão encerrada pelo equipamento · Cruze os horários com o relato.</p>
    </div>`;
  }

  function tabelaBoletos(selecionavel, comRadio = selecionavel) {
    const fin = st.resumo.financeiro;
    if (!fin.abertos.length) return '<p class="dica">Nenhum boleto em aberto.</p>';
    return `<table class="tabela"><thead><tr>${comRadio ? '<th></th>' : ''}<th>Vencimento</th><th>Valor</th><th>Situação</th>${selecionavel ? '<th>Ações</th>' : ''}</tr></thead><tbody>
      ${fin.abertos.map((b) => `<tr class="${st.boletoId === b.id ? 'sel' : ''}">
        ${comRadio ? `<td><input type="radio" name="boleto" data-acao="boleto" data-id="${esc(b.id)}" ${st.boletoId === b.id ? 'checked' : ''}></td>` : ''}
        <td>${esc(dataBr(b.vencimento))}</td><td>${brl(b.valorAberto)}</td>
        <td class="${b.statusTexto === 'Vencido' ? 'ruim' : ''}">${esc(b.statusTexto)}</td>
        ${selecionavel ? `<td class="acoes">
          <button class="mini" data-acao="pix" data-id="${esc(b.id)}">${st.pix[b.id] ? 'Copiar Pix' : 'Gerar e copiar Pix'}</button>
          ${b.linhaDigitavel ? `<button class="mini" data-acao="copiar-texto" data-texto="${esc(b.linhaDigitavel)}">Copiar linha digitável</button>` : ''}
          <a class="mini" href="/api/boletos/${esc(b.id)}/pdf" target="_blank" rel="noopener">Abrir PDF</a>
        </td>` : ''}
      </tr>`).join('')}
    </tbody></table>`;
  }

  function painelFinanceiro() {
    const r = st.resumo; const fin = r.financeiro;
    const antigo = fin.abertos[0];
    return `<div class="painel"><h3>Consulta financeira <button class="mini" data-acao="atualizar">↻</button></h3>
      ${linhas([
        ['Boletos em aberto', String(fin.abertos.length), fin.vencidos.length ? 'ruim' : ''],
        ['Fatura mais antiga', antigo ? `${dataBr(antigo.vencimento)} · ${brl(antigo.valorAberto)}` : '—'],
        ['Situação do serviço', esc(r.contrato.statusInternetTexto), r.contrato.statusInternet === 'A' ? 'bom' : 'ruim'],
      ])}
      ${tabelaBoletos(false)}
    </div>`;
  }

  // ---------- corpo de cada tipo de tela ----------
  function corpo(t) {
    const precisaResumo = ['resumo', 'diagnostico', 'semConexao', 'quedas', 'financeiro', 'financeiroInfo', 'segundaVia'].includes(t.tipo);
    if (precisaResumo && !st.resumo) {
      return st.carregando || !st.erro ? carregandoHtml('Consultando contrato, conexão e financeiro no IXC…') : erroHtml() + `<button class="mini" data-acao="atualizar">Tentar novamente</button>`;
    }

    switch (t.tipo) {
      case 'identificacao': return corpoIdentificacao();
      case 'resumo': return `${avisosResumo()}<div class="grade">${painelContrato()}</div>`;
      case 'motivo': return corpoMotivo(t);
      case 'diagnostico': return `${avisosResumo()}<div class="grade">${painelConsultas()}${opcoesHtml(t, st.tela, st.resumo.diagnostico.sugestao)}</div>`;
      case 'semConexao': return `<div class="grade">${painelUltimoEvento()}${opcoesHtml(t)}</div>`;
      case 'quedas': return `<div class="grade">${painelQuedas()}${opcoesHtml(t)}</div>`;
      case 'financeiro': return `<div class="grade">${painelFinanceiro()}${opcoesHtml(t)}</div>`;
      case 'financeiroInfo': return `<div class="grade">${painelFinanceiro()}<div>${camposHtml(t)}${opcoesHtml(t)}</div></div>`;
      case 'segundaVia': return `<div class="grade"><div class="painel"><h3>Selecionar e enviar</h3>${tabelaBoletos(true)}
          <p class="dica">O Pix e a linha digitável vão para a área de transferência — cole na conversa do Opa.</p></div>${checksHtml(t)}</div>`;
      case 'finalizacao': return corpoFinalizacao(t);
      default: {
        const esquerda = [infoHtml(t), camposHtml(t), checksHtml(t)].filter(Boolean).join('');
        const direita = opcoesHtml(t);
        return `${avisoHtml(t)}<div class="grade">${esquerda ? `<div>${esquerda}</div>` : ''}${direita || ''}</div>`;
      }
    }
  }

  function corpoIdentificacao() {
    const val = st.identidadeValidada;
    let html = `<div class="grade"><div class="painel"><h3>Localizar cadastro</h3>
      <form class="busca" data-acao="buscar">
        <input type="text" id="busca" placeholder="CPF, CNPJ ou nº do contrato" value="${esc(st.busca)}" autocomplete="off">
        <button class="primario" type="submit">Buscar</button>
      </form>
      ${erroHtml()}`;

    if (st.carregando && !st.cliente) html += carregandoHtml();
    if (st.clientes && !st.clientes.length) html += '<p class="dica">Nenhum cadastro encontrado. Confira o documento ou tente o número do contrato.</p>';
    if (st.clientes && st.clientes.length > 1 && !st.cliente) {
      html += `<div class="opcoes">${st.clientes.map((c, i) => `<button class="opcao" data-acao="cliente" data-i="${i}"><span class="radio"></span><span><b>${esc(mascararNome(c.nome))}</b><small>${esc(mascararDoc(c.documento))}</small></span></button>`).join('')}</div>`;
    }
    if (st.cliente) {
      const c = st.cliente;
      html += linhas([
        ['CPF/CNPJ', esc(val ? c.documento : mascararDoc(c.documento))],
        ['Nome', esc(val ? c.nome : mascararNome(c.nome))],
        ['Telefone', esc(val ? c.telefone || '—' : '•••••')],
        ['Endereço', esc(val ? `${c.endereco}${c.bairro ? ' — ' + c.bairro : ''}` : '•••••')],
      ]);
      html += `<label class="check destaque"><input type="checkbox" data-acao="validar" ${val ? 'checked' : ''}> ${st.tarefa === 'consulta' ? 'Identidade validada com o cliente, ou consulta interna sem cliente na linha' : 'Identidade do solicitante validada (nome + documento conferidos com o cliente)'}</label>`;
    }
    html += '</div>';

    if (st.cliente) {
      html += '<div class="painel"><h3>Selecionar contrato</h3>';
      if (!val) html += '<p class="dica">Os contratos aparecem depois da validação de identidade.</p>';
      else if (!st.contratos) html += carregandoHtml();
      else if (!st.contratos.length) html += '<p class="dica">Nenhum contrato encontrado para este cliente.</p>';
      else {
        html += `<div class="opcoes">${st.contratos.map((ct) => `
          <button class="opcao ${st.contrato?.id === ct.id ? 'sel' : ''}" data-acao="contrato" data-id="${esc(ct.id)}">
            <span class="radio"></span><span><b>${esc(ct.id)} · ${esc(ct.plano)}</b>
            <small>${esc(ct.endereco)} · ${esc(ct.statusTexto)} · acesso ${esc(ct.statusInternetTexto.toLowerCase())}</small></span>
          </button>`).join('')}</div>`;
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  function corpoMotivo(t) {
    return `<div class="grade"><div>
        <div class="painel"><h3>Relato do cliente <small>obrigatório</small></h3>
          <textarea data-acao="relato" rows="4" placeholder="Ex.: A internet fica lenta à noite.">${esc(st.relato)}</textarea>
        </div>
        <div class="painel"><h3>Produto relacionado</h3><div class="opcoes duas">
          ${t.produtos.map((p) => `<button class="opcao ${st.produto === p.label ? 'sel' : ''}" data-acao="produto" data-v="${esc(p.label)}"><span class="radio"></span><span><b>${esc(p.label)}</b><small>${esc(p.desc)}</small></span></button>`).join('')}
        </div></div>
      </div>${opcoesHtml(t)}</div>`;
  }

  function textoResumo() {
    if (st.finalizado && st.textoFinal) return st.textoFinal; // congelado ao finalizar
    const agora = new Date();
    const linhasTxt = [
      `ATENDIMENTO GUIADO JMS — ${agora.toLocaleDateString('pt-BR')} ${agora.toLocaleTimeString('pt-BR').slice(0, 5)}`,
      `Atendente: ${ler('jms_atendente') || '—'}`,
    ];
    if (st.cliente) linhasTxt.push(`Cliente: ${st.cliente.nome} (${st.cliente.documento}) · ID ${st.cliente.id}`);
    if (st.contrato) linhasTxt.push(`Contrato: ${st.contrato.id} · ${st.contrato.plano}`);
    const d = st.resumo?.diagnostico;
    if (d) linhasTxt.push(`Leitura automática: ${d.motivo}${d.alertas.length ? ' · ' + d.alertas.join(' · ') : ''}`);
    linhasTxt.push('', 'Etapas:');
    st.registro.filter((p) => p.num !== '46').forEach((p) => {
      linhasTxt.push(`- [${p.num}] ${p.titulo}${p.escolha ? ' → ' + p.escolha : ''}`);
      p.campos.forEach((c) => linhasTxt.push(`    ${c}`));
      p.checks.forEach((c) => linhasTxt.push(`    ✓ ${c}`));
    });
    const sel = st.selecao.s46 != null ? FLUXO.s46.opcoes[st.selecao.s46].label : st.resultado;
    linhasTxt.push('', `Resultado: ${sel || '—'}`);
    return linhasTxt.join('\n');
  }

  function corpoFinalizacao(t) {
    return `<div class="grade"><div class="painel"><h3>Resumo do atendimento <button class="mini" data-acao="copiar-resumo">Copiar resumo</button></h3>
        <pre class="resumo-txt">${esc(textoResumo())}</pre>
        <p class="dica">Cole este resumo no atendimento do Opa e no IXC. O registro automático entra na etapa 2.</p>
      </div><div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  // ---------- menu inicial e tarefas ----------
  function telaMenu() {
    return `<main class="conteudo">${avisosGerais()}
      <div class="titulo"><h1>O que você precisa fazer?</h1></div>
      <div class="menu">${MENU.map((m) => `
        <button class="cartao ${m.destaque ? 'destaque' : ''}" data-acao="tarefa" data-t="${esc(m.tarefa)}">
          <b>${esc(m.label)}</b><small>${esc(m.desc || '')}</small></button>`).join('')}
      </div></main>`;
  }

  function corpoTarefaCliente() {
    let html = corpoIdentificacao();
    if (!st.contrato || !st.identidadeValidada) return html;
    if (st.resumo) {
      html += avisosResumo() + (st.tarefa === 'boletos'
        ? `<div class="painel"><h3>Boletos em aberto · contrato ${esc(st.contrato.id)} <button class="mini" data-acao="atualizar">↻ Atualizar</button></h3>${tabelaBoletos(true, false)}</div>`
        : `<div class="grade">${painelContrato()}</div>`);
    } else if (st.carregando) html += carregandoHtml('Consultando o contrato no IXC…');
    else html += '<div><button class="mini" data-acao="atualizar">Tentar novamente</button></div>';
    return `<div class="pilha">${html}</div>`;
  }

  function corpoOs() {
    const l = st.lista; const d = l.dados;
    const ultima = d ? Math.max(1, Math.ceil(d.total / d.porPagina)) : 1;
    const op = (v, texto, atual) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(texto)}</option>`;
    return `<div class="painel"><h3>${d ? `${d.total} OS em aberto` : 'OS em aberto'} <button class="mini" data-acao="recarregar-lista">↻ Atualizar</button></h3>
      <div class="filtros">
        <label>Status <select data-acao="os-status">${op('', 'Todos', l.status)}${(d?.status || []).map((x) => op(x.valor, x.texto, l.status)).join('')}</select></label>
        <label>Ordem <select data-acao="os-ordem">${op('asc', 'Mais antigas primeiro', l.ordem)}${op('desc', 'Mais recentes primeiro', l.ordem)}</select></label>
      </div>
      ${listaEstado()}
      ${d && !d.os.length ? '<p class="dica">Nenhuma OS com este filtro.</p>' : ''}
      ${d && d.os.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>OS</th><th>Assunto</th><th>Status</th><th>Aberta em</th><th>Dias</th><th>Agenda</th><th>ID do cliente</th></tr></thead><tbody>
        ${d.os.map((o) => `<tr><td><b>${esc(o.id)}</b></td><td>${esc(o.assunto)}</td><td>${esc(o.statusTexto)}</td><td>${esc(dataBr(o.abertura))}</td>
          <td>${o.diasAberta ?? '—'}</td><td>${esc(dataBr(o.agenda))}</td><td>${esc(o.idCliente || '—')}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="paginas"><button class="mini" data-acao="pagina" data-p="${l.pagina - 1}" ${l.pagina <= 1 ? 'disabled' : ''}>← Anterior</button>
        Página ${l.pagina} de ${ultima}
        <button class="mini" data-acao="pagina" data-p="${l.pagina + 1}" ${l.pagina >= ultima ? 'disabled' : ''}>Próxima →</button></div>` : ''}
    </div>`;
  }

  // ---------- formulário de autorização (só leitura: ainda não grava) ----------
  async function abrirAutorizacao(id) {
    const onu = st.lista.dados.onus.find((o) => String(o.id) === id);
    const aut = { onu, opcoes: null, erro: null, vlan: '', perfil: '', textoCaixa: '', caixa: null, achadas: null, porta: '', ocupadas: null, verPortas: false, editar: false, projetoManual: '', textoLogin: '', login: null, logins: null, conferir: false, passos: [], final: null, gravando: 0, confirma: '', erroLiberar: '' };
    st.aut = aut;
    render();
    window.scrollTo(0, 0);
    try {
      aut.opcoes = await api(`/api/onus/opcoes?${new URLSearchParams({ olt: onu.idOlt, pon: onu.pon })}`);
      if (!aut.vlan) aut.vlan = aut.opcoes.vlans[0]?.valor || vlanDaOlt(onu.olt);
    } catch (e) { aut.erro = e.message; }
    if (st.aut === aut) render();
  }

  const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  // Procura pelo código do IXC, pelo nome ou por um número inteiro dentro do nome (138 não acha 1380)
  function filtrarCaixas(lista, texto) {
    const t = semAcento(texto);
    const numero = /^\d+$/.test(t);
    const igual = lista.filter((c) => semAcento(c.nome) === t);
    if (igual.length) return igual;
    return lista.filter((c) => c.id === t || (numero
      ? (c.nome.match(/\d+/g) || []).some((n) => Number(n) === Number(t))
      : semAcento(c.nome).includes(t)));
  }

  // Ignora traço, espaço e acento: "cb01sp01" acha "CB01-SP01"
  const compacto = (t) => semAcento(t).replace(/[^a-z0-9]/g, '');
  const MAX_SUGESTOES = 12;
  let esperaCaixa = null;

  function sugerirCaixas(lista, texto) {
    const t = compacto(texto);
    if (!t) return [];
    return lista.filter((c) => c.id.startsWith(t) || compacto(c.nome).includes(t))
      .sort((x, y) => compacto(y.nome).startsWith(t) - compacto(x.nome).startsWith(t) || x.nome.localeCompare(y.nome, 'pt-BR', { numeric: true }));
  }

  // Desenha só a lista, sem redesenhar a tela, para não tirar o cursor do campo
  function mostrarSugestoes(tipo, lista, aviso = '', total = lista.length) {
    const alvo = app.querySelector(`.sugestoes[data-tipo="${tipo}"]`);
    if (!alvo) return;
    const itens = lista.slice(0, MAX_SUGESTOES);
    Object.assign(st.aut, { sugestoes: itens, marcada: -1 });
    alvo.innerHTML = itens.map((c) => `<button type="button" class="sugestao" role="option" tabindex="-1" data-acao="aut-sugestao" data-id="${esc(c.id)}"><b>${esc(c.nome || c.login)}</b><small>${tipo === 'caixa' ? 'código' : 'ID'} ${esc(c.id)}</small></button>`).join('')
      + (total > itens.length && itens.length ? `<p>Mais ${total - itens.length}. Continue digitando para filtrar.</p>` : '') + (aviso ? `<p>${esc(aviso)}</p>` : '');
    alvo.hidden = !alvo.innerHTML;
  }
  const esconderSugestoes = () => { clearTimeout(esperaLogin); mostrarSugestoes('login', []); mostrarSugestoes('caixa', []); };

  function escolherSugestao(item) {
    if (item.login) buscarLogin(item.login, item.id); else escolherCaixa(item);
  }

  let esperaLogin = null;
  function digitandoLogin() {
    const { aut } = st;
    const texto = aut.textoLogin.trim();
    clearTimeout(esperaLogin);
    app.querySelector('.login-achado')?.remove();
    if (texto.length < 3) return mostrarSugestoes('login', []);
    esperaLogin = setTimeout(async () => {
      let r;
      try { r = await api(`/api/logins?sugerir=1&busca=${encodeURIComponent(texto)}`); } catch (e) { r = { opcoes: [], erro: e.message }; }
      const atual = st.aut === aut && aut.textoLogin.trim() === texto && !aut.login && aut.logins !== 'buscando';
      if (atual) mostrarSugestoes('login', r.opcoes, r.erro || (r.opcoes.length ? '' : 'Nenhum login com esse texto.'), r.total);
    }, 300);
  }

  function digitandoCaixa() {
    const { aut } = st;
    const texto = aut.textoCaixa.trim();
    clearTimeout(esperaCaixa);
    app.querySelector('.caixa-achada')?.remove();
    const lista = sugerirCaixas(aut.opcoes.caixas, texto);
    if (lista.length || texto.length < 2) return mostrarSugestoes('caixa', lista);
    // Nada nesta OLT: procura nas outras, depois de uma pausa na digitação
    mostrarSugestoes('caixa', [], 'Procurando…');
    esperaCaixa = setTimeout(async () => {
      let achadas = []; let aviso = 'Nenhuma caixa com esse nome.';
      try { ({ caixas: achadas } = await api(`/api/caixas?busca=${encodeURIComponent(texto)}`)); } catch (e) { aviso = e.message; }
      if (st.aut === aut && aut.textoCaixa.trim() === texto && !aut.caixa) mostrarSugestoes('caixa', achadas, achadas.length ? '' : aviso);
    }, 350);
  }

  function marcarSugestao(passo) {
    const itens = [...app.querySelectorAll('.sugestao')];
    if (!itens.length) return;
    st.aut.marcada = (st.aut.marcada + passo + itens.length + (st.aut.marcada < 0 && passo < 0 ? 1 : 0)) % itens.length;
    itens.forEach((b, i) => { b.classList.toggle('marcada', i === st.aut.marcada); b.setAttribute('aria-selected', i === st.aut.marcada); });
    itens[st.aut.marcada].scrollIntoView({ block: 'nearest' });
  }

  async function digitarCaixa(texto) {
    clearTimeout(esperaCaixa);
    const { aut } = st;
    Object.assign(aut, { textoCaixa: texto, caixa: null, achadas: null, ocupadas: null, conferir: false });
    if (!texto) return render();
    let achadas = filtrarCaixas(aut.opcoes.caixas, texto);
    if (!achadas.length) {
      aut.achadas = 'buscando';
      render();
      try { achadas = filtrarCaixas((await api(`/api/caixas?busca=${encodeURIComponent(texto)}`)).caixas, texto); } catch (e) { achadas = { erro: e.message }; }
      if (st.aut !== aut || aut.textoCaixa !== texto) return;
    }
    aut.achadas = achadas;
    if (achadas.length === 1) return escolherCaixa(achadas[0]);
    render();
  }

  async function escolherCaixa(caixa) {
    const { aut } = st;
    Object.assign(aut, { caixa, textoCaixa: caixa.nome, achadas: null, ocupadas: null, conferir: false });
    render();
    let ocupadas;
    try { ({ ocupadas } = await api(`/api/caixas/${caixa.id}/portas`)); } catch (e) { ocupadas = { erro: e.message }; }
    if (st.aut === aut && aut.caixa === caixa) { aut.ocupadas = ocupadas; render(); }
  }

  const nomeVlan = (v) => { const x = VLANS.find((r) => r.vlan === String(v)); return x ? `${v} · ${x.regiao}` : String(v); };
  // VLAN pelo número no começo do nome da OLT (ex.: "3° OLT ... OSASCO" → OLT 3)
  const vlanDaOlt = (olt) => VLANS.find((r) => r.olt === Number(/^\s*(\d+)/.exec(olt)?.[1]))?.vlan || '';
  const nomeProjeto = (id) => st.aut.opcoes.projetos.find((x) => x.id === id)?.nome || `Projeto #${id}`;

  // Projeto preenchido sozinho: cadastro do login, depois a caixa, depois o mais usado na PON
  function projetoAtual() {
    const a = st.aut;
    if (a.projetoManual) return { id: a.projetoManual, origem: 'escolhido à mão' };
    const doLogin = a.login?.atual?.idProjeto;
    if (doLogin) return { id: doLogin, origem: 'preenchido pelo cadastro atual deste login' };
    if (a.caixa?.idProjeto) return { id: a.caixa.idProjeto, origem: 'preenchido pela caixa' };
    if (a.opcoes.projetoDaPon) return { id: a.opcoes.projetoDaPon, origem: 'preenchido pelo mais usado nesta PON' };
    return { id: '', origem: 'sem sugestão, escolha na lista' };
  }

  // Login PPPoE: sem termo, usa o id escolhido na lista
  async function buscarLogin(texto, id) {
    clearTimeout(esperaLogin);
    const { aut } = st;
    Object.assign(aut, { textoLogin: texto, login: null, logins: 'buscando', projetoManual: '', conferir: false });
    render();
    let r;
    try { r = await api(id ? `/api/logins/${id}` : `/api/logins?busca=${encodeURIComponent(texto)}`); } catch (e) { r = { erro: e.message }; }
    if (st.aut !== aut || aut.textoLogin !== texto) return;
    if (r.login) Object.assign(aut, { login: r.login, textoLogin: r.login.login, logins: null });
    else aut.logins = r;
    render();
  }

  const ocupantes = (n) => (Array.isArray(st.aut.ocupadas) ? st.aut.ocupadas.filter((x) => Number(x.porta) === Number(n)) : []);
  const portaDeOutro = (n) => ocupantes(n).some((x) => !(st.aut.login && x.idLogin === st.aut.login.id));

  function tabelaPortas() {
    const a = st.aut; const cx = a.caixa;
    // Mostra também portas ocupadas acima da capacidade cadastrada
    const total = Math.max(cx.capacidade || 16, ...a.ocupadas.map((x) => Number(x.porta) || 0));
    const portas = Array.from({ length: total }, (_, i) => String(i + 1));
    const vagas = portas.filter((n) => !ocupantes(n).length).length;
    const linha = (n, x) => {
      const bloqueada = portaDeOutro(n);
      const selo = !x ? '<span class="situacao vaga">✓ Disponível</span>' : bloqueada ? '<span class="situacao ocupada">✕ Indisponível</span>' : '<span class="situacao propria">Deste login</span>';
      return `<tr class="${a.porta === n && !bloqueada ? 'sel' : ''}"><td><b>${n}</b></td><td>${selo}</td><td>${esc(x?.idContrato || '')}</td><td>${esc(x?.statusContrato || '')}</td>
        <td>${esc(x?.idLogin || '')}</td><td>${esc(x?.login || '')}</td><td>${esc(x ? x.onu || 'sem ONU' : '')}</td>
        <td>${bloqueada ? '' : `<button class="mini ${a.porta === n ? 'ok' : ''}" data-acao="aut-porta" data-p="${n}">${a.porta === n ? 'Selecionada ✓' : 'Selecionar'}</button>`}</td></tr>`;
    };
    return `<p class="vagas"><b>${vagas} de ${total}</b> portas vagas em ${esc(cx.nome)}</p>
      <div class="rolagem"><table class="tabela portas"><thead><tr><th>Porta</th><th>Status</th><th>ID contrato</th><th>Status contrato</th><th>ID login</th><th>Login</th><th>ONU</th><th></th></tr></thead><tbody>
      ${portas.map((n) => (ocupantes(n).length ? ocupantes(n).map((x) => linha(n, x)).join('') : linha(n, null))).join('')}</tbody></table></div>
      ${cx.capacidade ? '' : '<p class="dica">O IXC não informa a capacidade desta caixa; mostrando 16. Confira quantas portas ela tem.</p>'}`;
  }

  // Botão "Listar portas": se a caixa foi digitada mas não buscada, busca antes
  function listarPortas() {
    const { aut } = st;
    aut.verPortas = true;
    if (aut.caixa) return render();
    if (aut.textoCaixa.trim()) return digitarCaixa(aut.textoCaixa.trim());
    render();
    app.querySelector('[data-acao="aut-texto"][data-id="caixa"]').focus();
  }

  function faltaNaAutorizacao() {
    const a = st.aut;
    return [[!a.login, 'login PPPoE'], [!/^\d{1,4}$/.test(a.vlan) || +a.vlan < 1 || +a.vlan > 4094, 'VLAN (1 a 4094)'],
      [!a.perfil, 'perfil'], [!projetoAtual().id, 'projeto'], [!a.caixa, 'caixa'], [!/^[1-9]\d{0,2}$/.test(a.porta), 'porta da caixa'], [a.porta && portaDeOutro(a.porta), 'porta livre (a digitada está ocupada)'],
      [a.caixa && !a.ocupadas, 'aguardar as portas']].filter(([f]) => f).map(([, n]) => n);
  }

  function linhasAutorizacao() {
    const a = st.aut; const { onu, login: l } = a;
    return [
      ['Transmissor', onu.olt], ['Projeto FTTH', nomeProjeto(projetoAtual().id)],
      ['Caixa FTTH', `${a.caixa.id} · ${a.caixa.nome}`], ['Porta FTTH', a.porta],
      ['Contrato', l.contrato ? `${l.contrato.id} · ${l.contrato.plano}` : '—'], ['Login', `${l.id} · ${l.login}`], ['Cliente', l.cliente || '—'],
      ['Nome', l.login], ['MAC/Serial', onu.serial], ['Perfil', `${a.perfil} · ${a.opcoes.perfis.find((x) => x.id === a.perfil).nome}`],
      ['Pon ID', onu.pon], ['VLAN Uplink', nomeVlan(a.vlan)],
    ];
  }

  function corpoAutorizar() {
    const a = st.aut; const o = a.opcoes; const { onu } = a;
    const op = (v, texto, atual) => `<option value="${esc(v)}" ${String(v) === String(atual) ? 'selected' : ''}>${esc(texto)}</option>`;
    // Velocidade do plano ("JMS 600 MEGA" → 600), para trazer primeiro os perfis dela
    const mega = (t) => /(\d+)\s*mega/i.exec(t || '')?.[1];
    const velocidade = mega(a.login?.contrato?.plano);
    const listaPerfis = () => {
      const doPlano = velocidade ? o.perfis.filter((x) => mega(x.nome) === velocidade) : [];
      const resto = o.perfis.filter((x) => !doPlano.includes(x));
      const grupo = (titulo, l) => (l.length ? `<optgroup label="${esc(titulo)}">${l.map((x) => op(x.id, `${x.nome}${x.naPon ? ` (${x.naPon} nesta PON)` : ''}`, a.perfil)).join('')}</optgroup>` : '');
      return op('', 'Selecione…', a.perfil) + grupo(`Plano de ${velocidade} mega`, doPlano)
        + grupo('Já usados nesta PON', resto.filter((x) => x.naPon)) + grupo('Outros', resto.filter((x) => !x.naPon));
    };
    const topo = `<div class="onu-topo"><span><b>ONU ${esc(onu.serial)}</b> · ${esc([onu.modelo, `PON ${onu.pon}`].filter(Boolean).join(' · '))}</span>
      <button class="mini" data-acao="fechar-autorizar">← Lista de ONUs</button></div>`;

    let rede;
    if (a.erro) rede = `<div class="erro"><b>Erro na consulta:</b> ${esc(a.erro)}</div>`;
    else if (!o) rede = carregandoHtml('Buscando VLAN, perfis e caixas no IXC…');
    else {
      const v = o.vlans[0];
      const daOlt = vlanDaOlt(onu.olt);
      const baseVlan = v ? `Sugerida: VLAN ${nomeVlan(v.valor)}, usada por ${v.qtd} de ${o.vizinhas} ONUs desta PON.${o.vlans.length > 1 ? ` Também em uso: ${o.vlans.slice(1, 5).map((x) => `${nomeVlan(x.valor)} (${x.qtd})`).join(', ')}.` : ''}`
        : daOlt ? `Sugerida: VLAN ${nomeVlan(daOlt)}, pelo número da OLT. Esta PON ainda não tem ONU com VLAN gravada no IXC.`
          : 'Sem sugestão: esta PON não tem ONU com VLAN gravada e esta OLT não está na lista de VLANs. Preencha à mão.';
      const vlanErrada = daOlt && a.vlan && a.vlan !== daOlt
        ? `Esta OLT usa a VLAN ${nomeVlan(daOlt)}. A preenchida é ${nomeVlan(a.vlan)}. Confira.` : '';
      const cx = a.caixa;
      let porta = '';
      if (a.verPortas && !cx) porta = a.achadas ? '' : '<p class="dica">Digite a caixa acima para listar as portas.</p>';
      else if (cx && !a.verPortas && a.ocupadas?.erro) porta = `<div class="erro">${esc(a.ocupadas.erro)}</div>`;
      if (cx && a.verPortas) {
        porta = `<dialog class="popup" aria-label="Portas da caixa"><div class="popup-topo"><h3>Portas da caixa</h3>
          <button class="mini" type="button" data-acao="aut-fechar-portas">Fechar ✕</button></div>
          ${!a.ocupadas ? '<p class="carregando"><span class="spin"></span> Vendo as portas…</p>'
    : a.ocupadas.erro ? `<div class="erro">${esc(a.ocupadas.erro)}</div>` : tabelaPortas()}</dialog>`;
      }
      let achadas = '';
      if (a.achadas === 'buscando') achadas = '<p class="carregando"><span class="spin"></span> Procurando a caixa…</p>';
      else if (a.achadas?.erro) achadas = `<div class="erro">${esc(a.achadas.erro)}</div>`;
      else if (a.achadas && !a.achadas.length) achadas = '<div class="aviso">Nenhuma caixa com esse código ou nome.</div>';
      else if (a.achadas) {
        achadas = `<p class="dica">${a.achadas.length} caixas encontradas. Qual delas?</p><div class="opcoes">${a.achadas.slice(0, 10).map((c) => `
          <button class="opcao" data-acao="aut-caixa" data-id="${esc(c.id)}"><span class="radio"></span><span><b>${esc(c.nome)}</b><small>código ${esc(c.id)}</small></span></button>`).join('')}</div>
          ${a.achadas.length > 10 ? '<p class="dica">Mostrando 10. Digite mais do nome para filtrar.</p>' : ''}`;
      }
      const pj = projetoAtual();
      const listaPj = pj.id && !o.projetos.some((x) => x.id === pj.id) ? [...o.projetos, { id: pj.id, nome: nomeProjeto(pj.id) }] : o.projetos;
      const alertas = [
        cx?.idOlt && cx.idOlt !== String(onu.idOlt) && 'No IXC, esta caixa está em outro transmissor. Confira se é a caixa certa.',
        cx?.idProjeto && pj.id && cx.idProjeto !== pj.id && `No IXC, esta caixa é do projeto ${nomeProjeto(cx.idProjeto)}, diferente do preenchido.`,
      ].filter(Boolean);
      const editar = a.editar || !pj.id || !a.vlan;
      const l0 = a.login;
      rede = `${o.avisos.length ? `<div class="aviso">${o.avisos.map(esc).join('<br>')}</div>` : ''}
        <div class="painel"><h3>Preencha</h3>
        <div class="campo com-sugestoes"><span>Caixa FTTH</span><form class="busca" data-acao="buscar-caixa">
          <input type="text" data-acao="aut-texto" data-id="caixa" value="${esc(a.textoCaixa)}" placeholder="Comece a digitar, ex.: CB01-SP01" aria-label="Caixa FTTH" autocomplete="off">
          <button class="secundario" type="submit">Buscar</button></form>
          <div class="sugestoes" data-tipo="caixa" role="listbox" aria-label="Caixas encontradas" hidden></div></div>
        ${cx ? `<p class="dica sob caixa-achada">Caixa encontrada: código ${esc(cx.id)}.</p>` : achadas}
        ${alertas.length ? `<div class="aviso sob">${alertas.map(esc).join('<br>')}</div>` : ''}
        <div class="campo"><span>Porta FTTH</span><div class="busca">
          <input type="text" inputmode="numeric" maxlength="3" data-acao="aut-campo" data-id="porta" value="${esc(a.porta)}" placeholder="Número da porta" aria-label="Porta FTTH">
          <button class="secundario" type="button" data-acao="aut-listar">Listar portas</button></div></div>
        ${a.porta && portaDeOutro(a.porta) ? `<div class="erro">A porta ${esc(a.porta)} já está ocupada. Escolha outra.</div>` : ''}
        ${porta}
        <label class="campo"><span>Perfil</span><select data-acao="aut-campo" data-id="perfil">${listaPerfis()}</select></label></div>

        <div class="painel"><h3>Preenchido automaticamente ${editar && !a.editar ? '' : `<button class="mini" data-acao="aut-editar">${a.editar ? 'Concluir' : 'Alterar projeto ou VLAN'}</button>`}</h3>
        ${linhas([
    ['Transmissor', esc(onu.olt)],
    ...(editar ? [] : [['Projeto FTTH', esc(nomeProjeto(pj.id))]]),
    ['Contrato', l0 ? (l0.contrato ? esc(`${l0.contrato.id} · ${l0.contrato.plano}`) : '—') : '<span class="espera">ao buscar o login</span>'],
    ['Nome', l0 ? esc(l0.login) : '<span class="espera">ao buscar o login</span>'],
    ['MAC/Serial', esc(onu.serial)],
    ['Pon ID', esc(onu.pon)],
    ...(editar ? [] : [['VLAN Uplink', esc(nomeVlan(a.vlan))]]),
  ])}
        ${editar ? `<label class="campo"><span>Projeto FTTH</span><select data-acao="aut-campo" data-id="projetoManual">${op('', 'Selecione…', pj.id)}${listaPj.map((x) => op(x.id, x.nome, pj.id)).join('')}</select></label>
        <p class="dica sob">Projeto ${esc(pj.origem)}.</p>
        <label class="campo"><span>VLAN Uplink</span><input type="text" inputmode="numeric" maxlength="4" data-acao="aut-campo" data-id="vlan" value="${esc(a.vlan)}" list="lista-vlans"></label>
        <datalist id="lista-vlans">${VLANS.map((r) => `<option value="${esc(r.vlan)}">${esc(r.regiao)}</option>`).join('')}</datalist>
        <p class="dica sob">${esc(baseVlan)}</p>` : ''}
        ${vlanErrada ? `<div class="aviso sob">${esc(vlanErrada)}</div>` : ''}</div>`;
    }

    const l = a.login; const atual = l?.atual;
    const cxAtual = atual?.idCaixa && (o?.caixas.find((c) => c.id === atual.idCaixa)?.nome || `código ${atual.idCaixa}`);
    let achados = '';
    if (a.logins === 'buscando') achados = '<p class="carregando"><span class="spin"></span> Procurando o login…</p>';
    else if (a.logins?.erro) achados = `<div class="erro">${esc(a.logins.erro)}</div>`;
    else if (a.logins && !a.logins.opcoes.length) achados = '<div class="aviso">Nenhum login encontrado com esse texto.</div>';
    else if (a.logins) {
      achados = `<p class="dica">Nenhum login exatamente igual. Parecidos:</p><div class="opcoes duas">${a.logins.opcoes.map((x) => `
        <button class="opcao" data-acao="aut-login" data-id="${esc(x.id)}"><span class="radio"></span><span><b>${esc(x.login)}</b></span></button>`).join('')}</div>
        ${a.logins.total > a.logins.opcoes.length ? `<p class="dica">Mostrando ${a.logins.opcoes.length} de ${a.logins.total}. Digite mais do login para filtrar.</p>` : ''}`;
    }
    const login = `<div class="painel"><h3>Login do cliente (PPPoE)</h3>
      <div class="campo com-sugestoes"><form class="busca" data-acao="buscar-login">
        <input type="text" data-acao="aut-texto" data-id="login" value="${esc(a.textoLogin)}" placeholder="Comece a digitar o login (3 letras ou mais)" aria-label="Login PPPoE" autocomplete="off">
        <button class="primario" type="submit">Buscar</button></form>
        <div class="sugestoes" data-tipo="login" role="listbox" aria-label="Logins encontrados" hidden></div></div>
      ${achados}
      <div class="login-achado">${l ? linhas([['Login', `${esc(l.login)} · ${l.online ? 'online' : 'offline'}`], ['Cliente', esc(l.cliente || '—')],
    ['Situação do contrato', esc(l.contrato?.statusTexto || '—')], ['Endereço', esc(l.endereco || '—')]]) : ''}
      ${l && !l.contrato ? '<div class="aviso sob">Este login não está ligado a um contrato no IXC.</div>' : ''}
      ${atual ? `<div class="aviso sob">Este login já tem uma ONU: <b>${esc(atual.serial)}</b>${cxAtual ? `, na caixa ${esc(cxAtual)}${atual.porta ? `, porta ${esc(atual.porta)}` : ''}` : ''}. Só siga se for troca de equipamento.${atual.idOlt && atual.idOlt !== String(onu.idOlt) ? ' <b>O cadastro atual está em outro transmissor.</b>' : ''}</div>` : ''}</div></div>`;

    const falta = o ? faltaNaAutorizacao() : ['configuração'];
    if (a.conferir && !falta.length) {
      const resumo = `<div class="painel"><h3>Confira antes de autorizar <button class="mini" data-acao="copiar-autorizacao">Copiar dados</button></h3>
        ${linhas(linhasAutorizacao().map(([k, v]) => [k, esc(v)]))}</div>`;
      // Depois da primeira etapa, os campos ficam travados: só resta seguir ou sair
      return a.passos.length || a.gravando ? `<div class="pilha">${topo}${resumo}${painelGravacao()}${a.final ? `<div class="painel" id="final-onu" role="status">${painelFinal()}</div>` : ''}</div>`
        : `<div class="pilha">${topo}${login}${rede}${resumo}${painelGravacao()}</div>`;
    }
    return `<div class="pilha">${topo}${login}${rede}<div><button class="primario" data-acao="conferir-autorizacao" ${falta.length ? 'disabled' : ''}>Conferir</button>${falta.length ? ` <span class="dica">Falta: ${esc(falta.join(', '))}</span>` : ''}</div></div>`;
  }

  // ---------- gravação em três etapas ----------
  const ETAPAS_ONU = [
    ['Criar o cadastro', 'Cria o registro em Cliente fibra no IXC e já segue para a etapa 2.'],
    ['Salvar os dados', 'Grava login, caixa, porta, perfil e VLAN, e relê para conferir.'],
    ['Autorizar na OLT', 'Envia a configuração para a OLT. É aqui que a rede muda.'],
  ];
  const igual = (x, y) => String(x || '').trim().toLowerCase() === String(y || '').trim().toLowerCase();

  function painelGravacao() {
    const a = st.aut; const g = modo.gravacaoOnu || {};
    const liberadaAqui = g.ativa && igual(a.onu.serial, g.serial) && igual(a.login.login, g.login);
    if (!liberadaAqui && !a.passos.length) {
      if (!g.podeLiberar) return `<div class="aviso">${g.ativa ? `Neste computador, a gravação só funciona com a ONU ${esc(g.serial)} e o login ${esc(g.login)}.` : 'A gravação está travada neste computador.'} Para esta, use “Copiar dados” e autorize no IXC.</div>`;
      if (a.login.atual) return '<div class="aviso">Este login já tem ONU, e o painel ainda não faz troca de equipamento. Use “Copiar dados” e faça no IXC.</div>';
      return `<div class="painel"><h3>Autorizar no IXC</h3>
        <p>Isto grava no IXC e na OLT, para <b>${esc(a.login.cliente || a.login.login)}</b> (login ${esc(a.login.login)}). Esta função ainda está em teste: prefira uma ONU de bancada e um cliente de teste.</p>
        <form data-acao="liberar-onu"><label class="campo"><span>Para liberar, digite os 4 últimos caracteres do serial ${esc(a.onu.serial)}</span>
          <input type="text" data-acao="aut-confirma" data-id="confirma" value="${esc(a.confirma)}" maxlength="4" autocomplete="off"></label>
          ${a.erroLiberar ? `<div class="erro">${esc(a.erroLiberar)}</div>` : ''}
          <button class="primario" type="submit">Autorizar no IXC</button></form></div>`;
    }
    const feitas = a.passos.filter((x) => x.ok).length;
    const parou = a.passos.some((x) => !x.ok);
    const id = a.passos.find((x) => x.idFibra)?.idFibra;
    return `<div class="painel"><h3>Autorizar no IXC <small>a OLT só muda na etapa 3</small></h3>
      <ol class="etapas">${ETAPAS_ONU.map(([nome, desc], i) => {
    const p = a.passos[i]; const vez = i === feitas && !parou;
    return `<li class="${p ? (p.ok ? 'ok' : 'falhou') : ''}"><div><b>${i + 1}. ${esc(nome)}</b><small>${esc(desc)}</small>
        ${p ? `<p class="resultado">${p.ok ? '✓' : '✕'} ${esc(p.mensagem)}</p>` : ''}
        ${p?.conferencia?.some((x) => !x.ok) ? `<table class="tabela"><thead><tr><th>Campo</th><th>Pedido</th><th>Gravado</th></tr></thead><tbody>${p.conferencia.filter((x) => !x.ok).map((x) => `<tr><td>${esc(x.campo)}</td><td>${esc(x.esperado)}</td><td>${esc(x.gravado || 'vazio')}</td></tr>`).join('')}</tbody></table>` : ''}
        ${p?.resposta ? `<details><summary>Resposta do IXC</summary><pre class="resumo-txt">${esc(p.resposta)}</pre></details>` : ''}</div>
        ${a.gravando === i + 1 ? '<span class="carregando"><span class="spin"></span> Aguarde…</span>'
    : vez ? `<button class="${i === 2 ? 'perigo' : 'primario'}" data-acao="gravar-etapa" data-n="${i + 1}" ${a.gravando ? 'disabled' : ''}>${i === 0 ? 'Criar e salvar' : esc(nome)}</button>` : ''}</li>`;
  }).join('')}</ol>
      ${parou ? `<div class="erro"><b>Parado.</b> ${a.passos.some((x) => x.semCadastro) ? 'Nada ficou gravado. Volte à lista, confira se a ONU ainda está pendente e comece de novo.' : `${id ? `O cadastro ${esc(id)} ficou no IXC. Confira ou conclua por lá antes de tentar de novo.` : 'Confira no IXC antes de tentar de novo.'} Mande a mensagem acima para ajuste.`}</div>` : ''}
      ${feitas && feitas < 3 && !parou ? `<div class="aviso">Se sair agora, o cadastro ${esc(id)} continua no IXC, sem a OLT configurada.</div>` : ''}</div>`;
  }

  async function liberarOnu() {
    const a = st.aut;
    try {
      modo.gravacaoOnu = await apiGravar('/api/onus/autorizar/liberar', { serial: a.onu.serial, idLogin: a.login.id, confirma: a.confirma, atendente: ler('jms_atendente') || '' });
      a.erroLiberar = '';
    } catch (e) { a.erroLiberar = e.message; }
    if (st.aut === a) render();
  }

  async function gravarEtapa(n) {
    const a = st.aut;
    if (a.gravando || a.passos.length !== n - 1) return;
    if (n === 3 && !confirm(`Autorizar a ONU ${a.onu.serial} na ${a.onu.olt}, PON ${a.onu.pon}?\n\nIsso altera a configuração da OLT.`)) return;
    a.gravando = n;
    render();
    let r;
    try {
      r = await apiGravar(`/api/onus/autorizar/${n}`, {
        serial: a.onu.serial, idOlt: a.onu.idOlt, idLogin: a.login.id, idProjeto: projetoAtual().id, idCaixa: a.caixa.id,
        porta: a.porta, idPerfil: a.perfil, vlan: a.vlan, atendente: ler('jms_atendente') || '',
        nomes: { cliente: a.login.cliente, olt: a.onu.olt, pon: a.onu.pon, caixa: a.caixa.nome, perfil: a.opcoes.perfis.find((x) => x.id === a.perfil)?.nome },
      });
    } catch (e) { r = { ok: false, mensagem: e.message }; }
    a.gravando = 0;
    a.passos.push(r);
    if (n === 3 && r.ok && modo.gravacaoOnu.podeLiberar) modo.gravacaoOnu = { ativa: false, podeLiberar: true };
    if (st.aut === a) render();
    // Criar e salvar vão juntos: um cadastro pela metade pode sumir ou ser usado por outra pessoa no IXC
    if (n === 1 && r.ok && st.aut === a) await gravarEtapa(2);
    if (n === 3 && r.ok && st.aut === a) acompanharConexao();
  }

  // ---------- depois de autorizar: conectou? qual o sinal? ----------
  const ESPERA_CONEXAO = 3 * 60000;
  async function acompanharConexao() {
    const a = st.aut;
    const { idFibra } = a.passos[2];
    a.autorizadaEm = a.autorizadaEm || Date.now();
    const f = { fase: 'conectando', inicio: Date.now(), online: false, desde: null, sinal: null, erro: '' };
    a.final = f;
    const valendo = () => st.aut === a && a.final === f;
    while (valendo()) {
      desenharFinal();
      try { Object.assign(f, await api(`/api/onus/conexao/${idFibra}`), { erro: '' }); } catch (e) { f.erro = e.message; }
      if (f.online || Date.now() - f.inicio > ESPERA_CONEXAO) break;
      await new Promise((r) => { setTimeout(r, 10000); });
    }
    if (!valendo()) return;
    f.fase = 'sinal';
    desenharFinal();
    try { f.sinal = await apiGravar('/api/onus/autorizar/sinal', { idFibra }); Object.assign(f, { online: f.sinal.online, desde: f.sinal.desde }); } catch (e) { f.sinal = { erro: e.message }; }
    f.fase = 'pronto';
    if (valendo()) desenharFinal();
  }

  function desenharFinal() {
    const alvo = app.querySelector('#final-onu');
    if (alvo) alvo.innerHTML = painelFinal(); else render();
  }

  const textoSinal = (x) => `RX ${x.rx ?? '—'} / TX ${x.tx ?? '—'} dBm`;
  function painelFinal() {
    const f = st.aut.final;
    if (!f) return '';
    const spin = '<span class="spin"></span> ';
    const s = f.sinal;
    // Conexão que começou antes da autorização não prova que esta ONU funcionou
    const antiga = f.online && f.desde && new Date(f.desde) < st.aut.autorizadaEm - 60000;
    const hora = f.desde ? ` às ${new Date(f.desde).toLocaleTimeString('pt-BR').slice(0, 5)}` : '';
    const conexao = f.online ? [antiga ? `Online, mas desde ${dataHoraBr(f.desde)}, antes desta autorização` : `Conectou${hora}`, antiga ? 'atencao' : 'bom']
      : f.fase === 'conectando' ? ['', ''] : ['Ainda não conectou', 'ruim'];
    const sinal = !s ? ['', ''] : s.erro ? [`Não consegui ler: ${s.erro}`, 'atencao'] : s.rx === null ? ['O IXC respondeu, mas o painel não reconheceu o sinal', 'atencao']
      : [`${textoSinal(s)} · ${{ bom: 'dentro do padrão', atencao: `fora do padrão (${s.padrao})`, ruim: 'crítico, confira conector e fibra' }[s.status]}`, s.status];
    return `<h3>Resultado ${f.fase === 'pronto' ? '<button class="mini" data-acao="verificar-onu">↻ Verificar de novo</button>' : ''}</h3>
      ${linhas([
    ['Login PPPoE', conexao[0] ? esc(conexao[0]) : `${spin}Esperando conectar (até 3 minutos)…`, conexao[1]],
    ['Sinal óptico', sinal[0] ? esc(sinal[0]) : f.fase === 'sinal' ? `${spin}Lendo na OLT…` : 'depois da conexão', sinal[1]],
  ])}
      ${f.erro ? `<div class="aviso sob">Consulta falhou: ${esc(f.erro)}</div>` : ''}
      ${s?.resposta ? `<details><summary>Resposta do IXC (mande para ajuste)</summary><pre class="resumo-txt">${esc(s.resposta)}</pre></details>` : ''}
      ${f.fase === 'pronto' && !f.online ? '<p class="dica">A ONU está autorizada. Confira se o roteador está ligado e com o login e a senha PPPoE certos, e verifique de novo.</p>' : ''}
      ${f.fase === 'pronto' && f.online && !antiga && s?.status === 'bom' ? '<div class="aviso novidade sob">Tudo certo: cliente conectado e sinal bom.</div>' : ''}`;
  }

  // ---------- histórico ----------
  async function abrirHistorico() {
    const h = { dados: null, erro: '', filtro: '' };
    st.hist = h;
    render();
    try { h.dados = await api('/api/onus/historico'); } catch (e) { h.erro = e.message; }
    if (st.hist === h) render();
  }

  function corpoHistorico() {
    const h = st.hist;
    return `<div class="painel"><h3>Histórico de autorizações <button class="mini" data-acao="fechar-historico">← Lista de ONUs</button></h3>
      ${h.erro ? `<div class="erro">${esc(h.erro)}</div>` : !h.dados ? '<p class="carregando"><span class="spin"></span> Abrindo…</p>' : `
      <div class="filtros onus"><input type="search" data-acao="hist-filtro" data-id="hist" value="${esc(h.filtro)}" placeholder="Filtrar por cliente, login, serial, caixa ou atendente" aria-label="Filtrar histórico" autocomplete="off"></div>
      <div id="lista-hist">${listaHistorico()}</div>`}
      <p class="dica">Mostra o que foi autorizado por este painel, neste computador. O que for feito direto no IXC não aparece.</p></div>`;
  }

  function listaHistorico() {
    const h = st.hist; const t = compacto(h.filtro);
    const itens = h.dados.itens.filter((x) => !t || [x.cliente, x.login, x.serial, x.caixa, x.atendente].some((v) => compacto(v || '').includes(t)));
    if (!itens.length) return `<p class="dica">${h.dados.total ? 'Nada com esse filtro.' : 'Nenhuma autorização feita por aqui ainda.'}</p>`;
    const selo = { autorizada: ['vaga', '✓ Autorizada'], falhou: ['ocupada', '✕ Falhou'], incompleta: ['propria', 'Incompleta'] };
    return `<div class="rolagem"><table class="tabela"><thead><tr><th>Quando</th><th>Atendente</th><th>Cliente / login</th><th>ONU</th><th>Caixa / porta</th><th>Resultado</th><th>Sinal</th></tr></thead><tbody>
      ${itens.map((x) => `<tr><td>${esc(dataHoraBr(x.quando))}</td><td>${esc(x.atendente || '—')}</td>
        <td><b>${esc(x.cliente || x.login)}</b>${x.cliente ? `<br><small>${esc(x.login)}</small>` : ''}</td>
        <td>${esc(x.serial)}<br><small>${esc([x.olt, x.pon && `PON ${x.pon}`, x.idFibra && `cadastro ${x.idFibra}`].filter(Boolean).join(' · '))}</small></td>
        <td>${esc(x.caixa || `cód. ${x.idCaixa}`)} / ${esc(x.porta)}</td>
        <td><span class="situacao ${selo[x.resultado][0]}">${selo[x.resultado][1]}</span>${x.resultado === 'autorizada' ? '' : `<br><small>${esc(x.mensagem || '')}</small>`}</td>
        <td class="${x.rx != null ? x.status : ''}">${x.rx != null ? esc(textoSinal(x)) : '—'}${x.online === false ? '<br><small>não conectou na hora</small>' : ''}</td></tr>`).join('')}
    </tbody></table></div>${h.dados.total > h.dados.itens.length ? `<p class="dica">Mostrando as ${h.dados.itens.length} mais recentes de ${h.dados.total}.</p>` : ''}`;
  }

  function corpoOnus() {
    if (st.aut) return corpoAutorizar();
    if (st.hist) return corpoHistorico();
    const l = st.lista;
    return `<div class="aviso">${modo.gravacaoOnu?.podeLiberar ? 'Para autorizar pelo painel, preencha o formulário e libere a gravação no fim da tela. Função em teste.' : modo.gravacaoOnu?.ativa ? `Neste computador, o painel só grava a ONU ${esc(modo.gravacaoOnu.serial)}. As demais continuam no IXC.` : 'Neste computador o painel não grava: a autorização continua no IXC.'}</div>
      <div class="painel"><div class="filtros onus">
        <input type="search" data-acao="onu-filtro" data-id="filtro" value="${esc(l.filtro || '')}" placeholder="Filtrar por serial, PON ou modelo" aria-label="Filtrar ONUs" autocomplete="off">
        <select data-acao="onu-olt" aria-label="OLT">${opcoesOlt()}</select>
        <label><input type="checkbox" data-acao="onu-auto" ${l.auto === false ? '' : 'checked'}> Atualizar a cada minuto</label>
        <button class="mini" data-acao="recarregar-lista">↻ Atualizar</button>
        <button class="mini" data-acao="abrir-historico">Histórico</button></div>
      <div id="lista-onus">${listaOnus()}</div></div>`;
  }

  function oltsDaLista() {
    const l = st.lista;
    return [...new Set([...(l.dados?.onus || []).map((o) => o.olt), l.olt].filter(Boolean))].sort((x, y) => x.localeCompare(y, 'pt-BR', { numeric: true }));
  }
  const opcoesOlt = () => `<option value="">Todas as OLTs</option>${oltsDaLista().map((x) => `<option ${x === st.lista.olt ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;

  function onusFiltradas() {
    const l = st.lista; const t = compacto(l.filtro || '');
    return l.dados.onus.filter((o) => (!l.olt || o.olt === l.olt) && (!t || [o.serial, o.pon, o.modelo].some((x) => compacto(x || '').includes(t))))
      .sort((x, y) => l.novas.has(chaveOnu(y)) - l.novas.has(chaveOnu(x)));
  }

  function listaOnus() {
    const l = st.lista; const d = l.dados;
    if (!d) return listaEstado();
    const onus = onusFiltradas(); const temFiltro = onus.length !== d.onus.length;
    const hora = l.atualizadoEm?.toLocaleTimeString('pt-BR').slice(0, 5);
    return `${listaEstado()}
      <h3>${temFiltro ? `${onus.length} de ${d.total}` : d.total} ONU(s) aguardando autorização <small>atualizado às ${esc(hora)}</small></h3>
      ${l.novas.size ? `<div class="aviso novidade" role="status">${l.novas.size === 1 ? 'Chegou 1 ONU nova' : `Chegaram ${l.novas.size} ONUs novas`} desde que você abriu a lista.</div>` : ''}
      ${l.falhou ? `<div class="aviso">Não consegui atualizar agora: ${esc(l.falhou)}. A lista abaixo é das ${esc(hora)}.</div>` : ''}
      ${d.avisos?.length ? `<div class="aviso">${d.avisos.map(esc).join('<br>')}</div>` : ''}
      ${d.total && !d.onus.length ? `<div class="aviso">O IXC informa ${d.total} ONU(s) pendente(s), mas não enviou os dados delas ao painel. Confira no IXC. Para ajuste, envie: <b>${esc(d.formatoRecebido || 'sem detalhes')}</b></div>` : ''}
      ${d.onus.length && d.onus.length < d.total ? `<div class="aviso">O IXC enviou ${d.onus.length} de ${d.total}. Confira as demais no IXC.</div>` : ''}
      ${d.camposRecebidos ? `<div class="aviso">O IXC devolveu campos com nomes que o painel não conhece. Envie esta lista para ajuste: <b>${esc(d.camposRecebidos.join(', '))}</b></div>` : ''}
      ${!d.total ? '<p class="dica">Nenhuma ONU pendente.</p>' : d.onus.length && !onus.length ? '<p class="dica">Nenhuma ONU com esse filtro.</p>' : ''}
      ${onus.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>Serial / MAC</th><th>OLT</th><th>PON</th><th>Modelo</th>${d.onus.some((o) => o.data) ? '<th>Data</th>' : ''}${d.onus.some((o) => o.outros) ? '<th>Outros dados do IXC</th>' : ''}<th></th></tr></thead><tbody>
        ${onus.map((o) => `<tr><td><b>${esc(o.serial || '—')}</b>${l.novas.has(chaveOnu(o)) ? ' <span class="situacao vaga">Nova</span>' : ''}</td><td>${esc(o.olt || '—')}</td><td>${esc(o.pon || '—')}</td><td>${esc(o.modelo || '—')}</td>${d.onus.some((x) => x.data) ? `<td>${esc(!o.data ? '—' : o.data.includes('/') ? o.data : dataBr(o.data))}</td>` : ''}${d.onus.some((x) => x.outros) ? `<td>${esc(o.outros || '—')}</td>` : ''}
          <td class="acoes">${o.serial ? `<button class="mini" data-acao="copiar-texto" data-texto="${esc(o.serial)}">Copiar serial</button>` : ''}
            ${o.serial && o.idOlt && o.pon ? `<button class="mini forte" data-acao="autorizar" data-id="${esc(o.id)}">Autorizar</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : ''}`;
  }

  function listaEstado() {
    const l = st.lista;
    if (l.carregando) return '<p class="carregando"><span class="spin"></span> Consultando o IXC…</p>';
    return l.erro ? `<div class="erro"><b>Erro na consulta:</b> ${esc(l.erro)}</div>` : '';
  }

  function telaTarefa() {
    const m = MENU.find((x) => x.tarefa === st.tarefa);
    const corpoT = { consulta: corpoTarefaCliente, boletos: corpoTarefaCliente, os: corpoOs, onus: corpoOnus }[st.tarefa]();
    return `<main class="conteudo">${avisosGerais()}
      <button class="mini voltar-menu" data-acao="menu">← Menu</button>
      <div class="titulo"><h1>${esc(m?.label || '')}</h1></div>${corpoT}</main>`;
  }

  // ---------- render ----------
  function avisosGerais() {
    const erros = modo.fluxo?.erros || [];
    return (erros.length ? `<div class="erro"><b>O arquivo flows.js tem ${erros.length} erro(s):</b><br>${erros.map(esc).join('<br>')}</div>` : '')
      + (recuperado ? '<div class="aviso">Atendimento recuperado após recarregar a página. Para descartar, clique em “Novo atendimento”.</div>' : '');
  }

  function render() {
    salvarRascunho();
    if (st.tarefa !== 'atendimento') {
      const f = document.activeElement;
      const campo = f?.matches?.('#app input[data-id]') && { sel: `input[data-acao="${f.dataset.acao}"][data-id="${f.dataset.id}"]`, ini: f.selectionStart, fim: f.selectionEnd };
      app.innerHTML = cabecalho() + (st.tarefa ? telaTarefa() : telaMenu());
      const novo = campo && app.querySelector(campo.sel);
      if (novo) { novo.focus({ preventScroll: true }); novo.setSelectionRange(campo.ini, campo.fim); }
      app.querySelector('dialog')?.showModal();
      return;
    }
    if (st.finalizado) {
      app.innerHTML = `${cabecalho()}<main class="conteudo"><div class="final">
        <h1>Atendimento finalizado</h1><p>Resultado: <b>${esc(st.resultado)}</b></p>
        <pre class="resumo-txt">${esc(textoResumo())}</pre>
        <div class="acoes-final"><button class="mini" data-acao="copiar-resumo">Copiar resumo</button>
        <button class="mini" data-acao="menu">Menu</button>
        <button class="primario" data-acao="novo">Novo atendimento</button></div></div></main>`;
      return;
    }
    const t = tela();
    const [ok, dica] = podeAvancar();
    const total = Object.keys(FLUXO).filter((k) => k.startsWith('s')).length;
    app.innerHTML = `
      ${cabecalho()}
      ${stepper(t)}
      <main class="conteudo">
        ${avisosGerais()}
        <div class="titulo"><h1>${esc(t.titulo)}</h1>
          <span class="ref">${st.contrato ? `Contrato ${esc(st.contrato.id)}${st.cliente ? ' · ' + esc(primeiroNome(st.cliente.nome)) : ''}` : ''}</span></div>
        <div class="fala"><span class="aspas">“</span><div><small>FALA SUGERIDA AO CLIENTE</small><p>${esc(falaDe(t))}</p></div>
          <button class="mini" data-acao="copiar-fala">Copiar</button></div>
        ${corpo(t)}
      </main>
      <footer class="rodape">
        <button class="secundario" data-acao="voltar">← ${st.historico.length ? 'Voltar' : 'Menu'}</button>
        <span class="status ${ok ? 'ok' : ''}">● ${esc(dica)}</span>
        <span class="num">Tela ${esc(t.num)}</span>
        <button class="primario" data-acao="avancar" ${ok ? '' : 'disabled'}>${esc(t.botao || 'Próximo')} →</button>
      </footer>`;
  }

  function cabecalho() {
    const nome = ler('jms_atendente') || '';
    return `<header class="topo"><div class="marca"><span class="logo">//</span> JMS TELECOM <span class="sep"></span> Atendimento guiado</div>
      <div class="topo-dir">
        <span class="modo ${modo.modo === 'ixc' ? 'real' : 'mock'}">${modo.modo === 'ixc' ? 'IXC · dados reais' : 'Dados simulados'}</span>
        <label>Atendente <input type="text" data-acao="atendente" value="${esc(nome)}" placeholder="seu nome"></label>
        ${st.tarefa ? '<button class="mini claro" data-acao="menu">Menu</button>' : ''}
        <button class="mini claro" data-acao="novo">Novo atendimento</button>
      </div></header>`;
  }

  function stepper(t) {
    return `<nav class="stepper">${ETAPAS.map((e, i) => `<span class="${i < t.etapa ? 'feito' : i === t.etapa ? 'atual' : ''}">${i < t.etapa ? '✓' : i === t.etapa ? '●' : '○'} ${esc(e)}</span>`).join('<i></i>')}
      <b class="area">${esc(t.area)}</b></nav>`;
  }

  // Fora do roteiro não há "Próximo": o resumo carrega assim que o contrato é escolhido
  function carregarNaTarefa() {
    if (['consulta', 'boletos'].includes(st.tarefa) && st.identidadeValidada) carregarResumo(false);
  }

  // ---------- eventos ----------
  app.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-acao]');
    if (!el) return;
    const acao = el.dataset.acao;
    const t = tela();
    switch (acao) {
      case 'opcao': st.selecao[st.tela] = Number(el.dataset.i); render(); break;
      case 'avancar': recuperado = false; avancar(); break;
      case 'voltar': voltar(); break;
      case 'novo': if (!st.aut?.gravando) sairPara('atendimento'); break;
      case 'menu': if (!st.aut?.gravando) sairPara(null); break;
      case 'tarefa': irPara(el.dataset.t); break;
      case 'autorizar': abrirAutorizacao(el.dataset.id); break;
      case 'verificar-onu': acompanharConexao(); break;
      case 'abrir-historico': abrirHistorico(); break;
      case 'fechar-historico': st.hist = null; render(); atualizarOnus(); break;
      case 'gravar-etapa': gravarEtapa(Number(el.dataset.n)); break;
      case 'fechar-autorizar':
        if (st.aut.gravando) break;
        st.aut = null; render(); atualizarOnus(); break;
      case 'aut-login': buscarLogin(st.aut.textoLogin, el.dataset.id); break;
      case 'aut-sugestao': escolherSugestao(st.aut.sugestoes.find((c) => c.id === el.dataset.id)); break;
      case 'aut-caixa': escolherCaixa(st.aut.achadas.find((c) => c.id === el.dataset.id)); break;
      case 'aut-editar': st.aut.editar = !st.aut.editar; render(); break;
      case 'aut-listar': listarPortas(); break;
      case 'aut-porta': Object.assign(st.aut, { porta: el.dataset.p, verPortas: false, conferir: false }); render(); break;
      case 'aut-fechar-portas': st.aut.verPortas = false; render(); break;
      case 'conferir-autorizacao': st.aut.conferir = true; render(); break;
      case 'copiar-autorizacao': copiar(linhasAutorizacao().map(([k, v]) => `${k}: ${v}`).join('\n'), el); break;
      case 'recarregar-lista': carregarLista(); break;
      case 'pagina': carregarLista({ pagina: Number(el.dataset.p) }); break;
      case 'cliente': selecionarCliente(Number(el.dataset.i)); break;
      case 'contrato': st.contrato = st.contratos.find((c) => c.id === el.dataset.id); st.resumo = null; render(); carregarNaTarefa(); break;
      case 'produto': st.produto = el.dataset.v; render(); break;
      case 'atualizar': carregarResumo(true); break;
      case 'copiar-fala': copiar(falaDe(t), el); break;
      case 'copiar-resumo': copiar(textoResumo(), el); break;
      case 'copiar-texto': copiar(el.dataset.texto, el); break;
      case 'pix': pegarPix(el.dataset.id, el); break;
      default: break;
    }
  });

  app.addEventListener('change', (ev) => {
    const el = ev.target;
    const acao = el.dataset.acao;
    if (acao === 'check') {
      const arr = st.checks[st.tela] || [];
      arr[Number(el.dataset.i)] = el.checked;
      st.checks[st.tela] = arr;
      render();
    } else if (acao === 'validar') {
      st.identidadeValidada = el.checked;
      if (!el.checked) { st.contrato = null; st.resumo = null; }
      render();
      carregarNaTarefa();
    } else if (acao === 'aut-campo') {
      st.aut[el.dataset.id] = el.value.trim();
      st.aut.conferir = false;
      render();
    } else if (acao === 'onu-olt') {
      st.lista.olt = el.value; desenharOnus();
    } else if (acao === 'onu-auto') {
      st.lista.auto = el.checked; atualizarOnus();
    } else if (acao === 'os-status') {
      carregarLista({ status: el.value, pagina: 1 });
    } else if (acao === 'os-ordem') {
      carregarLista({ ordem: el.value, pagina: 1 });
    } else if (acao === 'boleto') {
      st.boletoId = el.dataset.id; render();
    } else if (acao === 'atendente') {
      guardar('jms_atendente', el.value.trim()); render();
    }
  });

  app.addEventListener('input', (ev) => {
    const el = ev.target;
    const acao = el.dataset.acao;
    if (acao === 'campo') st.campos[el.dataset.id] = el.value;
    else if (acao === 'hist-filtro') { st.hist.filtro = el.value; app.querySelector('#lista-hist').innerHTML = listaHistorico(); } else if (acao === 'aut-confirma') st.aut.confirma = el.value;
    else if (acao === 'onu-filtro') { st.lista.filtro = el.value; desenharOnus(); } else if (acao === 'aut-texto') {
      // Texto mudou: o que estava escolhido deixa de valer até buscar de novo
      if (el.dataset.id === 'login') {
        Object.assign(st.aut, { textoLogin: el.value, login: null, logins: null, conferir: false });
        digitandoLogin();
      }
      else {
        Object.assign(st.aut, { textoCaixa: el.value, caixa: null, ocupadas: null, conferir: false });
        digitandoCaixa();
      }
    }
    else if (acao === 'relato') {
      const antes = !!st.relato.trim();
      st.relato = el.value;
      if (antes !== !!st.relato.trim()) atualizarRodape();
    } else if (el.id === 'busca') st.busca = el.value;
    salvarRascunho();
  });

  // Popup de portas: Esc ou clique fora também fecham
  function fecharPortas() {
    if (!st.aut?.verPortas) return;
    st.aut.verPortas = false;
    render();
  }
  app.addEventListener('cancel', (ev) => { ev.preventDefault(); fecharPortas(); }, true);
  app.addEventListener('mousedown', (ev) => { if (ev.target.matches('dialog')) fecharPortas(); });

  // Setas e Enter na lista de caixas; Esc ou clique fora escondem
  app.addEventListener('keydown', (ev) => {
    if (!ev.target.matches('[data-acao="aut-texto"]')) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); marcarSugestao(ev.key === 'ArrowDown' ? 1 : -1); }
    else if (ev.key === 'Escape' || ev.key === 'Tab') esconderSugestoes();
    else if (ev.key === 'Enter' && st.aut.marcada >= 0 && st.aut.sugestoes?.[st.aut.marcada] && app.querySelector('.sugestoes:not([hidden])')) {
      ev.preventDefault();
      escolherSugestao(st.aut.sugestoes[st.aut.marcada]);
    }
  });
  document.addEventListener('mousedown', (ev) => {
    if (st.aut && !ev.target.closest('.com-sugestoes')) esconderSugestoes();
  });

  app.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ev.target.dataset.acao === 'buscar') buscarCliente();
    else if (ev.target.dataset.acao === 'buscar-login') { if (st.aut.textoLogin.trim()) buscarLogin(st.aut.textoLogin.trim()); }
    else if (ev.target.dataset.acao === 'liberar-onu') liberarOnu();
    else if (ev.target.dataset.acao === 'buscar-caixa') digitarCaixa(st.aut.textoCaixa.trim());
  });

  // Atualiza só o rodapé (evita perder o foco do campo de texto)
  function atualizarRodape() {
    const [ok, dica] = podeAvancar();
    const b = app.querySelector('[data-acao="avancar"]');
    const s = app.querySelector('.rodape .status');
    if (b) b.disabled = !ok;
    if (s) { s.textContent = '● ' + dica; s.classList.toggle('ok', ok); }
  }

  // ---------- início ----------
  api('/api/status').then((m) => { modo = m; recuperarRascunho(); podeSalvar = true; render(); }).catch(() => render());
  render();
})();
