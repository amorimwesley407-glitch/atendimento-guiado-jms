/* Atendimento Guiado JMS — motor das telas (sem frameworks). */
(function () {
  'use strict';

  const FLUXO = window.FLUXO;
  const ETAPAS = window.ETAPAS;
  const PROCESSOS_ONU = window.PROCESSOS_ONU;
  const MENU = window.MENU || [];
  const VLANS = window.VLANS || [];
  const TECNICOS = window.TECNICOS || [];
  const MENU_USUARIOS = { tarefa: 'usuarios', label: 'Usuários', desc: 'Equipe, perfis, senhas, tokens do IXC e pausa da gravação de ONU' }; // só para o administrador, na lista que abre no nome
  const app = document.getElementById('app');
  if (!FLUXO || !ETAPAS || !PROCESSOS_ONU) {
    app.innerHTML = '<main class="conteudo"><div class="erro"><b>O arquivo public/flows.js está com erro e não abriu.</b> Veja a linha indicada na janela preta do painel, corrija e recarregue a página.</div></main>';
    return;
  }

  // ---------- ícones (traço de 2px, desenhados para 24×24) ----------
  const ICONES = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    atualizar: '<path d="M20 11a8 8 0 0 0-14.9-3.5L3 10"/><path d="M3 4v6h6"/><path d="M4 13a8 8 0 0 0 14.9 3.5L21 14"/><path d="M21 20v-6h-6"/>',
    esquerda: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    direita: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    seta: '<path d="m9 6 6 6-6 6"/>',
    fala: '<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 20.5l1.6-5A8.5 8.5 0 1 1 21 11.5z"/>',
    copiar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    atendimento: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
    consulta: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    boletos: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    os: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h4"/>',
    onus: '<rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 16.5h.01M11 16.5h.01"/><path d="M8.5 9.5a5 5 0 0 1 7 0M6 7a8.5 8.5 0 0 1 12 0"/>',
    usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    sair: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M14 12H4"/>',
    chave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
    menu: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    baixo: '<path d="m6 9 6 6 6-6"/>',
    agenda: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01"/>',
    relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    dashboard: '<path d="M4 4v16h16M8 15v-4m5 4V7m5 8V9"/>',
  };
  const icone = (nome, classe = '') => `<svg class="ico ${classe}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] || ''}</svg>`;
  const ICONE_TAREFA = { agenda: 'agenda', atendimento: 'atendimento', consulta: 'consulta', boletos: 'boletos', os: 'os', atendimentos: 'fala', andamento: 'relogio', onus: 'onus', usuarios: 'usuarios', dashboard: 'dashboard', incidentes: 'onus' };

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
  // Login do cliente na OS. A OS só traz o número dele: o nome é pedido depois que a tela aparece
  const loginsLidos = new Map(); // id → login, null (não existe mais) ou undefined (falhou)
  const pedindoLogins = new Set();
  function textoLogin(id) {
    if (!id) return '<span class="sem-login">OS sem login</span>';
    if (!loginsLidos.has(id)) return '<span class="sem-login">buscando…</span>';
    const login = loginsLidos.get(id);
    return login ? esc(login) : `<span class="sem-login">${login === null ? `login ${esc(id)} não existe mais` : 'não consegui ler'}</span>`;
  }
  const loginDaOs = (id) => `<span class="login-os" data-login="${esc(id || '')}">${textoLogin(id)}</span>`;
  async function preencherLogins() {
    const faltam = [...new Set([...app.querySelectorAll('[data-login]')].map((e) => e.dataset.login))].filter((id) => id && !loginsLidos.has(id) && !pedindoLogins.has(id)).slice(0, 100);
    if (!faltam.length) return;
    faltam.forEach((id) => pedindoLogins.add(id));
    let logins = {};
    try { ({ logins } = await api(`/api/logins/nomes?ids=${faltam.join(',')}`)); } catch (e) { /* fica "não consegui ler" */ }
    faltam.forEach((id) => { pedindoLogins.delete(id); loginsLidos.set(id, logins[id]?.falhou ? undefined : logins[id]?.login); });
    app.querySelectorAll('[data-login]').forEach((e) => { if (e.dataset.login) e.innerHTML = textoLogin(e.dataset.login); });
    faltam.forEach((id) => { if (loginsLidos.get(id) === undefined) loginsLidos.delete(id); }); // tenta de novo na próxima vez
  }

  const textoOS = (o) => `<b>${esc(o.id)} · ${esc(o.assunto)}</b><br><small>Login: ${loginDaOs(o.idLogin)}<br>${esc(o.statusTexto)} · aberta em ${esc(dataBr(o.abertura))}${o.diasAberta == null ? '' : o.diasAberta === 0 ? ' (hoje)' : ` (há ${o.diasAberta} dia${o.diasAberta === 1 ? '' : 's'})`}${o.agenda ? `<br>Visita marcada: ${esc(/ 00:00/.test(o.agenda) ? dataBr(o.agenda) : dataHoraBr(o.agenda))}${o.tecnico ? ` · técnico ${esc(o.tecnico)}` : ' · sem técnico'}` : ''}</small>`;
  const textoPagos = (fin) => fin.ultimosPagos.length
    ? fin.ultimosPagos.map((b) => `Venc. ${esc(dataBr(b.vencimento))}${b.dataPagamento ? ` · pago em ${esc(dataBr(b.dataPagamento))}` : ''}`).join('<br>')
    : 'Nenhum pagamento encontrado neste contrato';
  const textoSessoes = (l) => l?.desconexoes30d == null ? '—'
    : `${l.desconexoes30d} conexão(ões) PPPoE<br><small>Cada nova conexão indica que o equipamento caiu e reconectou (ou foi reiniciado)</small>`;
  const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const mascararDoc = (d) => {
    const x = String(d || '');
    if (/^\*\*\*\.\d{3}\.\d{3}-\*\*$|^\*\*\.\*\*\*\.\d{3}\/\d{4}-\*\*$/.test(x)) return x;
    const dig = x.replace(/\D/g, '');
    if (dig.length === 11) return `***.${dig.slice(3, 6)}.${dig.slice(6, 9)}-**`;
    if (dig.length === 14) return `**.***.${dig.slice(5, 8)}/${dig.slice(8, 12)}-**`;
    return '***';
  };
  const mascararNome = (n) => {
    const p = String(n || '').trim().split(/\s+/);
    return p.length > 1 ? `${p[0]} ${p.slice(1).map((x) => x[0] + '.').join(' ')}` : p[0] || '';
  };

  // Sessão vencida no meio do trabalho: pede a senha de novo e mantém a tela onde estava
  let revalidacao = null;
  async function pedir(caminho, opcoes, tentarNovamente = true) {
    const r = await fetch(caminho, { credentials: 'same-origin', ...opcoes });
    const ixc = r.headers.get('X-Ixc'); // toda resposta do painel diz se o IXC está respondendo
    if (ixc && (ixc === 'sem-resposta') !== ixcFora) { ixcFora = !ixcFora; desenharAvisoIxc(); }
    const dados = await r.json().catch(() => ({}));
    if (r.status === 401 && dados.sessao === false && eu) { eu = null; entrada.erro = dados.erro; render(); }
    if (dados.semToken && eu?.temToken) { eu.temToken = false; render(); }
    if (r.status === 403 && dados.trocarSenha && eu) { eu.trocarSenha = true; render(); }
    if (r.status === 403 && dados.identificacaoNecessaria && tentarNovamente && st.identidadeValidada && st.cliente?.id) {
      const pedido = st;
      if (!revalidacao || revalidacao.estado !== pedido) {
        const id = st.cliente.id;
        const promessa = (async () => {
          if (!confirm('A autorização de consulta terminou. Confirme novamente a identidade do cliente ou a consulta interna para continuar.')) return false;
          const dadosCliente = await pedir(`/api/clientes/${id}/identificar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1' }, body: JSON.stringify({ confirmado: true, interna: pedido.tarefa === 'consulta' }) }, false);
          if (st !== pedido || String(st.cliente?.id) !== String(id)) return false;
          st.cliente = dadosCliente.cliente;
          st.contratos = dadosCliente.contratos;
          return true;
        })();
        revalidacao = { estado: pedido, promessa };
        promessa.finally(() => { if (revalidacao?.promessa === promessa) revalidacao = null; }).catch(() => {});
      }
      if (await revalidacao.promessa && st === pedido) return pedir(caminho, opcoes, false);
    }
    if (!r.ok) throw Object.assign(new Error(dados.erro || `Erro ${r.status}`), { status: r.status });
    return dados;
  }

  const api = (caminho) => pedir(caminho, { headers: { Accept: 'application/json' } });

  // Todo POST leva o cabeçalho X-Painel: o servidor recusa pedidos que não vieram desta página
  const apiGravar = (caminho, corpo) => pedir(caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Painel': '1' }, body: JSON.stringify(corpo || {}) });

  async function copiar(texto, botao) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch (e) {
      const t = document.createElement('textarea');
      t.value = texto; document.body.appendChild(t); t.select();
      document.execCommand('copy'); t.remove();
    }
    if (botao && !botao.classList.contains('ok')) {
      const antes = botao.innerHTML;
      botao.innerHTML = `${icone('check')} Copiado`;
      botao.classList.add('ok');
      setTimeout(() => { botao.innerHTML = antes; botao.classList.remove('ok'); }, 1400);
    }
  }

  // ---------- estado ----------
  function estadoInicial() {
    return {
      tarefa: null, lista: null, aut: null, hist: null, // tarefa null = menu inicial
      tela: 's01', historico: [], selecao: {}, checks: {}, campos: {},
      busca: '', clientes: null, cliente: null, contratos: null, contrato: null,
      identidadeValidada: false, resumo: null, carregando: false, erro: null,
      relato: '', produto: null, situacao: null, motivoCancelamento: null, ativo: null, venda: null, credito: null, titularidade: null, boletoId: null, pix: {}, osFeitas: null, opa: null, anteriores: null, linhaTempoAberta: false, agenda: null, registro: [],
      resultado: null, inicio: new Date(), finalizado: false,
      idAtendimento: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), retorno: null, envio: null,
    };
  }
  let st = estadoInicial();
  let modo = { modo: '...', ixcConfigurado: false };
  let ixcFora = false;
  let eu = null; // usuário logado
  const entrada = { pronto: false, erro: '', primeiroAcesso: false, daqui: false, usuario: '', enviando: false };
  let trocandoSenha = false; // troca pedida pelo próprio usuário (a obrigatória vem de eu.trocarSenha)
  const nomeAtendente = () => eu?.nome || '';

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
    const { resumo, pix, osFeitas, opa, anteriores, linhaTempoAberta, osCarregando, osErro, ticketCarregando, ticketErro, cobCarregando, cobErro, cobFalhou, cobLocal, endCarregando, endErro, congelando, congelaErro, desbloqueando, desErro, agenda, clientes, lista, aut, carregando, erro, cliente, contratos, contrato, busca, ...dados } = st;
    if (cliente) dados.cliente = { id: cliente.id, nome: mascararNome(cliente.nome), documento: mascararDoc(cliente.documento) };
    if (contrato) dados.contrato = { id: contrato.id };
    try {
      sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify({
        salvoEm: Date.now(), modo: modo.modo, usuario: eu?.usuario, versaoFluxo, tinhaResumo: !!resumo, dados,
      }));
    } catch (e) { /* sem armazenamento */ }
  }

  async function recuperarRascunho() {
    let r = null;
    try { r = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO)); } catch (e) { /* inválido */ }
    if (!r) return;
    const valido = r.dados && r.modo === modo.modo && r.usuario === eu?.usuario && r.versaoFluxo === versaoFluxo
      && Date.now() - r.salvoEm < VALIDADE_RASCUNHO && FLUXO[r.dados.tela];
    if (!valido) return apagarRascunho();
    st = { ...estadoInicial(), ...r.dados, tarefa: 'atendimento' };
    if (st.cliente && st.identidadeValidada) {
      const idContrato = st.contrato?.id;
      try {
        const dados = await api(`/api/clientes/${st.cliente.id}/identificado`);
        st.cliente = dados.cliente;
        st.contratos = dados.contratos;
        st.contrato = dados.contratos.find((c) => String(c.id) === String(idContrato)) || null;
        if (idContrato && !st.contrato) throw new Error('O contrato anterior não está mais disponível. Escolha novamente.');
      } catch (e) {
        st.cliente = { id: st.cliente.id, nome: mascararNome(st.cliente.nome), documento: mascararDoc(st.cliente.documento) };
        Object.assign(st, { tela: 's02', historico: ['s01'], identidadeValidada: false, contratos: null, contrato: null, resumo: null, finalizado: false, erro: e.message });
      }
    }
    recuperado = true;
    if (r.tinhaResumo && st.contrato && !st.finalizado) carregarResumo(false);
  }

  const tela = () => FLUXO[st.tela];
  const falaDe = (t) => {
    const txt = (t.tipo === 'titularNovo' && falaBoletos()) || (typeof t.fala === 'function' ? t.fala(st) : t.fala || '');
    return txt
      .replace(/\{atendente\}/g, nomeAtendente() || '[nome do atendente]')
      .replace(/\{primeiroNome\}/g, primeiroNome(st.cliente?.nome) || 'cliente')
      .replace(/\{nome\}/g, st.cliente?.nome || '[nome]');
  };

  // ---------- regras de avanço ----------
  // As verificações podem ser da tela ou só da opção marcada
  const checksDe = (t) => (typeof t.checks === 'function' ? t.checks(st) : t.checks) || t.opcoes?.[st.selecao[st.tela]]?.checks;
  function checksObrigatorios(t) { return t.checksOpcionais ? [] : checksDe(t) || []; }
  // Opção ou campo que só vale para alguns produtos. Ligação feita pela JMS não pergunta o produto: vale como internet
  const opcaoDoProduto = (o) => !o?.so || o.so.includes(st.produto || 'Internet');
  const ehChip = () => st.produto === 'Telefonia móvel';
  // Roteiros em finalização (LIBERAR_..., no .env): bloqueia qualquer opção que entre neles. Quem já está dentro continua
  // As telas de cada um. Opção que só encaminha (tela 45) diz o roteiro no próprio flows.js
  const ROTEIROS = { titularidade: [[55, 62]], plano: [[71, 77]], congelamento: [[78, 83]], cancelamento: [[42, 44]], venda: [[19, 24], [27, 27]], acordo: [[32, 32]], credito: [[33, 33]], desbloqueio: [[47, 47]] };
  const roteiroDe = (id) => { const n = Number(String(id || '').slice(1)); return Object.keys(ROTEIROS).find((k) => ROTEIROS[k].some(([de, ate]) => n >= de && n <= ate)); };
  const emFinalizacao = (roteiro) => Boolean(roteiro) && (modo.emFinalizacao || []).includes(roteiro);
  const EM_FINALIZACAO = 'Em finalização. Por enquanto, faça pelo IXC';
  const produtoFechado = (nome) => emFinalizacao(FLUXO.s04.produtos.find((p) => p.label === nome)?.roteiro);
  function travaDaOpcao(o) {
    const destino = typeof o?.next === 'function' ? o.next(st) : o?.next;
    if (destino === 's48' && modo.gravacaoAtendimento?.habilitada !== true) return 'Disponível no modo simulado · integração com o IXC real em validação';
    const roteiro = o?.roteiro || roteiroDe(destino);
    if (emFinalizacao(roteiro) && roteiroDe(st.tela) !== roteiro) return EM_FINALIZACAO;
    return '';
  }
  const opcaoDisponivel = (o) => !travaDaOpcao(o);

  function podeAvancar() {
    const t = tela();
    if (st.ticketCarregando) return [false, 'Aguarde o registro do atendimento…'];
    if (t.tipo === 'assinaturaInstalacao' && !st.campos.ixc_ticket?.os?.some(o => o.tarefa === '16')) return [false, 'Confirme a verificação da assinatura.'];
    if (st.tela === 's49' && (!st.campos.os_agendada || st.campos.os_numero !== st.campos.ixc_ticket?.os?.find(o => o.tarefa === '16')?.id)) return [false, 'Confirme o agendamento da OS de instalação.'];
    if (st.carregando) return [false, 'Aguarde a consulta…'];
    if (st.osCarregando) return [false, 'Aguarde a preparação da OS…'];
    if (st.cobCarregando) return [false, 'Aguarde a consulta de cobertura…'];
    if (telaCobertura(t)) {
      if (t.tipo === 'mudancaEndereco') prepararMudanca(t); // antes da consulta: trocar de contrato limpa os dados do anterior
      if (!coberturaVista(t)) return [false, 'Consulte a cobertura para continuar.'];
      if (st.selecao[st.tela] == null) return [false, 'Consulte pela localização da casa ou escolha verificar com a equipe.'];
    }
    if (t.tipo === 'identificacao') {
      if (!st.cliente) return [false, 'Localize o cadastro do cliente.'];
      if (!st.identidadeValidada) return [false, 'Valide a identidade antes de exibir dados.'];
      if (!st.contrato) return [false, 'Selecione o contrato.'];
      return [true, 'Identidade validada. Prossiga.'];
    }
    if (t.tipo === 'resumo' && !st.resumo) return [false, 'Aguarde a análise do contrato.'];
    if (t.tipo === 'produto') {
      if (!st.produto || produtoFechado(st.produto)) return [false, 'Selecione o produto relacionado.'];
      if (!st.relato.trim()) return [false, 'Descreva o relato do cliente.'];
    }
    if (t.tipo === 'motivo') {
      if (!opcaoDoProduto(t.opcoes[st.selecao[st.tela]])) return [false, 'Escolha um motivo deste produto.'];
      if (!opcaoDisponivel(t.opcoes[st.selecao[st.tela]])) return [false, 'Esta opção ainda não está liberada. Escolha outra.'];
    }
    if (t.tipo === 'cancelamento') {
      if (!st.resumo) return [false, 'Aguarde a consulta do contrato.'];
      const { falta } = contaCancelamento();
      if (falta) return [false, falta];
    }
    if (['cobranca', 'compromisso', 'posVenda', 'acordo', 'desbloqueio', 'melhoria', 'chipConferir', ...TELAS_TITULAR, ...TELAS_PLANO, ...TELAS_CONGELA].includes(t.tipo) && !st.resumo) return [false, 'Aguarde a consulta do contrato.'];
    if (t.tipo === 'finalizacao' && !protocoloValido()) return [false, 'Confira o protocolo do Opa: use só letras, números, ponto, barra e traço.'];
    if (TELAS_VENDA.includes(t.tipo)) {
      prepararVenda(t);
      const falta = faltaVenda(t);
      if (falta) return [false, falta];
    }
    if (TELAS_MUDANCA.includes(t.tipo)) {
      prepararMudanca(t);
      const falta = (t.tipo === 'mudancaVisita' && faltaEndereco()) || faltaMudanca(t) || (precisaCidade(t) && erroCidade());
      if (falta) return [false, falta];
      if (t.tipo === 'mudancaConferencia' && t.opcoes[st.selecao[st.tela]]?.valor === 'desistiu' && (st.endCarregando || !st.campos.me_end || st.campos.me_end.podeDesfazer)) return [false, 'Volte o endereço antigo antes de finalizar.'];
    }
    if (TELAS_CHIP.includes(t.tipo)) {
      prepararChip();
      const falta = faltaMudanca(t);
      if (falta) return [false, falta];
    }
    if (TELAS_CONGELA.includes(t.tipo)) {
      prepararCongela(t);
      const falta = faltaCongela(t);
      if (falta) return [false, falta];
    }
    if (TELAS_PLANO.includes(t.tipo)) {
      prepararPlano(t);
      const falta = faltaPlano(t);
      if (falta) return [false, falta];
    }
    if (TELAS_TITULAR.includes(t.tipo)) {
      prepararChip();
      prepararTitular(t);
      const falta = faltaTitular(t);
      if (falta) return [false, falta];
    }
    if (t.tipo === 'segundaVia' && !st.boletoId) return [false, 'Selecione o boleto.'];
    if (t.tipo === 'visita' && (!/^[1-9]\d*$/.test(String(st.campos.os_numero || '').trim()) || !String(st.campos.os_janela || '').trim())) return [false, 'Informe o número da OS e o período combinado.'];
    if (t.tipo === 'desbloqueio') {
      if (st.desbloqueando) return [false, 'Aguarde o IXC…'];
      if (!situacaoDesbloqueio()) return [false, 'Informe quando o desbloqueio foi usado.'];
      const op = t.opcoes[st.selecao[st.tela]];
      if (op && !opcaoDesbloqueio(op)) return [false, 'Selecione uma opção para seguir.'];
    }
    if (t.opcoes && (st.selecao[st.tela] == null || !opcaoDoProduto(t.opcoes[st.selecao[st.tela]]))) return [false, 'Selecione uma opção para seguir.'];
    if (t.opcoes && !opcaoDisponivel(t.opcoes[st.selecao[st.tela]])) return [false, 'Esta opção ainda não está liberada. Escolha outra.'];
    if (t.tipo === 'acordo' && t.opcoes[st.selecao[st.tela]].agendar) {
      const { falta } = lerAcordo();
      if (falta) return [false, falta];
    }
    if (telaCobertura(t)) {
      const falta = faltaCobertura(t);
      if (falta) return [false, falta];
    }
    if (t.tipo === 'posVenda') {
      const falta = faltaPosVenda(t.opcoes[st.selecao[st.tela]].valor);
      if (falta) return [false, falta];
    }
    if (t.tipo === 'compromisso' && t.opcoes[st.selecao[st.tela]].agendar) {
      const { falta } = lerCompromisso();
      if (falta) return [false, falta];
    }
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
      if (op.produto) st.produto = op.produto; // era outro produto
      if (t.salvarComo) st[t.salvarComo] = op.valor;
      if (op.resultado != null) st.resultado = op.resultado || null; // '' apaga o que uma escolha desfeita deixou
    }
    if (t.resultadoSugerido && !st.resultado) st.resultado = t.resultadoSugerido;
    return typeof next === 'function' ? next(st) : next;
  }

  function registrarPasso() {
    const t = tela();
    const passo = { num: t.num, titulo: t.titulo, escolha: null, campos: [], checks: [] };
    if (t.opcoes && st.selecao[st.tela] != null) passo.escolha = t.opcoes[st.selecao[st.tela]].label;
    camposVisiveis(t).forEach((c) => { const v = st.campos[c.id]; if (v && c.resumo !== 'fora') passo.campos.push(`${c.label}: ${c.resumo === 'mascarado' ? mascararDoc(v) : v}`); });
    (checksDe(t) || []).forEach((c, i) => { if ((st.checks[st.tela] || [])[i]) passo.checks.push(c); });
    if (t.tipo === 'produto') passo.campos.push(`Produto: ${st.produto}`, `Relato: ${st.relato}`);
    if (t.tipo === 'cancelamento') {
      const x = contaCancelamento();
      const { canc_fidelidade: fid, canc_pago: pago } = st.campos;
      if (fid === 'sim' && pago && x.tipo !== 'terminou' && !ehChip()) passo.campos.push(`Pagou de instalação: ${pago === 'naosei' ? 'não sabe' : brl(valorPago())}`);
      passo.campos.push(`Fidelidade: ${FIDELIDADE[fid]}`, `Multa estimada: ${textoMulta(x)}`);
    }
    if (t.tipo === 'posVenda') {
      const c = st.campos;
      if (c.pv_os) passo.campos.push(`Serviço: ${c.pv_os_texto}`);
      for (const p of PERGUNTAS_PV) if (c[p.id]) passo.campos.push(`${p.titulo} ${p.opcoes.find(([v]) => v === c[p.id])[1]}`);
    }
    if (t.tipo === 'cobranca' && !semFinanceiro()) {
      const x = contaCobranca();
      passo.campos.push(x.itens.length ? `Vencido: ${x.itens.length} boleto(s), ${brl(x.original)}, atraso de até ${emDias(x.maisAntigo.dias)}` : 'Nenhum boleto vencido');
    }
    if (t.tipo === 'compromisso') {
      const { data, precisa } = lerCompromisso(); const c = st.campos;
      const combinado = t.opcoes[st.selecao[st.tela]].agendar;
      if (data) passo.campos.push(`${combinado ? 'Data combinada' : 'Data pedida pelo cliente'}: ${diaBr(data)}`);
      if (combinado && precisa) passo.campos.push(`Autorizado por: ${c.cob_autorizou.trim()}`);
      if (c.cob_motivo?.trim()) passo.campos.push(`Motivo do atraso: ${c.cob_motivo.trim()}`);
    }
    if (t.tipo === 'acordo') passo.campos.push(...registroAcordo());
    if (t.tipo === 'desbloqueio') {
      const s = situacaoDesbloqueio();
      passo.campos.push({ pode: 'Pode usar: não usou neste mês nem no mês passado', liberado: 'Desbloqueio de confiança feito', usado: `Não pode usar: já usou em ${mesAno(usoDesbloqueio() === 'mes' ? 0 : -1)}`,
        restrito: 'Não pode usar: o IXC só libera depois do pagamento', normal: 'A internet não está bloqueada', outro: `Bloqueio que não é por fatura: ${st.resumo.contrato.statusInternetTexto}` }[s]);
      if (erroDesbloqueio()) passo.campos.push(erroDesbloqueio());
      if (s === 'liberado') passo.campos.push(`Liberado até: ${diaBr(fimDesbloqueio())}`);
    }
    if (TELAS_VENDA.includes(t.tipo)) passo.campos.push(...registroVenda(t));
    if (telaCobertura(t) && !cadastroAberto(t) && valorCampo(`${prefixoCobertura(t)}cep`)) passo.campos.push(`CEP: ${valorCampo(`${prefixoCobertura(t)}cep`)}`);
    if (telaCobertura(t) && coberturaDe(t)) passo.campos.push(`Cobertura: ${textoCobertura(coberturaDe(t))}`);
    if (t.tipo === 'mudancaVisita') passo.campos.unshift(`Visita: ${lerVisitaMudanca().quando}`);
    if (TELAS_TITULAR.includes(t.tipo)) passo.campos.push(...registroTitular(t));
    if (TELAS_CONGELA.includes(t.tipo)) passo.campos.push(...registroCongela(t));
    if (TELAS_PLANO.includes(t.tipo)) passo.campos.push(...registroPlano(t));
    if (t.tipo === 'titularCredito') { // idem: o resultado da análise não vai para o Opa
      passo.titulo = 'Condições do contrato novo';
      passo.escolha = { aprovado: 'Pode seguir', reprovado: 'Pode seguir', revisao: 'Encaminhado ao responsável' }[t.opcoes[st.selecao[st.tela]].valor] || passo.escolha;
    }
    if (t.tipo === 'credito') { // o resumo vai para o Opa: leva a condição, não o resultado da análise
      passo.titulo = 'Condições da instalação';
      if (['aprovado', 'reprovado'].includes(t.opcoes[st.selecao[st.tela]].valor)) passo.escolha = t.opcoes[st.selecao[st.tela]].valor === 'aprovado' ? 'Instalação grátis' : `Taxa de ${brl(window.REGRAS_CANCELAMENTO.taxaComDesconto)}`;
    }
    if (t.tipo === 'segundaVia' && st.boletoId) passo.campos.push(`Boleto: ${st.boletoId}`);
    if (t.tipo === 'encaminhamento' && st.campos.os_numero) passo.campos.push(`OS: ${st.campos.os_numero}`, `Período: ${st.campos.os_janela || 'a confirmar'}`);
    st.registro = st.registro.filter((p) => p.num !== t.num);
    st.registro.push(passo);
  }

  const categoriasTicket = { s05: 'suporte', s63: 'suporte', s29: 'financeiro', pendente_contratos: 'alteracao', s42: 'cancelamento', s25: 'comercial', s45: 'informacoes', s48: 'instalacao' };

  async function registrarTicket(categoria) {
    if (!categoria || !st.identidadeValidada || !st.contrato) return true;
    if (!modo.gravacaoAtendimento?.habilitada) {
      if (categoria === 'instalacao') { st.ticketErro = modo.gravacaoAtendimento?.mensagem || 'Instalação indisponível.'; render(); return false; }
      return true;
    }
    const pedido = st;
    st.ticketCarregando = true; st.ticketErro = ''; render();
    try {
      st.campos.ixc_ticket = await apiGravar(`/api/contratos/${st.contrato.id}/atendimento/abrir`, { atendimento: st.idAtendimento, confirmado: true, categoria, relato: st.relato });
      return st === pedido;
    } catch (e) { pedido.ticketErro = e.message; return false; }
    finally { pedido.ticketCarregando = false; if (st === pedido) render(); }
  }

  async function confirmarAssinatura() {
    if (st.ticketCarregando || !confirm('Confirma a verificação da assinatura no processo simulado?')) return;
    const pedido = st;
    st.ticketCarregando = true; st.ticketErro = ''; render();
    try {
      const ticket = await apiGravar(`/api/contratos/${st.contrato.id}/atendimento/assinatura`, { atendimento: st.idAtendimento, confirmado: true });
      if (st !== pedido) return;
      st.campos.ixc_ticket = ticket;
      const os = ticket.os.find(o => o.tarefa === '16');
      if (os && st.campos.os_confirmado !== os.id) aplicarOs({ osId: os.id, estado: 'confirmada', agendada: false });
    } catch (e) { pedido.ticketErro = e.message; }
    finally { pedido.ticketCarregando = false; if (st === pedido) render(); }
  }

  function painelTicket() {
    const t = st.campos.ixc_ticket;
    return `${t ? `<div class="aviso sob"><b>Atendimento IXC simulado #${esc(t.id)}</b> · Protocolo ${esc(t.protocolo)}${t.processo ? ` · Processo ${esc(t.processo)}` : ''}</div>` : ''}${st.ticketErro ? `<p class="aviso" role="alert">${esc(st.ticketErro)}</p>` : ''}`;
  }

  function corpoAssinaturaInstalacao() {
    const t = st.campos.ixc_ticket;
    const assinatura = t?.os?.find(o => o.tarefa === '15');
    const instalacao = t?.os?.find(o => o.tarefa === '16');
    return `<div class="painel"><h3>Processo 4 — instalação simulada</h3><p>OS de verificação de assinatura #${esc(assinatura?.id || '—')} · ${assinatura?.status === 'F' ? 'Concluída' : 'Aguardando verificação'}</p>${instalacao ? `<p>OS de instalação #${esc(instalacao.id)} · pronta para agendamento.</p>` : `<button class="primario" data-acao="confirmar-assinatura" ${st.ticketCarregando ? 'disabled' : ''}>Confirmar verificação da assinatura</button>`}</div>`;
  }

  async function avancar() {
    const [ok] = podeAvancar();
    if (!ok) return;
    const t = tela();
    if (precisaCidade(t)) {
      const pedido = st; const escolha = st.selecao[st.tela];
      const certa = await conferirCidade();
      if (!certa || st !== pedido || tela() !== t || st.selecao[st.tela] !== escolha || !podeAvancar()[0]) return;
    }
    if (t.opcoes?.[st.selecao[st.tela]]?.agendar) return { compromisso: agendarCompromisso, acordo: agendarAcordo, desbloqueio: agendarDesbloqueio, mudancaVisita: agendarMudanca, titularVisita: agendarTitular, chipTroca: agendarChip, chipPortabilidade: agendarChip, chipTicket: agendarChip, visita: agendarPlano, congelaIxc: agendarCongela }[t.tipo]();
    const doMotivo = t.opcoes?.[st.selecao.s70]?.next;
    const categoria = st.tela === 's70' ? categoriasTicket[typeof doMotivo === 'function' ? doMotivo(st) : doMotivo] : st.tela === 's03' && ['cobranca', 'posvenda'].includes(st.ativo) ? st.ativo : null;
    if (categoria && !await registrarTicket(categoria)) return;
    registrarPasso();
    // Problema depois da mudança: a visita de reparo é outra OS, não a da mudança
    if (t.tipo === 'mudancaConferencia' && t.opcoes[st.selecao[st.tela]].next === 's05') { limparDadosOs(); st.campos.os_apos_mudanca = true; }
    // A OS do aparelho é só da troca de plano: outra visita do mesmo atendimento tem a própria OS
    if (t.tipo === 'planoIxc' && !st.campos.os_do_plano) { limparDadosOs(); st.campos.os_do_plano = true; }
    if (t.tipo === 'planoFim' && t.opcoes[st.selecao[st.tela]].next === 's05' && st.campos.os_numero) { limparDadosOs(); st.campos.os_apos_mudanca = true; }
    direcao = 1;
    const next = proximaTela();
    if (t.tipo === 'finalizacao' && !next) {
      st.resultado = t.opcoes[st.selecao[st.tela]].label;
      st.textoFinal = textoResumo();
      st.finalizado = true;
      return concluirAtendimento();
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
    if (st.ticketCarregando) return;
    if (st.campos.ixc_ticket && st.historico.at(-1) === 's02') { alert('O atendimento já está vinculado ao contrato. Para atender outro contrato, inicie um novo atendimento.'); return; }
    if (!st.historico.length) return irPara(null);
    const saiu = tela().num;
    st.tela = st.historico.pop();
    // O passo volta ao resumo quando avançar de novo: um caminho abandonado não fica registrado
    st.registro = st.registro.filter((p) => p.num !== tela().num && p.num !== saiu);
    direcao = -1;
    render();
  }

  // Da consulta para o roteiro, com o cliente e o contrato já escolhidos. Começa no motivo; "Voltar" passa pelas telas anteriores
  function iniciarGuiado() {
    if (st.tarefa !== 'consulta' || !st.identidadeValidada || !st.contrato || !st.resumo) return;
    // A consulta também serve sem cliente na linha: no atendimento, a identidade precisa ser confirmada com ele
    if (!confirm(`Você está falando com o cliente e confirmou a identidade dele?\n\n${st.cliente.nome} · contrato ${st.contrato.id}`)) return;
    const { busca, clientes, cliente, contratos, contrato, resumo, anteriores } = st;
    st = { ...estadoInicial(), tarefa: 'atendimento', busca, clientes, cliente, contratos, contrato, resumo, anteriores, identidadeValidada: true, selecao: { ...st.selecao } };
    recuperado = false;
    const jaCliente = FLUXO.s01.opcoes.findIndex((o) => o.next === 's02');
    if (jaCliente >= 0) st.selecao.s01 = jaCliente;
    for (let i = 0; i < 5 && st.tela !== 's04' && podeAvancar()[0]; i++) {
      registrarPasso();
      const next = proximaTela();
      st.historico.push(st.tela);
      st.tela = next;
    }
    render();
    window.scrollTo(0, 0);
  }

  // Abre uma tarefa do menu, sempre do zero (null = menu inicial)
  function irPara(tarefa) {
    if (emFinalizacao(tarefa)) return;
    if (st.retorno && !st.finalizado) soltarRetorno(st.retorno.id);
    st = estadoInicial();
    st.tarefa = tarefa;
    recuperado = false;
    if (tarefa !== 'andamento') retornos.sucesso = '';
    apagarRascunho();
    if (tarefa === 'onus') carregarStatus(); // a gravação pode ter sido pausada ou o perfil mudado
    if (tarefa === 'os' || tarefa === 'atendimentos' || tarefa === 'onus') carregarLista(); // já desenha a tela
    else render();
    if (tarefa === 'usuarios') carregarUsuarios();
    if (tarefa === 'dashboard') carregarDashboard();
    if (tarefa === 'incidentes') carregarIncidentes();
    if (!tarefa || tarefa === 'andamento') carregarRetornos();
    window.scrollTo(0, 0);
  }

  const emAndamento = () => st.tarefa === 'atendimento' && !st.finalizado && st.historico.length > 0;
  // Só com cliente e contrato confirmados. Quem quer contratar ainda não tem cadastro: nome e telefone são digitados.
  // Um retorno já aberto sempre pode ser reagendado
  function podeAgendar() {
    if (!st.historico.length) return false;
    const querContratar = FLUXO.s01.opcoes[st.selecao.s01]?.next === 's19';
    // Ligação sem contato: dá para agendar outra tentativa antes de identificar
    const semContato = st.tela === 's40' && FLUXO.s40.opcoes[st.selecao.s40]?.valor === 'semcontato';
    return Boolean(st.retorno || querContratar || semContato || (st.cliente && st.identidadeValidada && st.contrato));
  }
  const perguntaSair = () => (st.retorno
    ? `${st.retorno.nome} continua em “Em andamento”, no ponto em que estava antes. O que você fez agora não fica guardado.\n\nPara guardar, use “Agendar retorno”. Sair mesmo assim?`
    : 'Há um atendimento em andamento. Sair vai descartá-lo.' + (podeAgendar() ? '\n\nSe o cliente vai continuar depois, use “Agendar retorno”. Sair mesmo assim?' : ' Continuar?'));
  function sairPara(tarefa) {
    if (st.ticketCarregando) return;
    if (!emAndamento() || confirm(perguntaSair())) irPara(tarefa);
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
      const anterior = FLUXO.s06.opcoes.findIndex((o) => o.valor === st.resumo?.diagnostico.sugestao);
      if (st.selecao.s06 === anterior && anterior >= 0 && resumo.diagnostico.sugestao !== st.resumo.diagnostico.sugestao) delete st.selecao.s06;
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
      lista.dados = await api(st.tarefa === 'onus' ? '/api/onus' : `/api/${st.tarefa === 'atendimentos' ? 'atendimentos' : 'os'}?${q}`);
      lista.atualizadoEm = new Date();
      lista.falhou = null;
      lista.novas = new Set();
    } catch (e) { lista.dados = null; lista.erro = e.message; }
    lista.carregando = false;
    if (st === pedido && st.lista === lista) {
      render(); // ignora resposta de filtro antigo
      if (st.tarefa === 'onus' && lista.dados) atualizarOnus(true); // a lista guardada no IXC pode estar velha
    }
  }

  // ---------- ONUs: atualização automática ----------
  const chaveOnu = (o) => `${o.idOlt}|${o.serial}`;
  const TITULO = document.title;
  const avisarNoTitulo = () => {
    const n = st.tarefa === 'onus' ? st.lista?.novas?.size || 0 : 0;
    document.title = !document.hidden ? TITULO : retornos.aviso ? `Retorno às ${horaDe(retornos.aviso.quando)} · ${TITULO}` : n ? `(${n}) ONU nova · ${TITULO}` : TITULO;
  };

  const naPrimaria = () => Boolean(st.aut && passoAtual().tipo === 'primaria');
  const vendoPendentes = () => Boolean(st.aut && passoAtual().tipo === 'onu');
  // Atualiza sem redesenhar a tela inteira: o filtro e o cursor ficam como estão
  // Pede ao IXC para consultar as OLTs (o "Consultar todas" do IXC). O servidor junta pedidos próximos
  async function atualizarOnus(manual = false) {
    const l = st.lista;
    if (st.tarefa !== 'onus' || (st.aut && !vendoPendentes() && !(manual && naPrimaria())) || !l?.dados || l.carregando || l.consultando || (!manual && l.auto === false)) return;
    const antes = new Set(l.dados.onus.map(chaveOnu));
    let dados = null;
    l.consultando = true; desenharOnus();
    try { dados = await api('/api/onus?consultar=1'); } catch (e) { l.falhou = e.message; }
    l.consultando = false;
    if (st.lista !== l) return;
    if (dados) {
      const agora = dados.onus.map(chaveOnu);
      l.novas = new Set(agora.filter((k) => !antes.has(k) || l.novas.has(k)));
      Object.assign(l, { dados, atualizadoEm: new Date(), falhou: null });
    } else if (st.lista === l) desenharOnus();
    avisarNoTitulo();
    if (!st.aut || vendoPendentes()) desenharOnus();
    desenharPrimaria();
  }
  setInterval(atualizarOnus, 60000);
  document.addEventListener('visibilitychange', avisarNoTitulo);

  function desenharOnus() {
    const alvo = app.querySelector('#lista-onus');
    if (alvo) alvo.innerHTML = listaOnus();
    const total = app.querySelector('#total-onus');
    if (total) total.innerHTML = totalPendentes();
    const seletor = app.querySelector('[data-acao="onu-olt"]');
    if (seletor && seletor.options.length !== oltsDaLista().length + 1) seletor.innerHTML = opcoesOlt();
  }

  function carregarSeNecessario() {
    const t = tela();
    if (['resumo', 'diagnostico', 'semConexao', 'quedas', 'financeiro', 'financeiroInfo', 'segundaVia', 'cancelamento', 'cobranca', 'compromisso', 'posVenda', 'acordo', 'desbloqueio', 'melhoria', 'chipConferir', ...TELAS_TITULAR, ...TELAS_PLANO, ...TELAS_CONGELA].includes(t.tipo)) carregarResumo(false);
  }

  let numeroBusca = 0;
  function limparDadosOs() {
    if (st.campos.os_estado === 'confirmada' && st.checks.s45) st.checks.s45[0] = false;
    for (const k of ['os_numero', 'os_janela', 'os_confirmado', 'os_estado', 'os_contrato', 'os_agendada', 'os_periodo_confirmado', 'os_dia', 'os_inicio', 'os_apos_mudanca', 'os_do_plano', 'os_atendimento']) delete st.campos[k];
    st.osErro = ''; st.osCarregando = false; delete st.checks.s17;
  }
  async function buscarCliente() {
    const termo = st.busca.trim();
    if (!termo) return;
    const pedido = st;
    const numero = ++numeroBusca;
    const mudou = () => st !== pedido || numero !== numeroBusca;
    limparDadosOs();
    Object.assign(st, { carregando: true, erro: null, clientes: null, cliente: null, contratos: null, contrato: null, identidadeValidada: false, resumo: null, anteriores: null, linhaTempoAberta: false, pix: {}, boletoId: null });
    render();
    try {
      const r = await api(`/api/clientes?busca=${encodeURIComponent(termo)}`);
      if (mudou()) return;
      st.clientes = r.clientes;
      if (r.clientes.length === 1) selecionarCliente(0, false);
    } catch (e) { if (mudou()) return; st.erro = e.message; }
    st.carregando = false; render();
  }

  function selecionarCliente(i, renderizar = true) {
    st.cliente = st.clientes[i];
    st.contratos = null; st.contrato = null; st.resumo = null; st.identidadeValidada = false;
    if (renderizar) render();
  }

  async function confirmarIdentidade(confirmado) {
    if (!st.cliente) return;
    if (!confirmado) {
      limparDadosOs();
      const { id, nome, documento } = st.cliente;
      st.cliente = { id, nome: mascararNome(nome), documento: mascararDoc(documento) };
      const pedido = st;
      Object.assign(st, { identidadeValidada: false, contratos: null, contrato: null, resumo: null, anteriores: null, linhaTempoAberta: false, pix: {}, boletoId: null, carregando: true });
      render();
      try { await apiGravar(`/api/clientes/${id}/revogar`); } catch (e) { if (st === pedido && st.cliente?.id === id) st.erro = e.message; }
      if (st === pedido && st.cliente?.id === id) { st.carregando = false; render(); }
      return;
    }
    const pedido = st;
    const cliente = st.cliente;
    const mudou = () => st !== pedido || st.cliente !== cliente;
    st.carregando = true; st.erro = null; render();
    try {
      const r = await apiGravar(`/api/clientes/${cliente.id}/identificar`, { confirmado: true, interna: st.tarefa === 'consulta' });
      if (mudou()) return;
      st.cliente = r.cliente;
      st.contratos = r.contratos;
      if (r.contratos.length === 1) st.contrato = r.contratos[0];
      st.identidadeValidada = true;
    } catch (e) { if (mudou()) return; st.erro = e.message; }
    st.carregando = false; render();
    carregarNaTarefa();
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
      ${t.opcoes.map((o, i) => (!opcaoDesbloqueio(o) || (o.cobertura && o.cobertura !== sugerida) || !opcaoDoProduto(o) ? '' : `
        <button class="opcao ${st.selecao[chave] === i && opcaoDisponivel(o) ? 'sel' : ''}" data-acao="opcao" data-i="${i}" ${opcaoDisponivel(o) ? '' : 'disabled'}>
          <span class="radio"></span>
          <span><b>${esc(o.label)}</b>${sugerida === o.valor ? ' <em class="selo">Sugestão automática</em>' : ''}<small>${esc(travaDaOpcao(o) || o.desc || '')}</small></span>
        </button>`)).join('')}
    </div></div>`;
  }

  function checksHtml(t) {
    const lista = checksDe(t);
    if (!lista) return '';
    const m = st.checks[st.tela] || [];
    return `<div class="painel"><h3>${t.checksOpcionais ? 'Verificar e ajustar se necessário' : 'Verificações'}</h3>
      ${lista.map((c, i) => `<label class="check"><input type="checkbox" data-acao="check" data-i="${i}" ${m[i] ? 'checked' : ''}> ${esc(t.tipo === 'finalizacao' && st.campos.ixc_ticket ? 'Resumo revisado e protocolo informado ao cliente' : c)}</label>`).join('')}
    </div>`;
  }

  // Os dados só aparecem, e só são cobrados, quando vão ser usados
  const camposVisiveis = (t) => camposDaEscolha(t).filter(opcaoDoProduto);
  function camposDaEscolha(t) {
    if (telaCobertura(t)) return cadastroAberto(t) ? t.campos : [];
    if (t.opcoes?.some((o) => o.pedeDados)) return t.opcoes[st.selecao[st.tela]]?.pedeDados ? t.campos : [];
    return t.campos || [];
  }

  function camposHtml(t) {
    const campos = camposVisiveis(t);
    if (!campos.length) return '';
    // OS confirmada pelo painel: mudar aqui não mudaria a OS no IXC. À mão, só quando ela foi aberta por lá
    const c = st.campos; const daOs = c.os_numero && c.os_confirmado === c.os_numero && c.os_estado;
    const doPainel = { os_numero: daOs, os_janela: daOs && c.os_agendada };
    return `<div class="painel"><h3>${esc(t.camposTitulo || 'Registro')}</h3>
      ${campos.map((c) => `<label class="campo"><span>${esc(c.label)}</span>
        <input type="text" data-acao="campo" data-id="${c.id}" value="${esc(st.campos[c.id] || '')}" placeholder="${esc(c.placeholder || '')}" ${st.tela === 's49' || doPainel[c.id] ? 'readonly' : ''}></label>${doPainel[c.id] ? `<p class="dica">Preenchido pelo painel.${c.id === 'os_janela' && st.tela === 's17' ? ' Para mudar o horário, use “Remarcar visita”.' : ''}</p>` : ''}${c.id === 'me_cidade' ? `<p class="erro" id="erro-cidade" role="alert" ${erroCidade() ? '' : 'hidden'}>${esc(erroCidade())}</p>` : ''}`).join('')}
    </div>`;
  }

  function avisoHtml(t) {
    const txt = typeof t.aviso === 'function' ? t.aviso(st) : t.aviso;
    return txt ? `<div class="aviso">${esc(txt)}</div>` : '';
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
    return window.avisoIncidentes(st.resumo, esc) + (a.length ? `<div class="aviso">Algumas consultas falharam e os dados podem estar incompletos:<br>${a.map(esc).join('<br>')}</div>` : '');
  }
  const consultaIndisponivel = (chave) => st.resumo?.consultas?.[chave] === 'indisponivel';
  const indisponivel = 'Consulta indisponível';
  const estadoSessao = (login) => login?.online === true ? 'Online' : login?.online === false ? 'Offline' : 'Não informado';
  const corSessao = (login) => login?.online === true ? 'bom' : login?.online === false ? 'ruim' : 'atencao';

  // ---------- painéis com dados do IXC ----------
  // O endereço pode ser do contrato ou do cadastro do cliente: a tela diz qual, para ninguém ir ao ponto errado
  const textoEndereco = (x) => `${esc(x.endereco || '—')}${x.enderecoDoCliente ? '<br><small>endereço do cadastro do cliente</small>' : ''}`;
  const avisoEndereco = (x) => (x?.enderecoRepetido ? '<div class="aviso sob"><b>Confirme o endereço com o cliente.</b> Ele tem mais de um contrato usando o endereço do cadastro, e um deles pode ser de outro local.</div>' : '');

  // ---------- histórico do cliente ----------
  // Linha do tempo do cliente e eventos de conexão do contrato selecionado.
  async function carregarAnteriores() {
    const pedido = st; const id = st.cliente.id;
    const minha = st.anteriores = { id, dados: null, erro: '', todos: false, filtro: st.anteriores?.filtro || 'todos' };
    try { minha.dados = await api(`/api/clientes/${encodeURIComponent(id)}/linha-tempo`); } catch (e) { minha.erro = e.message; }
    if (st === pedido && st.anteriores === minha) mostrarHistorico();
  }
  function mostrarHistorico() {
    const caixa = app.querySelector('#historico-cliente');
    if (caixa && st.linhaTempoAberta) caixa.innerHTML = historicoHtml();
  }

  function historicoHtml() {
    return window.renderLinhaTempo(st.anteriores, st.resumo, { esc, dataHoraBr });
  }

  function painelHistorico() {
    if (!st.cliente || !st.identidadeValidada) return '';
    const aberta = st.linhaTempoAberta;
    if (aberta && st.anteriores?.id !== st.cliente.id) carregarAnteriores();
    return `<section class="painel painel-historico"><div class="timeline-cabecalho"><h3>Linha do tempo do cliente</h3><div class="timeline-acoes">${aberta ? `<button class="mini" data-acao="hist-recarregar">${icone('atualizar')} Atualizar</button>` : ''}<button class="mini" data-acao="hist-abrir" aria-expanded="${aberta}" aria-controls="historico-cliente">${aberta ? 'Recolher' : 'Consultar histórico'} <span class="timeline-seta ${aberta ? 'aberta' : ''}">${icone('baixo')}</span></button></div></div><div id="historico-cliente" ${aberta ? '' : 'hidden'}>${aberta ? historicoHtml() : ''}</div></section>`;
  }

  function painelContrato() {
    const r = st.resumo; const c = r.contrato;
    const login = r.conexao[0];
    const fin = r.financeiro;
    const corRx = login?.fibra?.status || '';
    return `
      <div class="painel"><h3>Resumo do contrato <button class="mini" data-acao="atualizar">${icone('atualizar')} Atualizar dados</button></h3>
        ${linhas([
          ['Contrato', esc(`${c.id} · ${c.plano}`)],
          ['Status do contrato', esc(c.statusTexto), c.status === 'A' ? 'bom' : 'atencao'],
          ['Status de acesso', esc(c.statusInternetTexto), c.statusInternet === 'A' ? 'bom' : 'ruim'],
          ['Tempo de contrato', c.mesesDeContrato != null ? `${c.mesesDeContrato} meses` : '—'],
          ['Endereço', textoEndereco(c)],
        ])}${avisoEndereco(c)}
      </div>
      <div class="painel painel-diagnostico">${window.renderDiagnostico(r.diagnostico, esc, { titulo: 'Financeiro e conexão', integrado: true, dados: linhas([
          ['Boletos em aberto', semFinanceiro() ? indisponivel : `${fin.abertos.length}${fin.vencidos.length ? ` · <b>${fin.vencidos.length} vencido(s)</b>` : ''}`, semFinanceiro() ? 'atencao' : fin.vencidos.length ? 'ruim' : 'bom'],
          ['Últimos pagamentos', semFinanceiro() ? indisponivel : textoPagos(fin)],
          ['Conexão / login', consultaIndisponivel('conexao') ? indisponivel : login ? `${estadoSessao(login)} · ${esc(login.login)}` : 'Sem login vinculado', consultaIndisponivel('conexao') ? 'atencao' : corSessao(login)],
          ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra)), corRx],
          ['Data da leitura óptica', esc(login?.fibra?.dataLeitura ? dataHoraBr(login.fibra.dataLeitura) : 'Não informada pelo IXC')],
          ['Causa da última queda (ONU)', esc(login?.fibra?.classificacaoQueda?.texto || 'Não informada pelo IXC')],
          ['Conexões nos últimos 30 dias', textoSessoes(login), login?.desconexoes30d > 20 ? 'ruim' : ''],
          ['OS em andamento', consultaIndisponivel('os') ? indisponivel : r.os.length ? r.os.map(textoOS).join('<br>') : 'Nenhuma', consultaIndisponivel('os') || r.os.length ? 'atencao' : ''],
        ]) })}</div>`;
  }

  function painelConsultas() {
    const r = st.resumo; const login = r.conexao[0];
    return `<div class="painel painel-diagnostico">${window.renderDiagnostico(r.diagnostico, esc, { titulo: 'Consultas automáticas', integrado: true, controles: `<button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button>`, dados: linhas([
        ['Ocorrência na região', 'Verificar no IXC (etapa 2)', 'atencao'],
        ['Status financeiro', semFinanceiro() ? indisponivel : r.financeiro.vencidos.length ? `${r.financeiro.vencidos.length} vencido(s)` : 'Em dia', semFinanceiro() ? 'atencao' : r.financeiro.vencidos.length ? 'ruim' : 'bom'],
        ['Acesso', esc(r.contrato.statusInternetTexto), r.contrato.statusInternet === 'A' ? 'bom' : 'ruim'],
        ['Sessão PPPoE', consultaIndisponivel('conexao') ? indisponivel : login ? estadoSessao(login) : '—', corSessao(login)],
        ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra)), login?.fibra?.status || ''],
        ['Causa da última queda (ONU)', esc(login?.fibra?.classificacaoQueda?.texto || 'Não informada pelo IXC')],
        ['Conexões nos últimos 30 dias', textoSessoes(login)],
        ['OS em andamento', consultaIndisponivel('os') ? indisponivel : r.os.length ? r.os.map(textoOS).join('<br>') : 'Nenhuma', consultaIndisponivel('os') || r.os.length ? 'atencao' : ''],
      ]) })}</div>`;
  }

  function painelUltimoEvento() {
    const login = st.resumo.conexao[0];
    const ev = login?.ultimosEventos?.[0];
    return `<div class="painel"><h3>Último evento detectado</h3>
      ${linhas([
        ['Conexão', login ? estadoSessao(login) : '—', corSessao(login)],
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
    if (semFinanceiro()) return '<p class="aviso">Consulta financeira indisponível. Atualize os dados antes de orientar o cliente.</p>';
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
    return `<div class="painel"><h3>Consulta financeira <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>
      ${linhas([
        ['Boletos em aberto', semFinanceiro() ? indisponivel : String(fin.abertos.length), semFinanceiro() ? 'atencao' : fin.vencidos.length ? 'ruim' : ''],
        ['Fatura mais antiga', antigo ? `${dataBr(antigo.vencimento)} · ${brl(antigo.valorAberto)}` : '—'],
        ['Situação do serviço', esc(r.contrato.statusInternetTexto), r.contrato.statusInternet === 'A' ? 'bom' : 'ruim'],
      ])}
      ${tabelaBoletos(false)}
    </div>`;
  }

  // ---------- cancelamento ----------
  // Só calcula e orienta: o pedido é registrado no IXC pelo atendente. Regras em window.REGRAS_CANCELAMENTO (flows.js)
  const FIDELIDADE = {
    sim: 'Sim, ainda está na fidelidade',
    nao: 'Não tem ou já terminou',
    isento: 'Sem multa: a JMS descumpriu o contrato',
    verificar: 'Não sei, o financeiro vai conferir',
  };
  const lerReais = (v) => {
    const t = String(v || '').replace(/[R$\s]/g, '');
    if (!/^\d+(\.\d{3})*(,\d{1,2})?$|^\d+(\.\d{1,2})?$/.test(t)) return null;
    return Number(/,|\.\d{3}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t);
  };
  const diaLocal = (iso) => { const d = /^\d{4}-\d{2}-\d{2}/.test(iso || '') && new Date(`${iso.slice(0, 10)}T12:00`); return d && !isNaN(d) ? d : null; };
  // 31/01 + 1 mês é o último dia de fevereiro, não 03/03
  function somarMeses(d, n) {
    const r = new Date(d); r.setDate(1); r.setMonth(r.getMonth() + n);
    r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate()));
    return r;
  }

  // Trocou de contrato: a conta do anterior não vale
  function prepararCancelamento() {
    const c = st.campos; const ct = st.resumo.contrato;
    if (c.canc_contrato === String(ct.id)) return;
    Object.keys(c).filter((k) => k.startsWith('canc_')).forEach((k) => delete c[k]);
    Object.assign(c, { canc_contrato: String(ct.id), canc_inicio: diaLocal(ct.dataAtivacao) ? ct.dataAtivacao.slice(0, 10) : '' });
  }

  // "Quanto pagou de instalação": o IXC sugere, o atendente confirma
  function opcoesInstalacao() {
    const R = window.REGRAS_CANCELAMENTO; const taxa = st.resumo.contrato.taxaInstalacao;
    const ops = [['0', 'Nada', 'Instalação grátis'], [String(R.taxaComDesconto), brl(R.taxaComDesconto), 'Com desconto'], [String(R.taxaInstalacao), brl(R.taxaInstalacao), 'Taxa inteira, sem desconto'],
      ['outro', 'Outro valor', 'Digitar'], ['naosei', 'Não sei', 'O financeiro vai conferir']];
    const sugerida = !taxa ? null : ops.some(([v]) => v === String(taxa)) ? String(taxa) : 'outro';
    return { ops, sugerida };
  }
  const valorPago = () => (st.campos.canc_pago === 'outro' ? lerReais(st.campos.canc_pago_valor) : Number(st.campos.canc_pago));

  // Multa = benefício ÷ meses da fidelidade × meses que faltam. O mês já começado conta como cumprido
  function contaCancelamento() {
    prepararCancelamento();
    const R = window.REGRAS_CANCELAMENTO; const c = st.campos; const meses = st.resumo.contrato.mesesFidelidade || R.mesesFidelidade;
    if (!FIDELIDADE[c.canc_fidelidade]) return { falta: 'Informe se o cliente está na fidelidade.' };
    if (c.canc_fidelidade !== 'sim') return { tipo: c.canc_fidelidade, multa: c.canc_fidelidade === 'verificar' ? null : 0 };
    const inicio = diaLocal(c.canc_inicio); const hoje = diaLocal(dataLocal(new Date()));
    if (meses > R.mesesFidelidade) return { falta: `O IXC marca ${meses} meses de fidelidade, mais que os ${R.mesesFidelidade} do regulamento. Escolha “${FIDELIDADE.verificar}”.` };
    if (!inicio || inicio > hoje) return { falta: 'Confira a data de início da fidelidade.' };
    const fim = somarMeses(inicio, meses);
    if (fim <= hoje) return { tipo: 'terminou', multa: 0, fim };
    if (ehChip()) return { tipo: 'verificar', multa: null }; // sem instalação: a conta da internet não serve
    if (!c.canc_pago) return { falta: 'Informe quanto o cliente pagou de instalação.' };
    if (c.canc_pago === 'naosei') return { tipo: 'verificar', multa: null };
    const pago = valorPago();
    if (pago === null) return { falta: 'Digite quanto o cliente pagou de instalação.' };
    if (pago > R.taxaInstalacao) return { falta: `O valor pago não pode passar de ${brl(R.taxaInstalacao)}, que é a taxa inteira.` };
    const valor = Math.round((R.taxaInstalacao - pago) * 100) / 100;
    if (!valor) return { tipo: 'semDesconto', multa: 0 };
    const faltam = Array.from({ length: meses }, (_, k) => somarMeses(inicio, k)).filter((d) => d >= hoje).length;
    return { tipo: 'sim', valor, meses, faltam, fim, multa: Math.round((valor / meses) * faltam * 100) / 100 };
  }

  const diaBr = (d) => d.toLocaleDateString('pt-BR');
  function textoMulta(x) {
    if (x.tipo === 'sim') return x.faltam ? `${brl(x.multa)} (desconto de ${brl(x.valor)} ÷ ${x.meses} × ${x.faltam} ${x.faltam === 1 ? 'mês que falta' : 'meses que faltam'})` : 'Sem multa: o último mês da fidelidade já começou';
    return { terminou: `Sem multa: a fidelidade terminou em ${x.fim && diaBr(x.fim)}`, nao: 'Sem multa de fidelidade', semDesconto: 'Sem multa: o cliente pagou a taxa inteira de instalação', isento: 'Sem multa: precisa da confirmação do responsável', verificar: 'A confirmar pelo financeiro' }[x.tipo];
  }

  function mensagemCancelamento(x) {
    const R = window.REGRAS_CANCELAMENTO; const c = st.campos;
    const multa = x.tipo === 'verificar' || x.tipo === 'isento' ? 'Multa de fidelidade: vamos conferir e informar você.'
      : x.multa ? `Multa de fidelidade estimada: ${brl(x.multa)}, proporcional aos ${x.faltam === 1 ? '1 mês que falta' : `${x.faltam} meses que faltam`}.` : 'Não há multa de fidelidade.';
    return [
      `Olá, ${primeiroNome(st.cliente?.nome) || 'cliente'}. Registramos o seu pedido de cancelamento do contrato ${st.contrato.id}.`,
      c.canc_protocolo?.trim() && `Protocolo: ${c.canc_protocolo.trim()}`,
      `O cancelamento é concluído em até ${R.diasUteisEfetivar} dias úteis.`, multa,
      'Na última fatura é cobrado só o período usado.',
      !ehChip() && `O equipamento da JMS precisa ser devolvido, em bom estado, em até ${R.diasDevolucao} dias após o cancelamento. Se não for devolvido ou estiver danificado, é cobrado o valor de ${brl(R.multaEquipamento)}.`,
    ].filter(Boolean).join('\n');
  }

  function resultadoCancelamento() {
    const x = contaCancelamento(); const R = window.REGRAS_CANCELAMENTO;
    if (x.falta) return `<p class="dica">${esc(x.falta)}</p>`;
    return `${linhas([
      ['Multa de fidelidade', esc(textoMulta(x)), x.multa ? 'atencao' : ''],
      ...(x.tipo === 'sim' ? [['Fidelidade até', diaBr(x.fim)]] : []),
      ['Conclusão', `Em até ${R.diasUteisEfetivar} dias úteis`],
      ...(ehChip() ? [] : [['Equipamento', `Devolver em até ${R.diasDevolucao} dias após o cancelamento. Se não devolver ou danificar: ${brl(R.multaEquipamento)}`]]),
    ])}
      <h3 class="titulo-mensagem">Mensagem para o cliente <button class="mini" data-acao="copiar-cancelamento">${icone('copiar')} Copiar</button></h3>
      <pre class="resumo-txt">${esc(mensagemCancelamento(x))}</pre>
      <p class="dica">${ehChip() ? 'O financeiro confirma se há multa e qual é o valor final.' : 'A multa é uma estimativa pelo regulamento da oferta. O financeiro confirma o valor final, com os dias usados.'}</p>
      ${!emFinalizacao('titularidade') && (x.multa || (ehChip() && x.tipo === 'verificar' && st.campos.canc_fidelidade === 'sim')) ? '<div class="aviso sob">Para não pagar ' + (ehChip() ? 'multa' : 'a multa') + ', o cliente pode passar o contrato para outra pessoa. Informe uma vez só: se ele preferir cancelar, siga com o pedido.<br><button class="mini" data-acao="ir-titularidade">Abrir a troca de titularidade</button></div>' : ''}`;
  }

  function corpoCancelamento(t) {
    prepararCancelamento();
    const c = st.campos; const ct = st.resumo.contrato; const fin = st.resumo.financeiro;
    const emAberto = fin.abertos.reduce((s, b) => s + b.valorAberto, 0);
    const boletos = semFinanceiro() ? 'Não foi possível consultar' : fin.abertos.length ? `${fin.abertos.length} · ${brl(emAberto)}` : 'Nenhum';
    const { ops, sugerida } = opcoesInstalacao();
    return `${avisosResumo()}<div class="grade"><div>
        <div class="painel"><h3>Fidelidade</h3>
          ${linhas([['Contrato', esc(`${ct.id} · ${ct.plano}`)], ['Ativado em', esc(dataBr(ct.dataAtivacao))], ['Boletos em aberto', boletos, semFinanceiro() || fin.vencidos.length ? 'ruim' : '']])}
          <label class="campo sob"><span>O cliente está na fidelidade?</span><select data-acao="campo" data-id="canc_fidelidade"><option value="">Escolha…</option>${Object.entries(FIDELIDADE).map(([k, v]) => `<option value="${k}" ${c.canc_fidelidade === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
          <div id="canc-fidelidade" ${c.canc_fidelidade === 'sim' ? '' : 'hidden'}>
            <label class="campo"><span>Início da fidelidade (confira no contrato)</span><input type="date" data-acao="campo" data-id="canc_inicio" max="${dataLocal(new Date())}" value="${esc(c.canc_inicio || '')}"></label>
            ${ehChip() ? '<p class="dica">No chip, o painel não calcula a multa: o financeiro confirma o valor.</p>' : `<p class="rotulo-opcoes" id="rot-pago">Quanto o cliente pagou de instalação?</p>
            <div class="opcoes duas" role="group" aria-labelledby="rot-pago">${ops.map(([v, nome, desc]) => `<button type="button" class="opcao ${c.canc_pago === v ? 'sel' : ''}" aria-pressed="${c.canc_pago === v}" data-acao="canc-pago" data-v="${v}"><span class="radio"></span><span><b>${esc(nome)}</b>${sugerida === v ? ' <em class="selo">Está no IXC</em>' : ''}<small>${esc(desc)}</small></span></button>`).join('')}</div>
            ${c.canc_pago === 'outro' ? `<label class="campo sob"><span>Valor pago (R$)</span><input type="text" inputmode="decimal" data-acao="campo" data-id="canc_pago_valor" value="${esc(c.canc_pago_valor || '')}" placeholder="Ex.: 150,00" autocomplete="off"></label>` : ''}
            <p class="dica">${ct.taxaInstalacao ? `No IXC, a taxa de instalação deste contrato é ${brl(ct.taxaInstalacao)}. Confirme com o cliente.` : 'O IXC não informa a taxa deste contrato. Veja no contrato assinado ou marque “Não sei”.'}</p>`}</div></div>
        ${camposHtml(t)}${checksHtml(t)}</div>
      <div class="painel"><h3>Encerramento</h3><div id="canc-resultado">${resultadoCancelamento()}</div></div></div>`;
  }

  // A cada tecla, só o resultado muda: o campo não perde o foco
  function atualizarCancelamento() {
    app.querySelector('#canc-fidelidade').hidden = st.campos.canc_fidelidade !== 'sim';
    app.querySelector('#canc-resultado').innerHTML = resultadoCancelamento();
    atualizarRodape();
  }

  // ---------- cobrança ----------
  // Só calcula e orienta: nada é gravado no IXC. Regras em window.REGRAS_COBRANCA (flows.js)
  const semFinanceiro = () => consultaIndisponivel('financeiro') || (st.resumo?.avisos || []).some((a) => a.startsWith('Financeiro'));
  const diasEntre = (a, b) => Math.round((b - a) / 86400000);
  const somarDias = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
  const hojeLocal = () => diaLocal(dataLocal(new Date()));
  const emDias = (n) => (n === 1 ? '1 dia' : `${n} dias`);

  function contaCobranca() {
    const R = window.REGRAS_COBRANCA; const hoje = hojeLocal();
    const itens = st.resumo.financeiro.vencidos.filter((b) => diaLocal(b.vencimento)).map((b) => {
      const dias = diasEntre(diaLocal(b.vencimento), hoje);
      const acrescimo = b.valorAberto * (R.multaPorcento / 100 + (R.jurosMesPorcento / 100 / 30) * dias);
      return { ...b, dias, estimado: Math.round((b.valorAberto + acrescimo) * 100) / 100 };
    });
    const maisAntigo = itens.reduce((m, b) => (!m || b.dias > m.dias ? b : m), null);
    return { itens, maisAntigo, original: itens.reduce((s, b) => s + b.valorAberto, 0), total: itens.reduce((s, b) => s + b.estimado, 0) };
  }

  // "Pode ocorrer desde/a partir de", contando do boleto vencido mais antigo
  function prazoRegra(maisAntigo, dias) {
    const d = somarDias(diaLocal(maisAntigo.vencimento), dias);
    return `${d <= hojeLocal() ? 'Já pode ocorrer, desde' : 'Pode ocorrer a partir de'} ${diaBr(d)} (${dias} dias de atraso)`;
  }
  const linhasPrazos = (x) => (x.maisAntigo ? [
    ['Suspensão', prazoRegra(x.maisAntigo, window.REGRAS_COBRANCA.diasSuspensao)],
    ['Encerramento do contrato', prazoRegra(x.maisAntigo, window.REGRAS_COBRANCA.diasEncerramento)],
  ] : []);

  function corpoCobranca(t) {
    const x = contaCobranca(); const c = st.resumo.contrato; const R = window.REGRAS_COBRANCA;
    const aviso = semFinanceiro() ? 'Não consegui consultar os boletos. Não cobre o cliente antes de conferir no IXC.'
      : x.itens.length ? '' : 'Nenhum boleto vencido neste contrato agora. Não cobre o cliente. Se ele já tinha prometido pagar, marque “Já pagou” e confirme a baixa.';
    const tabela = x.itens.length ? `<table class="tabela"><thead><tr><th>Vencimento</th><th>Atraso</th><th>Valor</th><th>Estimado hoje</th></tr></thead><tbody>
        ${x.itens.map((b) => `<tr><td>${esc(dataBr(b.vencimento))}</td><td class="ruim">${emDias(b.dias)}</td><td>${brl(b.valorAberto)}</td><td>${brl(b.estimado)}</td></tr>`).join('')}</tbody></table>
        <p class="dica">Valor cheio do boleto, com multa de ${R.multaPorcento}% e juros de ${R.jurosMesPorcento}% ao mês. O desconto por pagar em dia não vale mais. É uma estimativa: vale o valor do boleto atualizado.</p>` : '';
    return `${avisosResumo()}${aviso ? `<div class="aviso">${aviso}</div>` : ''}<div class="grade">
      <div class="painel"><h3>Boletos vencidos <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>
        ${linhas([['Contrato', esc(`${c.id} · ${c.plano}`)], ['Serviço hoje', esc(c.statusInternetTexto), c.statusInternet === 'A' ? 'bom' : 'ruim'],
    ...(x.itens.length ? [['Total estimado', brl(x.total), 'ruim']] : []), ...linhasPrazos(x)])}
        ${tabela}</div>${opcoesHtml(t)}</div>`;
  }

  // Trocou de contrato: o combinado do anterior não vale
  function prepararCompromisso() {
    const c = st.campos; const id = String(st.contrato?.id || '');
    if (c.cob_contrato === id) return;
    Object.keys(c).filter((k) => k.startsWith('cob_')).forEach((k) => delete c[k]);
    c.cob_contrato = id;
  }
  const DIAS_COMPROMISSO = 89; // o retorno aceita até 90 dias
  function lerCompromisso() {
    prepararCompromisso();
    const d = diaLocal(st.campos.cob_data); const dias = d ? diasEntre(hojeLocal(), d) : null;
    if (!d) return { falta: 'Informe a data combinada.' };
    if (dias < 0) return { falta: 'A data combinada já passou.' };
    if (dias > DIAS_COMPROMISSO) return { falta: `Escolha uma data dentro de ${DIAS_COMPROMISSO} dias.` };
    const precisa = dias > window.REGRAS_COBRANCA.diasPrazoSemSupervisor;
    return { data: d, dias, precisa, falta: precisa && !st.campos.cob_autorizou?.trim() ? 'Informe quem autorizou o prazo ou escolha “Precisa do supervisor”.' : '' };
  }

  function situacaoCompromisso() {
    const x = lerCompromisso(); const { maisAntigo } = contaCobranca();
    if (!x.data) return `<p class="dica">${esc(x.falta)}</p>`;
    const suspende = maisAntigo && somarDias(diaLocal(maisAntigo.vencimento), window.REGRAS_COBRANCA.diasSuspensao);
    return `<p class="dica">${x.dias ? `Prazo de ${emDias(x.dias)}.` : 'Pagamento hoje.'} ${x.precisa ? 'Precisa da autorização do supervisor.' : 'Dentro do prazo que o atendente pode dar.'}${suspende && suspende > hojeLocal() && suspende <= x.data ? ` A suspensão pode ocorrer antes, a partir de ${diaBr(suspende)}. Avise o cliente.` : ''}</p>`;
  }

  function corpoCompromisso(t) {
    prepararCompromisso();
    const x = contaCobranca(); const c = st.campos; const R = window.REGRAS_COBRANCA; const lido = lerCompromisso();
    return `${avisosResumo()}${avisoHtml(t)}<div class="grade"><div>
      <div class="painel"><h3>Compromisso</h3>
        <label class="campo"><span>Data combinada para o pagamento</span><input type="date" data-acao="campo" data-id="cob_data" min="${dataLocal(new Date())}" max="${dataLocal(somarDias(new Date(), DIAS_COMPROMISSO))}" value="${esc(c.cob_data || '')}"></label>
        <div id="cob-situacao">${situacaoCompromisso()}</div>
        <label class="campo" id="cob-autorizou" ${lido.precisa ? '' : 'hidden'}><span>Supervisor que autorizou o prazo</span><input type="text" data-acao="campo" data-id="cob_autorizou" maxlength="60" value="${esc(c.cob_autorizou || '')}" placeholder="Nome do supervisor" autocomplete="off"></label>
        <label class="campo"><span>Motivo do atraso (opcional)</span><input type="text" data-acao="campo" data-id="cob_motivo" maxlength="200" value="${esc(c.cob_motivo || '')}" placeholder="Ex.: recebe no dia 5" autocomplete="off"></label></div>
      <div class="painel"><h3>Situação</h3>${linhas([
    ['Total estimado hoje', semFinanceiro() ? 'Não foi possível consultar' : x.itens.length ? brl(x.total) : 'Nenhum boleto vencido'],
    ['Serviço hoje', esc(st.resumo.contrato.statusInternetTexto)], ...linhasPrazos(x),
    ['Prazo sem supervisor', R.diasPrazoSemSupervisor ? `Até ${emDias(R.diasPrazoSemSupervisor)}` : 'Nenhum: todo prazo precisa de autorização'],
  ])}</div></div>${opcoesHtml(t)}</div>`;
  }

  // A cada tecla, só o que depende da data muda: o campo não perde o foco
  function atualizarCompromisso() {
    app.querySelector('#cob-autorizou').hidden = !lerCompromisso().precisa;
    app.querySelector('#cob-situacao').innerHTML = situacaoCompromisso();
    atualizarRodape();
  }

  // O combinado vira um retorno: no dia, alguém abre e confere se pagou
  function agendarCompromisso() {
    const { data } = lerCompromisso(); const c = st.campos; const dia = dataLocal(data);
    const { itens, total } = contaCobranca();
    abrirAgendar({
      dia, hora: new Date(`${dia}T16:00`) > new Date() ? '16:00' : '', motivo: 'Promessa de pagamento',
      observacao: [`Prometeu pagar em ${diaBr(data)}.`, itens.length && `Vencido hoje: ${brl(total)} (estimado).`, c.cob_autorizou?.trim() && `Autorizado por ${c.cob_autorizou.trim()}.`, c.cob_motivo?.trim() && `Motivo: ${c.cob_motivo.trim()}`].filter(Boolean).join(' '),
    });
  }

  // ---------- renegociação ----------
  // Só calcula, orienta e registra: o acordo é feito no IXC
  const emReais = (v) => Math.round(v * 100) / 100;
  // Trocou de contrato: o acordo do anterior não vale. Começa com todas as vencidas marcadas
  function prepararAcordo() {
    const c = st.campos; const id = String(st.contrato?.id || '');
    if (c.neg_contrato === id) return;
    Object.keys(c).filter((k) => k.startsWith('neg_')).forEach((k) => delete c[k]);
    Object.assign(c, { neg_contrato: id, neg_ids: contaCobranca().itens.map((b) => String(b.id)) });
  }

  // As vencidas e só a próxima a vencer: o contrato pode ter o ano inteiro lançado
  function faturasDoAcordo() {
    const vencidas = contaCobranca().itens; const ids = new Set(vencidas.map((b) => b.id));
    const proxima = st.resumo.financeiro.abertos.filter((b) => !ids.has(b.id) && diaLocal(b.vencimento) >= hojeLocal())
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0];
    return [...vencidas, ...(proxima ? [{ ...proxima, dias: 0, estimado: proxima.valorAberto }] : [])].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  }

  function lerAcordo() {
    prepararAcordo();
    const c = st.campos; const R = window.REGRAS_COBRANCA; const todas = faturasDoAcordo();
    const dentro = todas.filter((b) => c.neg_ids.includes(String(b.id))); const fora = todas.filter((b) => !dentro.includes(b));
    const soma = (l, k) => emReais(l.reduce((s, b) => s + b[k], 0));
    const valor = lerReais(c.neg_valor); const data = diaLocal(c.neg_data); const dias = data ? diasEntre(hojeLocal(), data) : null;
    const x = { dentro, fora, original: soma(dentro, 'valorAberto'), estimado: soma(dentro, 'estimado'), valor, data, dias };
    if (semFinanceiro()) return { ...x, falta: 'Não consegui consultar os boletos. Atualize antes de fechar o acordo.' };
    if (!dentro.length) return { ...x, falta: 'Marque as faturas que entram no acordo.' };
    if (!valor) return { ...x, falta: 'Digite o valor combinado. Ex.: 90,00' };
    // A multa e os juros são estimados: aceita uma pequena diferença do IXC
    if (valor > x.estimado + 1) return { ...x, falta: `O valor combinado passa do total com multa e juros, ${brl(x.estimado)}. Confira.` };
    if (!data) return { ...x, falta: 'Informe até quando o cliente vai pagar.' };
    if (dias < 0) return { ...x, falta: 'A data do pagamento já passou.' };
    if (dias > DIAS_COMPROMISSO) return { ...x, falta: `Escolha uma data dentro de ${DIAS_COMPROMISSO} dias.` };
    const abatido = Math.max(0, emReais(x.estimado - valor));
    const precisa = dias > R.diasPrazoSemSupervisor || abatido > emReais(x.estimado * R.descontoSemSupervisorPorcento / 100);
    return { ...x, completo: true, precisa, falta: precisa && !c.neg_autorizou?.trim() ? 'Informe o supervisor que autorizou ou escolha “Precisa do supervisor”.' : '' };
  }

  const lista = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0]);
  const datasDe = (l) => lista(l.map((b) => dataBr(b.vencimento)));
  const textoDesconto = (x) => {
    if (x.valor < x.original) return `${brl(x.original - x.valor)} (${Math.round((1 - x.valor / x.original) * 100)}% das faturas), sem multa e juros`;
    return x.estimado - x.valor > 0.005 ? `${brl(x.estimado - x.valor)} da multa e dos juros` : 'Nenhum';
  };
  const bloqueado = () => st.resumo.contrato.statusInternet !== 'A';

  function mensagemAcordo(x) {
    return [
      `O acordo fica em ${brl(x.valor)}, para pagar até ${diaBr(x.data)}.`,
      `${x.dentro.length > 1 ? 'Ele inclui as faturas de' : 'Ele inclui a fatura de'} ${datasDe(x.dentro)}.`,
      x.fora.length && `${x.fora.length > 1 ? 'Não estão incluídas as faturas de' : 'Não está incluída a fatura de'} ${lista(x.fora.map((b) => `${dataBr(b.vencimento)} (${brl(b.valorAberto)})`))}.`,
      bloqueado() && 'A internet continua bloqueada até o pagamento. Depois de pagar, envie o comprovante por aqui.',
      'Se passar da data, o acordo perde a validade.',
      'Posso confirmar?',
    ].filter(Boolean).join('\n');
  }

  function contaAcordo() {
    const x = lerAcordo();
    return linhas([['Total das faturas', brl(x.original)], ['Com multa e juros, hoje', `${brl(x.estimado)} (estimado)`],
      ...(x.valor && x.dentro.length && x.valor <= x.estimado + 1 ? [['Desconto', textoDesconto(x), x.estimado - x.valor > 0.005 ? 'atencao' : '']] : [])]);
  }
  function textoAcordo() {
    const x = lerAcordo();
    return x.completo ? `<h3>Leia para o cliente <button class="mini" data-acao="copiar-mensagem">${icone('copiar')} Copiar</button></h3><pre class="resumo-txt" id="mensagem-cliente">${esc(mensagemAcordo(x))}</pre>`
      : `<h3>Leia para o cliente</h3><p class="dica">${esc(x.falta)}</p>`;
  }

  function corpoAcordo(t) {
    const x = lerAcordo(); const c = st.campos;
    const aviso = semFinanceiro() ? 'Não consegui consultar os boletos. Não feche acordo antes de conferir no IXC.'
      : contaCobranca().itens.length ? '' : 'Nenhum boleto vencido neste contrato agora. Confira o contrato antes de fazer um acordo.';
    const faturas = [...x.dentro, ...x.fora].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    return `${avisosResumo()}${aviso ? `<div class="aviso">${aviso}</div>` : ''}${avisoHtml(t)}<div class="grade"><div>
      <div class="painel"><h3>O que entra no acordo <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>
        ${faturas.map((b) => `<label class="check fatura"><input type="checkbox" data-acao="neg-fatura" data-id="${esc(b.id)}" ${x.dentro.includes(b) ? 'checked' : ''}><span>${esc(dataBr(b.vencimento))} <small class="${b.dias ? 'ruim' : ''}">${b.dias ? `${emDias(b.dias)} de atraso` : 'ainda não venceu'}</small></span><b>${brl(b.valorAberto)}</b></label>`).join('') || '<p class="dica">Nenhuma fatura em aberto.</p>'}
        <div id="neg-conta">${contaAcordo()}</div></div>
      <div class="painel"><h3>Acordo</h3><div class="form-linha">
        <label class="campo"><span>Valor combinado (R$)</span><input type="text" inputmode="decimal" data-acao="campo" data-id="neg_valor" maxlength="12" value="${esc(c.neg_valor || '')}" placeholder="Ex.: 90,00" autocomplete="off"></label>
        <label class="campo"><span>Pagar até</span><input type="date" data-acao="campo" data-id="neg_data" min="${dataLocal(new Date())}" max="${dataLocal(somarDias(new Date(), DIAS_COMPROMISSO))}" value="${esc(c.neg_data || '')}"></label></div>
        <label class="campo" id="neg-autorizou" ${x.precisa ? '' : 'hidden'}><span>Supervisor que autorizou este valor e esta data</span><input type="text" data-acao="campo" data-id="neg_autorizou" maxlength="60" value="${esc(c.neg_autorizou || '')}" placeholder="Nome do supervisor" autocomplete="off"></label>
        <p class="dica" id="neg-refazer" role="status" ${c.neg_refazer ? '' : 'hidden'}>O acordo mudou. Peça a autorização do supervisor de novo.</p></div></div>
      <div><div class="painel" id="neg-texto">${textoAcordo()}</div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  // A autorização vale para aquele valor, aquela data e aquelas faturas
  function mudouAcordo() {
    const c = st.campos;
    if (c.neg_autorizou?.trim()) c.neg_refazer = true;
    delete c.neg_autorizou;
    delete st.checks[st.tela];
    app.querySelectorAll('[data-acao="check"]').forEach((e) => { e.checked = false; });
  }
  function atualizarAcordo(campo) {
    const c = st.campos;
    if (campo === 'neg_autorizou') delete c.neg_refazer; else mudouAcordo();
    const x = lerAcordo(); const autorizou = app.querySelector('#neg-autorizou');
    autorizou.hidden = !x.precisa;
    if (campo !== 'neg_autorizou') autorizou.querySelector('input').value = '';
    app.querySelector('#neg-refazer').hidden = !(c.neg_refazer && x.precisa);
    app.querySelector('#neg-conta').innerHTML = contaAcordo();
    app.querySelector('#neg-texto').innerHTML = textoAcordo();
    atualizarRodape();
  }

  function registroAcordo() {
    const x = lerAcordo(); const op = tela().opcoes[st.selecao[st.tela]]; const c = st.campos;
    return [
      x.dentro.length && `Faturas: ${datasDe(x.dentro)} · ${brl(x.original)}`,
      x.completo && `${op.agendar ? 'Acordo' : 'Proposta, sem acordo'}: ${brl(x.valor)} até ${diaBr(x.data)}`,
      x.completo && `Desconto: ${textoDesconto(x)}`,
      x.completo && x.precisa && c.neg_autorizou?.trim() && `Autorizado por: ${c.neg_autorizou.trim()}`,
    ].filter(Boolean);
  }

  const horaDaConferencia = (dia) => (new Date(`${dia}T16:00`) > new Date() ? '16:00' : '');
  function agendarAcordo() {
    const x = lerAcordo(); const dia = dataLocal(x.data); const c = st.campos;
    abrirAgendar({ dia, hora: horaDaConferencia(dia), motivo: 'Promessa de pagamento',
      observacao: [`Acordo de ${brl(x.valor)} para pagar até ${diaBr(x.data)}.`, `Faturas: ${x.dentro.length > 6 ? `${x.dentro.length} faturas` : datasDe(x.dentro)}.`, x.precisa && `Autorizado por ${c.neg_autorizou.trim()}.`, 'Se não pagou, o acordo perdeu a validade.'].filter(Boolean).join(' ') });
  }

  // ---------- desbloqueio de confiança ----------
  // Regra da JMS: vale 3 dias e não pode em dois meses seguidos. O IXC informa a data do último uso;
  // a pergunta só aparece se ele não informar
  const usoDesbloqueio = () => st.resumo?.contrato.desbloqueio?.uso || (st.campos.des_contrato === String(st.contrato?.id || '') ? st.campos.des_uso : '') || '';
  const inicioDesbloqueio = () => diaLocal(st.resumo?.contrato.desbloqueio?.ultimo) || hojeLocal();
  const fimDesbloqueio = () => somarDias(inicioDesbloqueio(), window.REGRAS_COBRANCA.diasDesbloqueio);
  const mesAno = (n) => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth() + n, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };
  const erroDesbloqueio = () => (st.desErro?.contrato === String(st.contrato?.id) ? st.desErro.motivo : '');
  // pode | liberado | usado | restrito | normal (sem bloqueio) | outro (bloqueio que não é por fatura) | '' (falta responder)
  function situacaoDesbloqueio() {
    const c = st.resumo?.contrato; const d = c?.desbloqueio;
    if (!d) return '';
    if (!bloqueado()) return (d.ativo || st.campos.des_feito === String(c.id) || d.ultimo === dataLocal(hojeLocal())) && fimDesbloqueio() >= hojeLocal() ? 'liberado' : 'normal';
    if (!d.porFatura) return 'outro';
    const uso = usoDesbloqueio();
    if (!uso) return '';
    return uso !== 'nao' ? 'usado' : d.restricao ? 'restrito' : 'pode';
  }
  const opcaoDesbloqueio = (o) => !o.quando || o.quando.includes(situacaoDesbloqueio());

  function mensagemDesbloqueio(s) {
    const nome = primeiroNome(st.cliente?.nome) || 'Olá';
    const saidas = `Se você já pagou, envie o comprovante por aqui para liberarmos a conexão.

Se ainda não conseguiu pagar, posso verificar um acordo para você regularizar as faturas. Como prefere?`;
    if (s === 'liberado') {
      const fim = fimDesbloqueio();
      return `📢 AVISO – DESBLOQUEIO DE CONFIANÇA

O desbloqueio de confiança tem o prazo de ${emDias(window.REGRAS_COBRANCA.diasDesbloqueio)}.

Sua conexão será liberada até o dia ${doisDigitos(fim.getDate())}/${doisDigitos(fim.getMonth() + 1)}

⚠️ Atenção: Caso o pagamento não seja realizado dentro desse prazo, o sistema bloqueará novamente sua conexão. Nesse caso, o desbloqueio será realizado somente mediante o envio do comprovante de pagamento.

🛜 Importante: O desbloqueio de confiança é um benefício oferecido exclusivamente para situações de emergência e não poderá ser utilizado em dois meses consecutivos.

Agradecemos a compreensão! 💙`;
    }
    if (s === 'restrito') return `${nome}, neste momento o sistema só libera a conexão depois do pagamento das faturas vencidas.\n\n${saidas}`;
    const mes = usoDesbloqueio() === 'mes' ? 0 : -1;
    return `${nome}, verifiquei que o desbloqueio de confiança já foi usado em ${mesAno(mes)}. Ele não pode ser usado em dois meses consecutivos, então só poderá ser pedido de novo a partir de ${mesAno(mes + 2)}.\n\n${saidas}`;
  }

  function acaoDesbloqueio(s) {
    const g = modo.gravacaoDesbloqueio || {}; const c = st.resumo.contrato; const ultimo = c.desbloqueio?.ultimo;
    const falha = erroDesbloqueio() ? `<p class="erro" role="alert">${esc(erroDesbloqueio())}</p>` : '';
    const caixa = (titulo, texto, classe = '') => `<div class="aviso ${classe} sob" role="status"><b>${esc(titulo)}</b><br>${esc(texto)}</div>`;
    if (s === 'liberado') return caixa(`Internet liberada até ${diaBr(fimDesbloqueio())}`, 'Envie o aviso ao cliente. Se a internet não voltar em alguns minutos, peça para ele desligar e ligar o roteador.', 'novidade');
    if (s === 'usado') return caixa('Não pode liberar agora', ultimo ? `Já usou em ${dataBr(ultimo)}. Não pode em dois meses seguidos.` : 'Já usou. Não pode em dois meses seguidos.');
    if (s === 'restrito') return caixa('Não pode liberar agora', 'O IXC marcou este contrato com restrição: só libera depois do pagamento.');
    if (s === 'normal') return caixa('A internet não está bloqueada', 'Não há o que liberar. Confira se escolheu o contrato certo ou se o problema é outro.');
    if (s === 'outro') return caixa('Este bloqueio não é por fatura', c.congelado ? emFinalizacao('congelamento') ? 'O contrato está congelado. Fale com o supervisor.' : 'O contrato está congelado. Para voltar, use a opção “Congelar ou descongelar”.' : `Situação no IXC: ${c.statusInternetTexto}. O desbloqueio de confiança não resolve. Fale com o supervisor.`);
    if (s !== 'pode') return '';
    if (!g.habilitada) return `<p class="aviso sob">${esc(g.mensagem || 'O desbloqueio pelo painel não está ligado.')} Peça ao supervisor para liberar o contrato ${esc(c.id)} e confira de novo.</p><button class="mini" data-acao="atualizar">${icone('atualizar')} Conferir de novo</button>`;
    return `${falha}<p class="dica sob">O cliente pode usar. A internet fica liberada até ${diaBr(somarDias(hojeLocal(), window.REGRAS_COBRANCA.diasDesbloqueio))}.</p><button class="primario" data-acao="desbloquear" ${st.desbloqueando ? 'disabled' : ''}>${st.desbloqueando ? 'Liberando…' : 'Liberar agora'}</button>`;
  }

  function corpoDesbloqueio(t) {
    const s = situacaoDesbloqueio(); const x = contaCobranca(); const d = st.resumo.contrato.desbloqueio || {};
    const uso = usoDesbloqueio(); const perguntar = !d.uso && d.porFatura;
    const ops = [['nao', 'Não usou', 'Nem neste mês, nem no mês passado'], ['mes', 'Usou neste mês', mesAno(0)], ['passado', 'Usou no mês passado', mesAno(-1)]];
    return `${avisosResumo()}${s === 'pode' ? avisoHtml(t) : ''}<div class="grade"><div>
      <div class="painel" id="des-acao"><h3>Situação <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${linhas([
    ['Contrato', esc(`${st.resumo.contrato.id} · ${st.resumo.contrato.plano}`)], ['Internet hoje', esc(st.resumo.contrato.statusInternetTexto), bloqueado() ? 'ruim' : 'bom'],
    ['Faturas vencidas', semFinanceiro() ? 'Não foi possível consultar' : x.itens.length ? `${x.itens.length} · ${brl(x.total)} (estimado hoje)` : 'Nenhuma'],
    ...(d.uso ? [['Último desbloqueio', d.ultimo ? dataBr(d.ultimo) : 'Nunca usou']] : [])])}${acaoDesbloqueio(s)}</div>
      ${perguntar ? `<div class="painel"><h3>O desbloqueio de confiança já foi usado?</h3><p class="dica sob">O IXC não informou a data. Confira com o supervisor.</p>
        <div class="opcoes" role="group" aria-label="Quando o desbloqueio foi usado">${ops.map(([v, nome, desc]) => `<button type="button" class="opcao ${uso === v ? 'sel' : ''}" aria-pressed="${uso === v}" data-acao="des-uso" data-v="${v}"><span class="radio"></span><span><b>${nome}</b><small>${esc(desc)}</small></span></button>`).join('')}</div></div>` : ''}</div>
      <div>${['liberado', 'usado', 'restrito'].includes(s) ? `<div class="painel"><h3>Mensagem para o cliente <button class="mini" data-acao="copiar-mensagem">${icone('copiar')} Copiar</button></h3>
        <pre class="resumo-txt" id="mensagem-cliente">${esc(mensagemDesbloqueio(s))}</pre></div>` : ''}${s ? `${opcoesHtml(t)}${checksHtml(t)}` : ''}</div></div>`;
  }

  function liberarConfianca() {
    const pedido = st; const contrato = String(st.contrato?.id || '');
    if (st.desbloqueando || situacaoDesbloqueio() !== 'pode') return;
    const conferencia = linhas([['Cliente', esc(st.cliente.nome)], ['Contrato', esc(contrato)], ['Liberada até', diaBr(somarDias(hojeLocal(), window.REGRAS_COBRANCA.diasDesbloqueio))]]);
    abrirJanela('Liberar a internet', `<div class="os-conferencia">${conferencia}</div><label class="check sob"><input type="checkbox" name="confirmado" required> O cliente sabe que precisa pagar até essa data e que não poderá pedir de novo no mês que vem.</label>`, 'Liberar agora', async (d) => {
      pedido.desbloqueando = true; pedido.desErro = null; if (st === pedido) render();
      try {
        const r = await apiGravar(`/api/contratos/${contrato}/desbloquear`, { confirmado: d.confirmado === 'on' });
        if (r.estado === 'confirmada') { pedido.campos.des_feito = contrato; delete pedido.selecao.s47; delete pedido.checks.s47; } else pedido.desErro = { contrato, motivo: r.motivo };
      } finally { pedido.desbloqueando = false; if (st === pedido) render(); }
      if (st === pedido && String(st.contrato?.id) === contrato) await carregarResumo(true);
    }, 'os-popup');
  }

  function agendarDesbloqueio() {
    const fim = fimDesbloqueio(); const dia = dataLocal(fim);
    abrirAgendar({ dia, hora: horaDaConferencia(dia), motivo: 'Promessa de pagamento',
      observacao: `Desbloqueio de confiança liberado até ${diaBr(fim)}. Confira se pagou. Sem pagamento, o sistema bloqueia de novo e só libera com o comprovante.` });
  }

  // ---------- pós-venda ----------
  const PERGUNTAS_PV = [
    { id: 'pv_funciona', titulo: 'A internet está funcionando bem?', opcoes: [['sim', 'Sim'], ['nao', 'Não']] },
    { id: 'pv_tecnico', titulo: 'Como foi o atendimento do técnico?', opcoes: [['bom', 'Bom'], ['ruim', 'Ruim'], ['nao_sabe', 'Não quis avaliar']] },
  ];

  // Só este passo usa as OS finalizadas: não pesa no resumo dos outros atendimentos
  async function carregarOsFeitas() {
    const pedido = st; const id = st.cliente.id;
    const minha = st.osFeitas = { id, itens: null, erro: '' };
    try { minha.itens = await api(`/api/clientes/${encodeURIComponent(id)}/os-finalizadas`); } catch (e) { minha.erro = e.message; }
    if (st === pedido && st.osFeitas === minha && tela().tipo === 'posVenda') render();
  }

  // Trocou de contrato: a avaliação do anterior não vale
  function prepararPosVenda() {
    const c = st.campos; const id = String(st.contrato?.id || '');
    if (c.pv_contrato === id) return;
    Object.keys(c).filter((k) => k.startsWith('pv_')).forEach((k) => delete c[k]);
    c.pv_contrato = id;
  }

  function faltaPosVenda(resultado) {
    prepararPosVenda();
    const c = st.campos;
    if (['outro', 'interrompido'].includes(resultado)) return '';
    if (!c.pv_os) return 'Escolha o serviço avaliado.';
    if (!c.pv_funciona) return 'Informe se a internet está funcionando bem.';
    if (!c.pv_tecnico) return 'Informe como foi o atendimento do técnico.';
    if (resultado === 'satisfeito' && c.pv_funciona === 'nao') return 'O cliente disse que não funciona bem. Escolha “O problema continua”.';
    if (resultado === 'satisfeito' && c.pv_tecnico === 'ruim') return 'O cliente não gostou do técnico. Escolha “Insatisfeito com o atendimento”.';
    return '';
  }

  const botaoPv = (id, v, nome, desc = '') => `<button type="button" class="opcao ${st.campos[id] === v ? 'sel' : ''}" aria-pressed="${st.campos[id] === v}" data-acao="pv-resposta" data-id="${id}" data-v="${esc(v)}" data-texto="${esc(nome)}"><span class="radio"></span><span><b>${esc(nome)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span></button>`;

  function corpoPosVenda(t) {
    prepararPosVenda();
    if (st.osFeitas?.id !== st.cliente.id) carregarOsFeitas();
    const r = st.resumo; const login = r.conexao[0]; const { itens, erro } = st.osFeitas;
    const logins = r.conexao.map((l) => String(l.id));
    // O cliente pode ter OS em outro endereço: ficam por último, com aviso
    const outroLogin = (o) => Boolean(o.idLogin && String(o.idLogin) !== '0' && logins.length && !logins.includes(String(o.idLogin)));
    const feitas = [...(itens || [])].sort((a, b) => outroLogin(a) - outroLogin(b));
    const haDias = (iso) => { const d = diaLocal(iso); const n = d ? diasEntre(d, hojeLocal()) : null; return n == null ? '' : n > 0 ? ` (há ${emDias(n)})` : ' (hoje)'; };
    const quando = (o) => [outroLogin(o) && 'De outro login ou contrato do cliente', o.fechamento ? `Finalizada em ${dataBr(o.fechamento)}${haDias(o.fechamento)}` : 'Data de término não informada', o.descricao].filter(Boolean).join(' · ');
    const alerta = r.diagnostico.sugestao && r.diagnostico.sugestao !== 'conectado' ? r.diagnostico.motivo : r.diagnostico.alertas.find((a) => /RX|sessões/.test(a));
    return `${avisosResumo()}${alerta ? `<div class="aviso">O sistema mostra um sinal de problema: ${esc(alerta)}. Pergunte com calma se está tudo funcionando.</div>` : ''}<div class="grade"><div>
      <div class="painel"><h3>Serviço avaliado</h3>
        ${erro ? `<p class="dica">Não consegui consultar as OS finalizadas: ${esc(erro)} <button class="mini" data-acao="pv-recarregar">Tentar de novo</button></p>` : !itens ? '<p class="dica"><span class="spin"></span> Consultando as OS finalizadas…</p>' : feitas.length ? '' : '<p class="dica">Nenhuma OS finalizada encontrada para este cliente.</p>'}
        <div class="opcoes">${feitas.map((o) => botaoPv('pv_os', String(o.id), `OS ${o.id} · ${o.assunto}`, quando(o))).join('')}${botaoPv('pv_os', 'outro', 'Outro serviço', 'Não está na lista. Descreva em “O que o cliente contou”')}</div></div>
      <div class="painel"><h3>Conexão agora</h3>${linhas([
    ['Contrato', esc(`${r.contrato.id} · ${r.contrato.plano}`)],
    ['Conexão', login ? estadoSessao(login) : 'Sem login vinculado', corSessao(login)],
    ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra)), login?.fibra?.status || ''],
    ['OS em andamento', r.os.length ? r.os.map(textoOS).join('<br>') : 'Nenhuma', r.os.length ? 'atencao' : ''],
  ])}</div></div>
      <div><div class="painel"><h3>Avaliação do cliente</h3>
        ${PERGUNTAS_PV.map((p) => `<p class="rotulo-opcoes" id="rot-${p.id}">${esc(p.titulo)}</p><div class="opcoes duas" role="group" aria-labelledby="rot-${p.id}">${p.opcoes.map(([v, nome]) => botaoPv(p.id, v, nome)).join('')}</div>`).join('')}</div>
        ${camposHtml(t)}${opcoesHtml(t)}</div></div>`;
  }

  // ---------- agenda dos técnicos ----------

  async function carregarAgenda(dia) {
    const pedido = st;
    const minha = st.agenda = { dia, dados: null, erro: '', as: '', aberta: '' };
    mostrarAgenda();
    try { minha.dados = await api(`/api/agenda?dia=${dia}`); } catch (e) { minha.erro = e.message; }
    minha.as = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (st === pedido && st.agenda === minha) mostrarAgenda();
  }
  function mostrarAgenda() {
    const caixa = app.querySelector('#agenda-tecnicos');
    if (!caixa) return;
    const foco = caixa.contains(document.activeElement) && document.activeElement.dataset;
    caixa.innerHTML = agendaHtml();
    preencherLogins();
    if (foco?.acao) caixa.querySelector(`[data-acao="${foco.acao}"]${foco.n ? `[data-n="${foco.n}"]` : ''}`)?.focus();
  }

  // "1.3-MATEUS DA COSTA" → "Mateus da Costa"
  const nomeLegivel = (nome) => nome.replace(/^[\d.\s-]+/, '').toLowerCase().replace(/(^|\s)(?!(?:da|de|do|das|dos|e)\s)(\S)/g, (m, s, l) => s + l.toUpperCase()) || nome;
  // Primeiro nome, ou os dois quando é composto. Se dois técnicos ficarem iguais, vai o nome inteiro
  function nomesCurtos(nomes) {
    const curto = (n) => { const p = nomeLegivel(n).split(/\s+/); return p.slice(0, /^(jos[eé]|jo[aã]o|maria|ana|lu[ií][sz])$/i.test(p[0]) && !/^d[aeo]s?$/.test(p[1] || '') ? 2 : 1).join(' '); };
    const vezes = {};
    nomes.forEach((n) => { vezes[curto(n)] = (vezes[curto(n)] || 0) + 1; });
    return new Map(nomes.map((n) => [n, vezes[curto(n)] > 1 ? nomeLegivel(n) : curto(n)]));
  }

  // Os técnicos da lista (flows.js) aparecem sempre; os outros, só com visita no dia
  function separarAgenda(dados) {
    const visitasDe = new Map(dados.tecnicos.map((t) => [compacto(t.nome), t]));
    const noIxc = dados.cadastrados && new Set(dados.cadastrados.map(compacto));
    const fixos = TECNICOS.map((nome) => {
      const t = visitasDe.get(compacto(nome));
      visitasDe.delete(compacto(nome));
      return { nome, visitas: t?.visitas || [] };
    });
    const todos = [...fixos, ...visitasDe.values()];
    const curtos = nomesCurtos(TECNICOS);
    // Quem não é da lista vai com o nome inteiro, para a equipe saber quem é
    const linha = (t) => ({ ...t, curto: t.nome ? curtos.get(t.nome) || nomeLegivel(t.nome) : 'Sem técnico definido' });
    return {
      // Quem tem mais visitas primeiro; a visita sem técnico, por último
      com: todos.filter((t) => t.visitas.length).map(linha).sort((x, y) => (x.nome ? 0 : 1) - (y.nome ? 0 : 1) || y.visitas.length - x.visitas.length),
      sem: todos.filter((t) => !t.visitas.length).map(linha),
      sumidos: noIxc ? TECNICOS.filter((n) => !noIxc.has(compacto(n))) : [],
    };
  }

  // Cor e símbolo da etiqueta: a situação nunca depende só da cor
  const SITUACAO_VISITA = { F: ['feita', '✓'], EX: ['agora', '●'], DS: ['agora', '●'] };
  const horaBr = (h) => (h || 'sem hora').replace(':', 'h');

  function agendaHtml() {
    const { dia, dados, erro, as, aberta } = st.agenda;
    const hoje = dataLocal(new Date());
    const amanha = dataLocal(somarDias(diaLocal(hoje), 1));
    const minimo = st.tarefa === 'agenda' ? '2020-01-01' : hoje; // ao marcar visita, só de hoje em diante
    const atalho = (n, d, nome) => `<button class="mini atalho ${dia === d ? 'sel' : ''}" data-acao="agenda-ir" data-n="${n}" aria-pressed="${dia === d}">${nome}</button>`;
    const barra = `<div class="agenda-dia">${atalho(0, hoje, 'Hoje')}${atalho(1, amanha, 'Amanhã')}
      <span class="agenda-outro"><button class="mini" data-acao="agenda-dia" data-n="-1" aria-label="Dia anterior" ${dia <= minimo ? 'disabled' : ''}>‹</button>
      <input type="date" data-acao="agenda-data" value="${dia}" min="${minimo}" aria-label="Escolher outro dia">
      <button class="mini" data-acao="agenda-dia" data-n="1" aria-label="Próximo dia">›</button></span>
      <span class="agenda-legenda"><span class="hora">Agendada</span><span class="hora agora">● Em execução ou a caminho</span><span class="hora feita">✓ Feita</span></span></div>`;
    const data = diaLocal(dia).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    const titulo = (total) => `<p class="agenda-titulo"><b>${esc(data[0].toUpperCase() + data.slice(1))}</b>${total == null ? '' : ` · ${total ? `${total} visita${total === 1 ? '' : 's'} <small>· Clique na hora para ver a visita.</small>` : 'nenhuma visita marcada'}`}</p>`;
    if (erro) return `${barra}${titulo()}<p class="dica">Não consegui abrir a agenda: ${esc(erro)} <button class="mini" data-acao="agenda-dia" data-n="0">Tentar de novo</button></p>`;
    if (!dados) return `${barra}${titulo()}<p class="dica"><span class="spin"></span> Consultando a agenda no IXC…</p>`;
    const { com, sem, sumidos } = separarAgenda(dados);
    const etiqueta = (v) => {
      const [classe, simbolo] = SITUACAO_VISITA[v.status] || ['', ''];
      return `<button class="hora ${classe}" data-acao="agenda-visita" data-n="${esc(v.id)}" aria-expanded="${aberta === v.id}" aria-label="${esc(`${horaBr(v.hora)}, ${v.statusTexto}. Ver a visita`)}">${simbolo ? `<span aria-hidden="true">${simbolo}</span> ` : ''}${esc(horaBr(v.hora))}</button>`;
    };
    const periodo = (l) => (l.length ? `<div class="horas">${l.map(etiqueta).join('')}</div>` : '<span class="agenda-vazia" aria-label="nenhuma">–</span>');
    const detalhe = (v) => `<tr class="visita"><td colspan="3"><div><b>${esc(v.assunto)}</b><br>Login: <b>${loginDaOs(v.idLogin)}</b><br>
        ${esc(v.fim ? `${horaBr(v.hora)} às ${horaBr(v.fim)}` : horaBr(v.hora))} · ${esc(v.statusTexto)} · ${v.bairro ? `bairro ${esc(v.bairro)}` : 'bairro não informado na OS'} · OS ${esc(v.id)}
        <button class="mini" data-acao="copiar-texto" data-texto="${esc(v.id)}">${icone('copiar')} Copiar nº</button></div></td></tr>`;
    const manha = (v) => v.hora && v.hora < '12:00';
    const linhasT = com.map((t) => {
      const v = t.visitas.find((x) => x.id === aberta);
      return `<tr><th scope="row" title="${esc(t.nome)}">${esc(t.curto)}</th><td>${periodo(t.visitas.filter(manha))}</td><td>${periodo(t.visitas.filter((x) => !manha(x)))}</td></tr>${v ? detalhe(v) : ''}`;
    }).join('');
    return `${barra}${titulo(com.reduce((n, t) => n + t.visitas.length, 0))}
      ${dados.incompleta ? '<div class="aviso">O IXC não mandou todas as visitas deste dia. Confira por lá.</div>' : ''}
      ${sumidos.length ? `<div class="aviso">Não achei no IXC: ${esc(sumidos.join(', '))}. O nome pode ter mudado.</div>` : ''}
      ${com.length ? `<table class="tabela agenda"><thead><tr><th>Técnico</th><th>Manhã</th><th>Tarde</th></tr></thead><tbody>${linhasT}</tbody></table>` : ''}
      ${sem.length ? `<div class="agenda-sem"><b>Sem visita marcada</b><p>${sem.map((t) => `<span title="${esc(t.nome)}">${esc(t.curto)}</span>`).join(' · ')}</p>
      <small>Não quer dizer livre: folga, almoço e deslocamento não aparecem aqui.</small></div>` : ''}
      <p class="dica">Confira os compromissos antes de combinar o horário. Consultado às ${esc(as)}. <button class="mini" data-acao="agenda-dia" data-n="0">Atualizar</button></p>`;
  }

  // Tela do menu, sem atendimento aberto
  function corpoAgenda() {
    if (!st.agenda) carregarAgenda(dataLocal(new Date()));
    return `<div class="painel painel-agenda"><div id="agenda-tecnicos">${agendaHtml()}</div></div>`;
  }

  function corpoVisita(t) {
    if (!st.agenda) carregarAgenda(dataLocal(new Date()));
    return `${avisoHtml(t)}<div class="grade"><div class="painel painel-agenda"><h3>Agenda dos técnicos</h3><div id="agenda-tecnicos">${agendaHtml()}</div></div>
      <div>${painelAbrirOs()}${infoHtml(t)}${camposHtml(t)}${checksHtml(t)}${opcoesHtml(t)}</div></div>`;
  }

  function encaminhamentoTecnico() {
    return st.identidadeValidada && st.contrato && st.registro.some((p) => p.escolha === 'Suporte técnico' || /^0[5-9]$|^1[0-8]$/.test(p.num));
  }

  // Cada identificador abre uma OS só
  const idDaOs = () => (st.tela === 's76' ? `${st.idAtendimento}-pla` : st.tela !== 's52' && st.campos.os_apos_mudanca ? `${st.idAtendimento}-rep` : st.idAtendimento);

  function painelAbrirOs() {
    if (!st.identidadeValidada || !st.contrato) return '';
    const situ = modo.gravacaoOs || {};
    const numero = st.campos.os_numero;
    const resultado = st.campos.os_confirmado === numero && numero ? st.campos.os_estado : '';
    const agendada = Boolean(st.campos.os_agendada && resultado);
    const podeAgendarExistente = /^[1-9]\d*$/.test(String(numero || '')) && !agendada && situ.agendaHabilitada;
    return `<div class="painel painel-abrir-os"><h3>Ordem de serviço e agendamento</h3>
      ${resultado ? `<div class="os-confirmada"><span>${icone('check')} ${agendada ? 'Visita agendada' : resultado === 'existente' ? 'OS já existente' : situ.simulada ? 'OS simulada criada' : 'OS criada no IXC'}</span><strong>#${esc(numero)}</strong><button class="mini" data-acao="copiar-texto" data-texto="${esc(numero)}">${icone('copiar')} Copiar número</button></div>${st.campos.os_atendimento ? `<p class="dica os-atendimento">Ligada ao atendimento <b>#${esc(st.campos.os_atendimento.id)}</b>${st.campos.os_atendimento.protocolo ? ` · Protocolo ${esc(st.campos.os_atendimento.protocolo)}` : ''}</p>` : ''}${agendada ? `<div class="os-horario-confirmado"><b>${esc(st.campos.os_janela)}</b>${st.campos.responsavel ? `<small>${esc(st.campos.responsavel)}</small>` : ''}</div>` : '<p class="dica">A OS está registrada. Confirme a data e o horário da visita.</p>'}` : `<p class="dica">Prepare a OS e selecione um horário disponível na agenda.</p>${situ.habilitada === false ? `<p class="aviso">${esc(situ.mensagem)}</p>` : `<button class="primario" data-acao="os-preparar" ${st.osCarregando ? 'disabled' : ''}>${icone('mais')} ${st.osCarregando ? 'Consultando dados…' : 'Preparar abertura de OS'}</button>`}`}
      ${podeAgendarExistente ? `<button class="${resultado ? 'primario' : 'secundario'}" data-acao="os-agendar" ${st.osCarregando ? 'disabled' : ''}>${icone('agenda')} Agendar OS #${esc(numero)}</button>` : ''}
      ${['s17', 's52', 's76'].includes(st.tela) && agendada && situ.agendaHabilitada ? `<button class="secundario" data-acao="os-remarcar" ${st.osCarregando ? 'disabled' : ''}>${icone('agenda')} Remarcar visita</button>` : ''}
      ${st.osErro ? `<p class="aviso" role="alert">${esc(st.osErro)}</p>` : ''}</div>`;
  }

  function relatoParaOs() {
    const diagnostico = st.resumo?.diagnostico;
    const testes = st.registro.filter((p) => /^0[5-9]$|^1[0-6]$|^18$/.test(p.num)).map((p) => [p.titulo, p.escolha, ...p.checks, ...p.campos].filter(Boolean).join(' · '));
    return [st.relato && `Relato: ${st.relato}`, diagnostico && `Leitura automática: ${diagnostico.motivo}`, diagnostico?.alertas?.length && `Evidências: ${diagnostico.alertas.join('; ')}`, testes.length && `Testes e opções registradas:\n${testes.join('\n')}`, `Atendente: ${nomeAtendente()}`].filter(Boolean).join('\n').slice(0, 3500);
  }

  function aplicarOs(resultado, periodo, responsavel) {
    st.campos.os_numero = String(resultado.osId);
    st.campos.os_confirmado = st.campos.os_numero;
    st.campos.os_estado = resultado.estado === 'incerta' ? (st.campos.os_estado || 'existente') : resultado.estado;
    st.campos.os_contrato = String(st.contrato.id);
    st.campos.os_janela = resultado.periodo || periodo || st.campos.os_janela || '';
    st.campos.os_agendada = Boolean(resultado.agendada);
    st.campos.os_periodo_confirmado = resultado.agendada ? resultado.periodo : '';
    if (resultado.atendimentoIxc) st.campos.os_atendimento = resultado.atendimentoIxc;
    else if (resultado.estado === 'existente') delete st.campos.os_atendimento;
    st.campos.os_dia = resultado.agendamento?.dia || '';
    st.campos.os_inicio = resultado.agendamento?.dataInicio || '';
    st.osErro = resultado.motivo || '';
    if (resultado.estado === 'confirmada' || resultado.agendada) {
      if (responsavel) st.campos.responsavel = responsavel;
      const checks = st.checks[st.tela] || [];
      // A abertura confirmada comprova apenas a existência da OS, não o acordo com o cliente.
      if (['s17', 's76'].includes(st.tela)) checks[1] = true;
      if (['s17', 's76'].includes(st.tela) && resultado.agendada) checks[2] = true;
      if (st.tela === 's49' && resultado.agendada) checks[1] = true;
      if (st.tela === 's45') checks[0] = true;
      st.checks[st.tela] = checks;
    }
    // Vale o horário da OS: a mensagem para o cliente sai com ele, e a confirmação é pedida de novo
    if (st.tela === 's52' && resultado.agendada && resultado.agendamento) {
      Object.assign(st.campos, { me_dia: resultado.agendamento.dia, me_hora: resultado.agendamento.inicio });
      prepararMudanca(tela());
      st.checks.s52 = [true, Boolean(st.checks.s52?.[1])];
    }
    render();
    if (resultado.agendada && resultado.agendamento?.dia && ['s17', 's49', 's52', 's76'].includes(st.tela)) carregarAgenda(resultado.agendamento.dia);
  }

  function camposAgendaOs(obrigatorio, dia = '', inicio = '') {
    // A JMS costuma reservar 30 minutos por visita
    const [h, m] = inicio.split(':').map(Number); const total = h * 60 + m + 30;
    const fim = inicio && total < 1440 ? `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}` : '';
    const r = obrigatorio ? 'required' : '';
    return `<div class="os-agenda-form"><label class="campo"><span>Data da visita</span><input type="date" name="dia" min="${esc(dataLocal(new Date()))}" value="${esc(dia)}" ${r}></label><label class="campo"><span>Início</span><input type="time" name="horaInicio" value="${esc(inicio)}" ${r}></label><label class="campo"><span>Término</span><input type="time" name="horaFim" value="${esc(fim)}" ${r}></label></div><div class="os-disponibilidade" role="status" data-os-disponibilidade>Escolha o técnico e a data para consultar os horários.</div>`;
  }

  function ligarConsultaAgenda(dialog, contrato, atendimento, osId = '') {
    const alvo = dialog.querySelector('[data-os-disponibilidade]');
    if (!alvo) return;
    let versao = 0, timer;
    async function consultar() {
      const numero = ++versao;
      const dados = Object.fromEntries(new FormData(dialog.querySelector('form')));
      if (!dados.tecnico || !dados.dia) { alvo.textContent = 'Escolha o técnico e a data para consultar os horários.'; return; }
      alvo.textContent = 'Consultando agenda…';
      try {
        const r = await apiGravar(`/api/contratos/${contrato}/os/disponibilidade`, { atendimento, osId, tecnico: dados.tecnico, dia: dados.dia, horaInicio: dados.horaInicio, horaFim: dados.horaFim });
        if (numero !== versao || !dialog.isConnected) return;
        const visitas = r.visitas.map((v) => `<li>${esc(v.inicio)}${v.fim ? `–${esc(v.fim)}` : ' · sem término informado'} · ${v.osId ? `OS #${esc(v.osId)}` : 'Aguardando conferência'}</li>`).join('');
        alvo.innerHTML = `${r.conflitos.length ? '<b class="ruim">Horário em conflito. Escolha outro período.</b>' : r.intervaloValido ? '<b class="bom">Sem conflito no intervalo consultado.</b>' : '<b>Compromissos do técnico neste dia</b>'}${visitas ? `<ul>${visitas}</ul>` : '<p class="dica">Nenhuma OS marcada neste dia.</p>'}`;
      } catch (e) { if (numero === versao && dialog.isConnected) alvo.textContent = e.message; }
    }
    dialog.addEventListener('change', (e) => {
      if (['tecnico', 'dia', 'horaInicio', 'horaFim'].includes(e.target.name)) { versao++; clearTimeout(timer); timer = setTimeout(consultar, 150); }
    });
    consultar();
  }

  async function abrirAgendamentoOs(remarcar = false) {
    const pedido = st;
    const contrato = String(st.contrato?.id || '');
    const numero = String(st.campos.os_numero || '').trim();
    if (!contrato || !/^[1-9]\d*$/.test(numero) || st.osCarregando) return;
    st.osCarregando = true; st.osErro = ''; render();
    try {
      const dados = await api(`/api/contratos/${contrato}/os/preparar?atendimento=${encodeURIComponent(idDaOs())}`);
      if (st !== pedido || String(st.contrato?.id) !== contrato) { if (st === pedido) { st.osCarregando = false; render(); } return; }
      st.osCarregando = false;
      const ordem = dados.abertas.find((o) => o.id === numero && o.doContrato);
      if (!ordem || !dados.agendaHabilitada) { st.osErro = 'Confira se a OS pertence ao contrato e se o agendamento está liberado.'; return render(); }
      const daMudanca = st.tela === 's52';
      const antes = remarcar && ordem.agendamento;
      if (ordem.agendamento && !remarcar) return aplicarOs({ estado: 'existente', osId: numero, agendada: true, agendamento: ordem.agendamento, periodo: ordem.agendamento.periodo }, '', dados.tecnicos.find((t) => t.id === ordem.idTecnico)?.nome);
      const opcoes = dados.tecnicos.map((t) => `<option value="${esc(t.id)}" ${t.id === ordem.idTecnico ? 'selected' : ''}>${esc(t.nome)}</option>`).join('');
      render();
      const dialog = abrirJanela(`${antes ? 'Remarcar' : 'Agendar'} OS #${numero}`, `<p class="dica">${esc(ordem.assunto)} · contrato ${esc(contrato)}${antes ? `<br>Hoje está em ${esc(antes.periodo)}` : ''}</p><label class="campo"><span>Técnico responsável</span><select name="tecnico" required><option value="">Selecione…</option>${opcoes}</select></label>${daMudanca ? camposAgendaOs(true, antes?.dia || st.campos.me_dia || dataLocal(new Date()), antes ? '' : valorCampo('me_hora')) : camposAgendaOs(true, antes?.dia || st.agenda?.dia || dataLocal(new Date()))}<label class="check sob"><input type="checkbox" name="confirmado" required> Conferi o horário e confirmei a visita com o cliente.</label>`, antes ? 'Remarcar visita' : 'Confirmar agendamento', async (d) => {
        if (st !== pedido || String(st.contrato?.id) !== contrato) throw new Error('O atendimento mudou.');
        const resultado = await apiGravar(`/api/contratos/${contrato}/os/agendar`, { ...d, osId: numero, atendimento: idDaOs(), confirmado: d.confirmado === 'on', ...(antes ? { remarcarDe: antes.dataInicio } : {}) });
        aplicarOs(resultado, '', dados.tecnicos.find((t) => t.id === (resultado.idTecnico || d.tecnico))?.nome);
      }, 'os-popup');
      ligarConsultaAgenda(dialog, contrato, idDaOs(), numero);
    } catch (e) { if (st === pedido) { st.osCarregando = false; st.osErro = e.message; render(); } }
  }

  async function prepararOs() {
    const pedido = st;
    const telaInicial = st.tela;
    const contrato = String(st.contrato?.id || '');
    if (!contrato || !st.identidadeValidada || st.osCarregando) return;
    const daMudanca = telaInicial === 's52'; const doPlano = telaInicial === 's76';
    const faltaDados = daMudanca && faltaEndereco() || daMudanca && faltaMudanca(tela(), { semOs: true, semVisita: true });
    if (faltaDados) { st.osErro = `Antes de abrir a OS: ${faltaDados}`; return render(); }
    st.osCarregando = true; st.osErro = ''; render();
    try {
      const dados = await api(`/api/contratos/${contrato}/os/preparar?atendimento=${encodeURIComponent(idDaOs())}`);
      if (st !== pedido || String(st.contrato?.id) !== contrato || st.tela !== telaInicial) { if (st === pedido) { st.osCarregando = false; render(); } return; }
      st.osCarregando = false;
      if (dados.registro?.estado === 'confirmada') return aplicarOs(dados.registro, dados.registro.periodo, dados.tecnicos.find((x) => x.id === dados.registro.idTecnico)?.nome);
      if (['pendente', 'incerta'].includes(dados.registro?.estado)) {
        st.osErro = dados.registro.motivo || 'Já existe uma tentativa de abertura em andamento. Confira no IXC antes de informar o número manualmente.';
        return render();
      }
      if (!dados.habilitada || !dados.ativo) { st.osErro = dados.mensagem || 'O contrato precisa estar ativo.'; return render(); }
      if (!dados.logins.length || !dados.assuntos.length || !dados.tecnicos.length) { st.osErro = 'Não encontrei login, assunto ou responsável elegível. Confira os dados no IXC.'; return render(); }
      const sugestoes = dados.assuntos.filter((a) => (daMudanca ? /mudan[çc]a de endere[çc]o/i : doPlano ? /^troca de equipamento\s*$/i : /reparo|sem conex|fibra|sinal/i).test(a.nome));
      const opcoes = (lista, escolhido) => `<option value="">Selecione…</option>${lista.map((x) => `<option value="${esc(x.id)}" ${x.id === escolhido ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}`;
      const existentes = dados.abertas.filter((o) => o.doContrato);
      const periodo = st.campos.os_janela || st.campos.proxima_acao || '';
      render();
      const querAgendar = (telaInicial === 's17' || daMudanca || doPlano) && dados.agendaHabilitada;
      const dialog = abrirJanela(dados.simulada ? 'Conferir abertura e agendamento' : 'Conferir ordem de serviço', `<div class="os-conferencia">${linhas([['Cliente', esc(st.cliente.nome)], ['Contrato', esc(`${contrato} · ${st.contrato.plano || ''}`)], daMudanca ? ['Endereço novo', esc(enderecoNovo())] : ['Endereço', esc(st.resumo?.contrato?.endereco || st.contrato.endereco || 'Confirme no IXC')]])}</div>
        ${existentes.length ? `<div class="aviso">Já existem OS em aberto neste contrato:<br>${existentes.map((o) => `#${esc(o.id)} · ${esc(o.assunto)}`).join('<br>')}</div>` : ''}
        <div class="form-linha os-form"><label class="campo"><span>Login</span><select name="login" required>${opcoes(dados.logins, dados.logins.length === 1 ? dados.logins[0].id : '')}</select></label>
        <label class="campo"><span>Assunto da OS</span><select name="assunto" required>${opcoes(dados.assuntos, sugestoes.length === 1 ? sugestoes[0].id : '')}</select></label>
        <label class="campo"><span>Técnico responsável</span><select name="tecnico" required>${opcoes(dados.tecnicos, dados.tecnicos.find((t) => t.nome === st.campos.responsavel)?.id)}</select></label></div>
        ${dados.agendaHabilitada ? camposAgendaOs(querAgendar, querAgendar ? (daMudanca && st.campos.me_dia) || st.agenda?.dia || dataLocal(new Date()) : '', daMudanca ? valorCampo('me_hora') : '') : ''}
        ${!querAgendar ? `<label class="campo"><span>${dados.agendaHabilitada ? 'Período ou prazo, se abrir sem agendamento' : 'Período combinado'}</span><input name="periodo" value="${esc(periodo)}" maxlength="120" ${dados.agendaHabilitada ? '' : 'required'} placeholder="Ex.: retorno amanhã"></label>` : ''}
        <label class="campo"><span>${daMudanca || doPlano ? 'Texto da OS' : 'Relato, diagnóstico e testes'}</span><textarea name="relato" required maxlength="3500" rows="5">${esc(daMudanca ? textoOsMudanca(false) : doPlano ? textoOsPlano() : relatoParaOs())}</textarea></label>
        <label class="campo"><span>Protocolo do Opa (opcional)</span><input name="protocoloOpa" maxlength="40" value="${esc(protocoloOpa())}" placeholder="Ex.: OPA20261234567" autocomplete="off"></label>
        <p class="dica sob">${dados.agendaHabilitada ? 'Se houver uma OS aberta para o mesmo assunto e login, o painel reaproveitará o registro. Confira a data e o horário com o cliente.' : 'A OS será aberta com o período registrado. O agendamento precisa ser confirmado no IXC.'}${dados.ligaAtendimento ? ' O atendimento é aberto junto e fica ligado à OS.' : ''}</p>
        <label class="check"><input type="checkbox" name="confirmado" required> Conferi os dados e autorizo ${querAgendar ? 'a abertura e o agendamento' : 'a operação'} da OS.</label>`, querAgendar ? 'Abrir e agendar OS' : 'Confirmar abertura', async (d) => {
        if (st !== pedido || String(st.contrato?.id) !== contrato || st.tela !== telaInicial) throw new Error('O atendimento mudou. Abra a conferência novamente.');
        const opa = String(d.protocoloOpa || '').trim();
        if (!formatoOpa.test(opa)) throw new Error('Confira o protocolo do Opa: use só letras, números, ponto, barra e traço.');
        if (opa) st.campos.opa_protocolo = opa; // já aparece preenchido na finalização
        const resultado = await apiGravar(`/api/contratos/${contrato}/os/abrir`, { ...d, confirmado: d.confirmado === 'on', atendimento: idDaOs() });
        if (st !== pedido || String(st.contrato?.id) !== contrato) return;
        if (resultado.estado === 'recusada') throw new Error(resultado.motivo);
        if (!resultado.osId) { st.osErro = resultado.motivo || 'A abertura ainda não foi confirmada. Verifique as OS do cliente.'; render(); return; }
        aplicarOs(resultado, d.periodo, dados.tecnicos.find((x) => x.id === (resultado.idTecnico || d.tecnico))?.nome);
      }, 'os-popup');
      ligarConsultaAgenda(dialog, contrato, idDaOs());
    } catch (e) { if (st === pedido) { st.osCarregando = false; st.osErro = e.message; render(); } }
  }

  // ---------- comercial (nada é gravado: cadastro, contrato e OS são feitos no IXC) ----------
  const TELAS_VENDA = ['cobertura', 'semCobertura', 'uso', 'planos', 'credito', 'condicoes', 'instalacao'];
  const campoVenda = (id, rotulo, extra = '', nota = '') => `<label class="campo"><span>${esc(rotulo)}</span><input type="text" data-acao="campo" data-id="${id}" value="${esc(st.campos[id] || '')}" autocomplete="off" ${extra}>${nota}</label>`;
  const valorCampo = (id) => String(st.campos[id] || '').trim();
  const taxaInstalacao = () => (st.credito === 'reprovado' ? window.REGRAS_CANCELAMENTO.taxaComDesconto : 0);
  const PERIODOS = { manha: 'de manhã', tarde: 'à tarde' };

  const USO = [
    { id: 'vd_local', titulo: 'Onde vai usar?', opcoes: ['Casa', 'Empresa'] },
    { id: 'vd_pessoas', titulo: 'Quantas pessoas usam?', opcoes: ['1 ou 2', '3 ou 4', '5 ou mais'] },
    { id: 'vd_aparelhos', titulo: 'Quantos aparelhos, contando TVs e câmeras?', opcoes: ['Até 5', '6 a 10', 'Mais de 10'] },
    { id: 'vd_tamanho', titulo: 'Qual é o tamanho do lugar?', opcoes: ['Até 4 cômodos', '5 ou mais cômodos', 'Mais de um andar'] },
    { id: 'vd_usos', titulo: 'O que mais fazem? (pode marcar mais de um)', varias: true, opcoes: ['Vídeos e TV', 'Trabalho ou estudo', 'Jogos', 'Câmeras'] },
  ];
  const textoUso = () => USO.map((u) => [u.id, u.varias ? (st.campos[u.id] || []).join(', ') : st.campos[u.id]]).filter(([, v]) => v);
  const linhasUso = () => { const x = Object.fromEntries(textoUso()); return [['Local', 'vd_local'], ['Pessoas', 'vd_pessoas'], ['Aparelhos', 'vd_aparelhos'], ['Tamanho', 'vd_tamanho'], ['Uso', 'vd_usos']].filter(([, id]) => x[id]).map(([k, id]) => [k, x[id]]); };

  // Dígitos verificadores do CPF e do CNPJ (o CNPJ pode ter letras desde julho de 2026)
  function documentoValido(texto) {
    const d = String(texto || '').toUpperCase().replace(/[.\-/\s]/g, '');
    const cpf = /^\d{11}$/.test(d);
    if ((!cpf && !/^[A-Z\d]{12}\d{2}$/.test(d)) || /^(.)\1+$/.test(d)) return false;
    const digito = (n) => {
      let soma = 0;
      for (let i = 0; i < n; i++) soma += (d.charCodeAt(i) - 48) * (cpf ? n + 1 - i : ((n - 1 - i) % 8) + 2);
      const r = soma % 11;
      return r < 2 ? 0 : 11 - r;
    };
    const n = d.length - 2;
    return digito(n) === Number(d[n]) && digito(n + 1) === Number(d[n + 1]);
  }

  // O plano marcado na lista, ou o digitado em "Outro plano"
  function lerPlano(p = 'vd') {
    const id = st.campos[`${p}_plano`];
    const daLista = window.COMERCIAL.planos.find((x) => x.nome === id);
    if (daLista) return { plano: { nome: daLista.nome, preco: daLista.preco, emDia: daLista.emDia ?? null } };
    if (id !== 'outro') return { falta: 'Marque o plano que o cliente escolheu.' };
    const nome = valorCampo(`${p}_outro_nome`); const preco = lerReais(valorCampo(`${p}_outro_preco`));
    const semDesconto = !valorCampo(`${p}_outro_emdia`); const emDia = semDesconto ? null : lerReais(valorCampo(`${p}_outro_emdia`));
    if (!nome) return { falta: 'Informe o nome do plano.' };
    if (!preco) return { falta: 'Informe o valor do plano. Ex.: 119,99' };
    if (!semDesconto && !(emDia > 0 && emDia <= preco)) return { falta: 'O valor pagando em dia precisa ser menor que o valor normal.' };
    return { plano: { nome, preco, emDia } };
  }
  const precoPlano = (p) => `${brl(p.preco)} por mês${p.emDia && p.emDia < p.preco ? `, ou ${brl(p.emDia)} pagando até o vencimento` : ''}`;
  const diaVencimento = () => { const n = Number(valorCampo('vd_vencimento')); return window.COMERCIAL.vencimentos.includes(n) ? n : null; };
  function lerInstalacao() {
    const d = diaLocal(st.campos.vd_dia); const dias = d ? diasEntre(hojeLocal(), d) : null;
    if (!d) return { falta: 'Informe o dia da instalação.' };
    if (dias < 0) return { falta: 'O dia da instalação já passou.' };
    if (dias > DIAS_COMPROMISSO) return { falta: `Escolha um dia dentro de ${DIAS_COMPROMISSO} dias.` };
    if (!PERIODOS[st.campos.vd_periodo]) return { falta: 'Escolha manhã ou tarde.' };
    return { quando: `${diaBr(d)} (${d.toLocaleDateString('pt-BR', { weekday: 'long' })}), ${PERIODOS[st.campos.vd_periodo]}` };
  }

  // Já é cliente e quer internet em outro endereço: nome, telefone e documento vêm do cadastro
  function prepararVenda(t) {
    const c = st.campos;
    if (st.cliente && st.identidadeValidada && c.vd_cliente !== String(st.cliente.id)) {
      Object.assign(c, { vd_cliente: String(st.cliente.id), vd_nome: st.cliente.nome || '', vd_telefone: st.cliente.telefone || '', vd_documento: st.cliente.documento || '' });
    }
    // O cliente aceitou aquelas condições: se algo mudou, confirma de novo
    if (!['condicoes', 'instalacao'].includes(t.tipo)) return;
    const { plano } = lerPlano();
    const agora = JSON.stringify([plano, taxaInstalacao(), diaVencimento(), enderecoVenda(), valorCampo('vd_nome'), valorCampo('vd_documento'), c.vd_cob?.situacao === 'cheia', ...(t.tipo === 'instalacao' ? [c.vd_dia, c.vd_periodo, valorCampo('vd_responsavel')] : [])]);
    const chave = `vd_aceite_${t.tipo}`;
    if (c[chave] !== agora) { c[chave] = agora; delete st.checks[st.tela]; }
  }
  const enderecoVenda = () => ['vd_endereco', 'vd_bairro', 'vd_cep', 'vd_complemento'].map(valorCampo).filter(Boolean).join(' · ');

  function faltaVenda(t) {
    const op = t.opcoes?.[st.selecao[st.tela]];
    for (const x of camposVisiveis(t)) {
      if (x.obrigatorio && !valorCampo(x.id)) return `Preencha: ${x.label.toLowerCase()}.`;
      const n = valorCampo(x.id).replace(/\D/g, '').length;
      if (x.digitos && valorCampo(x.id) && (n < x.digitos[0] || n > x.digitos[1])) return x.falta;
      if (x.minDigitos && valorCampo(x.id).replace(/\D/g, '').length < x.minDigitos) return 'Informe o telefone com DDD.';
    }
    if (t.tipo === 'planos' && op?.valor === 'escolheu') return lerPlano().falta || '';
    if (t.tipo === 'credito' && op && op.valor !== 'desistiu' && !documentoValido(st.campos.vd_documento)) return 'Confira o CPF ou CNPJ do titular.';
    if (t.tipo === 'condicoes' || t.tipo === 'instalacao') {
      const { falta } = lerPlano();
      if (falta) return `Volte à tela dos planos. ${falta}`;
      if (!diaVencimento()) return 'Escolha o dia do vencimento.';
    }
    return t.tipo === 'instalacao' ? lerInstalacao().falta || '' : '';
  }

  const condicoesVenda = () => {
    const { plano } = lerPlano(); const taxa = taxaInstalacao();
    return [
      `Plano: ${plano.nome}`,
      `Valor: ${brl(plano.preco)} por mês`,
      plano.emDia && plano.emDia < plano.preco && `Pagando até o vencimento: ${brl(plano.emDia)} por mês`,
      `Vencimento: todo dia ${diaVencimento()}`,
      `Instalação: ${taxa ? `taxa de ${brl(taxa)}` : 'grátis'}`,
      `Fidelidade: ${window.REGRAS_CANCELAMENTO.mesesFidelidade} meses. ${window.COMERCIAL.textoMulta}`,
    ].filter(Boolean);
  };
  function mensagemVenda(t) {
    const nome = primeiroNome(valorCampo('vd_nome'));
    if (t.tipo === 'condicoes') return [`${nome}, confira as condições da contratação:`, '', ...condicoesVenda(), '', `Endereço da instalação: ${enderecoVenda()}`, '', ...avisoCheia('vd_'), 'Está tudo certo? Posso seguir com o contrato?'].join('\n');
    const responsavel = valorCampo('vd_responsavel');
    return [`${nome}, este é o resumo da sua contratação:`, '', `Instalação marcada: ${lerInstalacao().quando}`, `Endereço: ${enderecoVenda()}`, responsavel && `Quem vai receber o técnico: ${responsavel}`, '', ...condicoesVenda(), '', ...avisoCheia('vd_'), 'Precisa ter um adulto no local para receber o técnico. Se não puder nesse dia, avise por aqui para remarcarmos.', '', 'Pode confirmar?'].filter((x) => x === '' || x).join('\n');
  }
  function textoVenda(t) {
    const falta = faltaVenda(t);
    return falta ? `<h3>Mensagem para o cliente</h3><p class="dica">${esc(falta)}</p>`
      : `<h3>Mensagem para o cliente <button class="mini" data-acao="copiar-mensagem">${icone('copiar')} Copiar</button></h3><pre class="resumo-txt" id="mensagem-cliente">${esc(mensagemVenda(t))}</pre>`;
  }
  // A cada tecla só a mensagem e o rodapé mudam: o campo não perde o foco
  function atualizarVenda() {
    const t = tela();
    atualizarRodape();
    const caixa = app.querySelector('#venda-texto');
    if (!caixa) return;
    caixa.innerHTML = textoVenda(t);
    const m = st.checks[st.tela] || [];
    app.querySelectorAll('[data-acao="check"]').forEach((e) => { e.checked = Boolean(m[Number(e.dataset.i)]); });
  }

  const botaoVenda = (id, v, nome, { desc = '', varias = false } = {}) => {
    const sel = varias ? (st.campos[id] || []).includes(v) : st.campos[id] === v;
    return `<button type="button" class="opcao ${varias ? 'varias' : ''} ${sel ? 'sel' : ''}" aria-pressed="${sel}" data-acao="venda" data-id="${id}" data-v="${esc(v)}" ${varias ? 'data-varias="1"' : ''}><span class="radio"></span><span><b>${esc(nome)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span></button>`;
  };

  function corpoUso() {
    const grupo = (u) => `<p class="rotulo-opcoes" id="rot-${u.id}">${esc(u.titulo)}</p><div class="opcoes duas" role="group" aria-labelledby="rot-${u.id}">${u.opcoes.map((o) => botaoVenda(u.id, o, o, { varias: u.varias })).join('')}</div>`;
    return `<div class="grade"><div class="painel"><h3>O lugar e as pessoas</h3>${USO.slice(0, 3).map(grupo).join('')}</div>
      <div class="painel"><h3>O uso</h3>${USO.slice(3).map(grupo).join('')}<p class="dica">Se o cliente não souber responder, pode seguir sem marcar.</p></div></div>`;
  }

  function listaPlanos(id = 'vd') {
    const { planos } = window.COMERCIAL; const outro = st.campos[`${id}_plano`] === 'outro';
    const mensagem = planos.map((p) => `${p.nome}${p.detalhe ? ` (${p.detalhe})` : ''}: ${precoPlano(p)}`).join('\n');
    return `<div class="painel"><h3>Planos <button class="mini" data-acao="copiar-texto" data-texto="${esc(mensagem)}">${icone('copiar')} Copiar lista</button></h3>
        <div class="opcoes" role="group" aria-label="Planos">${planos.map((p) => botaoVenda(`${id}_plano`, p.nome, p.nome, { desc: [precoPlano(p), p.detalhe].filter(Boolean).join(' · ') })).join('')}${botaoVenda(`${id}_plano`, 'outro', 'Outro plano', { desc: 'Não está na lista' })}</div>
        ${outro ? `<div class="venda-outro">${campoVenda(`${id}_outro_nome`, 'Nome do plano', 'maxlength="80" placeholder="Ex.: Internet 600 Mega"')}${campoVenda(`${id}_outro_preco`, 'Valor por mês (R$)', 'maxlength="12" inputmode="decimal" placeholder="Ex.: 119,99"')}${campoVenda(`${id}_outro_emdia`, 'Valor pagando até o vencimento (R$, se tiver)', 'maxlength="12" inputmode="decimal" placeholder="Ex.: 100,00"')}</div>` : ''}</div>`;
  }

  function corpoPlanos(t) {
    const uso = linhasUso();
    return `<div class="grade"><div>${listaPlanos()}</div>
      <div>${uso.length ? `<div class="painel"><h3>O que o cliente contou</h3>${linhas(uso.map(([k, v]) => [k, esc(v)]))}</div>` : ''}${opcoesHtml(t)}</div></div>`;
  }

  function corpoCredito(t) {
    const { plano } = lerPlano(); const taxa = brl(window.REGRAS_CANCELAMENTO.taxaComDesconto);
    return `${avisoHtml(t)}<div class="grade"><div>
      <div class="painel"><h3>Titular do contrato</h3>${campoVenda('vd_nome', 'Nome', 'maxlength="100"')}${campoVenda('vd_documento', 'CPF ou CNPJ', 'maxlength="18" placeholder="Confirme com o cliente"')}
        <p class="dica">O CPF não entra na mensagem para o cliente.</p></div>
      <div class="painel"><h3>Instalação</h3>${linhas([['Plano escolhido', plano ? `${esc(plano.nome)}<br><small>${esc(precoPlano(plano))}</small>` : '—'], ['Aprovado', 'Instalação grátis'], ['Reprovado', `Taxa de ${taxa}`]])}
        <p class="dica">Ao cliente, informe só o valor da instalação. Não comente o resultado da análise.</p></div></div>${opcoesHtml(t)}</div>`;
  }

  function corpoCondicoes(t) {
    const v = valorCampo('vd_vencimento'); const doc = valorCampo('vd_documento');
    const campoVenc = `<label class="campo"><span>Dia do vencimento</span><select data-acao="campo" data-id="vd_vencimento"><option value="">Escolha…</option>${window.COMERCIAL.vencimentos.map((d) => `<option value="${d}" ${v === String(d) ? 'selected' : ''}>Dia ${d}</option>`).join('')}</select></label>`;
    return `<div class="grade"><div>
      <div class="painel"><h3>Cadastro <button class="mini" data-acao="copiar-cadastro">${icone('copiar')} Copiar para o IXC</button></h3>
        ${linhas([['CPF ou CNPJ', esc(doc || '—')], ['Telefone', esc(valorCampo('vd_telefone') || '—')], ['Endereço', esc(enderecoVenda() || '—')]])}
        ${campoVenda('vd_nascimento', 'Data de nascimento, se for pessoa física', 'maxlength="10" placeholder="Ex.: 20/05/1990"')}${campoVenda('vd_email', 'E-mail', 'maxlength="120" placeholder="Para enviar o contrato e os boletos"')}${campoVenc}</div>${checksHtml(t)}</div>
      <div class="painel" id="venda-texto">${textoVenda(t)}</div></div>`;
  }
  const textoCadastro = () => [['Nome', 'vd_nome'], ['CPF/CNPJ', 'vd_documento'], ['Nascimento', 'vd_nascimento'], ['Telefone', 'vd_telefone'], ['E-mail', 'vd_email'], ['Endereço', 'vd_endereco'], ['Bairro e cidade', 'vd_bairro'], ['CEP/complemento', 'vd_complemento'], ['Vencimento', 'vd_vencimento']]
    .filter(([, id]) => valorCampo(id)).map(([k, id]) => `${k}: ${valorCampo(id)}`).concat(`Plano: ${lerPlano().plano?.nome || '—'}`).join('\n');

  function corpoInstalacao(t) {
    if (!st.agenda) carregarAgenda(dataLocal(new Date()));
    return `<div class="grade"><div>
      <div class="painel painel-agenda"><h3>Agenda dos técnicos</h3><div id="agenda-tecnicos">${agendaHtml()}</div></div></div>
      <div><div class="painel"><h3>Instalação combinada</h3>
        <label class="campo"><span>Dia</span><input type="date" data-acao="campo" data-id="vd_dia" min="${dataLocal(new Date())}" max="${dataLocal(somarDias(new Date(), DIAS_COMPROMISSO))}" value="${esc(st.campos.vd_dia || '')}"></label>
        <p class="rotulo-opcoes" id="rot-periodo">Período</p><div class="opcoes duas" role="group" aria-labelledby="rot-periodo">${botaoVenda('vd_periodo', 'manha', 'Manhã')}${botaoVenda('vd_periodo', 'tarde', 'Tarde')}</div>
        <div class="campo sob">${campoVenda('vd_responsavel', 'Quem vai receber o técnico (opcional)', 'maxlength="80" placeholder="Nome e telefone, se não for o titular"')}${campoVenda('vd_os', 'Número da OS criada no IXC (opcional)', 'maxlength="15" inputmode="numeric" placeholder="Ex.: 123456"')}</div></div>
        ${coberturaParaOs('vd_') ? `<div class="painel"><h3>Cobertura, para colocar na OS <button class="mini" data-acao="copiar-texto" data-texto="${esc(coberturaParaOs('vd_').join('\n'))}">${icone('copiar')} Copiar</button></h3><pre class="resumo-txt">${esc(coberturaParaOs('vd_').join('\n'))}</pre></div>` : ''}
        <div class="painel" id="venda-texto">${textoVenda(t)}</div>${checksHtml(t)}</div></div>`;
  }

  function corpoMelhoria(t) {
    const r = st.resumo; const login = r.conexao[0]; const d = r.diagnostico;
    const problema = d.sugestao !== 'conectado' ? d.motivo : d.alertas.join(' · ');
    return `${avisosResumo()}${problema ? `<div class="aviso"><b>Resolva isto antes de oferecer plano:</b> ${esc(problema)}</div>` : ''}<div class="grade"><div>
      <div class="painel"><h3>Serviço atual <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${linhas([
    ['Contrato', esc(r.contrato.id)], ['Plano atual', esc(r.contrato.plano)],
    ['Conexão', login ? (login.online ? 'Online' : 'Offline') : 'Sem login vinculado', login?.online ? 'bom' : 'ruim'],
    ['RX (ONU) / TX (na OLT)', esc(textoPotencia(login?.fibra)), login?.fibra?.status || ''],
    ['Conexões nos últimos 30 dias', textoSessoes(login)],
  ])}</div>${camposHtml(t)}</div>${opcoesHtml(t)}</div>`;
  }

  function registroVenda(t) {
    const op = t.opcoes?.[st.selecao[st.tela]]; const { plano } = lerPlano();
    if (t.tipo === 'uso') return linhasUso().map(([k, v]) => `${k}: ${v}`);
    if (t.tipo === 'planos') return op.valor === 'escolheu' ? [`Plano: ${plano.nome} · ${precoPlano(plano)}`] : [];
    if (t.tipo === 'credito') return op.valor === 'desistiu' ? [] : [`Titular: ${valorCampo('vd_nome')} · CPF/CNPJ ${mascararDoc(valorCampo('vd_documento'))}`];
    if (t.tipo === 'condicoes') return [`Vencimento: dia ${diaVencimento()}`, `Instalação: ${taxaInstalacao() ? `taxa de ${brl(taxaInstalacao())}` : 'grátis'}`, `Fidelidade: ${window.REGRAS_CANCELAMENTO.mesesFidelidade} meses`];
    if (t.tipo === 'instalacao') return [`Instalação: ${lerInstalacao().quando}`, valorCampo('vd_responsavel') && `Recebe o técnico: ${valorCampo('vd_responsavel')}`, valorCampo('vd_os') && `OS: ${valorCampo('vd_os')}`].filter(Boolean);
    return [];
  }

  // ---------- cobertura (venda na tela 19, mudança de endereço na 50) ----------
  const telaCobertura = (t) => ['cobertura', 'mudancaEndereco'].includes(t.tipo);
  const prefixoCobertura = (t) => (t.tipo === 'cobertura' ? 'vd_' : 'me_');
  const coberturaDe = (t) => st.campos[`${prefixoCobertura(t)}cob`];
  const sugestaoCobertura = (c) => ({ tem: 'tem', cheia: 'tem', nao: 'nao' }[c?.situacao] || null);
  const textoPortas = (c) => (c.livres === null ? 'portas não conferidas' : c.livres === 0 ? 'sem porta livre' : `${c.livres} porta${c.livres === 1 ? ' livre' : 's livres'}`);
  const metros = (n) => (n < 1000 ? `${n} m` : `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`);
  const avisoCheia = (prefixo) => (st.campos[`${prefixo}cob`]?.situacao === 'cheia' ? [window.REGRAS_COBERTURA.textoCheia, ''] : []);

  const PEDIR_LOCAL = ['conferir', 'amplo', 'semDado']; // sem conclusão: precisa da localização da casa
  const clientesNoCep = (c) => `${c.clientes} cliente${c.clientes === 1 ? '' : 's'} neste CEP`;

  function textoCobertura(c) {
    if (c.situacao === 'semDado') return `nenhum cliente no CEP ${c.cep}, a conferir`;
    if (c.situacao === 'amplo') return `CEP ${c.cep} cobre uma área grande, a conferir`;
    if (c.origem === 'cep') return `CEP ${c.cep} já atendido pela caixa ${c.caixa.nome}, ${textoPortas(c.caixa)}`;
    if (c.situacao === 'conferir') return 'localização fora da região, a conferir';
    if (c.situacao === 'nao') return `nenhuma caixa até ${c.limite} m. A mais próxima fica a ${metros(c.caixa.metros)} em linha reta`;
    if (c.situacao === 'limite') return `no limite: caixa ${c.caixa.nome}, a ${metros(c.caixa.metros)} em linha reta, cerca de ${metros(c.caixa.cabo)} de cabo. A rede precisa verificar`;
    return `caixa ${c.caixa.nome}, a ${metros(c.caixa.metros)} em linha reta, cerca de ${metros(c.caixa.cabo)} de cabo, ${textoPortas(c.caixa)}`;
  }
  // Leva para a OS o que a equipe de rede e o técnico precisam saber
  function coberturaParaOs(prefixo) {
    const c = st.campos[`${prefixo}cob`];
    if (!sugestaoCobertura(c)) return null;
    return [`Cobertura: ${textoCobertura(c)}`, c.situacao === 'cheia' && 'ATENÇÃO REDE: caixa sem porta livre. Colocar outro splitter ou abrir outra caixa.', c.local && `Localização: ${c.local.lat}, ${c.local.lng}`].filter(Boolean);
  }

  function faltaCobertura(t) {
    const op = t.opcoes[st.selecao[st.tela]]; const c = coberturaDe(t);
    if (!op.cobertura) return ''; // "precisa verificar" vale mesmo sem a consulta
    if (!c) return 'Consulte a cobertura ou escolha a opção de verificar com a equipe.';
    if (PEDIR_LOCAL.includes(c.situacao)) return 'Consulte pela localização da casa ou escolha a opção de verificar.';
    if (op.cobertura === sugestaoCobertura(c)) return '';
    return c.situacao === 'nao' ? `Não há caixa até ${c.limite} m. Escolha "Não tem cobertura" ou a opção de verificar.` : 'A consulta encontrou cobertura. Confira o resultado.';
  }

  function resultadoCobertura(t) {
    if (st.cobCarregando) return '<p class="dica" role="status">Consultando as caixas no IXC. A primeira consulta pode demorar um pouco mais.</p>';
    if (st.cobErro) return `<p class="erro" role="alert">${esc(st.cobErro)}</p>`;
    const c = coberturaDe(t);
    if (!c) return '';
    const porCep = c.origem === 'cep';
    const [classe, titulo, detalhe] = {
      tem: ['aviso novidade sob', 'Tem cobertura', porCep ? 'Já atendemos clientes neste CEP. Se a rua for muito comprida, confirme também pela localização.' : 'O técnico confirma o caminho do cabo na visita.'],
      semDado: ['aviso sob', 'Nenhum cliente nosso neste CEP', 'Isso não quer dizer que falta cobertura. Peça a localização da casa.'],
      amplo: ['aviso sob', 'Este CEP cobre uma área grande', 'Só com ele não dá para ter certeza. Peça a localização da casa.'],
      cheia: ['aviso sob', 'Tem cobertura, mas a caixa está cheia', 'Pode seguir normalmente. O texto da OS já leva o aviso para a equipe de rede resolver na instalação.'],
      nao: ['aviso sob', `Sem caixa até ${c.limite} m`, `A mais próxima fica a ${metros(c.caixa?.metros)}. Confirme se a localização é mesmo da casa antes de responder ao cliente.`],
      limite: ['aviso sob', 'No limite da rede', `A caixa fica a ${metros(c.caixa?.metros)} em linha reta, e o cabo pode passar de ${c.limite} m. Peça para a equipe de rede verificar antes de prometer.`],
      conferir: ['aviso sob', 'Localização fora da região', `A caixa mais próxima fica a ${metros(c.caixa?.metros)}. Peça a localização de novo.`],
    }[c.situacao];
    const tabela = ['tem', 'cheia'].includes(c.situacao) ? linhas(c.caixas.map((x) => [x.nome, esc(`${porCep ? clientesNoCep(x) : `cerca de ${metros(x.cabo)} de cabo`} · ${textoPortas(x)}`), x.livres > 0 ? 'bom' : ''])) : '';
    return `<div class="${classe}" role="status"><b>${esc(titulo)}</b><br>${esc(detalhe)}</div>${tabela ? `<details class="detalhes-rede"><summary>Detalhes para a rede</summary>${tabela}${c.semLocal ? `<p class="dica">${c.semLocal} caixa(s) sem localização no IXC ficaram fora da conta.</p>` : ''}</details>` : ''}`;
  }

  // Primeiro a cobertura; o cadastro e as respostas só aparecem depois da consulta (ou se o IXC falhar)
  const coberturaVista = (t) => !st.cobCarregando && Boolean(coberturaDe(t) || st.cobFalhou);

  // Tem cobertura, ou a equipe vai verificar: aí sim pede os dados
  function cadastroAberto(t) {
    const op = t.opcoes[st.selecao[st.tela]];
    return coberturaVista(t) && Boolean(op) && op.cobertura !== 'nao';
  }

  function painelCobertura(t) {
    const p = prefixoCobertura(t); const travado = st.cobCarregando ? 'disabled' : ''; const c = coberturaDe(t);
    const porLocal = st.cobLocal || st.cobFalhou || c?.origem === 'local' || PEDIR_LOCAL.includes(c?.situacao) || valorCampo(`${p}mapa`);
    return `<div class="painel"><h3>Consultar cobertura</h3>
      <form data-acao="cobertura-cep"><label class="campo"><span>CEP</span><input type="text" data-acao="campo" data-id="${p}cep" value="${esc(st.campos[`${p}cep`] || '')}" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="Ex.: 06000-000"></label>
      <button class="primario" type="submit" ${travado}>Consultar pelo CEP</button></form>
      <div id="cobertura-resultado">${resultadoCobertura(t)}</div>
      ${porLocal ? `<form data-acao="cobertura"><label class="campo"><span>Localização da casa</span><input type="text" data-acao="campo" data-id="${p}mapa" value="${esc(st.campos[`${p}mapa`] || '')}" autocomplete="off" maxlength="2000" placeholder="Cole o link do mapa ou os números. Ex.: -23.5329, -46.7917"></label>
      <button class="secundario" type="submit" ${travado}>Consultar pela localização</button></form>
      <p class="dica">Para pegar no Google Maps: clique na casa com o botão direito e depois nos números, para copiar.</p>`
    : `<button class="mini" type="button" data-acao="cobertura-local" ${travado}>${c ? 'Confirmar pela localização' : 'Não tem o CEP? Consultar pela localização'}</button>`}</div>`;
  }

  function corpoCobertura(t) {
    const visto = coberturaVista(t);
    const registro = { ...t, campos: t.campos.filter((x) => x.id !== `${prefixoCobertura(t)}cep`) }; // o CEP já está na consulta
    const dados = camposHtml(registro);
    return `${avisoHtml(t)}<div class="grade"><div>${infoHtml(t)}${painelCobertura(t)}${visto ? opcoesHtml(t, st.tela, sugestaoCobertura(coberturaDe(t))) : ''}</div>${dados ? `<div>${dados}</div>` : ''}</div>`;
  }

  // Outro CEP ou outra localização: o resultado anterior não vale, e a tela volta para a consulta
  function limparCobertura(id) {
    const p = prefixoCobertura(tela());
    const c = st.campos[`${p}cob`];
    if (!c && !st.cobErro) return;
    if (id.endsWith('_cep') && c?.origem === 'local' && c.semCep) return; // consultou pela localização e agora só completa o CEP
    delete st.campos[`${p}cob`]; delete st.selecao[st.tela]; Object.assign(st, { cobErro: '', cobFalhou: false });
    if (id.endsWith('_cep')) { delete st.campos[`${p}mapa`]; st.cobLocal = false; } // era a localização do outro endereço
    const cursor = app.querySelector(`[data-id="${id}"]`)?.selectionStart;
    render();
    const campo = app.querySelector(`[data-id="${id}"]`);
    campo?.focus({ preventScroll: true }); if (cursor != null) campo?.setSelectionRange(cursor, cursor);
  }

  async function consultarCobertura(via) {
    const t = tela(); const p = prefixoCobertura(t); const campo = `${p}${via === 'cep' ? 'cep' : 'mapa'}`; const valor = valorCampo(campo);
    if (st.cobCarregando) return;
    const pedido = st; const contrato = st.contrato?.id; const idTela = st.tela; const semCep = !valorCampo(`${p}cep`);
    delete st.campos[`${p}cob`]; delete st.selecao[st.tela];
    Object.assign(st, { cobErro: '', cobFalhou: false, cobLocal: via === 'local' });
    if (via === 'cep' && valor.replace(/\D/g, '').length !== 8) { st.cobErro = 'Confira o CEP: são 8 números.'; render(); return; }
    st.cobCarregando = true; render();
    try {
      const r = await apiGravar('/api/cobertura', { [via]: valor });
      // Mudou de contrato, de CEP ou de localização enquanto consultava: descarta
      if (pedido.contrato?.id !== contrato || String(pedido.campos[campo] || '').trim() !== valor) return;
      pedido.campos[`${p}cob`] = { ...r, semCep };
      // A resposta já vem marcada; sem conclusão, o atendente escolhe
      const i = t.opcoes.findIndex((o) => (r.situacao === 'limite' ? !o.cobertura : o.cobertura && o.cobertura === sugestaoCobertura(r)));
      if (i >= 0) pedido.selecao[idTela] = i;
    } catch (e) { pedido.cobErro = e.message; pedido.cobFalhou = !(e.status < 500); } finally { pedido.cobCarregando = false; if (st === pedido) render(); }
  }

  // ---------- mudança de endereço ----------
  const TELAS_MUDANCA = ['mudancaEndereco', 'mudancaSemCobertura', 'mudancaCondicoes', 'mudancaVisita', 'mudancaConferencia'];
  const DIAS_MUDANCA = 60;
  const enderecoNovo = () => [['me_endereco', 'me_numero'].map(valorCampo).filter(Boolean).join(', '), ...['me_bairro', 'me_cidade', 'me_cep', 'me_complemento'].map(valorCampo)].filter(Boolean).join(' · ');

  // A cidade é conferida ao sair do campo e ao avançar: errada, a troca do endereço pararia duas telas depois
  let cidade = {};
  const cidadeAtual = () => cidade.st === st && cidade.contrato === String(st.contrato?.id || '') && cidade.texto === valorCampo('me_cidade');
  const erroCidade = () => (cidadeAtual() && cidade.erro) || '';
  const precisaCidade = (t) => t.tipo === 'mudancaEndereco' && t.opcoes[st.selecao[st.tela]]?.cobertura === 'tem';
  function mostrarCidade() {
    const aviso = app.querySelector('#erro-cidade');
    if (!aviso) return;
    aviso.textContent = erroCidade(); aviso.hidden = !aviso.textContent;
    atualizarRodape();
  }
  function conferirCidade() {
    const texto = valorCampo('me_cidade');
    if (!texto) return Promise.resolve(true);
    if (cidadeAtual() && !cidade.falhou) return cidade.promessa;
    const c = { st, contrato: String(st.contrato?.id || ''), texto };
    cidade = c;
    c.promessa = (async () => {
      try {
        const r = await apiGravar(`/api/contratos/${c.contrato}/endereco/cidade`, { cidade: texto });
        if (cidade !== c || !cidadeAtual()) return false; // digitou outra enquanto conferia
        c.texto = r.cidade; st.campos.me_cidade = r.cidade;
        const campo = app.querySelector('[data-id="me_cidade"]');
        if (campo) campo.value = r.cidade;
        salvarRascunho();
        return true;
      } catch (e) {
        // IXC fora do ar não segura o atendimento: a troca do endereço confere de novo
        if (!(e.status < 500)) { c.falhou = true; return true; }
        c.erro = e.message;
        return false;
      } finally { if (cidade === c && st === c.st) mostrarCidade(); }
    })();
    return c.promessa;
  }

  function lerVisitaMudanca() {
    const d = diaLocal(st.campos.me_dia); const hora = valorCampo('me_hora'); const dias = d ? diasEntre(hojeLocal(), d) : null;
    if (!d) return { falta: 'Informe o dia da visita.' };
    if (dias < 0) return { falta: 'O dia da visita já passou.' };
    if (dias > DIAS_MUDANCA) return { falta: `Escolha um dia dentro de ${DIAS_MUDANCA} dias.` };
    if (!/^\d\d:\d\d$/.test(hora)) return { falta: 'Informe a previsão de horário.' };
    return { dia: d, hora, quando: `${diaBr(d)} (${d.toLocaleDateString('pt-BR', { weekday: 'long' })}), previsão a partir das ${hora}` };
  }

  function prepararMudanca(t) {
    const c = st.campos; const id = String(st.contrato?.id || '');
    // Trocou de contrato: o que foi combinado para o anterior não vale
    if (c.me_contrato !== id) {
      Object.keys(c).filter((k) => k.startsWith('me_')).forEach((k) => delete c[k]);
      c.me_contrato = id;
    }
    if (c.me_end && c.me_end.chave !== enderecoNovo()) delete c.me_end; // corrigiu o endereço: confere de novo
    if (t.tipo !== 'mudancaVisita') return;
    // O cliente confirmou aquela mensagem: se algo mudou, confirma de novo
    const agora = JSON.stringify([c.me_dia, c.me_hora, enderecoNovo(), valorCampo('me_recebe'), valorCampo('me_telefone'), c.me_cob?.situacao === 'cheia']);
    if (c.me_aceite !== agora) { c.me_aceite = agora; delete st.checks[st.tela]; }
  }

  function faltaMudanca(t, { semOs = false, semVisita = false } = {}) {
    for (const x of camposVisiveis(t)) {
      if (semOs && x.id === 'os_numero') continue;
      const v = valorCampo(x.id);
      if (x.obrigatorio && !v) return `Preencha: ${x.label.toLowerCase()}.`;
      const n = v.replace(/\D/g, '').length;
      if (x.digitos && v && (n < x.digitos[0] || n > x.digitos[1] || (x.id === 'os_numero' && !/^[1-9]\d*$/.test(v)))) return x.falta;
    }
    return t.tipo === 'mudancaVisita' && !semVisita ? lerVisitaMudanca().falta || '' : '';
  }

  function mensagemMudanca() {
    const { quando } = lerVisitaMudanca(); const antes = st.campos.me_combinado;
    return [
      `${primeiroNome(st.cliente?.nome) || 'Olá'}, a visita da sua mudança de endereço foi ${antes && antes !== quando ? 'remarcada' : 'marcada'}:`, '',
      `Quando: ${quando}`, `Endereço novo: ${enderecoNovo()}`, `Quem vai receber: ${valorCampo('me_recebe')}`, '',
      'O horário é uma previsão e pode mudar. Se mudar, avisamos você. O técnico entra em contato antes de chegar, então fique de olho no telefone.', '',
      'Antes da visita:', '- Leve o aparelho da internet e a fonte de energia para o endereço novo.', '- Deixe um adulto no local para receber o técnico.', '',
      ...avisoCheia('me_'),
      window.REGRAS_MUDANCA.textoCusto, '', 'Pode confirmar?',
    ].join('\n');
  }
  // A data só entra no texto copiado: ao abrir pelo painel, o servidor acrescenta o período agendado
  const textoOsMudanca = (comVisita = true) => [
    'MUDANÇA DE ENDEREÇO', `Endereço novo: ${enderecoNovo()}`, `Endereço atual: ${st.campos.me_antigo || st.resumo?.contrato?.endereco || st.contrato?.endereco || 'conferir no contrato'}`,
    ...(coberturaParaOs('me_') || ['Cobertura no endereço novo: conferir']), `Plano: ${st.contrato?.plano || '-'}`, `Quem recebe: ${valorCampo('me_recebe')} · ${valorCampo('me_telefone')}`,
    comVisita && `Combinado com o cliente: ${lerVisitaMudanca().quando}`, 'Cliente leva o aparelho e a fonte. Técnico faz o cabeamento.',
    valorCampo('me_obs') && `Observação: ${valorCampo('me_obs')}`, `Atendente: ${nomeAtendente()}`,
  ].filter(Boolean).join('\n');

  function textosMudanca(t) {
    const falta = faltaMudanca(t, { semOs: true });
    if (falta) return `<div class="painel"><h3>Textos prontos</h3><p class="dica">Aparecem quando os dados da visita estiverem completos. ${esc(falta)}</p></div>`;
    const caixa = (titulo, texto, id) => `<div class="painel"><h3>${titulo} <button class="mini" data-acao="copiar-texto" data-texto="${esc(texto)}">${icone('copiar')} Copiar</button></h3><pre class="resumo-txt" id="${id}">${esc(texto)}</pre></div>`;
    // Sem a abertura pelo painel, a OS é feita no IXC com o texto pronto
    return (modo.gravacaoOs?.habilitada ? '' : caixa('Texto para a OS no IXC', textoOsMudanca(), 'mudanca-os')) + caixa('Mensagem para o cliente', mensagemMudanca(), 'mudanca-cliente');
  }

  // A cada tecla só os textos e o rodapé mudam: o campo não perde o foco
  function atualizarMudanca() {
    atualizarRodape();
    app.querySelectorAll('[data-id="me_dia"], [data-id="me_hora"]').forEach((e) => { e.disabled = Boolean(st.campos.os_agendada); });
    const caixa = app.querySelector('#mudanca-textos');
    if (!caixa) return;
    caixa.innerHTML = textosMudanca(tela());
    const m = st.checks[st.tela] || [];
    app.querySelectorAll('[data-acao="check"]').forEach((e) => { e.checked = Boolean(m[Number(e.dataset.i)]); });
  }

  function corpoMudancaVisita(t) {
    prepararMudanca(t);
    if (!st.agenda) carregarAgenda(dataLocal(new Date()));
    const c = st.campos; const travado = c.os_agendada ? 'disabled' : '';
    return `${c.me_combinado ? `<div class="aviso">Combinado antes: ${esc(c.me_combinado)}. Se o dia ou o horário mudar, ${modo.gravacaoOs?.agendaHabilitada ? 'use “Remarcar visita”' : 'atualize a OS no IXC'} e envie a mensagem nova ao cliente.</div>` : ''}<div class="grade"><div>
      <div class="painel"><h3>Visita combinada</h3>
        <label class="campo"><span>Dia</span><input type="date" data-acao="campo" data-id="me_dia" min="${dataLocal(new Date())}" max="${dataLocal(somarDias(new Date(), DIAS_MUDANCA))}" value="${esc(c.me_dia || '')}" ${travado}></label>
        <label class="campo"><span>Previsão de horário (a partir de)</span><input type="time" data-acao="campo" data-id="me_hora" value="${esc(c.me_hora || '')}" ${travado}></label>${travado ? '<p class="dica">É o horário agendado na OS.</p>' : ''}</div>
      ${camposHtml(t)}
      <div class="painel painel-agenda"><h3>Agenda dos técnicos</h3><div id="agenda-tecnicos">${agendaHtml()}</div></div></div>
      <div><div id="mudanca-endereco">${painelEndereco()}</div>${painelAbrirOs()}<div id="mudanca-textos" class="pilha">${textosMudanca(t)}</div>${checksHtml(t)}${opcoesHtml(t)}</div></div>`;
  }

  // ---------- endereço no cadastro: a OS sai com ele, então é trocado antes de abrir ----------
  const novoEndereco = () => {
    const local = st.campos.me_cob?.local;
    return { rua: valorCampo('me_endereco'), numero: valorCampo('me_numero'), bairro: valorCampo('me_bairro'), cidade: valorCampo('me_cidade'), cep: valorCampo('me_cep'), complemento: valorCampo('me_complemento'), ...(local ? { lat: local.lat, lng: local.lng } : {}) };
  };
  const faltaEndereco = () => (st.campos.me_end?.confere ? '' : st.endCarregando ? 'Aguarde a conferência do endereço…' : 'Troque o endereço no cadastro.');

  function painelEndereco() {
    const e = st.campos.me_end;
    if (!e && !st.endCarregando && !st.endErro) conferirEndereco();
    const alerta = st.endErro ? `<p class="erro" role="alert">${esc(st.endErro)}</p>` : '';
    if (!e) return `<div class="painel"><h3>Endereço no cadastro</h3>${alerta ? `${alerta}<button class="mini" data-acao="end-conferir">${icone('atualizar')} Conferir de novo</button>` : '<p class="dica" role="status">Conferindo o endereço no IXC…</p>'}</div>`;
    const travado = st.endCarregando ? 'disabled' : '';
    const outros = e.outros.length ? `<div class="aviso sob"><b>Este cliente tem outro contrato com o mesmo endereço:</b> ${esc(e.outros.map((x) => `${x.id}${x.plano ? ` · ${x.plano}` : ''}`).join(', '))}. Ele muda junto.</div>` : '';
    const acao = e.confere
      ? `${st.tela === 's53' ? '' : '<div class="aviso novidade sob" role="status"><b>Endereço novo já está no cadastro</b><br>A OS sai com ele.</div>'}${e.podeDesfazer ? `<button class="mini" data-acao="end-desfazer" ${e.gravacao.habilitada ? travado : 'disabled'}>Voltar o endereço antigo</button>` : ''}`
      : st.tela === 's53' ? '<p class="dica">O cadastro não está com o endereço novo.</p>'
        : e.gravacao.habilitada ? `${nomesFaltas(e) ? `<p class="dica">Pergunte também ${nomesFaltas(e)} do cliente: está vazio no cadastro.</p>` : ''}<button class="primario" data-acao="end-trocar" ${travado}>Trocar o endereço no cadastro</button>`
          : `<p class="aviso sob">${esc(e.gravacao.mensagem)} Depois que o endereço for trocado, confira de novo.</p><button class="mini" data-acao="copiar-texto" data-texto="${esc(e.novo)}">${icone('copiar')} Copiar endereço novo</button> <button class="mini" data-acao="end-conferir" ${travado}>${icone('atualizar')} Conferir de novo</button>`;
    return `<div class="painel"><h3>Endereço no cadastro</h3>${linhas([['Hoje no IXC', esc(e.atual || '—')], ...(e.confere ? [] : [['Endereço novo', esc(e.novo)]])])}${e.confere ? '' : outros}${alerta}${acao}</div>`;
  }

  // Só este painel, a OS e o rodapé mudam: o campo que a pessoa está digitando não perde o foco
  function desenharEndereco() {
    const caixa = app.querySelector('#mudanca-endereco');
    if (caixa) { caixa.innerHTML = painelEndereco(); atualizarRodape(); }
  }

  async function conferirEndereco() {
    const pedido = st; const contrato = String(st.contrato?.id || ''); const chave = enderecoNovo();
    if (!contrato || st.endCarregando) return;
    st.endCarregando = true; st.endErro = '';
    try {
      const r = await apiGravar(`/api/contratos/${contrato}/endereco/conferir`, { novo: novoEndereco() });
      if (String(pedido.contrato?.id) !== contrato || enderecoNovo() !== chave) return;
      pedido.campos.me_end = { ...r, chave };
    } catch (e) { pedido.endErro = e.message; } finally {
      pedido.endCarregando = false;
      if (st === pedido) { desenharEndereco(); salvarRascunho(); }
    }
  }

  // Sem estes dados o IXC recusa a troca: a janela pede só o que está vazio no cadastro
  const nomesFaltas = (e) => [e.faltam?.genero && 'o gênero', e.faltam?.whatsapp && 'o WhatsApp'].filter(Boolean).join(' e ');
  function camposFaltas(e) {
    if (!nomesFaltas(e)) return '';
    const celular = String(st.cliente.telefone || ''); const sugerido = celular.replace(/\D/g, '').length === 11 ? celular : '';
    return `<p class="dica">Falta no cadastro ${nomesFaltas(e)}. Pergunte ao cliente: o IXC só grava com ${e.faltam.genero && e.faltam.whatsapp ? 'esses dados' : 'esse dado'}.</p><div class="form-linha">
      ${e.faltam.genero ? '<label class="campo"><span>Gênero</span><select name="genero" required><option value="">Escolha…</option><option value="F">Feminino</option><option value="M">Masculino</option></select></label>' : ''}
      ${e.faltam.whatsapp ? `<label class="campo"><span>WhatsApp com DDD</span><input type="tel" name="whatsapp" required maxlength="20" value="${esc(sugerido)}">${sugerido ? '<small>É o celular do cadastro. Confirme se tem WhatsApp.</small>' : ''}</label>` : ''}</div>`;
  }

  async function mudarEnderecoNoCadastro(voltar) {
    const pedido = st; const contrato = String(st.contrato?.id || ''); const e = st.campos.me_end;
    if (!e || st.endCarregando) return;
    const confirmaOutros = e.outros.length ? `<label class="check sob"><input type="checkbox" name="outros" required> Sei que o contrato ${esc(e.outros.map((x) => x.id).join(', '))} também muda de endereço.</label>` : '';
    const conferencia = voltar ? `<p>O cadastro volta para o endereço que estava antes da mudança.</p>${linhas([['Hoje no IXC', esc(e.atual)], ...(st.campos.me_antigo ? [['Volta para', esc(st.campos.me_antigo)]] : [])])}`
      : linhas([['Cliente', esc(st.cliente.nome)], ['Contrato', esc(contrato)], ['Sai', esc(e.atual || '—')], ['Entra', esc(e.novo)]]);
    abrirJanela(voltar ? 'Voltar o endereço antigo' : 'Trocar o endereço no cadastro', `<div class="os-conferencia">${conferencia}</div>${voltar ? '' : camposFaltas(e)}${confirmaOutros}<label class="check sob"><input type="checkbox" name="confirmado" required> ${voltar ? 'Confirmo que a mudança foi cancelada.' : nomesFaltas(e) ? 'Conferi o endereço novo e estes dados com o cliente.' : 'Conferi o endereço novo com o cliente.'}</label>`, voltar ? 'Voltar endereço' : 'Trocar endereço', async (d) => {
      const r = await apiGravar(`/api/contratos/${contrato}/endereco/${voltar ? 'desfazer' : 'trocar'}`, { atendimento: st.idAtendimento, novo: novoEndereco(), atual: e.atual, confirmado: d.confirmado === 'on', outrosConfirmados: d.outros === 'on', completar: { genero: d.genero, whatsapp: d.whatsapp } });
      if (st !== pedido || String(st.contrato?.id) !== contrato) return;
      if (r.estado !== 'confirmada') { delete st.campos.me_end; await conferirEndereco(); st.endErro = r.motivo; desenharEndereco(); return; }
      if (voltar) delete st.campos.me_antigo; else st.campos.me_antigo = r.anterior;
      delete st.campos.me_end; st.osErro = '';
      await conferirEndereco();
      if (st === pedido) render();
    }, 'os-popup');
  }

  // Lembrete para depois da visita: no mesmo dia, às 17h, ou na manhã seguinte se a visita for tarde
  function agendarMudanca() {
    const { dia, hora, quando } = lerVisitaMudanca(); const cedo = hora < '15:00';
    const d = dataLocal(cedo ? dia : somarDias(dia, 1)); const h = cedo ? '17:00' : '10:00';
    abrirAgendar({
      volta: 's53', titulo: 'Agendar a conferência da mudança', dica: 'Fica em “Em andamento”. Depois da visita, abra o retorno e confirme com o cliente se deu tudo certo.',
      dia: d, hora: new Date(`${d}T${h}`) > new Date() ? h : '', motivo: 'Aguardando técnico',
      observacao: `Mudança de endereço: ${quando}. OS ${valorCampo('os_numero')}. Recebe: ${valorCampo('me_recebe')}`.slice(0, 500),
    });
  }

  // ---------- troca de titularidade (nada é gravado: contrato, OS e cancelamento são feitos no IXC) ----------
  const TELAS_TITULAR = ['titularNovo', 'titularCredito', 'titularCondicoes', 'titularContrato', 'titularVisita', 'titularFim'];
  const paraOutroEndereco = () => st.titularidade === 'outro';
  const enderecoTitular = () => (ehChip() ? valorCampo('tt_endereco') : paraOutroEndereco() ? enderecoNovo() : st.resumo?.contrato?.endereco || st.contrato?.endereco || '');
  // Boleto vencido: valor cheio, assumido pelo novo titular. A vencer: só os dias usados até hoje, contando hoje, como o IXC faz
  function boletosDaTroca() {
    if (!st.resumo || semFinanceiro()) return { vencidos: [], aVencer: [] };
    const { abertos, vencidos } = st.resumo.financeiro; const hoje = hojeLocal(); const jaVencidos = new Set(vencidos.map((b) => b.id));
    const aVencer = abertos.filter((b) => !jaVencidos.has(b.id)).map((b) => {
      const ini = diaLocal(b.inicio); const fim = diaLocal(b.fim);
      if (!ini || !fim || fim < ini) return { ...b, total: null, usados: null, proporcional: null };
      const total = diasEntre(ini, fim) + 1; const usados = Math.min(total, Math.max(0, diasEntre(ini, hoje) + 1));
      return { ...b, total, usados, proporcional: Math.max(0, Math.round((b.valor * usados / total - (b.valor - b.valorAberto)) * 100) / 100) };
    });
    return { vencidos, aVencer };
  }
  const GRUPOS_BOLETO = {
    tt_vencido: { titulo: 'Boleto vencido: quem paga?', opcoes: [['novo', 'O novo titular aceitou assumir', 'O boleto passa para o nome dele'], ['ninguem', 'O novo titular não aceitou', 'A troca não segue']] },
    tt_vencer: { titulo: 'Dias usados do boleto a vencer: quem paga?', opcoes: [['antigo', 'O titular antigo', 'Pergunte primeiro para ele'], ['novo', 'O novo titular', 'Só se o antigo não quiser'], ['ninguem', 'Nenhum dos dois', 'A troca não segue']] },
  };
  // Período que ainda não começou não tem o que cobrar
  function gruposBoleto() {
    const { vencidos, aVencer } = boletosDaTroca();
    return [vencidos.length && 'tt_vencido', aVencer.some((b) => b.proporcional !== 0) && 'tt_vencer'].filter(Boolean);
  }
  const somaDias = (lista) => (lista.some((b) => b.proporcional === null) ? null : Math.round(lista.reduce((s, b) => s + b.proporcional, 0) * 100) / 100);
  function falaBoletos() {
    const g = gruposBoleto(); const { vencidos, aVencer } = boletosDaTroca(); const soma = somaDias(aVencer);
    return [g.includes('tt_vencido') && `Existe boleto vencido neste contrato, no total de ${brl(vencidos.reduce((s, b) => s + b.valorAberto, 0))}. O novo titular deseja assumir esse pagamento?`,
      g.includes('tt_vencer') && `Do boleto que ainda vai vencer, é cobrado só o período usado até a troca${soma === null ? '' : `, cerca de ${brl(soma)}`}. O titular atual quer pagar esses dias, ou o novo titular assume?`].filter(Boolean).join(' ');
  }
  // Guardado ao sair da tela: depois da troca os boletos do contrato antigo mudam
  function acertoBoletos() {
    const { vencidos, aVencer } = boletosDaTroca(); const c = st.campos; const g = gruposBoleto();
    return { em: dataLocal(new Date()), semConsulta: semFinanceiro(), vencido: g.includes('tt_vencido') ? vencidos.reduce((s, b) => s + b.valorAberto, 0) : 0,
      vencer: g.includes('tt_vencer') ? { valor: somaDias(aVencer), quem: c.tt_vencer } : null };
  }
  const acerto = () => st.campos.tt_acerto || {};
  const valorDias = (v) => (v.valor === null ? 'valor a conferir no IXC' : `cerca de ${brl(v.valor)}`);
  const soDocumento = (v) => String(v || '').toUpperCase().replace(/[^A-Z\d]/g, '');

  function lerPlanoTitular() {
    const id = st.campos.tt_plano;
    if (!id) return { falta: 'Escolha o plano do contrato novo.' };
    if (id !== 'atual') {
      const p = window.COMERCIAL.planos.find((x) => x.nome === id);
      return p ? { nome: p.nome, preco: precoPlano(p) } : { falta: 'Escolha o plano do contrato novo.' };
    }
    const valor = lerReais(valorCampo('tt_valor'));
    return valor ? { nome: st.contrato.plano, preco: `${brl(valor)} por mês` } : { falta: 'Informe o valor do plano por mês. Ex.: 99,99' };
  }
  const vencimentoTitular = () => { const n = Number(valorCampo('tt_vencimento')); return window.COMERCIAL.vencimentos.includes(n) ? n : null; };

  function prepararTitular(t) {
    const c = st.campos; const id = String(st.contrato?.id || '');
    // Trocou de contrato: os dados da troca anterior não valem
    if (c.tt_dono !== id) {
      Object.keys(c).filter((k) => k.startsWith('tt_')).forEach((k) => delete c[k]);
      c.tt_dono = id;
    }
    // O cliente aceitou aquelas condições, ou aquela visita: se algo mudou, confirma de novo
    const partes = { titularCondicoes: [c.tt_plano, c.tt_plano === 'atual' && c.tt_valor, c.tt_vencimento, c.tt_nome, enderecoTitular(), c.tt_acerto], titularVisita: [c.me_dia, c.me_hora, c.me_recebe, c.me_telefone, enderecoNovo()] }[t.tipo];
    if (!partes) return;
    const chave = `tt_aceite_${t.tipo}`; const agora = JSON.stringify(partes);
    if (c[chave] !== agora) { c[chave] = agora; delete st.checks[st.tela]; }
  }

  function faltaTitular(t, { semOs = false } = {}) {
    const op = t.opcoes?.[st.selecao[st.tela]]; const c = st.campos;
    if (t.tipo === 'titularNovo') {
      const g = gruposBoleto(); const recusou = g.some((k) => c[k] === 'ninguem');
      if (!recusou && g.some((k) => !c[k])) return 'Marque quem paga o boleto em aberto.';
      if (!op) return '';
      if (op.valor === 'para') return recusou || semFinanceiro() ? '' : 'Só pare a troca se ninguém quiser assumir o boleto.';
      if (recusou) return 'Sem acordo sobre o boleto, a troca não segue.';
    }
    for (const x of camposVisiveis(t)) {
      if (semOs && x.id === 'tt_os') continue;
      const v = valorCampo(x.id); const n = v.replace(/\D/g, '').length;
      if (x.obrigatorio && !v) return `Preencha: ${x.label.toLowerCase().replace('cpf', 'CPF').replace('cnpj', 'CNPJ')}.`;
      if (x.digitos && v && (n < x.digitos[0] || n > x.digitos[1] || (['tt_contrato', 'tt_os'].includes(x.id) && !/^[1-9]\d*$/.test(v)))) return x.falta;
    }
    if (t.tipo === 'titularNovo') {
      if (!documentoValido(c.tt_documento)) return 'Confira o CPF ou CNPJ do novo titular.';
      if (soDocumento(c.tt_documento) === soDocumento(st.cliente?.documento)) return 'Este CPF ou CNPJ é do titular atual. Informe o do novo titular.';
      if (soDocumento(c.tt_documento).length === 11) {
        const [, d, m, a] = valorCampo('tt_nascimento').match(/^(\d{2})\/(\d{2})\/(\d{4})$/) || [];
        const data = a && new Date(Number(a), Number(m) - 1, Number(d));
        if (!data || data.getDate() !== Number(d) || data.getMonth() !== Number(m) - 1 || Number(a) < 1900 || data > new Date()) return 'Informe a data de nascimento. Ex.: 20/05/1990';
      }
    }
    if (t.tipo === 'titularCondicoes' && op?.next === 's60') return lerPlanoTitular().falta || (vencimentoTitular() ? '' : 'Escolha o dia do vencimento.');
    if (t.tipo === 'titularContrato' && valorCampo('tt_contrato') === String(st.contrato?.id)) return 'Este é o número do contrato antigo. Informe o do contrato novo.';
    return t.tipo === 'titularVisita' ? lerVisitaMudanca().falta || '' : '';
  }

  const condicoesTitular = () => {
    const p = lerPlanoTitular();
    return [`Plano: ${p.nome}`, `Valor: ${p.preco}`, `Vencimento: todo dia ${vencimentoTitular()}`, ehChip() ? `Linha: ${valorCampo('ch_numero')}, o número continua o mesmo` : `Endereço: ${enderecoTitular()}`,
      // O valor da multa do chip ainda não está confirmado: não promete o da internet
      `Fidelidade: ${window.REGRAS_CANCELAMENTO.mesesFidelidade} meses, contados do contrato novo.${ehChip() ? '' : ` ${window.COMERCIAL.textoMulta}`}`];
  };
  const caixaCopiar = (titulo, texto, id) => `<h3>${titulo} <button class="mini" data-acao="copiar-texto" data-texto="${esc(texto)}">${icone('copiar')} Copiar</button></h3><pre class="resumo-txt" id="${id}">${esc(texto)}</pre>`;

  function textoTitular(t) {
    if (t.tipo === 'titularCondicoes') {
      const falta = lerPlanoTitular().falta || (vencimentoTitular() ? '' : 'Escolha o dia do vencimento.');
      if (falta) return `<h3>Mensagem para o novo titular</h3><p class="dica">${esc(falta)}</p>`;
      return caixaCopiar('Mensagem para o novo titular', [`${primeiroNome(valorCampo('tt_nome'))}, confira as condições do seu contrato:`, '', ...condicoesTitular(),
        ...(acerto().vencido ? ['', `O boleto vencido do contrato atual, de ${brl(acerto().vencido)}, passa para o seu nome, como combinamos.`] : []),
        ...(acerto().vencer?.quem === 'novo' ? ['', `Você também assume os dias já usados do boleto a vencer: ${valorDias(acerto().vencer)}. O valor final depende do dia da troca.`] : []), '', ...(paraOutroEndereco() ? avisoCheia('me_') : []), 'Está tudo certo? Posso seguir com o contrato?'].join('\n'), 'titular-mensagem');
    }
    const falta = faltaTitular(t, { semOs: true });
    if (falta) return `<h3>Textos prontos</h3><p class="dica">Aparecem quando os dados da visita estiverem completos. ${esc(falta)}</p>`;
    const { quando } = lerVisitaMudanca();
    const os = ['MUDANÇA DE ENDEREÇO COM TROCA DE TITULARIDADE', `Novo titular: ${valorCampo('tt_nome')} · contrato novo ${valorCampo('tt_contrato')}`, `Contrato antigo: ${st.contrato.id}`, `Endereço novo: ${enderecoNovo()}`,
      `Endereço atual: ${st.resumo.contrato.endereco || 'conferir no contrato'}`, ...(coberturaParaOs('me_') || ['Cobertura no endereço novo: conferir']), `Plano: ${lerPlanoTitular().nome || '-'}`, `Quem recebe: ${valorCampo('me_recebe')} · ${valorCampo('me_telefone')}`,
      `Combinado com o cliente: ${quando}`, valorCampo('me_obs') && `Observação: ${valorCampo('me_obs')}`, `Atendente: ${nomeAtendente()}`].filter(Boolean).join('\n');
    const cliente = [`${primeiroNome(valorCampo('tt_nome'))}, a visita no endereço novo foi marcada:`, '', `Quando: ${quando}`, `Endereço: ${enderecoNovo()}`, `Quem vai receber: ${valorCampo('me_recebe')}`, '',
      'O horário é uma previsão e pode mudar. Se mudar, avisamos você. O técnico entra em contato antes de chegar.', '', 'Antes da visita:', '- Leve o aparelho da internet e a fonte de energia para o endereço novo.', '- Deixe um adulto no local para receber o técnico.', '',
      ...avisoCheia('me_'), 'Pode confirmar?'].join('\n');
    return caixaCopiar('Texto para a OS no IXC', os, 'titular-os') + caixaCopiar('Mensagem para o cliente', cliente, 'titular-mensagem');
  }

  // A cada tecla só os textos e o rodapé mudam: o campo não perde o foco
  function atualizarTitular() {
    const t = tela();
    atualizarRodape();
    const valor = app.querySelector('#tt-valor'); if (valor) valor.hidden = st.campos.tt_plano !== 'atual';
    const caixa = app.querySelector('#titular-texto'); if (caixa) caixa.innerHTML = textoTitular(t);
    const m = st.checks[st.tela] || [];
    app.querySelectorAll('[data-acao="check"]').forEach((e) => { e.checked = Boolean(m[Number(e.dataset.i)]); });
  }

  function corpoTitularNovo(t) {
    const fin = st.resumo.financeiro; const { aVencer } = boletosDaTroca();
    const grupo = (id) => `<div class="painel"><h3 id="rot-${id}">${GRUPOS_BOLETO[id].titulo}</h3><div class="opcoes" role="group" aria-labelledby="rot-${id}">${GRUPOS_BOLETO[id].opcoes.map(([v, nome, desc]) => `<button type="button" class="opcao ${st.campos[id] === v ? 'sel' : ''}" aria-pressed="${st.campos[id] === v}" data-acao="tt-boleto" data-id="${id}" data-v="${v}"><span class="radio"></span><span><b>${nome}</b><small>${desc}</small></span></button>`).join('')}</div></div>`;
    return `${avisosResumo()}<div class="grade"><div>
      <div class="painel"><h3>Boletos do titular atual <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${semFinanceiro() ? '<p class="aviso">Não consegui consultar os boletos. Atualize ou confira no IXC antes de seguir.</p>' : tabelaBoletos(false)}
        ${aVencer.map((b) => `<p class="dica dias-usados">A vencer em ${esc(dataBr(b.vencimento))}: ${b.proporcional === null ? 'o IXC não informa o período. Confira os dias usados.' : b.usados ? `cobrar ${b.usados} de ${b.total} dias = <b>${brl(b.proporcional)}</b>` : 'o período ainda não começou. Não cobrar.'}</p>`).join('')}
        ${aVencer.length ? '<p class="dica">Conta até hoje. Se o contrato for cancelado em outro dia, o valor muda.</p>' : ''}
        ${fin.vencidos.length ? '<p class="dica">Se o boleto vencido for pago agora, atualize e continue.</p>' : ''}</div>
      ${gruposBoleto().map(grupo).join('')}${opcoesHtml(t)}</div><div>${camposHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function corpoTitularCondicoes(t) {
    prepararTitular(t);
    const c = st.campos; const op = (v, nome, atual) => `<option value="${esc(v)}" ${atual === String(v) ? 'selected' : ''}>${esc(nome)}</option>`;
    return `<div class="grade"><div><div class="painel"><h3>Contrato novo</h3>
        ${linhas([['Novo titular', esc(valorCampo('tt_nome') || '—')], ehChip() ? ['Linha', esc(valorCampo('ch_numero') || '—')] : ['Endereço', esc(enderecoTitular() || '—')], ['Plano de hoje', esc(st.contrato.plano)]])}
        <label class="campo sob"><span>Plano</span><select data-acao="campo" data-id="tt_plano"><option value="">Escolha…</option>${op('atual', `Manter o plano de hoje (${st.contrato.plano})`, c.tt_plano)}${(ehChip() ? [] : window.COMERCIAL.planos).map((p) => op(p.nome, `${p.nome} · ${precoPlano(p)}`, c.tt_plano)).join('')}</select></label>
        <div id="tt-valor" ${c.tt_plano === 'atual' ? '' : 'hidden'}>${campoVenda('tt_valor', 'Valor por mês (R$), confira no IXC', 'maxlength="12" inputmode="decimal" placeholder="Ex.: 99,99"')}</div>
        <label class="campo"><span>Dia do vencimento</span><select data-acao="campo" data-id="tt_vencimento"><option value="">Escolha…</option>${window.COMERCIAL.vencimentos.map((d) => op(d, `Dia ${d}`, c.tt_vencimento)).join('')}</select></label></div>
      <div class="painel" id="titular-texto">${textoTitular(t)}</div></div><div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function corpoTitularContrato(t) {
    prepararTitular(t);
    const logins = st.resumo.conexao.map((l) => l.login).filter(Boolean).join(', ');
    const p = lerPlanoTitular();
    const cadastro = [['Nome', 'tt_nome'], ['CPF/CNPJ', 'tt_documento'], ['Nascimento', 'tt_nascimento'], ['Telefone', 'tt_telefone'], ['E-mail', 'tt_email']].filter(([, id]) => valorCampo(id)).map(([k, id]) => `${k}: ${valorCampo(id)}`)
      .concat(`Endereço: ${enderecoTitular()}`, `Plano: ${p.nome || '—'}${p.preco ? ` · ${p.preco}` : ''}`, `Vencimento: dia ${vencimentoTitular() || '—'}`, `Fidelidade: ${window.REGRAS_CANCELAMENTO.mesesFidelidade} meses`, ehChip() ? `Linha: ${valorCampo('ch_numero')}` : 'Taxa de instalação: R$ 0,00').join('\n');
    const passos = ['<b>Cadastro:</b> procure o CPF ou CNPJ do novo titular no IXC. Se já existe, use o mesmo cadastro. Se não, crie um.', '<b>Contrato novo:</b> crie no cadastro do novo titular, com os dados desta tela, e envie para assinatura.',
      ehChip() ? `<b>Linha:</b> na Tip Brasil, passe a linha <b>${esc(valorCampo('ch_numero'))}</b> para o novo titular.` : `<b>Login:</b> passe o login ${logins ? `<b>${esc(logins)}</b>` : ''} do contrato ${esc(st.contrato.id)} para o contrato novo.`,
      ...(acerto().vencido ? [`<b>Boleto vencido (${brl(acerto().vencido)}):</b> confira se já está no nome do novo titular.`] : []), '<b>Número:</b> anote aqui o número do contrato novo.'];
    return `${avisoHtml(t)}<div class="grade"><div><div class="painel"><h3>Faça nesta ordem</h3><ol class="passos-ixc">${passos.map((x) => `<li>${x}</li>`).join('')}</ol></div>${camposHtml(t)}${checksHtml(t)}</div>
      <div class="painel">${caixaCopiar('Dados para o IXC', cadastro, 'titular-cadastro')}<p class="dica">Preencha também o gênero e o WhatsApp no cadastro: sem eles, o IXC recusa mudanças depois.</p></div></div>`;
  }

  function corpoTitularVisita(t) {
    prepararTitular(t);
    if (!st.agenda) carregarAgenda(dataLocal(new Date()));
    const c = st.campos;
    return `${avisoHtml(t)}<div class="grade"><div><div class="painel"><h3>Visita combinada</h3>
        <label class="campo"><span>Dia</span><input type="date" data-acao="campo" data-id="me_dia" min="${dataLocal(new Date())}" max="${dataLocal(somarDias(new Date(), DIAS_MUDANCA))}" value="${esc(c.me_dia || '')}"></label>
        <label class="campo"><span>Previsão de horário (a partir de)</span><input type="time" data-acao="campo" data-id="me_hora" value="${esc(c.me_hora || '')}"></label></div>
      ${camposHtml(t)}<div class="painel painel-agenda"><h3>Agenda dos técnicos</h3><div id="agenda-tecnicos">${agendaHtml()}</div></div></div>
      <div><div class="painel" id="titular-texto">${textoTitular(t)}</div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function corpoTitularFim(t) {
    const c = st.campos;
    return `${avisoHtml(t)}<div class="grade"><div><div class="painel"><h3>Conferir antes de cancelar</h3>${linhas([
      ['Cancelar o contrato', `<b>${esc(st.contrato.id)}</b> · ${esc(st.cliente?.nome || '')}`], ['Contrato que fica', `<b>${esc(valorCampo('tt_contrato') || '—')}</b> · ${esc(valorCampo('tt_nome'))}`],
      ...(paraOutroEndereco() ? [['Visita', esc(c.tt_combinado || lerVisitaMudanca().quando || '—')], ['OS', esc(valorCampo('tt_os') || '—')]] : []), ['Motivo no IXC', 'Troca de titularidade'], ['Multa', 'Não cobrar', 'bom'],
      ...(acerto().vencer ? [['Boleto a vencer', `Cobrar só os dias usados: ${valorDias(acerto().vencer)}, conta de ${esc(dataBr(acerto().em))}`], ['Quem paga esses dias', acerto().vencer.quem === 'novo' ? 'Novo titular' : 'Titular antigo']] : []),
    ])}</div>${checksHtml(t)}</div>${opcoesHtml(t)}</div>`;
  }

  function registroTitular(t) {
    if (t.tipo === 'titularNovo') {
      const a = st.campos.tt_acerto = acertoBoletos(); const quem = { antigo: 'titular antigo', novo: 'novo titular', ninguem: 'ninguém aceitou' };
      return [a.semConsulta && 'Boletos: consulta indisponível, conferir no IXC', a.vencido && `Boleto vencido: ${brl(a.vencido)} · ${quem[st.campos.tt_vencido] || 'sem resposta'}`,
        a.vencer && `Dias usados do boleto a vencer: ${valorDias(a.vencer)} · ${quem[a.vencer.quem] || 'sem resposta'}`].filter(Boolean);
    }
    if (t.tipo === 'titularCondicoes') return st.selecao.s59 === 0 ? condicoesTitular() : [];
    if (t.tipo === 'titularVisita') return [`Visita: ${lerVisitaMudanca().quando}`];
    return t.tipo === 'titularFim' ? [`Contrato antigo: ${st.contrato.id}`, `Contrato novo: ${valorCampo('tt_contrato')}`] : [];
  }

  function agendarTitular() {
    const { dia, hora, quando } = lerVisitaMudanca(); const cedo = hora < '15:00';
    const d = dataLocal(cedo ? dia : somarDias(dia, 1)); const h = cedo ? '17:00' : '10:00';
    abrirAgendar({
      volta: 's62', titulo: 'Agendar o fim da troca', dica: 'Fica em “Em andamento”. Depois da visita, abra o retorno, confirme que a internet funciona e cancele o contrato antigo.',
      dia: d, hora: new Date(`${d}T${h}`) > new Date() ? h : '', motivo: 'Aguardando técnico',
      observacao: `Troca de titularidade: visita ${quando}. OS ${valorCampo('tt_os')}. Falta cancelar o contrato ${st.contrato.id}. Contrato novo: ${valorCampo('tt_contrato')}`.slice(0, 500),
    });
  }

  const grupoEscolha = (id, titulo, opcoes) => `<p class="rotulo-opcoes" id="rot-${id}">${esc(titulo)}</p><div class="opcoes duas" role="group" aria-labelledby="rot-${id}">${opcoes.map(([v, nome, desc]) => botaoVenda(id, v, nome, { desc })).join('')}</div>`;

  // ---------- congelamento (src/congelar.js grava; sem liberação, a tela só orienta) ----------
  const TELAS_CONGELA = ['congelaPedido', 'congelaConferir', 'congelaCondicoes', 'congelaIxc', 'congelaVolta', 'congelaReligar'];
  const DIAS_CONGELA = 180;
  const RESPOSTAS_CONGELA = {
    cg_prazo: { titulo: 'O prazo pedido está autorizado?', opcoes: [['sim', 'Autorizado'], ['nao', 'Não autorizado', 'Combine outra data']] },
    cg_vencido: { regra: 'comVencido', titulo: 'Há fatura vencida. Pode congelar?', opcoes: [['pode', 'Pode congelar mesmo assim'], ['pagar', 'Só depois de pagar']] },
    cg_repetir: { titulo: 'O cliente já congelou antes. Pode de novo?', opcoes: [['sim', 'Autorizado'], ['nao', 'Não autorizado']] },
    cg_fidelidade: { regra: 'fidelidade', titulo: 'Como fica a fidelidade?', opcoes: [['aumenta', 'Aumenta', 'O tempo congelado é somado no fim'], ['igual', 'Não muda']] },
    cg_volta: { regra: 'volta', titulo: 'Como a internet volta no fim do prazo?', opcoes: [['avisa', 'O cliente avisa', 'A JMS religa quando ele chamar'], ['sozinha', 'Volta na data', 'Mesmo sem o cliente avisar']] },
  };
  const MOTIVOS_CONGELA = ['Viagem', 'Obra ou reforma', 'Dificuldade para pagar', 'Outro'];
  const regraCongela = (id) => { const { regra } = RESPOSTAS_CONGELA[id]; return regra ? window.REGRAS_CONGELAMENTO[regra] : ''; };
  const respostaCongela = (id) => regraCongela(id) || st.campos[id] || '';
  function lerCongela() {
    const ini = diaLocal(st.campos.cg_inicio); const fim = diaLocal(st.campos.cg_fim);
    if (!ini) return { falta: 'Informe o dia em que a internet para.' };
    if (diasEntre(hojeLocal(), ini) < 0) return { falta: 'O dia de parar já passou.' };
    if (diasEntre(hojeLocal(), ini) > DIAS_COMPROMISSO) return { falta: `Escolha um dia de parar dentro de ${DIAS_COMPROMISSO} dias.` };
    if (!fim) return { falta: 'Informe o dia da volta.' };
    const dias = diasEntre(ini, fim);
    if (dias <= 0) return { falta: 'O dia da volta precisa ser depois do dia de parar.' };
    const minimo = window.REGRAS_CONGELAMENTO.prazoMinimoDias;
    if (dias < minimo) return { falta: `O IXC só congela por ${minimo} dias ou mais. Escolha a volta a partir de ${diaBr(somarDias(ini, minimo))}.` };
    return dias > DIAS_CONGELA ? { falta: `O congelamento pode ter até ${DIAS_CONGELA} dias no painel. Confira as datas.` } : { ini, fim, dias };
  }
  const vencidosCongela = () => (st.resumo && !semFinanceiro() ? st.resumo.financeiro.vencidos : []);
  function perguntasCongela() {
    const max = window.REGRAS_CONGELAMENTO.prazoMaximoDias; const { dias } = lerCongela();
    const vale = { cg_prazo: !max || dias > max, cg_vencido: vencidosCongela().length > 0, cg_repetir: st.campos.cg_antes === 'sim', cg_fidelidade: true, cg_volta: true };
    return Object.keys(vale).filter((k) => vale[k]);
  }
  const abertasCongela = () => perguntasCongela().filter((id) => !regraCongela(id));

  function prepararCongela(t) {
    const c = st.campos; const id = String(st.contrato?.id || '');
    if (c.cg_dono !== id) {
      Object.keys(c).filter((k) => k.startsWith('cg_')).forEach((k) => delete c[k]);
      c.cg_dono = id;
    }
    // Mudaram as datas: a autorização era para o outro período
    // O dia marcado passou e ninguém congelou: começa hoje, com a mesma volta já autorizada
    const hoje = dataLocal(new Date());
    if (t.tipo === 'congelaIxc' && c.cg_inicio < hoje && c.cg_fim > hoje && c.cg_datas === `${c.cg_inicio}|${c.cg_fim}` && !st.resumo?.contrato.congelado) {
      c.cg_inicio = hoje; c.cg_datas = `${hoje}|${c.cg_fim}`;
    }
    const datas = `${c.cg_inicio || ''}|${c.cg_fim || ''}`;
    if (c.cg_datas !== datas) {
      for (const k of ['cg_prazo', 'cg_vencido', 'cg_repetir', 'cg_autorizou', 'cg_boletos']) delete c[k];
      delete st.selecao.s79;
      c.cg_datas = datas;
    }
    if (t.tipo !== 'congelaCondicoes') return;
    const aceite = JSON.stringify([datas, respostaCongela('cg_fidelidade'), respostaCongela('cg_volta')]);
    if (c.cg_aceite !== aceite) { c.cg_aceite = aceite; delete st.checks[st.tela]; }
  }

  const desativado = () => ['I', 'D'].includes(st.resumo?.contrato.status) || st.resumo?.contrato.statusInternet === 'D';
  const DESATIVADO_CONGELA = 'Contrato desativado no IXC. Não dá para congelar nem descongelar.';
  // Situação que muda o caminho: contrato desativado, já congelado ou, ao contrário, ainda não congelado
  function avisoCongelado(t) {
    const c = st.resumo.contrato; const op = t.opcoes?.[st.selecao[st.tela]];
    const caixa = (titulo, texto) => `<div class="aviso" id="congela-situacao"><b>${esc(titulo)}</b> ${esc(texto)}</div>`;
    if (desativado()) return caixa(DESATIVADO_CONGELA, 'Confira se você escolheu o contrato certo. Se for este mesmo, fale com o supervisor.');
    if (t.tipo !== 'congelaPedido') return '';
    if (c.congelado) return caixa(`${c.congelado.texto}.`, `${c.congelado.passou ? 'O IXC não religou sozinho. Resolva com o cliente agora: para' : 'No fim do prazo, a internet volta sozinha. Para'} voltar já, escolha “Já está congelado e quer voltar agora”. Para ter mais tempo, escolha “Congelar” e informe as datas novas.`);
    return op?.valor === 'voltar' ? caixa('No IXC, este contrato não aparece congelado.', 'Confira se é o contrato certo. Se alguém já religou, siga para testar a internet.') : '';
  }

  const faltaPedidoCongela = () => (desativado() ? DESATIVADO_CONGELA : st.campos.cg_motivo ? lerCongela().falta || '' : 'Marque o motivo.');
  function faltaConferirCongela() {
    if (!st.campos.cg_antes) return 'Marque se o cliente já congelou antes.';
    for (const id of perguntasCongela()) if (!respostaCongela(id)) return `Falta responder: ${RESPOSTAS_CONGELA[id].titulo}`;
    if (abertasCongela().length && !valorCampo('cg_autorizou')) return 'Informe quem confirmou.';
    const tem = (id, v) => perguntasCongela().includes(id) && respostaCongela(id) === v;
    if (tem('cg_prazo', 'nao')) return 'Prazo não autorizado. Volte e combine outra data.';
    if (tem('cg_repetir', 'nao')) return 'Não foi autorizado congelar de novo. Escolha “Não vai congelar”.';
    return tem('cg_vencido', 'pagar') ? 'Só segue depois do pagamento. Escolha “Pagar a fatura vencida antes”.' : '';
  }
  function faltaCongela(t) {
    const op = t.opcoes?.[st.selecao[st.tela]];
    if (t.tipo === 'congelaPedido') return op?.valor === 'congelar' ? faltaPedidoCongela() : op?.valor === 'voltar' && desativado() ? DESATIVADO_CONGELA : '';
    if (t.tipo === 'congelaConferir') return op?.valor === 'segue' ? faltaPedidoCongela() || faltaConferirCongela() : '';
    if (t.tipo === 'congelaVolta') return op?.valor === 'data' && st.resumo.contrato.congelado?.passou ? 'O prazo acabou e o IXC não religou. Escolha “Quer voltar agora”.' : '';
    if (t.tipo === 'congelaReligar') return st.resumo.contrato.congelado ? 'O contrato ainda está congelado. Religue primeiro.' : desativado() ? DESATIVADO_CONGELA : '';
    if (!['congelaCondicoes', 'congelaIxc'].includes(t.tipo)) return '';
    return faltaPedidoCongela() || faltaConferirCongela() || (t.tipo === 'congelaIxc' ? faltaCongelar(op) : '');
  }
  // O que vale é o contrato no IXC, e não alguém marcar que fez
  const jaCongelou = () => { const { congelado } = st.resumo.contrato; return Boolean(congelado) && congelado.fim === dataLocal(lerCongela().fim); };
  const paraDepois = () => diasEntre(hojeLocal(), lerCongela().ini) > 0;
  function faltaCongelar(op) {
    if (st.congelando) return 'Aguarde o IXC…';
    if (jaCongelou()) return st.campos.cg_boletos === 'sim' ? '' : st.campos.cg_boletos ? 'Peça ao financeiro para acertar os boletos e confira de novo.' : 'Confira os boletos.';
    if (st.resumo.contrato.congelado) return 'O contrato já está congelado com outra data.';
    if (!paraDepois()) return 'Congele o contrato para continuar.';
    return op?.valor === 'lembrete' ? '' : 'O contrato só congela no dia combinado. Escolha “Criar lembrete”.';
  }

  // Dias usados do boleto a vencer, até a véspera de parar. Estimativa: o valor certo é o do IXC
  function diasUsadosCongela() {
    const { ini } = lerCongela();
    if (!ini || semFinanceiro()) return null;
    const jaVencidos = new Set(vencidosCongela().map((b) => b.id));
    const b = st.resumo.financeiro.abertos.find((x) => !jaVencidos.has(x.id) && diaLocal(x.inicio) <= ini && diaLocal(x.inicio) && diaLocal(x.fim) >= ini);
    if (!b) return null;
    const total = diasEntre(diaLocal(b.inicio), diaLocal(b.fim)) + 1; const usados = diasEntre(diaLocal(b.inicio), ini);
    return { total, usados, valor: Math.round(b.valor * usados / total * 100) / 100, cheio: b.valor };
  }
  const periodoCongela = () => { const x = lerCongela(); return x.falta ? '—' : `de ${diaBr(x.ini)} a ${diaBr(x.fim)} (${emDias(x.dias)})`; };
  function mensagemCongela() {
    const { ini, fim } = lerCongela();
    return [`${primeiroNome(st.cliente.nome)}, confira como fica o congelamento:`, '', `A internet para em: ${diaBr(ini)}`, `Data da volta: ${diaBr(fim)}`,
      'Cobrança: você paga só os dias usados antes de parar.',
      `Fidelidade: ${respostaCongela('cg_fidelidade') === 'aumenta' ? 'o tempo congelado é somado no fim do prazo.' : 'o prazo não muda.'}`,
      respostaCongela('cg_volta') === 'avisa' ? 'Volta: avise a JMS alguns dias antes, para religarmos a sua internet.' : 'Volta: a internet é religada na data combinada, e a cobrança recomeça nesse dia. Se precisar de mais tempo, avise antes.',
      '', 'Guarde o aparelho da internet e a fonte. Você vai usar os dois na volta.', '', 'Está tudo certo? Posso congelar?'].join('\n');
  }
  const textoIxcCongela = () => { const { ini, fim, dias } = lerCongela(); const u = diasUsadosCongela();
    return ['CONGELAMENTO DE CONTRATO', `Contrato: ${st.contrato.id}`, `Motivo: ${st.campos.cg_motivo}`, `Início: ${diaBr(ini)}`, `Volta: ${diaBr(fim)} (${emDias(dias)})`, u && `Dias usados a cobrar: ${u.usados} de ${u.total} (conferir o valor)`,
      `Fidelidade: ${respostaCongela('cg_fidelidade') === 'aumenta' ? 'somar o tempo congelado' : 'não muda'}`, valorCampo('cg_autorizou') && `Autorizado por: ${valorCampo('cg_autorizou')}`, `Atendente: ${nomeAtendente()}`].filter(Boolean).join('\n'); };

  const resumoDatasCongela = () => { const x = lerCongela(); return x.falta ? `<p class="dica">${esc(x.falta)}</p>` : `<p class="dica">São <b>${emDias(x.dias)}</b> congelado.</p>`; };
  function atualizarCongela() {
    prepararCongela(tela()); atualizarRodape();
    const caixa = app.querySelector('#congela-datas'); if (caixa) caixa.innerHTML = resumoDatasCongela();
  }
  const situacaoCongela = () => linhas([['Contrato', esc(`${st.contrato.id} · ${st.contrato.plano}`)], ['Internet no IXC', esc(st.resumo.contrato.statusInternetTexto || '—')]]);

  function corpoCongelaPedido(t) {
    prepararCongela(t);
    const c = st.campos; const hoje = new Date(); const limite = dataLocal(somarDias(hoje, DIAS_COMPROMISSO + DIAS_CONGELA));
    return `${avisosResumo()}${avisoCongelado(t)}<div class="grade"><div>
      <div class="painel"><h3>Hoje</h3>${situacaoCongela()}</div>
      <div class="painel"><h3>Pedido</h3>${grupoEscolha('cg_motivo', 'Motivo', MOTIVOS_CONGELA.map((x) => [x, x]))}
        <label class="campo sob"><span>A internet para em</span><input type="date" data-acao="campo" data-id="cg_inicio" min="${dataLocal(hoje)}" max="${dataLocal(somarDias(hoje, DIAS_COMPROMISSO))}" value="${esc(c.cg_inicio || '')}"></label>
        <label class="campo"><span>Dia da volta</span><input type="date" data-acao="campo" data-id="cg_fim" min="${dataLocal(somarDias(hoje, 1))}" max="${limite}" value="${esc(c.cg_fim || '')}"></label>
        <div id="congela-datas">${resumoDatasCongela()}</div><p class="dica">Motivo e datas são só para congelar.</p></div></div>${opcoesHtml(t)}</div>`;
  }

  function corpoCongelaConferir(t) {
    prepararCongela(t);
    const perguntas = abertasCongela(); const falta = faltaPedidoCongela();
    if (falta) return `<div class="aviso">${esc(falta)} Volte à tela das datas.</div>${opcoesHtml(t)}`;
    return `${avisosResumo()}<div class="grade"><div>
      <div class="painel"><h3>Faturas em aberto <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${tabelaBoletos(false)}${semFinanceiro() ? '<p class="dica">Se o IXC mostrar fatura vencida, pergunte ao supervisor se pode congelar.</p>' : ''}</div>
      <div class="painel"><h3>Pedido</h3>${linhas([['Período', esc(periodoCongela())], ['Motivo', esc(st.campos.cg_motivo)]])}${grupoEscolha('cg_antes', 'O cliente já congelou nos últimos 12 meses?', [['nao', 'Não'], ['sim', 'Sim', 'Precisa de autorização']])}<p class="dica">Confira nos atendimentos do cliente no IXC.</p></div></div>
      <div>${perguntas.length ? `<div class="painel" id="congela-supervisor"><h3>Confirmar com o supervisor</h3>${perguntas.map((id) => grupoEscolha(id, RESPOSTAS_CONGELA[id].titulo, RESPOSTAS_CONGELA[id].opcoes)).join('')}
        <div class="sob">${campoVenda('cg_autorizou', 'Quem confirmou', 'maxlength="80" placeholder="Nome do supervisor"')}</div></div>` : ''}${opcoesHtml(t)}</div></div>`;
  }

  function corpoCongelaCondicoes(t) {
    prepararCongela(t);
    const falta = faltaPedidoCongela() || faltaConferirCongela(); const u = falta ? null : diasUsadosCongela();
    return `<div class="grade"><div><div class="painel">${falta ? `<h3>Mensagem para o cliente</h3><p class="dica">${esc(falta)}</p>` : caixaCopiar('Mensagem para o cliente', mensagemCongela(), 'congela-mensagem')}</div>
      ${u ? `<div class="painel"><h3>Dias usados</h3><p class="dica" id="congela-estimativa">${u.usados} de ${u.total} dias do boleto de ${brl(u.cheio)}: cerca de <b>${brl(u.valor)}</b>. É só uma estimativa. Confira no IXC antes de falar o valor.</p></div>` : ''}</div>
      <div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  const painelBoletosCongela = (extra = '') => `<div class="painel" id="congela-boletos"><h3>Boletos em aberto <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${tabelaBoletos(false)}${extra}</div>`;
  const erroCongela = () => (st.congelaErro ? `<p class="erro" role="alert">${esc(st.congelaErro)}</p>` : '');
  function corpoCongelaIxc(t) {
    prepararCongela(t);
    const falta = faltaPedidoCongela() || faltaConferirCongela();
    if (falta) return `<div class="aviso">${esc(falta)}</div>`;
    const { ini, fim } = lerCongela(); const g = modo.gravacaoCongelamento || {}; const { congelado } = st.resumo.contrato;
    const espera = st.congelando ? 'disabled' : '';
    const conferir = `<button class="mini" data-acao="atualizar">${icone('atualizar')} Conferir de novo</button>`;
    const dados = linhas([['Contrato', esc(`${st.contrato.id} · ${st.contrato.plano}`)], ['Internet hoje', esc(st.resumo.contrato.statusInternetTexto)], ['Para em', esc(diaBr(ini))], ['Volta em', esc(diaBr(fim))]]);
    let acao;
    if (jaCongelou()) acao = `<div class="aviso novidade sob" role="status"><b>Contrato congelado até ${esc(diaBr(fim))}</b><br>Conferido agora no IXC.</div>`;
    else if (congelado) acao = `<p class="aviso sob">Este contrato já está congelado, com outra data. Trocar a data pelo painel ainda não está disponível: peça ao financeiro e confira de novo.</p>${conferir}`;
    else if (paraDepois()) acao = `<p class="aviso sob"><b>Ainda não congele.</b> A internet pararia hoje. Crie o lembrete: em ${esc(diaBr(ini))}, abra o retorno e congele por esta tela.</p>`;
    else if (g.habilitada) acao = `<button class="primario" data-acao="congelar" ${espera}>${st.congelando ? 'Congelando…' : 'Congelar agora'}</button>`;
    else acao = `<p class="aviso sob">${esc(g.mensagem || 'Congelar pelo painel não está liberado.')} Envie o texto abaixo ao financeiro e, depois de feito, confira de novo.</p>${conferir}`;
    const texto = g.habilitada && modo.gravacaoAtendimento?.habilitada ? '' : `<div class="painel">${caixaCopiar(g.habilitada ? 'Texto para registrar no IXC' : 'Pedido para o financeiro', textoIxcCongela(), 'congela-ixc')}</div>`;
    return `${avisosResumo()}<div class="grade"><div><div class="painel" id="congela-acao"><h3>Congelamento</h3>${dados}${erroCongela()}${acao}</div>${texto}</div>
      <div>${jaCongelou() ? painelBoletosCongela(grupoEscolha('cg_boletos', 'Ficou só a cobrança dos dias usados?', [['sim', 'Sim, está certo'], ['nao', 'Não', 'Avise o financeiro']])) : ''}${opcoesHtml(t)}</div></div>`;
  }

  function mexerCongelamento(religar) {
    const pedido = st; const contrato = String(st.contrato?.id || ''); const { fim, dias } = religar ? {} : lerCongela();
    if (st.congelando) return;
    const conferencia = linhas([['Cliente', esc(st.cliente.nome)], ['Contrato', esc(contrato)], ...(religar ? [['Hoje', esc(st.resumo.contrato.statusInternetTexto)]] : [['A internet para', 'Agora'], ['Volta em', esc(`${diaBr(fim)} (${emDias(dias)})`)]])]);
    abrirJanela(religar ? 'Religar a internet' : 'Congelar o contrato', `<div class="os-conferencia">${conferencia}</div><label class="check sob"><input type="checkbox" name="confirmado" required> ${religar ? 'O cliente confirmou que quer voltar agora.' : 'O cliente confirmou que a internet pode parar agora.'}</label>`, religar ? 'Religar agora' : 'Congelar agora', async (d) => {
      pedido.congelando = true; pedido.congelaErro = ''; if (st === pedido) render();
      try {
        const r = await apiGravar(`/api/contratos/${contrato}/${religar ? 'religar' : 'congelar'}`, { confirmado: d.confirmado === 'on', ...(religar ? {} : { fim: dataLocal(fim) }) });
        if (r.estado !== 'confirmada') pedido.congelaErro = r.motivo;
      } finally { pedido.congelando = false; if (st === pedido) render(); }
      if (st === pedido && String(st.contrato?.id) === contrato) await carregarResumo(true);
    }, 'os-popup');
  }

  function corpoCongelaVolta(t) {
    const c = st.campos; const fim = diaLocal(c.cg_fim); const passou = fim && fim < hojeLocal();
    return `${avisosResumo()}${avisoCongelado(t)}${avisoHtml(t)}${passou ? `<div class="aviso">A data da volta já passou: ${esc(diaBr(fim))}. Resolva com o cliente agora.</div>` : ''}<div class="grade"><div class="painel"><h3>Congelamento</h3>${situacaoCongela()}${linhas([['Parou em', esc(diaLocal(c.cg_inicio) ? diaBr(diaLocal(c.cg_inicio)) : '—')], ['Data da volta', esc(fim ? diaBr(fim) : '—')], ['Motivo', esc(c.cg_motivo || '—')]])}</div>${opcoesHtml(t)}</div>`;
  }

  function corpoCongelaReligar(t) {
    const g = modo.gravacaoCongelamento?.religar || {}; const { congelado } = st.resumo.contrato;
    const login = st.resumo.conexao[0];
    const acao = !congelado ? (desativado() ? '' : '<div class="aviso novidade sob" role="status"><b>Contrato sem congelamento</b><br>Agora teste a internet com o cliente.</div>')
      : g.habilitada ? `<button class="primario" data-acao="religar" ${st.congelando ? 'disabled' : ''}>${st.congelando ? 'Religando…' : 'Religar agora'}</button>`
        : `<p class="aviso sob">${esc(g.mensagem || 'Religar pelo painel não está liberado.')} Peça ao financeiro para retirar a suspensão do contrato ${esc(st.contrato.id)} e confira de novo.</p><button class="mini" data-acao="atualizar">${icone('atualizar')} Conferir de novo</button>`;
    return `${avisosResumo()}${avisoCongelado(t)}<div class="grade"><div>
      <div class="painel" id="congela-acao"><h3>Situação <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${situacaoCongela()}${linhas([['Conexão', login ? estadoSessao(login) : '—', corSessao(login)]])}${erroCongela()}${acao}</div>
      ${painelBoletosCongela('<p class="dica">Quando religa antes do prazo, o IXC não calcula sozinho os dias da volta. Peça ao financeiro para conferir a próxima fatura.</p>')}</div>
      <div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function registroCongela(t) {
    const op = t.opcoes?.[st.selecao[st.tela]];
    if (t.tipo === 'congelaPedido') return op.valor === 'congelar' ? [`Motivo: ${st.campos.cg_motivo}`, `Período: ${periodoCongela()}`] : [];
    if (t.tipo !== 'congelaConferir') return [];
    return [...perguntasCongela().filter((id) => respostaCongela(id)).map((id) => `${RESPOSTAS_CONGELA[id].titulo} ${RESPOSTAS_CONGELA[id].opcoes.find(([v]) => v === respostaCongela(id))[1]}`), valorCampo('cg_autorizou') && `Confirmado por: ${valorCampo('cg_autorizou')}`].filter(Boolean);
  }

  function agendarCongela() {
    const { ini, fim } = lerCongela();
    if (paraDepois() && !jaCongelou()) return abrirAgendar({
      volta: 's81', titulo: 'Agendar o dia de congelar', dica: 'Fica em “Em andamento”. No dia, abra o retorno e aperte “Congelar agora”.', dia: dataLocal(ini), hora: '09:00', motivo: 'Outro',
      observacao: `Congelar o contrato ${st.contrato.id}: ${periodoCongela()}. Motivo: ${st.campos.cg_motivo}. A internet ainda não parou`.slice(0, 500),
    }); const antes = somarDias(fim, -window.REGRAS_CONGELAMENTO.diasLembrete); const amanha = somarDias(hojeLocal(), 1);
    abrirAgendar({
      volta: 's82', maxDias: DIAS_COMPROMISSO + DIAS_CONGELA, titulo: 'Agendar o aviso da volta', dica: 'Fica em “Em andamento”. No dia, abra o retorno e confirme a volta com o cliente.',
      dia: dataLocal(antes > amanha ? antes : amanha), hora: '10:00', motivo: 'Outro',
      observacao: `Congelamento do contrato ${st.contrato.id}: ${periodoCongela()}. Motivo: ${st.campos.cg_motivo}. Falar com o cliente antes da volta`.slice(0, 500),
    });
  }

  // ---------- troca de plano (nada é gravado: a troca é feita no IXC, no mesmo contrato) ----------
  const TELAS_PLANO = ['planoEscolha', 'planoConferir', 'planoCondicoes', 'planoIxc', 'planoFim'];
  const RESPOSTAS_PLANO = {
    pl_vencido: { regra: 'comVencido', titulo: 'Há fatura vencida. A troca pode seguir?', opcoes: [['pode', 'Pode trocar mesmo assim'], ['pagar', 'Só depois de pagar']] },
    pl_fidelidade: { regra: 'fidelidade', titulo: 'Como fica a fidelidade?', opcoes: [['recomeca', 'Recomeça', '12 meses, contados da troca'], ['continua', 'Continua a de hoje', 'Vale o prazo do contrato atual']] },
    pl_multa: { regra: 'multaMenor', titulo: 'O plano novo é mais barato. Tem multa?', opcoes: [['nao', 'Sem multa'], ['sim', 'Tem multa', 'Informe o valor confirmado']] },
    pl_custo: { regra: 'custoAparelho', titulo: 'Trocar o aparelho tem custo?', opcoes: [['nao', 'Sem custo'], ['sim', 'Tem custo', 'Informe o valor confirmado']] },
  };
  const VALORES_PLANO = { pl_multa: ['pl_multa_valor', 'Valor da multa (R$)'], pl_custo: ['pl_custo_valor', 'Custo do aparelho (R$)'] };
  const respostaPlano = (id) => window.REGRAS_PLANO[RESPOSTAS_PLANO[id].regra] || st.campos[id] || '';
  const valorHoje = () => lerReais(valorCampo('pl_atual'));
  const planoNovo = () => lerPlano('pl').plano || null;
  const diferencaPlano = () => { const p = planoNovo(); const v = valorHoje(); return p && v ? Math.round((p.preco - v) * 100) / 100 : null; };
  const vencidosPlano = () => (st.resumo && !semFinanceiro() ? st.resumo.financeiro.vencidos : []);
  // Só o que vale para este cliente e ainda não tem regra definida
  function perguntasPlano() {
    const vale = { pl_vencido: vencidosPlano().length > 0, pl_fidelidade: true, pl_multa: diferencaPlano() < 0, pl_custo: st.campos.pl_aparelho === 'troca' };
    return Object.keys(vale).filter((k) => vale[k]);
  }
  const semRegra = (id) => !window.REGRAS_PLANO[RESPOSTAS_PLANO[id].regra];
  const precisaSupervisor = () => st.campos.pl_plano === 'outro' || perguntasPlano().some(semRegra);

  function prepararPlano(t) {
    const c = st.campos; const id = String(st.contrato?.id || '');
    if (c.pl_dono !== id) {
      Object.keys(c).filter((k) => k.startsWith('pl_')).forEach((k) => delete c[k]);
      c.pl_dono = id;
    }
    // Mudou o plano ou o valor: a resposta do supervisor era para a outra troca
    const troca = JSON.stringify([planoNovo(), valorHoje()]);
    if (c.pl_troca !== troca) {
      for (const k of ['pl_vencido', 'pl_fidelidade', 'pl_multa', 'pl_multa_valor', 'pl_custo', 'pl_custo_valor', 'pl_aparelho', 'pl_autorizou']) delete c[k];
      delete st.selecao.s73; delete st.checks.s75;
      c.pl_troca = troca;
    }
    c.pl_nome = planoNovo()?.nome || '';
    if (t.tipo !== 'planoCondicoes') return;
    // O cliente aceitou aquelas condições: se algo mudou, confirma de novo
    const aceite = JSON.stringify([troca, ...['pl_fidelidade', 'pl_multa', 'pl_custo'].map(respostaPlano), c.pl_multa_valor, c.pl_custo_valor, c.pl_aparelho]);
    if (c.pl_aceite !== aceite) { c.pl_aceite = aceite; delete st.checks[st.tela]; }
  }

  function faltaEscolhaPlano() {
    if (!st.campos.pl_plano) return 'Marque o plano que o cliente escolheu.';
    return lerPlano('pl').falta || (valorHoje() ? '' : 'Informe o valor de hoje por mês. Ex.: 99,99');
  }
  function faltaConferirPlano() {
    if (!st.campos.pl_aparelho) return 'Marque se o aparelho serve para o plano novo.';
    for (const id of perguntasPlano()) {
      const r = respostaPlano(id);
      if (!r) return `Falta responder: ${RESPOSTAS_PLANO[id].titulo}`;
      if (r === 'sim' && !lerReais(valorCampo(VALORES_PLANO[id][0]))) return `Preencha: ${VALORES_PLANO[id][1]}.`;
    }
    if (precisaSupervisor() && !valorCampo('pl_autorizou')) return 'Informe quem confirmou.';
    return perguntasPlano().includes('pl_vencido') && respostaPlano('pl_vencido') === 'pagar' ? 'A troca só segue depois do pagamento. Escolha “Pagar a fatura vencida antes”.' : '';
  }
  function faltaPlano(t) {
    const op = t.opcoes?.[st.selecao[st.tela]];
    if (t.tipo === 'planoEscolha') return op?.valor === 'escolheu' ? faltaEscolhaPlano() : '';
    if (t.tipo === 'planoConferir') return op?.valor === 'segue' ? faltaConferirPlano() : '';
    if (t.tipo === 'planoFim' && op?.aparelho && st.campos.pl_aparelho !== 'troca') return 'Nesta troca, o aparelho continua o mesmo.';
    return t.tipo === 'planoFim' ? '' : faltaEscolhaPlano() || faltaConferirPlano();
  }

  const textoDiferenca = () => { const d = diferencaPlano(); return d === null ? '—' : d === 0 ? 'O mesmo valor' : `${brl(Math.abs(d))} a ${d > 0 ? 'mais' : 'menos'} por mês`; };
  // Prática vista no IXC: valor de hoje pelos dias já usados e o novo pelos dias até o vencimento, num mês de 30 dias
  function estimativaFatura() {
    if (semFinanceiro() || diferencaPlano() === null) return null;
    const jaVencidos = new Set(vencidosPlano().map((b) => b.id));
    const venc = st.resumo.financeiro.abertos.filter((b) => !jaVencidos.has(b.id)).map((b) => diaLocal(b.vencimento)).filter(Boolean).sort((a, b) => a - b)[0];
    const dias = venc ? diasEntre(hojeLocal(), venc) : -1;
    return dias >= 0 && dias <= 30 ? { venc, valor: Math.round((valorHoje() + diferencaPlano() * dias / 30) * 100) / 100 } : null;
  }

  function condicoesPlano() {
    const p = planoNovo(); const trocaAparelho = st.campos.pl_aparelho === 'troca';
    const custo = respostaPlano('pl_custo') === 'sim' ? `custo de ${brl(lerReais(valorCampo('pl_custo_valor')))}` : 'sem custo';
    return [`Plano de hoje: ${st.contrato.plano} · ${brl(valorHoje())} por mês`, `Plano novo: ${p.nome}`, `Valor novo: ${precoPlano(p)}`,
      respostaPlano('pl_fidelidade') === 'recomeca' ? `Fidelidade: ${window.REGRAS_CANCELAMENTO.mesesFidelidade} meses, contados da troca. ${window.COMERCIAL.textoMulta}` : 'Fidelidade: continua a do contrato de hoje.',
      diferencaPlano() < 0 && `Multa pela troca: ${respostaPlano('pl_multa') === 'sim' ? brl(lerReais(valorCampo('pl_multa_valor'))) : 'não tem'}`,
      trocaAparelho && `Aparelho: precisa ser trocado, ${custo}. Vamos combinar a visita.`].filter(Boolean);
  }
  const mensagemPlano = () => [`${primeiroNome(st.cliente.nome)}, confira as condições da troca de plano:`, '', ...condicoesPlano(), '',
    ...(diferencaPlano() ? ['A próxima fatura pode vir com os dois valores: o de hoje pelos dias já usados e o novo pelos dias seguintes.', ''] : []), 'Está tudo certo? Posso fazer a troca?'].join('\n');
  const textoIxcPlano = () => [`PLANO ANTIGO: ${st.contrato.plano} · ${brl(valorHoje())}`, `NOVO PLANO: ${planoNovo().nome} · ${brl(planoNovo().preco)}`,
    `OBSERVAÇÃO: ${st.campos.pl_aparelho === 'troca' ? 'com' : 'sem'} troca de aparelho`, valorCampo('pl_autorizou') && `Confirmado por: ${valorCampo('pl_autorizou')}`, `Atendente: ${nomeAtendente()}`].filter(Boolean).join('\n');
  const textoOsPlano = () => ['TROCA DE APARELHO POR TROCA DE PLANO', textoIxcPlano(), `Custo para o cliente: ${respostaPlano('pl_custo') === 'sim' ? brl(lerReais(valorCampo('pl_custo_valor'))) : 'sem custo'}`].join('\n');

  const comparaPlano = () => `<h3>Comparação</h3>${linhas([['Contrato', esc(st.contrato.id)], ['Plano de hoje', esc(st.contrato.plano)], ['Plano novo', esc(planoNovo()?.nome || '—')], ['Diferença', esc(textoDiferenca())]])}<p class="dica">Compara os valores cheios, sem o desconto por pagar em dia.</p>`;
  // A cada tecla só a comparação e o rodapé mudam: o campo não perde o foco
  function atualizarPlano() {
    atualizarRodape();
    const caixa = app.querySelector('#plano-compara'); if (caixa) caixa.innerHTML = comparaPlano();
  }

  function corpoPlanoEscolha(t) {
    prepararPlano(t);
    const ultimo = semFinanceiro() ? null : st.resumo.financeiro.abertos[0];
    return `${avisosResumo()}<div class="grade"><div>${listaPlanos('pl')}</div><div>
      <div class="painel"><h3>Plano de hoje</h3>${campoVenda('pl_atual', 'Valor de hoje por mês (R$), confira no IXC', 'maxlength="12" inputmode="decimal" placeholder="Ex.: 99,99"')}${ultimo ? `<p class="dica">O boleto em aberto é de ${brl(ultimo.valor)}. Use o valor cheio do plano.</p>` : ''}</div>
      <div class="painel" id="plano-compara">${comparaPlano()}</div>${opcoesHtml(t)}</div></div>`;
  }

  function corpoPlanoConferir(t) {
    prepararPlano(t);
    const c = st.campos; const asPerguntas = perguntasPlano().filter(semRegra);
    const grupo = grupoEscolha;
    const valor = (id) => (VALORES_PLANO[id] && c[id] === 'sim' ? `<div class="sob">${campoVenda(VALORES_PLANO[id][0], VALORES_PLANO[id][1], 'maxlength="12" inputmode="decimal" placeholder="Ex.: 100,00"')}</div>` : '');
    return `${avisosResumo()}<div class="grade"><div>
      <div class="painel"><h3>Faturas em aberto <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${tabelaBoletos(false)}${semFinanceiro() ? '<p class="dica">Se o IXC mostrar fatura vencida, pergunte ao supervisor se a troca pode seguir.</p>' : ''}</div>
      <div class="painel"><h3>Aparelho</h3>${grupo('pl_aparelho', 'O aparelho do cliente serve para o plano novo?', [['serve', 'Serve', 'Continua o mesmo'], ['troca', 'Precisa trocar', 'Vamos agendar a visita']])}<p class="dica">Nas trocas recentes, quem saiu do plano de 50 Mega costumou precisar de outro aparelho. Na dúvida, pergunte ao suporte.</p></div></div>
      <div>${precisaSupervisor() ? `<div class="painel" id="plano-supervisor"><h3>Confirmar com o supervisor</h3>${c.pl_plano === 'outro' ? `<p class="aviso">${esc(planoNovo()?.nome || 'O plano')} não está na lista. Confirme também o preço de ${esc(planoNovo() ? brl(planoNovo().preco) : '—')}.</p>` : ''}${asPerguntas.map((id) => grupo(id, RESPOSTAS_PLANO[id].titulo, RESPOSTAS_PLANO[id].opcoes) + valor(id)).join('')}
        <div class="sob">${campoVenda('pl_autorizou', 'Quem confirmou', 'maxlength="80" placeholder="Nome do supervisor"')}</div></div>` : ''}${opcoesHtml(t)}</div></div>`;
  }

  function corpoPlanoCondicoes(t) {
    prepararPlano(t);
    const falta = faltaEscolhaPlano() || faltaConferirPlano(); const e = falta ? null : estimativaFatura();
    return `<div class="grade"><div><div class="painel">${falta ? `<h3>Mensagem para o cliente</h3><p class="dica">${esc(falta)}</p>` : caixaCopiar('Mensagem para o cliente', mensagemPlano(), 'plano-mensagem')}</div>
      <div class="painel">${comparaPlano()}${e ? `<p class="dica" id="plano-estimativa">Próxima fatura, com vencimento em ${esc(diaBr(e.venc))}: cerca de <b>${brl(e.valor)}</b>. É só uma estimativa. Confira no IXC antes de falar o valor.</p>` : ''}</div></div>
      <div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function corpoPlanoIxc(t) {
    prepararPlano(t);
    const falta = faltaEscolhaPlano() || faltaConferirPlano();
    if (falta) return `<div class="aviso">${esc(falta)}</div>`;
    const passos = [`<b>Plano:</b> no contrato <b>${esc(st.contrato.id)}</b>, altere o plano para <b>${esc(planoNovo().nome)}</b>.`, '<b>Assinatura:</b> envie o contrato para o cliente assinar.',
      '<b>Atendimento:</b> abra um com o assunto “Alteração de contrato” e conclua as etapas que ele cria.', '<b>Velocidade:</b> ajuste para o plano novo. Se você não tiver acesso, peça ao suporte.',
      '<b>Fatura:</b> confira se a próxima já saiu com o valor certo.', ...(/chip/i.test(planoNovo().nome) ? ['<b>Chip:</b> este plano inclui chip. Confirme com o supervisor como liberar a linha.'] : [])];
    return `${avisoHtml(t)}<div class="grade"><div><div class="painel"><h3>Faça nesta ordem</h3><ol class="passos-ixc">${passos.map((x) => `<li>${x}</li>`).join('')}</ol></div></div>
      <div><div class="painel">${caixaCopiar('Texto para o IXC', textoIxcPlano(), 'plano-ixc')}</div>${checksHtml(t)}</div></div>`;
  }

  function registroPlano(t) {
    const op = t.opcoes?.[st.selecao[st.tela]]; const p = planoNovo();
    if (t.tipo === 'planoEscolha') return op.valor === 'escolheu' ? [`Plano novo: ${p.nome} · ${precoPlano(p)}`, `Diferença: ${textoDiferenca()}`] : [];
    if (t.tipo === 'planoConferir') {
      const nomes = perguntasPlano().filter((id) => respostaPlano(id)).map((id) => `${RESPOSTAS_PLANO[id].titulo} ${RESPOSTAS_PLANO[id].opcoes.find(([v]) => v === respostaPlano(id))[1]}${respostaPlano(id) === 'sim' ? ` (${valorCampo(VALORES_PLANO[id][0])})` : ''}`);
      return [st.campos.pl_aparelho && `Aparelho: ${st.campos.pl_aparelho === 'troca' ? 'precisa trocar' : 'continua o mesmo'}`, ...nomes, valorCampo('pl_autorizou') && `Confirmado por: ${valorCampo('pl_autorizou')}`].filter(Boolean);
    }
    return [];
  }

  function agendarPlano() {
    const c = st.campos; const cedo = !c.os_inicio || String(c.os_inicio).slice(11, 16) < '15:00';
    const dia = diaLocal(c.os_dia); const d = dataLocal(dia ? (cedo ? dia : somarDias(dia, 1)) : somarDias(new Date(), 1)); const h = cedo && dia ? '17:00' : '10:00';
    abrirAgendar({
      volta: 's77', titulo: 'Agendar a conferência da troca', dica: 'Fica em “Em andamento”. Depois da visita, abra o retorno e teste a velocidade com o cliente.',
      dia: d, hora: new Date(`${d}T${h}`) > new Date() ? h : '', motivo: 'Aguardando técnico',
      observacao: `Troca de plano para ${c.pl_nome}: troca do aparelho em ${valorCampo('os_janela')}. OS ${valorCampo('os_numero')}`.slice(0, 500),
    });
  }

  // ---------- chip (a linha é da Tip Brasil: o painel mostra só a fatura e guia o resto) ----------
  const TELAS_CHIP = ['chip', 'chipConferir', 'chipTestes', 'chipTroca', 'chipPortabilidade', 'chipTicket', 'chipFim'];
  function prepararChip() {
    const c = st.campos; const id = String(st.contrato?.id || '');
    if (c.ch_contrato === id) return;
    Object.keys(c).filter((k) => k.startsWith('ch_')).forEach((k) => delete c[k]);
    c.ch_contrato = id;
  }
  const problemaChip = () => FLUXO.s63.opcoes[st.selecao.s63]?.label || '-';

  function corpoChipConferir(t) {
    const { diasBloqueio } = window.REGRAS_CHIP; const { itens, maisAntigo } = semFinanceiro() ? { itens: [] } : contaCobranca();
    const aviso = !itens.length ? '' : maisAntigo.dias >= diasBloqueio
      ? `Há boleto vencido há ${emDias(maisAntigo.dias)}. Com ${emDias(diasBloqueio)} de atraso, a linha é bloqueada.`
      : `Há boleto vencido há ${emDias(maisAntigo.dias)}. A linha é bloqueada com ${emDias(diasBloqueio)} de atraso.`;
    return `${avisosResumo()}${aviso ? `<div class="aviso">${aviso}</div>` : ''}<div class="grade"><div>
      <div class="painel"><h3>Fatura <button class="mini" data-acao="atualizar" aria-label="Atualizar" title="Atualizar">${icone('atualizar')}</button></h3>${linhas([['Linha', esc(valorCampo('ch_numero') || '—')], ['Contrato', esc(`${st.contrato.id} · ${st.contrato.plano}`)]])}${tabelaBoletos(false)}<p class="dica">Se o chip for de outro contrato do cliente, confira a fatura daquele contrato.</p></div>
      <div class="painel"><h3>Conferir na Tip Brasil</h3><ol class="passos-ixc"><li>A linha está <b>ativa</b>?</li><li>Ainda tem <b>internet no plano</b>? Ilimitado é só WhatsApp e ligações.</li><li>A Tip Brasil está com <b>instabilidade</b>?</li></ol></div></div>
      <div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function corpoChipTestes(t) {
    const R = window.REGRAS_CHIP;
    const mensagem = ['Vamos testar, um passo de cada vez:', '', `1. Ligue o modo avião, espere ${R.segundosAviao} segundos e desligue.`, '2. Reinicie o celular.', '3. Se o chip for físico, desligue o celular, tire o chip, coloque de novo e ligue.', '4. Se tiver outro celular, teste o chip nele.',
      ...(R.apn ? [`5. No Android, abra Configurações > Conexões ou Redes móveis > Pontos de acesso e confira se a APN é ${R.apn}`] : []), '', 'Voltou a funcionar em algum passo? Se não, me envie um print da tela mostrando o sinal.'].join('\n');
    return `<div class="grade"><div><div class="painel"><h3>Faça nesta ordem</h3><ol class="passos-ixc">
        <li><b>Modo avião:</b> ligar, esperar ${R.segundosAviao} segundos e desligar.</li><li><b>Reiniciar</b> o celular.</li><li><b>Tirar e colocar o chip</b>, se for físico.</li><li><b>Testar em outro celular.</b> Se funcionar, o problema é o aparelho. Se não funcionar, pode ser o chip.</li>
        <li><b>APN</b>, principalmente se trocou de celular. No Android: Configurações > Conexões ou Redes móveis > Pontos de acesso.<br>${R.apn ? `Dados: <b>${esc(R.apn)}</b>` : 'Dados da APN: confirmar com o supervisor.'}</li></ol></div>
      <div class="painel">${caixaCopiar('Mensagem para o cliente', mensagem, 'chip-mensagem')}</div></div><div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function corpoChipTicket(t) {
    const testes = (FLUXO.s65.opcoes[st.selecao.s65]?.checks || []).filter((_, i) => (st.checks.s65 || [])[i]);
    const texto = [`Linha: ${valorCampo('ch_numero')}`, `Problema: ${problemaChip()}`, st.relato && `Relato do cliente: ${st.relato}`, testes.length && 'Testes feitos:', ...testes.map((x) => `- ${x}`)].filter(Boolean).join('\n');
    return `<div class="grade"><div><div class="painel">${caixaCopiar('Texto para o ticket', texto, 'chip-ticket')}</div>${camposHtml(t)}</div><div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  function agendarChip() {
    const { ch_ticket: ticket, ch_quando: quando } = st.campos;
    abrirAgendar({
      volta: 's69', titulo: 'Agendar a conferência do chip', dica: 'Fica em “Em andamento”. No horário, abra o retorno e confirme com o cliente se o chip funcionou.',
      dia: dataLocal(somarDias(new Date(), 1)), hora: '10:00', motivo: 'Outro',
      observacao: `Chip ${valorCampo('ch_numero')}: ${st.tela === 's68' ? `ticket ${ticket} na Tip Brasil, previsão ${valorCampo('ch_prazo')}` : `entrega ${quando}`}`.slice(0, 500),
    });
  }

  // ---------- corpo de cada tipo de tela ----------
  function corpo(t) {
    const precisaResumo = ['resumo', 'diagnostico', 'semConexao', 'quedas', 'financeiro', 'financeiroInfo', 'segundaVia', 'cancelamento', 'cobranca', 'compromisso', 'posVenda', 'acordo', 'desbloqueio', 'melhoria', 'chipConferir', ...TELAS_TITULAR, ...TELAS_PLANO, ...TELAS_CONGELA].includes(t.tipo);
    if (precisaResumo && !st.resumo) {
      return st.carregando || !st.erro ? carregandoHtml('Consultando contrato, conexão e financeiro no IXC…') : erroHtml() + `<button class="mini" data-acao="atualizar">Tentar novamente</button>`;
    }

    switch (t.tipo) {
      case 'identificacao': return corpoIdentificacao();
      case 'resumo': return `${avisosResumo()}<div class="grade">${painelContrato()}</div>${painelHistorico()}`;
      case 'produto': return corpoProduto(t);
      case 'motivo': return `<div class="grade"><div class="painel"><h3>O que o cliente contou</h3>${linhas([['Produto', esc(st.produto || '—')], ['Relato', esc(st.relato || '—')]])}<p class="dica">Para corrigir, use “Voltar”.</p></div>${opcoesHtml(t)}</div>`;
      case 'assinaturaInstalacao': return corpoAssinaturaInstalacao();
      case 'diagnostico': return `${avisosResumo()}<div class="grade">${painelConsultas()}${opcoesHtml(t, st.tela, st.resumo.diagnostico.sugestao)}</div>`;
      case 'semConexao': return `<div class="grade">${painelUltimoEvento()}${opcoesHtml(t)}</div>`;
      case 'quedas': return `<div class="grade">${painelQuedas()}${opcoesHtml(t)}</div>`;
      case 'financeiro': return `<div class="grade">${painelFinanceiro()}${opcoesHtml(t)}</div>`;
      case 'financeiroInfo': return `${avisoHtml(t)}<div class="grade">${painelFinanceiro()}<div>${camposHtml(t)}${opcoesHtml(t)}</div></div>`;
      case 'segundaVia': return `<div class="grade"><div class="painel"><h3>Selecionar e enviar</h3>${tabelaBoletos(true)}
          <p class="dica">O Pix e a linha digitável vão para a área de transferência — cole na conversa do Opa.</p></div>${checksHtml(t)}</div>`;
      case 'cancelamento': return corpoCancelamento(t);
      case 'cobranca': return corpoCobranca(t);
      case 'posVenda': return corpoPosVenda(t);
      case 'compromisso': return corpoCompromisso(t);
      case 'acordo': return corpoAcordo(t);
      case 'desbloqueio': return corpoDesbloqueio(t);
      case 'visita': return corpoVisita(t);
      case 'encaminhamento': return `${encaminhamentoTecnico() ? painelAbrirOs() : ''}<div class="grade"><div>${camposHtml(t)}${checksHtml(t)}</div></div>`;
      case 'cobertura':
      case 'mudancaEndereco': return corpoCobertura(t);
      case 'semCobertura':
      case 'mudancaSemCobertura': return `${avisoHtml(t)}<div class="grade"><div>${opcoesHtml(t)}</div><div>${camposHtml(t)}${checksHtml(t)}</div></div>`;
      case 'uso': return corpoUso();
      case 'planos': return corpoPlanos(t);
      case 'credito': return corpoCredito(t);
      case 'condicoes': return corpoCondicoes(t);
      case 'instalacao': return corpoInstalacao(t);
      case 'melhoria': return corpoMelhoria(t);
      case 'mudancaVisita': return corpoMudancaVisita(t);
      case 'mudancaConferencia': return `${avisoHtml(t)}<div class="grade"><div>${infoHtml(t)}<div id="mudanca-endereco">${painelEndereco()}</div></div><div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
      case 'chipConferir': return corpoChipConferir(t);
      case 'chipTestes': return corpoChipTestes(t);
      case 'chipTicket': return corpoChipTicket(t);
      case 'chip':
      case 'chipTroca':
      case 'chipPortabilidade':
      case 'chipFim': return `${avisoHtml(t)}<div class="grade"><div>${infoHtml(t)}${opcoesHtml(t)}</div><div>${camposHtml(t)}${checksHtml(t)}</div></div>`;
      case 'congelaPedido': return corpoCongelaPedido(t);
      case 'congelaConferir': return corpoCongelaConferir(t);
      case 'congelaCondicoes': return corpoCongelaCondicoes(t);
      case 'congelaIxc': return corpoCongelaIxc(t);
      case 'congelaVolta': return corpoCongelaVolta(t);
      case 'congelaReligar': return corpoCongelaReligar(t);
      case 'planoEscolha': return corpoPlanoEscolha(t);
      case 'planoConferir': return corpoPlanoConferir(t);
      case 'planoCondicoes': return corpoPlanoCondicoes(t);
      case 'planoIxc': return corpoPlanoIxc(t);
      case 'titularNovo': return corpoTitularNovo(t);
      case 'titularCondicoes': return corpoTitularCondicoes(t);
      case 'titularContrato': return corpoTitularContrato(t);
      case 'titularVisita': return corpoTitularVisita(t);
      case 'titularFim': return corpoTitularFim(t);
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
      html += `<div class="opcoes">${st.clientes.map((c, i) => `<button class="opcao" data-acao="cliente" data-i="${i}"><span class="radio"></span><span><b>${esc(c.nome)}</b><small>${esc(c.documento)}</small></span></button>`).join('')}</div>`;
    }
    if (st.cliente) {
      const c = st.cliente;
      html += linhas([
        ['CPF/CNPJ', esc(val ? c.documento : mascararDoc(c.documento))],
        ['Nome', esc(val ? c.nome : mascararNome(c.nome))],
        ['Telefone', esc(val ? c.telefone || '—' : '•••••')],
        ['Endereço', esc(val ? `${c.endereco}${c.bairro ? ' — ' + c.bairro : ''}` : '•••••')],
      ]);
      html += `<label class="check destaque"><input type="checkbox" data-acao="validar" ${val ? 'checked' : ''} ${st.carregando ? 'disabled' : ''}> ${st.tarefa === 'consulta' ? 'Identidade validada com o cliente, ou consulta interna sem cliente na linha' : 'Identidade do solicitante validada (nome + documento conferidos com o cliente)'}</label>`;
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
            <small>${esc(ct.endereco || 'sem endereço')}${ct.enderecoDoCliente ? ' (do cadastro do cliente)' : ''} · ${esc(ct.statusTexto)} · acesso ${esc(ct.statusInternetTexto.toLowerCase())}</small></span>
          </button>`).join('')}</div>${avisoEndereco(st.contrato ? (st.resumo ? null : st.contratos.find((ct) => ct.id === st.contrato.id)) : st.contratos.find((ct) => ct.enderecoRepetido))}`;
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  function corpoProduto(t) {
    return `<div class="grade"><div class="painel"><h3>Produto relacionado <small>obrigatório</small></h3><div class="opcoes">
          ${t.produtos.map((p) => `<button class="opcao ${st.produto === p.label && !produtoFechado(p.label) ? 'sel' : ''}" data-acao="produto" data-v="${esc(p.label)}" ${produtoFechado(p.label) ? 'disabled' : ''}><span class="radio"></span><span><b>${esc(p.label)}</b><small>${esc(produtoFechado(p.label) ? EM_FINALIZACAO : p.desc)}</small></span></button>`).join('')}
        </div></div>
        <div class="painel"><h3>Relato do cliente <small>obrigatório</small></h3>
          <textarea data-acao="relato" rows="6" placeholder="Ex.: A internet fica lenta à noite.">${esc(st.relato)}</textarea>
        </div></div>`;
  }

  // Digitado pelo atendente. Nada é consultado nem enviado ao Opa Suite
  const protocoloOpa = () => String(st.campos.opa_protocolo || '').trim();
  const formatoOpa = /^[\w./-]{0,40}$/;
  const protocoloValido = () => formatoOpa.test(protocoloOpa());

  const MENSAGEM_OPA = {
    ok: ['ok', 'Protocolo encontrado, é deste cliente.'],
    semCpf: ['', 'Protocolo encontrado, mas não deu para confirmar o cliente. Confira o número.'],
    outro: ['ruim', 'Este protocolo é de outro cliente. Confira o número.'],
    naoAchou: ['ruim', 'Protocolo não encontrado no último ano. Confira o número.'],
  };
  // É só um aviso: o atendimento pode ser finalizado em qualquer situação
  function resultadoOpa() {
    const o = st.opa;
    if (!o || o.protocolo !== protocoloOpa()) return '';
    if (o.consultando) return '<p class="dica"><span class="spin"></span> Consultando o Opa Suite…</p>';
    if (o.erro) return `<p class="opa-ruim">Não consegui consultar agora: ${esc(o.erro)} Você pode finalizar mesmo assim.</p>`;
    const [cls, txt] = MENSAGEM_OPA[o.situacao] || ['', 'Resposta inesperada.'];
    const extra = [o.data && `Aberto em ${dataHoraBr(o.data)}`, o.statusTexto].filter(Boolean).join(' · ');
    return `<p class="${cls ? `opa-${cls}` : 'dica'}">${esc(txt)}${extra ? `<br><small>${esc(extra)}</small>` : ''}</p>`;
  }
  function mostrarOpa() {
    const caixa = app.querySelector('#opa-resultado'); if (!caixa) return;
    caixa.innerHTML = resultadoOpa();
    app.querySelector('[data-acao="opa-conferir"]').disabled = protocoloOpa().length < 3 || !protocoloValido() || Boolean(st.opa?.consultando && st.opa.protocolo === protocoloOpa());
  }
  async function conferirOpa() {
    const pedido = st; const protocolo = protocoloOpa();
    if (protocolo.length < 3 || !protocoloValido()) return;
    const minha = st.opa = { protocolo, consultando: true };
    mostrarOpa();
    try {
      Object.assign(minha, await api(`/api/opa/protocolo?protocolo=${encodeURIComponent(protocolo)}${st.cliente ? `&cliente=${encodeURIComponent(st.cliente.id)}` : ''}`));
    } catch (e) { minha.erro = e.message; }
    minha.consultando = false;
    if (st === pedido && st.opa === minha) mostrarOpa();
  }

  function textoResumo() {
    if (st.finalizado && st.textoFinal) return st.textoFinal; // congelado ao finalizar
    const agora = new Date();
    const linhasTxt = [
      `ATENDIMENTO GUIADO JMS — ${agora.toLocaleDateString('pt-BR')} ${agora.toLocaleTimeString('pt-BR').slice(0, 5)}`,
      `Atendente: ${nomeAtendente() || '—'}`,
    ];
    if (st.cliente) linhasTxt.push(`Cliente: ${st.cliente.nome} (${st.cliente.documento}) · ID ${st.cliente.id}`);
    if (st.contrato) linhasTxt.push(`Contrato: ${st.contrato.id} · ${st.contrato.plano}`);
    if (protocoloOpa()) linhasTxt.push(`Protocolo Opa Suite: ${protocoloOpa()}`);
    if (st.campos.ixc_ticket) linhasTxt.push(`Protocolo IXC: ${st.campos.ixc_ticket.protocolo}`);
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
    return `<div class="grade"><div class="painel"><h3>Resumo do atendimento <button class="mini" data-acao="copiar-resumo">${icone('copiar')} Copiar resumo</button></h3>
        <pre class="resumo-txt">${esc(textoResumo())}</pre>
        <p class="dica">${st.campos.ixc_ticket ? 'O resumo será registrado automaticamente no atendimento IXC simulado. Copie para o Opa Suite.' : 'Copie e cole no Opa Suite e no IXC.'}</p>
      </div><div><div class="painel"><h3>Atendimento no Opa Suite</h3>
        <label class="campo"><span>Protocolo do atendimento (opcional)</span><input type="text" data-acao="campo" data-id="opa_protocolo" maxlength="40" value="${esc(st.campos.opa_protocolo || '')}" placeholder="Copie do Opa Suite" autocomplete="off"></label>
        ${modo.opa ? `<button type="button" class="mini" data-acao="opa-conferir" ${protocoloOpa().length < 3 || !protocoloValido() ? 'disabled' : ''}>Conferir no Opa</button><div id="opa-resultado" role="status">${resultadoOpa()}</div>` : ''}</div>${opcoesHtml(t)}${checksHtml(t)}</div></div>`;
  }

  // ---------- menu inicial e tarefas ----------
  const saudacao = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };

  function telaMenu() {
    // Os cartões chegam em onda só logo depois de entrar. Nas outras vezes, aparecem de uma vez
    const cascata = entrada.cascata; entrada.cascata = false;
    return `<main class="conteudo">${avisosGerais()}
      <div class="titulo"><h1>${saudacao()}, ${esc(primeiroNome(eu?.nome))}.</h1></div>
      <p class="saudacao">O que você precisa fazer?</p>
      <div class="menu ${cascata ? 'cascata' : ''}">${MENU.filter((m) => !m.conta).map((m) => `
        <button class="cartao ${m.destaque ? 'destaque' : ''}" data-acao="tarefa" data-t="${esc(m.tarefa)}">
          <span class="icone">${icone(ICONE_TAREFA[m.tarefa] || 'seta')}</span>
          <span><b>${esc(m.label)}${m.tarefa === 'andamento' ? ` <span id="conta-retornos">${contaRetornos()}</span>` : ''}</b><small>${esc(m.desc || '')}</small></span>
          <span class="seta">${icone('seta')}</span></button>`).join('')}
      </div></main>`;
  }

  function corpoTarefaCliente() {
    let html = corpoIdentificacao();
    if (!st.contrato || !st.identidadeValidada) return html;
    if (st.resumo) {
      html += avisosResumo() + (st.tarefa === 'boletos'
        ? `<div class="painel"><h3>Boletos em aberto · contrato ${esc(st.contrato.id)} <button class="mini" data-acao="atualizar">${icone('atualizar')} Atualizar</button></h3>${tabelaBoletos(true, false)}</div>`
        : `<div class="grade">${painelContrato()}</div>${painelHistorico()}
          <div class="painel comecar"><div><h3>Vai atender este cliente?</h3><p class="dica">O roteiro começa no motivo do contato, com este cliente e o contrato ${esc(st.contrato.id)} já escolhidos.</p></div>
          <button class="primario" data-acao="iniciar-guiado">Começar atendimento guiado ${icone('direita')}</button></div>`);
    } else if (st.carregando) html += carregandoHtml('Consultando o contrato no IXC…');
    else html += '<div><button class="mini" data-acao="atualizar">Tentar novamente</button></div>';
    return `<div class="pilha">${html}</div>`;
  }

  function corpoOs() {
    return corpoListaAberta({
      nome: 'OS', itens: (d) => d.os, vazio: 'Nenhuma OS com este filtro.',
      colunas: ['OS', 'Login', 'Assunto', 'Status', 'Aberta em', 'Dias', 'Agenda', 'ID do cliente'],
      linha: (o) => `<td><b>${esc(o.id)}</b></td><td>${loginDaOs(o.idLogin)}</td><td>${esc(o.assunto)}</td><td>${esc(o.statusTexto)}</td><td>${esc(dataBr(o.abertura))}</td>
          <td>${o.diasAberta ?? '—'}</td><td>${esc(dataBr(o.agenda))}</td><td>${esc(o.idCliente || '—')}</td>`,
    });
  }

  function corpoAtendimentos() {
    return corpoListaAberta({
      nome: 'atendimentos', itens: (d) => d.atendimentos, vazio: 'Nenhum atendimento com este filtro.',
      colunas: ['Atendimento', 'Protocolo', 'Assunto', 'Status', 'Aberto em', 'Dias', 'ID do cliente'],
      linha: (a) => `<td><b>${esc(a.id)}</b></td><td>${esc(a.protocolo || '—')}</td><td>${esc(a.assunto)}${a.descricao ? `<div class="dica">${esc(a.descricao)}</div>` : ''}</td>
          <td>${esc(a.statusTexto)}</td><td>${esc(dataBr(a.abertura))}</td><td>${a.diasAberto ?? '—'}</td><td>${esc(a.idCliente || '—')}</td>`,
    });
  }

  // Lista paginada do IXC com filtro de status e ordem (OS e atendimentos)
  function corpoListaAberta({ nome, itens, vazio, colunas, linha }) {
    const l = st.lista; const d = l.dados; const lista = d ? itens(d) : [];
    const ultima = d ? Math.max(1, Math.ceil(d.total / d.porPagina)) : 1;
    const op = (v, texto, atual) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(texto)}</option>`;
    return `<div class="painel"><h3>${d ? `${d.total} ${nome} em aberto` : `${nome[0].toUpperCase()}${nome.slice(1)} em aberto`} <button class="mini" data-acao="recarregar-lista">${icone('atualizar')} Atualizar</button></h3>
      <div class="filtros">
        <label>Status <select data-acao="os-status">${op('', 'Todos', l.status)}${(d?.status || []).map((x) => op(x.valor, x.texto, l.status)).join('')}</select></label>
        <label>Ordem <select data-acao="os-ordem">${op('asc', 'Mais antigas primeiro', l.ordem)}${op('desc', 'Mais recentes primeiro', l.ordem)}</select></label>
      </div>
      ${listaEstado()}
      ${d && !lista.length ? `<p class="dica">${vazio}</p>` : ''}
      ${d && lista.length ? `<div class="rolagem"><table class="tabela"><thead><tr>${colunas.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>
        ${lista.map((x) => `<tr>${linha(x)}</tr>`).join('')}
      </tbody></table></div>
      <div class="paginas"><button class="mini" data-acao="pagina" data-p="${l.pagina - 1}" ${l.pagina <= 1 ? 'disabled' : ''}>${icone('esquerda')} Anterior</button>
        Página ${l.pagina} de ${ultima}
        <button class="mini" data-acao="pagina" data-p="${l.pagina + 1}" ${l.pagina >= ultima ? 'disabled' : ''}>Próxima ${icone('direita')}</button></div>` : ''}
    </div>`;
  }

  // ---------- autorizar ONU: um processo por vez, passo a passo ----------
  // Textos e passos de cada processo ficam em window.PROCESSOS_ONU, no flows.js
  function abrirProcesso(processo, onu = null) {
    st.aut = {
      processo, passo: 0, tentativa: crypto.randomUUID(), onu: null, mesma: null, opcoes: null, erro: null, vlan: '', perfil: '', textoCaixa: '', caixa: null, achadas: null, porta: '', ocupadas: null, semCaixa: false, verPortas: false, editar: false, projetoManual: '', copiado: '',
      textoLogin: '', login: null, logins: null, passos: [], final: null, gravando: '', confirma: '', erroLiberar: '',
    };
    if (onu) {
      escolherOnu(onu);
      if (passoAtual().tipo === 'onu') st.aut.passo = 1;
    }
    render();
    window.scrollTo(0, 0);
  }

  // Descobriu no meio que é outro processo: aproveita a ONU e o login já escolhidos
  function trocarProcesso(processo) {
    const { onu, login } = st.aut;
    abrirProcesso(processo, onu);
    if (login) {
      Object.assign(st.aut, { login, textoLogin: login.login });
      st.aut.passo = passosDoProcesso().findIndex((x) => x.tipo === 'login');
      copiarDaAntiga();
    }
    render();
  }

  const passosDoProcesso = () => PROCESSOS_ONU[st.aut.processo].passos.filter((x) => !(x.tipo === 'onu' && st.aut.mesma));
  const passoAtual = () => passosDoProcesso()[st.aut.passo];
  const comAntiga = () => st.aut.processo !== 'instalacao';
  // A ONU que vai ficar no cliente: a nova ou, na mudança pela mesma primária, a que ele já tem
  function onuDoProcesso() {
    const a = st.aut; const t = a.login?.atual;
    return a.mesma && t ? { serial: t.serial, idOlt: t.idOlt, olt: t.olt || `OLT #${t.idOlt}`, pon: t.pon, modelo: t.modelo } : a.onu;
  }

  function mudarPasso(n) {
    st.aut.passo += n;
    direcao = n > 0 ? 1 : -1;
    if (passoAtual().tipo === 'onu') atualizarOnus();
    if (naPrimaria()) verificarPrimaria();
    render();
    window.scrollTo(0, 0);
  }

  function escolherOnu(onu) {
    Object.assign(st.aut, { onu, mesma: st.aut.processo === 'mudanca' ? false : null });
    limparDados();
    carregarOpcoes(onu);
  }

  function responderPrimaria(mesma) {
    const { aut } = st;
    if (aut.mesma === mesma) return;
    limparDados();
    Object.assign(aut, { mesma, onu: mesma ? null : aut.onu });
    const onu = onuDoProcesso();
    if (onu) carregarOpcoes(onu); else render();
  }

  const limparDados = () => Object.assign(st.aut, { opcoes: null, erro: null, vlan: '', perfil: '', textoCaixa: '', caixa: null, achadas: null, porta: '', ocupadas: null, semCaixa: false, projetoManual: '', copiado: '' });

  async function carregarOpcoes(onu) {
    const { aut } = st;
    const pedido = {};
    Object.assign(aut, { opcoes: null, erro: null, pedidoOpcoes: pedido });
    render();
    let r = null; let erro = null;
    try { r = await api(`/api/onus/opcoes?${new URLSearchParams({ olt: onu.idOlt || '', pon: onu.pon })}`); } catch (e) { erro = e.message; }
    if (st.aut !== aut || aut.pedidoOpcoes !== pedido) return;
    Object.assign(aut, { opcoes: r, erro });
    if (r) {
      aut.vlan = r.vlans[0]?.valor || vlanDaOlt(onu.olt);
      copiarDaAntiga();
    }
    render();
  }

  // Troca: caixa, porta e perfil vêm da ONU antiga. Mudança: só o perfil, se for a mesma OLT
  async function copiarDaAntiga() {
    const { aut } = st;
    const t = aut.login?.atual;
    if (!aut.opcoes || !t || !comAntiga() || aut.mesma) return;
    const chave = `${t.id}|${aut.onu.serial}`;
    if (aut.copiado === chave) return;
    if (aut.copiado) Object.assign(aut, { perfil: '', textoCaixa: '', caixa: null, porta: '', ocupadas: null, semCaixa: false }); // era de outro login
    aut.copiado = chave;
    if ((aut.processo === 'troca' || t.idOlt === String(aut.onu.idOlt)) && aut.opcoes.perfis.some((x) => x.id === t.idPerfil)) aut.perfil = t.idPerfil;
    if (aut.processo !== 'troca' || !t.idCaixa) return;
    aut.porta = t.porta || '';
    let caixa = aut.opcoes.caixas.find((c) => c.id === t.idCaixa);
    if (!caixa) { try { caixa = (await api(`/api/caixas?busca=${t.idCaixa}`)).caixas.find((c) => c.id === t.idCaixa); } catch { /* fica para escolher à mão */ } }
    if (caixa && st.aut === aut && aut.copiado === chave && !aut.caixa && !aut.semCaixa) escolherCaixa(caixa);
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
    Object.assign(aut, { textoCaixa: texto, caixa: null, achadas: null, ocupadas: null });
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
    Object.assign(aut, { caixa, textoCaixa: caixa.nome, achadas: null, ocupadas: null, semCaixa: false });
    render();
    let ocupadas;
    try { ({ ocupadas } = await api(`/api/caixas/${caixa.id}/portas`)); } catch (e) { ocupadas = { erro: e.message }; }
    if (st.aut === aut && aut.caixa === caixa) { aut.ocupadas = ocupadas; render(); }
  }

  // A caixa da rua não tem identificação: caixa e porta vão em branco. Só por clique, nunca por esquecimento
  function marcarSemCaixa(sim) {
    clearTimeout(esperaCaixa);
    Object.assign(st.aut, { semCaixa: sim, caixa: null, textoCaixa: '', porta: '', achadas: null, ocupadas: null, verPortas: false });
    render();
  }

  const nomeVlan = (v) => { const x = VLANS.find((r) => r.vlan === String(v)); return x ? `${v} · ${x.regiao}` : String(v); };
  // VLAN pelo número no começo do nome da OLT (ex.: "3° OLT ... OSASCO" → OLT 3)
  const vlanDaOlt = (olt) => VLANS.find((r) => r.olt === Number(/^\s*(\d+)/.exec(olt)?.[1]))?.vlan || '';
  const nomeProjeto = (id) => st.aut.opcoes.projetos.find((x) => x.id === id)?.nome || `Projeto #${id}`;

  // Projeto preenchido sozinho: cadastro do login, depois a caixa, depois o mais usado na PON
  function projetoAtual() {
    const a = st.aut;
    if (a.projetoManual) return { id: a.projetoManual, origem: 'escolhido à mão' };
    // Na mudança para outra primária, o projeto antigo não vale
    const doLogin = !(a.processo === 'mudanca' && !a.mesma) && a.login?.atual?.idProjeto;
    if (doLogin) return { id: doLogin, origem: 'preenchido pelo cadastro atual deste login' };
    if (a.caixa?.idProjeto) return { id: a.caixa.idProjeto, origem: 'preenchido pela caixa' };
    if (a.opcoes.projetoDaPon) return { id: a.opcoes.projetoDaPon, origem: 'preenchido pelo mais usado nesta PON' };
    return { id: '', origem: 'sem sugestão, escolha na lista' };
  }

  // Login PPPoE: sem termo, usa o id escolhido na lista
  async function buscarLogin(texto, id) {
    clearTimeout(esperaLogin);
    const { aut } = st;
    Object.assign(aut, { textoLogin: texto, login: null, logins: 'buscando', projetoManual: '' });
    render();
    let r;
    try { r = await api(id ? `/api/logins/${id}` : `/api/logins?busca=${encodeURIComponent(texto)}`); } catch (e) { r = { erro: e.message }; }
    if (st.aut !== aut || aut.textoLogin !== texto) return;
    if (r.login) {
      Object.assign(aut, { login: r.login, textoLogin: r.login.login, logins: null });
      if (aut.mesma) { aut.mesma = null; limparDados(); } // a resposta era sobre o cliente anterior
      copiarDaAntiga();
    }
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
      const selo = !x ? '<span class="situacao vaga">Disponível</span>' : bloqueada ? '<span class="situacao ocupada">Indisponível</span>' : '<span class="situacao propria">Deste login</span>';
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

  function faltaNosDados() {
    const a = st.aut;
    const daCaixa = a.semCaixa ? [] : [[!a.caixa, 'caixa'], [!/^[1-9]\d{0,2}$/.test(a.porta), 'porta da caixa'], [a.porta && portaDeOutro(a.porta), 'porta livre (a digitada está ocupada)'],
      [a.caixa && !a.ocupadas, 'aguardar as portas'], [a.ocupadas?.erro, 'ver as portas da caixa (a consulta falhou)']];
    const t = a.login?.atual;
    const outros = a.mesma ? [[a.semCaixa && !t.idCaixa && !t.porta, 'informar a caixa (sem ela, não há o que gravar)'], [a.caixa && a.caixa.id === t.idCaixa && Number(a.porta) === Number(t.porta), 'caixa ou porta diferente da atual']]
      : [[!a.perfil, 'perfil'], [!projetoAtual().id, 'projeto'], [!/^\d{1,4}$/.test(a.vlan) || +a.vlan < 1 || +a.vlan > 4094, 'VLAN (1 a 4094)']];
    return [...daCaixa, ...outros].filter(([f]) => f).map(([, n]) => n);
  }

  // O que falta para sair do passo atual ('' = pode seguir)
  function faltaNoPasso() {
    const a = st.aut; const l = a.login;
    switch (passoAtual().tipo) {
      case 'onu': return a.onu ? '' : 'escolher a ONU';
      case 'login':
        if (!l) return 'buscar o login';
        if (!l.contrato) return 'login ligado a um contrato';
        return problemaDoLogin() ? 'resolver o aviso acima' : '';
      case 'primaria': return a.mesma === null ? 'responder' : '';
      case 'dados': return !a.opcoes ? 'consultar o IXC' : faltaNosDados().join(', ');
      default: return '';
    }
  }

  const mesmoSerial = (x, y) => compacto(x || '') === compacto(y || '');
  // O login combina com o processo escolhido? Devolve o aviso em HTML
  function problemaDoLogin() {
    const a = st.aut; const l = a.login; const t = l?.atual;
    if (!l) return '';
    const ir = (p) => `<button class="mini" data-acao="trocar-processo" data-p="${p}">Ir para ${esc(PROCESSOS_ONU[p].nome)}</button>`;
    if (l.qtdOnus > 1) return `Este login tem ${l.qtdOnus} cadastros de ONU no IXC. Resolva por lá antes de seguir.`;
    if (!comAntiga() && t && !mesmoSerial(t.serial, a.onu?.serial)) return `Este login já tem a ONU <b>${esc(t.serial)}</b>, então não é instalação. Qual é o caso? ${ir('troca')} ${ir('mudanca')}`;
    if (comAntiga() && !t) return `Este login não tem ONU cadastrada, então não há o que substituir. ${ir('instalacao')}`;
    return '';
  }

  const nomeDaCaixa = (id) => (id ? st.aut.opcoes?.caixas.find((c) => c.id === id)?.nome || `código ${id}` : '—');
  const nomeDoPerfil = (id) => (id ? st.aut.opcoes?.perfis.find((x) => x.id === id)?.nome || `#${id}` : '—');

  // Velocidade em mega escrita no nome do plano ou do perfil ("JMS 600 MEGA" → 600, "1 GIGA" → 1000); null se não disser
  const velocidadeDe = (texto) => {
    const mega = /(\d+)\s*mega/i.exec(texto || '');
    if (mega) return Number(mega[1]);
    const giga = /(\d+(?:[.,]\d+)?)\s*giga/i.exec(texto || '');
    return giga ? Number(giga[1].replace(',', '.')) * 1000 : null;
  };
  const mesmaVelocidade = (x, y) => Math.abs(x - y) <= Math.max(x, y) * 0.03; // 1000 e 1024 são o mesmo plano
  // Só avisa, não trava: o nome do perfil é digitado à mão no IXC
  function avisoDoPerfil() {
    const a = st.aut;
    if (a.mesma || !a.perfil) return '';
    const plano = velocidadeDe(a.login?.contrato?.plano); const perfil = velocidadeDe(nomeDoPerfil(a.perfil));
    if (!plano || !perfil || mesmaVelocidade(plano, perfil)) return '';
    return `<div class="aviso sob" id="aviso-perfil">O plano do cliente é de <b>${plano} mega</b>, mas o perfil escolhido é de <b>${perfil} mega</b>. Confira.</div>`;
  }

  function linhasAutorizacao() {
    const a = st.aut; const { login: l } = a; const onu = onuDoProcesso(); const t = l.atual;
    const caixaNova = a.semCaixa ? 'Sem identificação (fica em branco)' : `${a.caixa.id} · ${a.caixa.nome}`;
    const portaNova = a.semCaixa ? 'Em branco' : a.porta;
    const cliente = [['Processo', PROCESSOS_ONU[a.processo].nome], ['Cliente', l.cliente || '—'], ['Login', `${l.id} · ${l.login}`], ['Contrato', `${l.contrato.id} · ${l.contrato.plano}`]];
    if (a.mesma) return [...cliente, ['ONU (continua a mesma)', onu.serial], ['Caixa e porta de hoje', `${nomeDaCaixa(t.idCaixa)} / ${t.porta || '—'}`], ['Caixa FTTH nova', caixaNova], ['Porta FTTH nova', portaNova]];
    return [...cliente,
      ...(comAntiga() ? [['ONU antiga (será apagada)', `${t.serial} · ${nomeDaCaixa(t.idCaixa)} / ${t.porta || '—'}`]] : []),
      ['MAC/Serial', onu.serial], ['Transmissor', onu.olt], ['Pon ID', onu.pon], ['Projeto FTTH', nomeProjeto(projetoAtual().id)],
      ['Caixa FTTH', caixaNova], ['Porta FTTH', portaNova], ['Perfil', `${a.perfil} · ${nomeDoPerfil(a.perfil)}`], ['VLAN Uplink', nomeVlan(a.vlan)]];
  }

  // ---------- telas de cada passo ----------
  function corpoAutorizar() {
    const a = st.aut;
    const lista = passosDoProcesso(); const p = passoAtual(); const i = a.passo;
    const corpoP = { onu: passoOnu, login: passoLogin, primaria: passoPrimaria, dados: passoDados, conferir: passoConferir, gravar: painelGravacao, final: passoFinal }[p.tipo]();
    const falta = faltaNoPasso();
    const travado = a.passos.length || a.gravando;
    const seguir = ['onu', 'login', 'primaria', 'dados'].includes(p.tipo) || (p.tipo === 'conferir' && liberadaAqui());
    return `<div class="pilha processo">
      <nav class="stepper" aria-label="Passos do processo">${barraDeEtapas(lista.map((x) => x.curto), i)}</nav>
      <div class="instrucao"><small>Passo ${i + 1} de ${lista.length}</small><h2>${esc(p.titulo)}</h2><p>${esc(a.mesma && p.instrucaoMesma ? p.instrucaoMesma : p.instrucao)}</p></div>
      ${corpoP}
      ${p.problema ? `<details class="problema"><summary>Deu problema neste passo?</summary><p>${esc(p.problema)}</p></details>` : ''}
      <div class="passo-rodape">${i && !travado ? '<button class="secundario" data-acao="passo-voltar">Voltar</button>' : ''}
        ${seguir ? `<button class="primario" data-acao="passo-seguir" ${falta ? 'disabled' : ''}>Continuar</button>${falta ? `<span class="dica">Falta: ${esc(falta)}</span>` : ''}` : ''}</div></div>`;
  }

  function escolhaDoProcesso() {
    return `<div class="painel"><h3>Qual é o processo?</h3><div class="opcoes">${Object.entries(PROCESSOS_ONU).map(([id, x]) => `
      <button class="opcao" data-acao="processo" data-p="${id}"><span><b>${esc(x.nome)}</b><small>${esc(x.desc)}</small></span></button>`).join('')}</div></div>`;
  }

  const linhasDaAntiga = (t) => linhas([['Serial', esc(t.serial)], ['Transmissor', esc(t.olt || '—')], ['Pon ID', esc(t.pon || '—')], ['Caixa / porta', `${esc(nomeDaCaixa(t.idCaixa))} / ${esc(t.porta || '—')}`]]);

  function passoOnu() {
    const a = st.aut; const t = a.login?.atual;
    // Troca é no mesmo endereço: a ONU nova tem de aparecer na mesma PON da antiga
    const outraPon = a.processo === 'troca' && a.onu && t?.pon && (t.idOlt !== String(a.onu.idOlt) || t.pon !== a.onu.pon);
    return `${a.onu ? `<div class="painel"><h3>ONU escolhida</h3>${linhas([['MAC/Serial', `<b>${esc(a.onu.serial)}</b>`], ['Transmissor', esc(a.onu.olt)], ['Pon ID', esc(a.onu.pon)]])}
      ${outraPon ? `<div class="aviso sob">A ONU antiga está em ${esc(t.olt || 'outra OLT')}, PON ${esc(t.pon)}. Esta aparece em outro lugar. Confira o serial: ou não é a ONU deste cliente, ou ele mudou de endereço. <button class="mini" data-acao="trocar-processo" data-p="mudanca">Ir para ${esc(PROCESSOS_ONU.mudanca.nome)}</button></div>` : ''}</div>` : ''}
      ${painelPendentes()}`;
  }

  function passoLogin() {
    const a = st.aut; const l = a.login; const t = l?.atual;
    let achados = '';
    if (a.logins === 'buscando') achados = '<p class="carregando"><span class="spin"></span> Procurando o login…</p>';
    else if (a.logins?.erro) achados = `<div class="erro">${esc(a.logins.erro)}</div>`;
    else if (a.logins && !a.logins.opcoes.length) achados = '<div class="aviso">Nenhum login encontrado com esse texto.</div>';
    else if (a.logins) {
      achados = `<p class="dica">Nenhum login exatamente igual. Parecidos:</p><div class="opcoes duas">${a.logins.opcoes.map((x) => `
        <button class="opcao" data-acao="aut-login" data-id="${esc(x.id)}"><span class="radio"></span><span><b>${esc(x.login)}</b></span></button>`).join('')}</div>
        ${a.logins.total > a.logins.opcoes.length ? `<p class="dica">Mostrando ${a.logins.opcoes.length} de ${a.logins.total}. Digite mais do login para filtrar.</p>` : ''}`;
    }
    const problema = problemaDoLogin();
    return `<div class="painel"><h3>Login do cliente (PPPoE)</h3>
      <div class="campo com-sugestoes"><form class="busca" data-acao="buscar-login">
        <input type="text" data-acao="aut-texto" data-id="login" value="${esc(a.textoLogin)}" placeholder="Comece a digitar o login (3 letras ou mais)" aria-label="Login PPPoE" autocomplete="off">
        <button class="primario" type="submit">Buscar</button></form>
        <div class="sugestoes" data-tipo="login" role="listbox" aria-label="Logins encontrados" hidden></div></div>
      ${achados}
      <div class="login-achado">${l ? linhas([['Login', `${esc(l.login)} · ${l.online ? 'online' : 'offline'}`], ['Cliente', esc(l.cliente || '—')],
    ['Contrato', l.contrato ? esc(`${l.contrato.id} · ${l.contrato.plano} · ${l.contrato.statusTexto || ''}`) : '—'], ['Endereço', textoEndereco(l)]]) + avisoEndereco(l) : ''}
      ${l && !l.contrato ? '<div class="aviso sob">Este login não está ligado a um contrato no IXC.</div>' : ''}
      ${problema ? `<div class="aviso sob">${problema}</div>` : ''}</div></div>
      ${t && comAntiga() ? `<div class="painel login-achado"><h3>ONU que ele tem hoje</h3>${linhasDaAntiga(t)}</div>` : ''}`;
  }

  // Conexão e pendentes de agora: o que veio com o login pode ser de minutos atrás
  async function verificarPrimaria() {
    const { aut } = st; const { login } = aut;
    if (aut.conexao?.verificando) return;
    const c = { verificando: true, idLogin: login.id };
    aut.conexao = c;
    desenharPrimaria();
    atualizarOnus(true);
    try { Object.assign(c, await api(`/api/onus/conexao/${login.atual.id}`), { em: new Date() }); } catch (e) { c.erro = e.message; }
    c.verificando = false;
    if (st.aut === aut && aut.conexao === c) desenharPrimaria();
  }

  function desenharPrimaria() {
    const alvo = naPrimaria() && app.querySelector('#pergunta-primaria');
    if (alvo) alvo.innerHTML = perguntaPrimaria();
  }

  // O que o IXC mostra e a resposta que isso indica (null = não dá para dizer). Quem responde é o atendente:
  // online também pode ser a ONU ainda ligada no endereço antigo
  const SESSAO_RECENTE = 2 * 3600000;
  function pistaPrimaria() {
    const a = st.aut; const t = a.login.atual; const c = a.conexao;
    const pendente = st.lista.dados?.onus.find((o) => mesmoSerial(o.serial, t.serial));
    if (pendente) return [`A ONU deste cliente está na lista de pendentes, em ${pendente.olt}, PON ${pendente.pon}. Isso indica outra primária.`, false];
    if (!c || c.verificando || c.idLogin !== a.login.id) return ['Vendo a conexão do cliente agora…', null];
    if (c.erro) return [`Não consegui ver a conexão agora: ${c.erro}`, null];
    if (!c.online) return ['O login está offline. Se a ONU já está ligada no endereço novo, espere um minuto e verifique de novo. Se não subir, é outra primária.', null];
    if (!c.desde) return ['O login está online, mas o IXC não informou desde quando. Confirme com o técnico se a ONU já está ligada no endereço novo.', null];
    const desde = dataHoraBr(c.desde);
    return Date.now() - new Date(c.desde) < SESSAO_RECENTE
      ? [`O login conectou em ${desde}. Se a ONU foi ligada no endereço novo nesse horário, é a mesma primária.`, true]
      : [`O login está online desde ${desde}, sem cair. A ONU pode ainda estar no endereço antigo. Confirme com o técnico.`, null];
  }

  function perguntaPrimaria() {
    const a = st.aut; const [pista, sugerida] = pistaPrimaria();
    const ocupado = a.conexao?.verificando || st.lista.consultando;
    const op = (v, nome, desc) => `<button class="opcao ${a.mesma === v ? 'sel' : ''}" data-acao="primaria" data-v="${v}"><span class="radio"></span><span><b>${nome}</b>${sugerida === v ? ' <em class="selo">Sugestão</em>' : ''}<small>${desc}</small></span></button>`;
    return `<h3>A ONU subiu sozinha no endereço novo? <button class="mini" data-acao="verificar-primaria" ${ocupado ? 'disabled' : ''}>${icone('atualizar')} ${ocupado ? 'Verificando…' : 'Verificar de novo'}</button></h3>
      <div class="aviso" role="status">${esc(pista)}</div>
      <div class="opcoes">${op(true, 'Sim, é a mesma primária', 'Só troca a caixa e a porta no IXC. A OLT não é alterada e o cliente não cai.')}
      ${op(false, 'Não, é outra primária', 'Desautoriza e apaga a antiga e autoriza no lugar novo.')}</div>`;
  }

  function passoPrimaria() {
    return `<div class="painel" id="pergunta-primaria">${perguntaPrimaria()}</div>
      <div class="painel"><h3>Onde ela está hoje no IXC</h3>${linhasDaAntiga(st.aut.login.atual)}</div>`;
  }

  function passoDados() {
    const a = st.aut; const o = a.opcoes; const onu = onuDoProcesso();
    if (a.erro) return `<div class="erro"><b>Erro na consulta:</b> ${esc(a.erro)} <button class="mini" data-acao="recarregar-opcoes">Tentar de novo</button></div>`;
    if (!o) return carregandoHtml('Buscando VLAN, perfis e caixas no IXC…');
    const op = (v, texto, atual) => `<option value="${esc(v)}" ${String(v) === String(atual) ? 'selected' : ''}>${esc(texto)}</option>`;
    // Velocidade do plano ("JMS 600 MEGA" → 600), para trazer primeiro os perfis dela
    const velocidade = velocidadeDe(a.login.contrato.plano);
    const listaPerfis = () => {
      const doPlano = velocidade ? o.perfis.filter((x) => { const v = velocidadeDe(x.nome); return v && mesmaVelocidade(v, velocidade); }) : [];
      const resto = o.perfis.filter((x) => !doPlano.includes(x));
      const grupo = (titulo, l) => (l.length ? `<optgroup label="${esc(titulo)}">${l.map((x) => op(x.id, `${x.nome}${x.naPon ? ` (${x.naPon} nesta PON)` : ''}`, a.perfil)).join('')}</optgroup>` : '');
      return op('', 'Selecione…', a.perfil) + grupo(`Plano de ${velocidade} mega`, doPlano)
        + grupo('Já usados nesta PON', resto.filter((x) => x.naPon)) + grupo('Outros', resto.filter((x) => !x.naPon));
    };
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
      porta = `<dialog class="popup" data-entra="popup-portas" aria-label="Portas da caixa"><div class="popup-topo"><h3>Portas da caixa</h3>
        <button class="mini" type="button" data-acao="aut-fechar-portas">${icone('x')} Fechar</button></div>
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
    const copiada = a.processo === 'troca' && a.copiado;
    const faltouCopiar = copiada && !a.semCaixa && [!cx && !a.textoCaixa && 'a caixa', !a.porta && 'a porta', !a.perfil && 'o perfil'].filter(Boolean);
    return `${o.avisos.length ? `<div class="aviso">${o.avisos.map(esc).join('<br>')}</div>` : ''}
      <div class="painel"><h3>${a.mesma ? 'Caixa e porta novas' : copiada ? 'Copiado da ONU antiga' : 'Preencha'}</h3>
      ${faltouCopiar?.length ? `<div class="aviso">O cadastro antigo não trouxe ${esc(faltouCopiar.join(', '))}. Preencha à mão.</div>` : ''}
      ${a.semCaixa ? `<div class="aviso" id="sem-caixa"><b>Caixa sem identificação.</b> ${a.mesma && (a.login.atual.idCaixa || a.login.atual.porta)
    ? `A caixa e a porta de hoje (${esc(nomeDaCaixa(a.login.atual.idCaixa))} / ${esc(a.login.atual.porta || '—')}) vão ser apagadas do cadastro no IXC.` : a.mesma ? 'O IXC já está sem caixa e porta para este cliente. Não precisa gravar nada: pode encerrar aqui.' : 'A caixa e a porta ficam em branco no IXC.'}
        <button class="mini" type="button" data-acao="aut-com-caixa">Informar a caixa</button></div>` : `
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
      ${copiada && cx && cx.id === a.login.atual.idCaixa ? '' : '<p class="dica sob">A caixa da rua não tem etiqueta? <button class="mini" type="button" data-acao="aut-sem-caixa">Caixa sem identificação</button></p>'}`}
      ${a.mesma ? '' : `<label class="campo"><span>Perfil</span><select data-acao="aut-campo" data-id="perfil">${listaPerfis()}</select></label>${avisoDoPerfil()}`}</div>
      ${a.mesma ? `<div class="painel"><h3>Hoje no IXC</h3>${linhasDaAntiga(a.login.atual)}</div>` : `
      <div class="painel"><h3>Preenchido automaticamente ${editar && !a.editar ? '' : `<button class="mini" data-acao="aut-editar">${a.editar ? 'Concluir' : 'Alterar projeto ou VLAN'}</button>`}</h3>
      ${linhas([
    ['Transmissor', esc(onu.olt)],
    ...(editar ? [] : [['Projeto FTTH', esc(nomeProjeto(pj.id))]]),
    ['Contrato', esc(`${a.login.contrato.id} · ${a.login.contrato.plano}`)],
    ['Nome', esc(a.login.login)],
    ['MAC/Serial', esc(onu.serial)],
    ['Pon ID', esc(onu.pon)],
    ...(editar ? [] : [['VLAN Uplink', esc(nomeVlan(a.vlan))]]),
  ])}
      ${editar ? `<label class="campo"><span>Projeto FTTH</span><select data-acao="aut-campo" data-id="projetoManual">${op('', 'Selecione…', pj.id)}${listaPj.map((x) => op(x.id, x.nome, pj.id)).join('')}</select></label>
      <p class="dica sob">Projeto ${esc(pj.origem)}.</p>
      <label class="campo"><span>VLAN Uplink</span><input type="text" inputmode="numeric" maxlength="4" data-acao="aut-campo" data-id="vlan" value="${esc(a.vlan)}" list="lista-vlans"></label>
      <datalist id="lista-vlans">${VLANS.map((r) => `<option value="${esc(r.vlan)}">${esc(r.regiao)}</option>`).join('')}</datalist>
      <p class="dica sob">${esc(baseVlan)}</p>` : ''}
      ${vlanErrada ? `<div class="aviso sob">${esc(vlanErrada)}</div>` : ''}</div>`}`;
  }

  const igual = (x, y) => String(x || '').trim().toLowerCase() === String(y || '').trim().toLowerCase();
  function liberadaAqui() {
    const g = modo.gravacaoOnu || {};
    return g.ativa && igual(onuDoProcesso().serial, g.serial) && igual(st.aut.login.login, g.login) && (g.motivo === 'teste' || (g.processo === st.aut.processo && g.tentativa === st.aut.tentativa));
  }

  function passoConferir() {
    const a = st.aut; const g = modo.gravacaoOnu || {}; const { serial } = onuDoProcesso();
    const resumo = `<div class="painel"><h3>Confira tudo <button class="mini" data-acao="copiar-autorizacao">Copiar dados</button></h3>${linhas(linhasAutorizacao().map(([k, v]) => [k, esc(v)]))}${avisoDoPerfil()}</div>`;
    if (liberadaAqui()) return resumo;
    if (!g.podeLiberar) return `${resumo}<div class="aviso">${g.ativa ? `Neste painel, a gravação só funciona com a ONU ${esc(g.serial)} e o login ${esc(g.login)}.` : esc(g.mensagem || 'A gravação está travada neste painel.')} Para esta, use “Copiar dados” e faça no IXC.</div>`;
    return `${resumo}<div class="painel"><h3>Está tudo certo?</h3>
      <p>${a.mesma ? 'Isto grava no cadastro do IXC' : 'Isto grava no IXC e na OLT'}, para <b>${esc(a.login.cliente || a.login.login)}</b>.${comAntiga() && !a.mesma ? ' <b>O cliente fica sem internet</b> desde a retirada da ONU antiga até a nova conectar.' : ''}</p>
      <form data-acao="liberar-onu"><label class="campo"><span>Para liberar, digite os 4 últimos caracteres do serial ${esc(serial)}</span>
        <input type="text" data-acao="aut-confirma" data-id="confirma" value="${esc(a.confirma)}" maxlength="4" autocomplete="off"></label>
        ${a.erroLiberar ? `<div class="erro">${esc(a.erroLiberar)}</div>` : ''}
        <button class="primario" type="submit">Liberar e continuar</button></form></div>`;
  }

  // ---------- gravação ----------
  // `segue`: vai para a próxima sozinha. `confirma`: mexe na OLT, pergunta antes
  const ETAPAS_ONU = {
    desautorizar: { nome: 'Desautorizar a antiga', desc: 'Tira a ONU antiga da OLT. O cliente cai aqui.', botao: 'Desautorizar e apagar', perigo: true, segue: true },
    apagar: { nome: 'Apagar o cadastro antigo', desc: 'Apaga a ONU antiga de Cliente fibra. Uma cópia fica guardada neste computador.', segue: true },
    1: { nome: 'Criar o cadastro', desc: 'Cria o registro da ONU em Cliente fibra.', botao: 'Criar e salvar', segue: true },
    2: { nome: 'Salvar os dados', desc: 'Grava login, caixa, porta, perfil e VLAN, e relê para conferir.' },
    3: { nome: 'Autorizar na OLT', desc: 'Envia a configuração para a OLT.', botao: 'Autorizar na OLT', perigo: true },
    caixa: { nome: 'Trocar caixa e porta', desc: 'Muda só a caixa e a porta no cadastro e relê para conferir. A OLT não é alterada.', botao: 'Trocar caixa e porta' },
  };
  const etapasDoProcesso = () => (st.aut.mesma ? ['caixa'] : [...(comAntiga() ? ['desautorizar', 'apagar'] : []), '1', '2', '3']);
  const processoConcluido = () => st.aut.passos.length === etapasDoProcesso().length && st.aut.passos.every((x) => x.ok);

  function painelGravacao() {
    const a = st.aut; const etapas = etapasDoProcesso();
    const feitas = a.passos.filter((x) => x.ok).length;
    const falhou = a.passos.find((x) => !x.ok);
    const id = a.passos.find((x) => x.idFibra)?.idFibra;
    const retirada = comAntiga() && !a.mesma && feitas > 0;
    const t = a.login.atual;
    const duvida = falhou?.incerta && etapas[feitas] === 'desautorizar';
    const repetir = falhou?.podeTentar && etapas[feitas] === '3' && !a.gravando && (a.repetiu || 0) < 2;
    return `<div class="painel"><ol class="etapas">${etapas.map((n, i) => {
    const e = ETAPAS_ONU[n]; const p = a.passos[i]; const vez = i === feitas && !falhou;
    return `<li class="${p ? (p.ok ? 'ok' : 'falhou') : ''}"><div><b>${i + 1}. ${esc(e.nome)}</b><small>${esc(e.desc)}</small>
        ${p ? `<p class="resultado" data-entra="resultado-${esc(n)}-${i}">${esc(p.mensagem)}</p>` : ''}
        ${p?.conferencia?.some((x) => !x.ok) ? `<table class="tabela"><thead><tr><th>Campo</th><th>Pedido</th><th>Gravado</th></tr></thead><tbody>${p.conferencia.filter((x) => !x.ok).map((x) => `<tr><td>${esc(x.campo)}</td><td>${esc(x.esperado)}</td><td>${esc(x.gravado || 'vazio')}</td></tr>`).join('')}</tbody></table>` : ''}
        ${p?.resposta ? `<details><summary>Resposta do IXC</summary><pre class="resumo-txt">${esc(p.resposta)}</pre></details>` : ''}</div>
        ${a.gravando === n ? '<span class="carregando"><span class="spin"></span> Aguarde…</span>'
    : vez && !a.gravando ? `<button class="${e.perigo ? 'perigo' : 'primario'}" data-acao="gravar-etapa" data-n="${n}">${esc(e.botao || e.nome)}</button>` : ''}</li>`;
  }).join('')}</ol>
      ${duvida ? `<div class="aviso">Abra o cadastro ${esc(t.id)} no IXC e veja se a ONU antiga saiu da OLT. Se não saiu, desautorize por lá. Depois continue aqui.
        <p><button class="secundario" data-acao="antiga-conferida">Conferi: a antiga está desautorizada</button></p></div>`
    : repetir ? `<div class="aviso"><b>Dá para tentar de novo por aqui.</b> Os dados já estão salvos.${retirada ? ' O cliente está sem internet até a ONU entrar.' : ''}
        <p><button class="primario" data-acao="repetir-onu">Tentar de novo</button></p></div>`
    : falhou ? `<div class="erro"><b>Parado.</b> ${falhou.semCadastro ? 'Nada ficou gravado para a ONU nova. Confira se ela ainda está pendente e comece de novo.' : id ? `O cadastro ${esc(id)} ficou no IXC. Confira ou conclua por lá antes de tentar de novo.` : 'Confira no IXC antes de tentar de novo.'} Mande a mensagem acima para ajuste.</div>` : ''}
      ${falhou && retirada && !repetir ? `<div class="erro"><b>O cliente está sem internet.</b> Conclua pelo IXC agora. ${etapas[feitas] === 'apagar' ? '' : 'Se for recomeçar por aqui, use o processo Instalação, porque a antiga já foi apagada.'}
        ${linhas([['ONU antiga', esc(t.serial)], ['Caixa / porta antigas', `${esc(nomeDaCaixa(t.idCaixa))} / ${esc(t.porta || '—')}`], ['Perfil antigo', esc(nomeDoPerfil(t.idPerfil))], ['VLAN antiga', esc(t.vlan || '—')]])}</div>` : ''}</div>`;
  }

  async function liberarOnu() {
    const a = st.aut;
    try {
      modo.gravacaoOnu = await apiGravar('/api/onus/autorizar/liberar', { ...dadosDoProcesso(), confirma: a.confirma });
      a.erroLiberar = '';
      if (st.aut === a) return mudarPasso(1);
    } catch (e) { a.erroLiberar = e.message; }
    if (st.aut === a) render();
  }

  const dadosDoProcesso = () => {
    const a = st.aut;
    return { processo: a.processo, tentativa: a.tentativa, serial: onuDoProcesso().serial, idLogin: a.login.id, idAntigo: comAntiga() ? a.login.atual?.id : undefined };
  };

  async function gravarEtapa(n, extra = {}) {
    const a = st.aut; const etapas = etapasDoProcesso(); const onu = onuDoProcesso();
    if (a.gravando || etapas[a.passos.length] !== n || a.passos.some((x) => !x.ok)) return;
    const quem = a.login.cliente || a.login.login;
    const pergunta = { desautorizar: `Desautorizar e apagar a ONU antiga ${a.login.atual?.serial} de ${quem}?\n\nO cliente fica sem internet até a nova ONU conectar. Não dá para desfazer por aqui.`,
      caixa: a.semCaixa && `Apagar a caixa e a porta do cadastro de ${quem}?\n\nHoje: ${nomeDaCaixa(a.login.atual?.idCaixa)} / porta ${a.login.atual?.porta || '—'}. Vai ficar sem identificação.`,
      3: `Autorizar a ONU ${onu.serial} na ${onu.olt}, PON ${onu.pon}?\n\nIsso altera a configuração da OLT.` }[n];
    if (pergunta && !confirm(pergunta)) return;
    a.gravando = n;
    render();
    let r;
    try {
      r = await apiGravar(`/api/onus/autorizar/${n}`, {
        ...dadosDoProcesso(), ...extra, ...(a.semCaixa ? { semCaixa: true } : { idCaixa: a.caixa.id, porta: a.porta }),
        ...(a.mesma ? {} : { idOlt: onu.idOlt, idProjeto: projetoAtual().id, idPerfil: a.perfil, vlan: a.vlan }),
        nomes: { cliente: a.login.cliente, olt: onu.olt, pon: onu.pon, caixa: a.semCaixa ? 'Sem identificação' : a.caixa.nome, perfil: a.mesma ? '' : nomeDoPerfil(a.perfil) },
      });
    } catch (e) { r = { ok: false, mensagem: e.message }; }
    a.gravando = '';
    a.passos.push(r);
    if (st.aut !== a) return;
    if (processoConcluido()) {
      if (modo.gravacaoOnu.podeLiberar) modo.gravacaoOnu = { ativa: false, podeLiberar: true };
      mudarPasso(1);
      return acompanharConexao();
    }
    render();
    // As etapas do meio seguem sozinhas: menos tempo sem internet e nenhum cadastro pela metade
    if (r.ok && ETAPAS_ONU[n].segue) await gravarEtapa(etapas[a.passos.length]);
  }

  // Só quando o IXC disse que não chegou a cadastrar a ONU. No máximo duas vezes
  async function repetirOnu() {
    const a = st.aut; const ultimo = a.passos.at(-1);
    if (a.gravando || !ultimo?.podeTentar || (a.repetiu || 0) >= 2) return;
    a.passos.pop();
    await gravarEtapa('3');
    if (a.passos.at(-1) === undefined || a.passos.length < etapasDoProcesso().length) { a.passos.push(ultimo); if (st.aut === a) render(); return; } // desistiu na pergunta
    a.repetiu = (a.repetiu || 0) + 1;
    if (st.aut === a && !processoConcluido()) render();
  }

  // A OLT não deu resposta clara e a pessoa conferiu no IXC que a antiga saiu
  async function antigaConferida() {
    const a = st.aut; const p = a.passos[0];
    if (a.gravando || !p?.incerta || !confirm(`Você abriu o IXC e viu que a ONU antiga ${a.login.atual.serial} está desautorizada?\n\nO cadastro antigo será apagado e o processo continua.`)) return;
    Object.assign(p, { ok: true, incerta: false, mensagem: 'Desautorização conferida no IXC pelo atendente.' });
    await gravarEtapa('apagar', { confirmado: true });
  }

  // ---------- depois de autorizar: conectou? qual o sinal? ----------
  const ESPERA_CONEXAO = 3 * 60000;
  async function acompanharConexao() {
    const a = st.aut;
    const { idFibra } = a.passos[a.passos.length - 1];
    a.autorizadaEm = a.autorizadaEm || Date.now();
    const f = { fase: 'conectando', inicio: Date.now(), online: false, desde: null, sinal: null, erro: '' };
    a.final = f;
    const valendo = () => st.aut === a && a.final === f;
    while (valendo()) {
      desenharFinal();
      try { Object.assign(f, await api(`/api/onus/conexao/${idFibra}`), { erro: '' }); } catch (e) { f.erro = e.message; }
      if ((f.online && !sessaoAntiga(f)) || Date.now() - f.inicio > ESPERA_CONEXAO) break;
      if (valendo()) desenharFinal(); // mostra contrato e acesso sem esperar a próxima consulta
      await new Promise((r) => { setTimeout(r, 10000); });
    }
    if (!valendo()) return;
    f.fase = 'sinal';
    desenharFinal();
    try { f.sinal = await apiGravar('/api/onus/autorizar/sinal', { idFibra, tentativa: a.tentativa }); Object.assign(f, { online: f.sinal.online, desde: f.sinal.desde, contrato: f.sinal.contrato }); } catch (e) { f.sinal = { erro: e.message }; }
    f.fase = 'pronto';
    if (valendo()) desenharFinal();
  }

  // Conexão que começou antes da autorização não prova que esta ONU funcionou (na mesma primária ela nem cai)
  const sessaoAntiga = (f) => Boolean(!st.aut.mesma && f.online && f.desde && new Date(f.desde) < st.aut.autorizadaEm - 60000);

  function desenharFinal() {
    const alvo = app.querySelector('#final-onu');
    if (alvo) { alvo.innerHTML = painelFinal(); animar(); } else render();
  }

  const textoSinal = (x) => `RX ${x.rx ?? '—'} / TX ${x.tx ?? '—'} dBm`;
  function painelFinal() {
    const f = st.aut.final;
    if (!f) return '';
    const spin = '<span class="spin"></span> ';
    const s = f.sinal;
    const antiga = sessaoAntiga(f);
    const conexao = f.fase === 'conectando' && (antiga || !f.online) ? ['', '']
      : f.online ? [antiga ? `Sim, mas desde ${dataHoraBr(f.desde)}, antes desta autorização` : `Sim${f.desde ? ` · desde ${dataHoraBr(f.desde)}` : ''}`, antiga ? 'atencao' : 'bom'] : ['Não', 'ruim'];
    const c = f.contrato;
    const doContrato = (texto, ok) => (c ? [esc(texto), ok ? 'bom' : 'ruim'] : f.contrato === undefined ? [`${spin}Consultando…`, ''] : ['Não consegui consultar', 'atencao']);
    const contratoOk = c?.status === 'A'; const acessoOk = c?.acesso === 'A';
    const pendencias = !c ? [] : [!contratoOk && `contrato ${c.texto.toLowerCase()}`, !acessoOk && `acesso: ${c.acessoTexto.toLowerCase()}`].filter(Boolean);
    const sinal = !s ? ['', ''] : s.erro ? [`Não consegui ler: ${s.erro}`, 'atencao'] : s.rx === null ? ['O IXC respondeu, mas o painel não reconheceu o sinal', 'atencao']
      : [`${textoSinal(s)} · ${{ bom: 'dentro do padrão', atencao: `fora do padrão (${s.padrao})`, ruim: 'crítico, confira conector e fibra' }[s.status]}`, s.status];
    return `<h3>Resultado ${f.fase === 'pronto' ? `<button class="mini" data-acao="verificar-onu">${icone('atualizar')} Verificar de novo</button>` : ''}</h3>
      ${linhas([
    ['Status do contrato', ...doContrato(c?.texto, contratoOk)],
    ['Status de acesso', ...doContrato(c?.acessoTexto, acessoOk)],
    ['Online', conexao[0] ? esc(conexao[0]) : `${spin}Ainda não. Esperando conectar (até 3 minutos)…`, conexao[1]],
    ['Sinal óptico', sinal[0] ? esc(sinal[0]) : f.fase === 'sinal' ? `${spin}Lendo na OLT…` : 'depois da conexão', sinal[1]],
  ])}
      ${f.erro ? `<div class="aviso sob">Consulta falhou: ${esc(f.erro)}</div>` : ''}
      ${s?.resposta ? `<details><summary>Resposta do IXC (mande para ajuste)</summary><pre class="resumo-txt">${esc(s.resposta)}</pre></details>` : ''}
      ${f.fase === 'pronto' && !f.online ? `<p class="dica">${st.aut.mesma ? 'A caixa foi trocada, mas o login está offline.' : 'O IXC aceitou a autorização, mas o cliente ainda não conectou.'} Confira se o roteador está ligado e com o login e a senha PPPoE certos, e verifique de novo.</p>` : ''}
      ${pendencias.length ? `<div class="aviso sob"><b>Atenção:</b> ${esc(pendencias.join(' e '))}. Resolva no IXC antes de finalizar, porque o cliente pode ficar sem internet.</div>` : ''}
      ${f.fase === 'pronto' && f.online && !antiga && s?.status === 'bom' && contratoOk && acessoOk ? '<div class="aviso novidade sob" data-entra="tudo-certo">Tudo certo: contrato e acesso ativos, cliente online e sinal bom.</div>' : ''}`;
  }

  function passoFinal() {
    return `<div class="painel" id="final-onu" role="status">${painelFinal()}</div>
      <div class="painel"><h3>Registre na OS <button class="mini" data-acao="copiar-registro">Copiar registro</button></h3>
        <p class="dica">Copie depois que a conexão e o sinal aparecerem acima.</p>
        <button class="primario" data-acao="concluir-processo">Concluir</button></div>`;
  }

  function textoRegistro() {
    const a = st.aut; const f = a.final || {}; const s = f.sinal;
    return [...linhasAutorizacao(),
      ['Status do contrato', f.contrato?.texto || 'não consultado'], ['Status de acesso', f.contrato?.acessoTexto || 'não consultado'],
      ['Online', f.fase !== 'pronto' ? 'ainda verificando' : f.online && !sessaoAntiga(f) ? 'Sim' : 'Não'],
      ['Sinal', s && !s.erro && s.rx !== null ? textoSinal(s) : 'não lido'], ['Atendente', nomeAtendente() || '—'], ['Data', new Date().toLocaleString('pt-BR').slice(0, 17)],
    ].map(([k, v]) => `${k}: ${v}`).join('\n').replace('(será apagada)', '(apagada)');
  }

  // Sair no meio da gravação deixa o cliente fora do ar ou um cadastro pela metade
  const podeSairDaOnu = () => {
    const a = st.aut;
    if (!a) return true;
    if (a.gravando) return false;
    return !a.passos.length || processoConcluido() || confirm('O processo não terminou. O cliente pode ficar sem internet ou com o cadastro pela metade no IXC.\n\nSair mesmo assim?');
  };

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
    return `<div class="painel">${h.erro ? `<div class="erro">${esc(h.erro)}</div>` : !h.dados ? '<p class="carregando"><span class="spin"></span> Abrindo…</p>' : `
      <div class="filtros onus"><input type="search" data-acao="hist-filtro" data-id="hist" value="${esc(h.filtro)}" placeholder="Filtrar por cliente, login, serial, caixa ou atendente" aria-label="Filtrar histórico" autocomplete="off"></div>
      <div id="lista-hist">${listaHistorico()}</div>`}
      <p class="dica">${h.dados && !h.dados.todas ? 'Mostra só as autorizações feitas por você neste painel.' : 'Mostra o que foi autorizado por este painel.'} O que for feito direto no IXC não aparece.</p></div>`;
  }

  function listaHistorico() {
    const h = st.hist; const t = compacto(h.filtro);
    const itens = h.dados.itens.filter((x) => !t || [x.cliente, x.login, x.serial, x.caixa, x.atendente].some((v) => compacto(v || '').includes(t)));
    if (!itens.length) return `<p class="dica">${h.dados.total ? 'Nada com esse filtro.' : 'Nenhuma autorização feita por aqui ainda.'}</p>`;
    const selo = { autorizada: ['vaga', 'Concluída'], falhou: ['ocupada', 'Falhou'], incompleta: ['propria', 'Incompleta'] };
    return `<div class="rolagem"><table class="tabela"><thead><tr><th>Quando</th><th>Atendente</th><th>Processo</th><th>Cliente / login</th><th>ONU</th><th>Caixa / porta</th><th>Resultado</th><th>Sinal</th></tr></thead><tbody>
      ${itens.map((x) => `<tr><td>${esc(dataHoraBr(x.quando))}</td><td>${esc(x.atendente || '—')}</td><td>${esc(PROCESSOS_ONU[x.processo]?.nome || x.processo)}</td>
        <td><b>${esc(x.cliente || x.login)}</b>${x.cliente ? `<br><small>${esc(x.login)}</small>` : ''}</td>
        <td>${esc(x.serial)}<br><small>${esc([x.olt, x.pon && `PON ${x.pon}`, x.idFibra && `cadastro ${x.idFibra}`].filter(Boolean).join(' · '))}</small></td>
        <td>${esc(x.caixa || `cód. ${x.idCaixa}`)} / ${esc(x.porta || '—')}</td>
        <td><span class="situacao ${selo[x.resultado][0]}">${selo[x.resultado][1]}</span>${x.resultado === 'autorizada' ? '' : `<br><small>${esc(x.mensagem || '')}</small>${x.resposta ? `<details><summary>Resposta do IXC</summary><small>${esc(x.resposta)}</small></details>` : ''}`}</td>
        <td class="${x.rx != null ? x.status : ''}">${x.rx != null ? esc(textoSinal(x)) : '—'}${x.online === false ? '<br><small>não conectou na hora</small>' : ''}</td></tr>`).join('')}
    </tbody></table></div>${h.dados.total > h.dados.itens.length ? `<p class="dica">Mostrando as ${h.dados.itens.length} mais recentes de ${h.dados.total}.</p>` : ''}`;
  }

  function corpoOnus() {
    if (st.aut) return corpoAutorizar();
    if (st.hist) return corpoHistorico();
    return `<div class="pilha">${escolhaDoProcesso()}
      <div class="onu-topo"><span class="dica" id="total-onus">${totalPendentes()}</span><button class="mini" data-acao="abrir-historico">Histórico</button></div></div>`;
  }

  // A lista completa fica no passo "Escolha a ONU"; aqui basta a quantidade
  function totalPendentes() {
    const l = st.lista;
    if (l.carregando) return 'Vendo as ONUs pendentes…';
    if (!l.dados) return `Não consegui ver as ONUs pendentes: ${esc(l.erro || '')}`;
    const n = l.dados.total;
    return !n ? 'Nenhuma ONU aguardando autorização' : n === 1 ? '1 ONU aguardando autorização' : `${n} ONUs aguardando autorização`;
  }

  function painelPendentes() {
    const l = st.lista;
    return `<div class="painel"><div class="filtros onus">
        <input type="search" data-acao="onu-filtro" data-id="filtro" value="${esc(l.filtro || '')}" placeholder="Filtrar por serial, PON ou modelo" aria-label="Filtrar ONUs" autocomplete="off">
        <select data-acao="onu-olt" aria-label="OLT">${opcoesOlt()}</select>
        <label><input type="checkbox" data-acao="onu-auto" ${l.auto === false ? '' : 'checked'}> Consultar a cada minuto</label>
        <button class="mini" data-acao="consultar-olts">${icone('atualizar')} Consultar todas as OLTs</button></div>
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
    const consultadas = d.oltsConsultadasEm && new Date(d.oltsConsultadasEm).toLocaleTimeString('pt-BR').slice(0, 5);
    return `${listaEstado()}
      <h3>${temFiltro ? `${onus.length} de ` : ''}${d.total} ${d.total === 1 ? 'ONU' : 'ONUs'} aguardando autorização <small>${consultadas ? `OLTs consultadas às ${esc(consultadas)}` : 'lista guardada no IXC'}</small></h3>
      ${l.consultando ? '<p class="carregando" role="status"><span class="spin"></span> Consultando as OLTs. Pode levar até 20 segundos…</p>' : ''}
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
            ${o.serial && o.idOlt && o.pon ? `<button class="mini forte" data-acao="autorizar" data-id="${esc(o.id)}">${st.aut.onu && chaveOnu(st.aut.onu) === chaveOnu(o) ? 'Escolhida ✓' : 'Escolher'}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : ''}`;
  }

  function listaEstado() {
    const l = st.lista;
    if (l.carregando) return '<p class="carregando"><span class="spin"></span> Consultando o IXC…</p>';
    return l.erro ? `<div class="erro"><b>Erro na consulta:</b> ${esc(l.erro)}</div>` : '';
  }

  function telaTarefa() {
    const m = [...MENU, MENU_USUARIOS].find((x) => x.tarefa === st.tarefa);
    const corpoT = { consulta: corpoTarefaCliente, boletos: corpoTarefaCliente, os: corpoOs, atendimentos: corpoAtendimentos, andamento: corpoAndamento, agenda: corpoAgenda, onus: corpoOnus, usuarios: corpoUsuarios, dashboard: corpoDashboard, incidentes: corpoIncidentes }[st.tarefa]();
    // Dentro de um processo, o título é o nome dele e a seta volta um nível. Para o menu, só o botão do topo
    const dentro = st.aut ? [PROCESSOS_ONU[st.aut.processo].nome, 'fechar-autorizar'] : st.hist ? ['Histórico de autorizações', 'fechar-historico'] : null;
    return `<main class="conteudo">${avisosGerais()}
      ${dentro ? `<button class="voltar-nivel" data-acao="${dentro[1]}" ${st.aut?.gravando ? 'disabled' : ''}>${icone('esquerda')} ${esc(m?.label || 'Voltar')}</button>` : ''}
      <div class="titulo"><h1>${esc(dentro ? dentro[0] : m?.label || '')}</h1></div>${corpoT}</main>`;
  }

  // ---------- dashboard operacional ----------
  function periodoDashboard(dias = 1) {
    const fim = new Date();
    const inicio = new Date(fim);
    inicio.setDate(inicio.getDate() - dias + 1);
    return { inicio: dataLocal(inicio), fim: dataLocal(fim) };
  }

  async function carregarDashboard(filtros = {}, automatico = false) {
    const pedido = st;
    const anterior = st.dashboard;
    const dashboard = st.dashboard = { ...periodoDashboard(), usuario: '', ...anterior, ...filtros, carregando: true, erro: '' };
    if (!automatico) render();
    try {
      const q = new URLSearchParams({ inicio: dashboard.inicio, fim: dashboard.fim, usuario: dashboard.usuario });
      dashboard.dados = await api(`/api/dashboard?${q}`);
    } catch (e) { dashboard.erro = e.message; }
    dashboard.carregando = false;
    if (st !== pedido || st.dashboard !== dashboard) return;
    if (!anterior?.dados || !automatico) render();
    else {
      const alvo = app.querySelector('#dashboard-resultados');
      if (alvo) alvo.innerHTML = resultadosDashboard(dashboard);
    }
  }

  const visualDashboard = window.criarVisualDashboard({ esc, periodoDashboard, icone, carregandoHtml, dataHoraBr });
  const resultadosDashboard = visualDashboard.resultadosDashboard;
  function corpoDashboard() {
    return visualDashboard.corpoDashboard(st.dashboard || { ...periodoDashboard(), usuario: '', carregando: true });
  }

  // ---------- incidentes coletivos ----------
  async function carregarIncidentes(atualizar = false) {
    const pedido = st;
    const estado = st.incidentes = { ...st.incidentes, carregando: true, erro: '' };
    render();
    try {
      estado.dados = atualizar ? await apiGravar('/api/incidentes/atualizar') : await api('/api/incidentes');
      if (!atualizar && !estado.dados.atualizada && st === pedido && st.incidentes === estado) {
        estado.dados = await apiGravar('/api/incidentes/atualizar');
      }
    } catch (e) { estado.erro = e.message; }
    estado.carregando = false;
    if (st === pedido && st.incidentes === estado) render();
  }

  function corpoIncidentes() {
    return window.renderIncidentes(st.incidentes, { esc, icone, dataHoraBr });
  }

  function registrarIncidente(chave) {
    const grupo = st.incidentes?.dados?.analise?.itens.find((x) => x.chave === chave);
    if (!grupo) return;
    abrirJanela('Confirmar incidente coletivo', `<p><b>${esc(grupo.nome)}</b> · ${grupo.offline} de ${grupo.total} sessões offline.</p><p class="dica">Confirme somente depois de verificar a ocorrência. O aviso será compartilhado com a equipe.</p><label class="campo"><span>Observação (opcional)</span><textarea name="observacao" maxlength="300" rows="3" placeholder="Ex.: NOC confirmou perda de sinal na PON"></textarea></label>`, 'Confirmar incidente', async (d) => {
      await apiGravar('/api/incidentes/confirmar', { chave, ...d });
      await carregarIncidentes();
    });
  }

  function encerrarIncidente(id) {
    const item = st.incidentes?.dados?.registrados.find((x) => x.id === id);
    if (!item) return;
    abrirJanela('Encerrar incidente', `<p><b>${esc(item.nome)}</b></p><label class="campo"><span>Como o incidente foi resolvido?</span><textarea name="observacao" required maxlength="300" rows="3"></textarea></label>`, 'Encerrar incidente', async (d) => {
      await apiGravar(`/api/incidentes/${id}/encerrar`, d);
      await carregarIncidentes();
    });
  }

  setInterval(() => {
    if (eu && st.tarefa === 'dashboard' && !st.dashboard?.carregando) carregarDashboard({}, true);
  }, 60000);

  // ---------- em andamento: retornos combinados com o cliente ----------
  // Guardados no SQLite e vistos por toda a equipe, até alguém finalizar
  const retornos = { itens: null, motivos: [], resultados: [], equipe: [], erro: '', meus: false, sucesso: '', aviso: null, avisados: new Set() };
  const horaDe = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const doisDigitos = (n) => String(n).padStart(2, '0');
  const dataLocal = (d) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
  const ehHoje = (iso) => dataLocal(new Date(iso)) === dataLocal(new Date());
  const atrasado = (x) => new Date(x.quando) < Date.now();

  function limparRetornos() {
    Object.assign(retornos, { itens: null, erro: '', meus: false, sucesso: '', aviso: null });
    retornos.avisados.clear();
    fecharJanela();
    desenharAviso();
  }

  async function carregarRetornos() {
    if (!eu || eu.trocarSenha) return;
    const quem = eu.usuario;
    try {
      const r = await api('/api/andamento');
      if (eu?.usuario !== quem) return;
      Object.assign(retornos, r, { erro: '' });
    } catch (e) { retornos.erro = e.message; }
    desenharRetornos();
    avisarRetornos();
  }
  setInterval(carregarRetornos, 60000);

  // Só os pedaços que mudam: a tela não pisca e o que está aberto continua aberto
  function desenharRetornos() {
    const conta = app.querySelector('#conta-retornos');
    if (conta) conta.innerHTML = contaRetornos();
    const alvo = app.querySelector('#lista-andamento');
    if (alvo && !alvo.contains(document.activeElement?.closest('select'))) alvo.innerHTML = listaAndamento();
  }

  function contaRetornos() {
    const l = retornos.itens || [];
    const atrasados = l.filter(atrasado).length;
    const hoje = l.filter((x) => !atrasado(x) && ehHoje(x.quando)).length;
    return (atrasados ? `<span class="situacao ocupada">${atrasados} ${atrasados === 1 ? 'atrasado' : 'atrasados'}</span> ` : '')
      + (hoje ? `<span class="situacao espera">${hoje} hoje</span>` : '');
  }

  // Avisa o responsável 10 minutos antes (ou logo que ele abrir o painel, se passou há menos de 1 hora)
  function avisarRetornos() {
    const l = retornos.itens || [];
    const falta = (x) => new Date(x.quando) - Date.now();
    const chave = (x) => `${x.id}|${x.quando}`;
    // Já resolvido, remarcado ou passado para outra pessoa
    if (retornos.aviso && !l.some((x) => chave(x) === chave(retornos.aviso) && x.responsavel === eu?.usuario && !x.atendendo)) retornos.aviso = null;
    if (!retornos.aviso) {
      const x = l.find((y) => y.responsavel === eu?.usuario && !y.atendendo && falta(y) <= 10 * 60000 && falta(y) > -60 * 60000 && !retornos.avisados.has(chave(y)));
      if (x) { retornos.avisados.add(chave(x)); retornos.aviso = x; }
    }
    desenharAviso();
  }

  // Fora do #app, que é redesenhado a cada clique
  const caixaAviso = document.createElement('div');
  caixaAviso.className = 'aviso-retorno';
  caixaAviso.setAttribute('role', 'status');
  caixaAviso.hidden = true;
  document.body.appendChild(caixaAviso);
  function desenharAviso() {
    const x = eu && retornos.aviso;
    caixaAviso.hidden = !x;
    caixaAviso.innerHTML = x ? `${icone('relogio')}<span><b>${atrasado(x) ? 'Retorno atrasado' : 'Retorno'} às ${horaDe(x.quando)}</b><small>${esc(x.nome)} · ${esc(x.motivo)}</small></span>
      <button class="mini" data-ver="1">Ver lista</button><button class="mini claro" data-fechar="1" aria-label="Fechar aviso">${icone('x')}</button>` : '';
    avisarNoTitulo();
  }
  caixaAviso.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.ver) {
      if (!podeSairDaOnu() || (emAndamento() && !confirm(perguntaSair()))) return;
      irPara('andamento');
    }
    retornos.aviso = null;
    avisarRetornos(); // pode haver outro na mesma hora
  });

  // ---------- janela com formulário (fora do #app, para não perder o que foi digitado) ----------
  let janela = null;
  function fecharJanela() { if (janela) { const j = janela; janela = null; j.close(); j.remove(); } }
  function abrirJanela(titulo, campos, botao, enviar, classe = '') {
    fecharJanela();
    const d = document.createElement('dialog');
    d.className = `popup pequena entra ${classe}`;
    d.setAttribute('aria-label', titulo);
    d.innerHTML = `<div class="popup-topo"><h3>${esc(titulo)}</h3><button class="mini claro" type="button" data-fechar="1" aria-label="Fechar">${icone('x')}</button></div>
      <form>${campos}<div class="erro" role="alert" hidden></div>
      <div class="acoes-janela"><button class="secundario" type="button" data-fechar="1">Cancelar</button><button class="primario" type="submit">${esc(botao)}</button></div></form>`;
    janela = d;
    document.body.appendChild(d);
    d.addEventListener('click', (ev) => { if (ev.target.closest('[data-fechar]')) fecharJanela(); });
    d.addEventListener('cancel', (ev) => { ev.preventDefault(); fecharJanela(); });
    d.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = d.querySelector('[type="submit"]'); const erro = d.querySelector('.erro');
      if (b.disabled) return;
      b.disabled = true; erro.hidden = true;
      try {
        await enviar(Object.fromEntries(new FormData(ev.target)));
        if (janela === d) fecharJanela();
      } catch (e) { erro.textContent = e.message; erro.hidden = false; b.disabled = false; }
    });
    d.showModal();
    return d;
  }

  const opcoesDe = (l, atual) => `<option value="">Escolha…</option>${l.map((x) => `<option ${x === atual ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
  const camposQuando = (pre) => {
    const limite = new Date(Date.now() + (pre?.maxDias || 90) * 86400000);
    return `<div class="form-linha"><label class="campo"><span>Dia combinado</span><input type="date" name="dia" required min="${dataLocal(new Date())}" max="${dataLocal(limite)}" value="${pre?.dia || dataLocal(new Date())}"></label>
      <label class="campo"><span>Horário</span><input type="time" name="hora" required value="${pre?.hora || ''}"></label></div>`;
  };
  // O horário é o do computador do atendente, mesmo que a VM esteja em outro fuso
  function lerQuando(d) {
    const q = new Date(`${d.dia}T${d.hora}`);
    if (isNaN(q)) throw new Error('Informe o dia e o horário combinados');
    return q.toISOString();
  }

  // Usado nos gráficos: o motivo é a opção marcada na tela "motivo", sem o relato do cliente
  function estatistica() {
    const id = Object.keys(FLUXO).find((k) => FLUXO[k].tipo === 'motivo');
    const passo = (num) => st.registro.find((p) => p.num === num);
    const c = st.campos; const pv = passo(FLUXO.s41.num);
    return {
      motivo: passo(FLUXO[id]?.num)?.escolha || (st.venda === 'novo' ? 'Contratação' : ''), produto: st.produto || '', inicio: st.inicio,
      ligacao: passo(FLUXO.s40.num)?.escolha || '', protocoloOpa: protocoloOpa(),
      avaliacao: pv ? { os: c.pv_os, funciona: c.pv_funciona, tecnico: c.pv_tecnico, resultado: pv.escolha } : null,
    };
  }

  // pre: retorno já preenchido pela tela. volta = onde ele abre (s34: conferir o pagamento)
  function abrirAgendar(pre) {
    if (!retornos.motivos.length) { carregarRetornos(); return alert('Ainda estou carregando a lista de retornos. Tente de novo em alguns segundos.'); }
    const r = st.retorno; const val = st.identidadeValidada; const c = val ? st.cliente : null;
    abrirJanela(pre ? pre.titulo || 'Agendar a conferência do pagamento' : r ? 'Agendar outro retorno' : 'Agendar retorno', `<p class="dica sob">${pre ? pre.dica || 'Fica em “Em andamento”. No dia, abra o retorno e confira se o cliente pagou.' : 'O atendimento fica em “Em andamento”, neste passo, até alguém finalizar.'}</p>
      <label class="campo"><span>Cliente</span><input name="nome" required maxlength="100" value="${esc(c?.nome || r?.nome || st.campos.vd_nome || '')}"></label>
      <label class="campo"><span>Telefone para contato</span><input name="telefone" type="tel" required maxlength="30" value="${esc(r?.telefone || c?.telefone || st.campos.vd_telefone || '')}" placeholder="(11) 90000-0000"></label>
      ${camposQuando(pre)}
      <label class="campo"><span>Motivo</span><select name="motivo" required>${opcoesDe(retornos.motivos, pre?.motivo || r?.motivo)}</select></label>
      <label class="campo"><span>Observação (opcional)</span><textarea name="observacao" rows="3" maxlength="500" placeholder="Ex.: falta testar pelo cabo. Falar com a esposa.">${esc(pre?.observacao || r?.observacao || '')}</textarea></label>`, 'Salvar retorno', (d) => salvarRetorno(d, pre ? pre.volta || 's34' : ''));
  }

  async function salvarRetorno(d, volta) {
    const pedido = st;
    const compromisso = volta === 's34';
    if (volta) registrarPasso();
    let { tela: t, historico, selecao, checks, campos } = st;
    // Promessa: volta na tela da fatura, para conferir se pagou. Nova ligação: volta sem resposta marcada
    // O cliente que ligou não passou pela tela da fatura: o histórico fica inteiro
    if (compromisso) {
      t = 's34'; if (historico.includes('s34')) historico = historico.slice(0, historico.lastIndexOf('s34'));
      // Acordo e desbloqueio de hoje já estão no registro. Um novo começa em branco
      const { s32, s47, ...outros } = checks; checks = outros;
      campos = Object.fromEntries(Object.entries(campos).filter(([k]) => !/^(neg|des)_/.test(k)));
    }
    // Mudança de endereço: volta na conferência, sabendo o que foi combinado
    if (volta === 's53') {
      t = 's53'; historico = [...historico, 's52'];
      const { s52, s53, ...outrosChecks } = checks; checks = outrosChecks;
      const { s52: _52, s53: _53, ...outras } = selecao; selecao = outras;
      campos = { ...campos, me_combinado: lerVisitaMudanca().quando, me_os: valorCampo('os_numero') };
    }
    // Congelamento: volta na conversa antes de religar
    if (volta === 's82') {
      t = 's82'; historico = [...historico, 's81'];
      const { s82, s83, ...outrosChecks } = checks; checks = outrosChecks;
      const { s82: _82, s83: _83, ...outras } = selecao; selecao = outras;
    }
    // Congelamento com data marcada: volta no botão de congelar
    if (volta === 's81') { const { s81, ...outras } = selecao; selecao = outras; }
    // Troca de plano: volta na conferência da velocidade
    if (volta === 's77') {
      t = 's77'; historico = [...historico, 's76'];
      const { s77, ...outrosChecks } = checks; checks = outrosChecks;
      const { s77: _77, ...outras } = selecao; selecao = outras;
    }
    // Troca de titularidade: depois da visita, falta cancelar o contrato antigo
    if (volta === 's62') {
      t = 's62'; historico = [...historico, 's61'];
      const { s62, ...outrosChecks } = checks; checks = outrosChecks;
      const { s62: _62, ...outras } = selecao; selecao = outras;
      campos = { ...campos, tt_combinado: lerVisitaMudanca().quando };
    }
    // Chip: depois da entrega ou da resposta da Tip Brasil, confere com o cliente
    if (volta === 's69') {
      historico = [...historico, t]; t = 's69';
      const { s69, ...outrosChecks } = checks; checks = outrosChecks;
      const { s69: _69, ...outras } = selecao; selecao = outras;
    }
    if (compromisso || t === 's40') { const { s32, s34, s35, s40, s47, ...resto } = selecao; selecao = compromisso ? { ...resto, s40 } : resto; }
    const { idAtendimento, busca, cliente, contratos, contrato, identidadeValidada, relato, produto, situacao, motivoCancelamento, ativo, venda, credito, titularidade, registro, resultado, inicio } = st;
    // Sem identidade validada, o cadastro consultado não fica guardado: a busca é feita de novo
    const docliente = identidadeValidada ? { busca, cliente, contratos, contrato, identidadeValidada } : {};
    const quando = lerQuando(d);
    try {
      await apiGravar('/api/andamento', {
        id: st.retorno?.id, nome: d.nome, telefone: d.telefone, motivo: d.motivo, observacao: d.observacao, quando,
        contrato: identidadeValidada ? contrato?.id : null, idCliente: identidadeValidada ? cliente?.id : null, passo: FLUXO[t].titulo, versaoFluxo, estatistica: estatistica(),
        dados: { idAtendimento, tela: t, historico, selecao, checks, campos, relato, produto, situacao, motivoCancelamento, ativo, venda, credito, titularidade, registro, resultado, inicio, ...docliente },
      });
    } catch (e) {
      if (e.status !== 404 || !st.retorno) throw e;
      st.retorno = null; // outra pessoa finalizou enquanto este atendimento estava aberto
      throw new Error('Outra pessoa finalizou este retorno. Clique em salvar de novo para criar um novo.');
    }
    if (st !== pedido) return;
    st.retorno = null; // já foi solto pelo servidor
    retornos.sucesso = `Retorno de ${d.nome} salvo para ${dataHoraBr(quando)}.`;
    irPara('andamento');
  }

  function soltarRetorno(id) { apiGravar(`/api/andamento/${id}/soltar`).catch(() => { /* a trava vence sozinha */ }); }

  async function retomarRetorno(id, forcar = false) {
    let item;
    try { item = await apiGravar(`/api/andamento/${id}/retomar`, { forcar }); } catch (e) {
      if (e.status === 409 && !forcar) { if (confirm(`${e.message}\n\nAbrir mesmo assim?`)) await retomarRetorno(id, true); return; }
      alert(e.message);
      return carregarRetornos();
    }
    const { dados } = item;
    st = { ...estadoInicial(), ...dados, tarefa: 'atendimento', retorno: { id: item.id, nome: item.nome, telefone: item.telefone, quando: item.quando, motivo: item.motivo, observacao: item.observacao, tentativas: item.tentativas.length } };
    // O roteiro mudou desde então: as opções são guardadas pela posição. Volta ao começo da análise, com o cliente já escolhido
    if (item.versaoFluxo !== versaoFluxo || !FLUXO[st.tela]) {
      const vendaNova = st.tela === 's19' || st.tela === 'pendente_comercial' || st.venda === 'novo'; // quem quer contratar não tem cadastro para localizar
      const ini = vendaNova ? 's19' : st.contrato ? Object.keys(FLUXO).find((k) => FLUXO[k].tipo === 'resumo') : 's02';
      Object.assign(st, { tela: ini, historico: ['s01'], selecao: {}, checks: {}, resultado: null });
      st.retorno.roteiroMudou = true;
    }
    delete st.selecao.s06; // a sugestão do diagnóstico depende dos dados de agora
    recuperado = false; retornos.sucesso = '';
    direcao = 1;
    render();
    window.scrollTo(0, 0);
    if (st.contrato) carregarResumo(true);
  }

  function avisoRetomado() {
    const r = st.retorno;
    if (!r) return '';
    return `<div class="aviso novidade"><b>Retorno de ${esc(r.nome)}</b> · ${esc(r.telefone)} · combinado para ${esc(dataHoraBr(r.quando))}<br>
      ${esc(r.motivo)}${r.observacao ? `: ${esc(r.observacao)}` : ''}. Confirme que está falando com o cliente antes de passar dados.
      ${r.roteiroMudou ? '<br>O roteiro foi atualizado depois do agendamento, então o atendimento voltou ao começo da análise.' : ''}</div>`;
  }

  // Registra o resultado para os gráficos e, se era um retorno, tira da lista
  async function concluirAtendimento() {
    const pedido = st;
    if (st.envio === 'enviando') return;
    st.envio = 'enviando'; render();
    try {
      if (st.campos.ixc_ticket) {
        const resumo = st.registro.filter(p => !['01', '02', '03', '46'].includes(p.num)).map(p => [p.titulo, p.escolha, ...p.campos, ...p.checks].filter(Boolean).join(' · ')).join('\n');
        st.campos.ixc_ticket = await apiGravar(`/api/contratos/${st.contrato.id}/atendimento/concluir`, { atendimento: st.idAtendimento, resultado: st.resultado, resumo: resumo.slice(0, 6000) });
      }
      await apiGravar('/api/andamento/concluir', {
        id: st.retorno?.id, idAtendimento: st.idAtendimento, resultado: st.resultado, estatistica: estatistica(),
        contrato: st.identidadeValidada ? st.contrato?.id : null, idCliente: st.identidadeValidada ? st.cliente?.id : null,
      });
      pedido.envio = 'ok';
    } catch (e) { pedido.envio = e.message; }
    if (st === pedido) render();
    if (pedido.retorno) carregarRetornos();
  }

  function avisoEnvio() {
    if (!st.envio || st.envio === 'ok') return '';
    if (st.envio === 'enviando') return '<p class="dica">Registrando… <button class="mini" data-acao="reenviar-conclusao">Tentar de novo</button></p>';
    return `<div class="aviso">O atendimento terminou, mas não foi registrado no painel${st.retorno ? ' e o cliente continua em “Em andamento”' : ''}: ${esc(st.envio)} <button class="mini" data-acao="reenviar-conclusao">Tentar de novo</button></div>`;
  }

  const retornoPorId = (id) => retornos.itens?.find((x) => x.id === id);

  function abrirRemarcar(id, naoAtendeu) {
    const x = retornoPorId(id);
    if (!x) return;
    abrirJanela(naoAtendeu ? 'Cliente não atendeu' : 'Mudar o horário', `<p class="dica sob">${esc(x.nome)}. ${naoAtendeu ? `Esta será a ${x.tentativas.length + 1}ª tentativa registrada. Quando tentar de novo?` : `Hoje está para ${esc(dataHoraBr(x.quando))}.`}</p>${camposQuando()}`,
      'Salvar horário', async (d) => {
        await apiGravar(`/api/andamento/${id}/remarcar`, { quando: lerQuando(d), naoAtendeu });
        retornos.sucesso = '';
        await carregarRetornos();
      });
  }

  function abrirFinalizar(id) {
    const x = retornoPorId(id);
    if (!x) return;
    abrirJanela('Finalizar atendimento', `<p class="dica sob">${esc(x.nome)} sai de “Em andamento”. Não dá para desfazer.</p>
      <label class="campo"><span>Resultado</span><select name="resultado" required>${opcoesDe(retornos.resultados, x.tentativas.length >= 3 ? 'Cliente não respondeu' : '')}</select></label>`,
    'Finalizar', async (d) => {
      await apiGravar(`/api/andamento/${id}/finalizar`, { resultado: d.resultado });
      retornos.sucesso = `Atendimento de ${x.nome} finalizado.`;
      await carregarRetornos();
    });
  }

  async function passarRetorno(id, usuario) {
    document.activeElement?.blur(); // libera a lista para ser redesenhada
    const x = retornoPorId(id); const para = retornos.equipe.find((y) => y.usuario === usuario);
    if (x && para && confirm(`Passar o retorno de ${x.nome} para ${para.nome}?`)) {
      try { await apiGravar(`/api/andamento/${id}/passar`, { usuario }); } catch (e) { alert(e.message); }
    }
    carregarRetornos();
  }

  function corpoAndamento() {
    return `<div class="pilha"><div class="painel"><div class="filtros onus">
        <label><input type="checkbox" data-acao="ret-meus" ${retornos.meus ? 'checked' : ''}> Só os meus</label>
        <button class="mini" data-acao="ret-recarregar">${icone('atualizar')} Atualizar</button></div>
      <p class="dica">Para colocar um cliente aqui, use “Agendar retorno” no rodapé do atendimento guiado.</p></div>
      <div id="lista-andamento">${listaAndamento()}</div></div>`;
  }

  function listaAndamento() {
    const r = retornos;
    const erro = r.erro ? `<div class="erro">Não consegui atualizar a lista: ${esc(r.erro)}</div>` : '';
    if (!r.itens) return erro || '<p class="carregando"><span class="spin"></span> Abrindo…</p>';
    const l = r.itens.filter((x) => !r.meus || x.responsavel === eu.usuario);
    const grupos = [
      ['Atrasados', 'ocupada', l.filter(atrasado)],
      ['Hoje', 'espera', l.filter((x) => !atrasado(x) && ehHoje(x.quando))],
      ['Próximos dias', 'propria', l.filter((x) => !atrasado(x) && !ehHoje(x.quando))],
    ].filter(([, , g]) => g.length);
    return `${erro}${r.sucesso ? `<div class="aviso novidade" role="status">${esc(r.sucesso)}</div>` : ''}
      ${grupos.length ? grupos.map(([nome, cor, g]) => `<div class="painel"><h3>${nome} <span class="situacao ${cor}">${g.length}</span></h3>${g.map(cartaoRetorno).join('')}</div>`).join('')
    : `<div class="painel"><p class="dica">${r.meus && r.itens.length ? 'Nenhum retorno seu. Desmarque “Só os meus” para ver os da equipe.' : 'Nenhum retorno combinado.'}</p></div>`}`;
  }

  function cartaoRetorno(x) {
    const n = x.tentativas.length;
    const outro = x.atendendo && x.atendendo.usuario !== eu.usuario;
    const equipe = r => r.some((y) => y.usuario === x.responsavel) ? r : [{ usuario: x.responsavel, nome: `${x.responsavelNome} (desativado)` }, ...r];
    return `<article class="retorno"><div class="retorno-hora"><b>${horaDe(x.quando)}</b><small>${ehHoje(x.quando) ? 'hoje' : esc(new Date(x.quando).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }))}</small></div>
      <div class="retorno-corpo"><b>${esc(x.nome)}</b>${x.contrato ? ` <small>Contrato ${esc(x.contrato)}</small>` : ''}
        <p>${esc(x.telefone)} <button class="mini" data-acao="copiar-texto" data-texto="${esc(x.telefone)}">Copiar</button></p>
        <p>${esc(x.motivo)}${x.observacao ? `: ${esc(x.observacao)}` : ''}</p>
        <small>Parou em: ${esc(x.passo)}${n ? ` · ${n} ${n === 1 ? 'tentativa' : 'tentativas'} sem resposta` : ''}</small>
        ${n >= 3 ? '<div class="aviso">O cliente já não atendeu 3 vezes ou mais. Avalie finalizar como “Cliente não respondeu”.</div>' : ''}
        ${outro ? `<div class="aviso">${esc(x.atendendo.nome)} está atendendo este cliente agora.</div>` : ''}</div>
      <div class="retorno-acoes"><button class="mini forte" data-acao="ret-retomar" data-id="${x.id}">Retomar</button>
        <button class="mini" data-acao="ret-nao-atendeu" data-id="${x.id}">Não atendeu</button>
        <button class="mini" data-acao="ret-remarcar" data-id="${x.id}">Mudar horário</button>
        <button class="mini" data-acao="ret-finalizar" data-id="${x.id}">Finalizar</button>
        <label><span class="responsavel">${avatar(retornos.equipe.find((y) => y.usuario === x.responsavel) || { nome: x.responsavelNome })} Responsável</span> <select data-acao="ret-passar" data-id="${x.id}">${equipe(retornos.equipe).map((y) => `<option value="${esc(y.usuario)}" ${y.usuario === x.responsavel ? 'selected' : ''}>${esc(y.nome)}</option>`).join('')}</select></label></div></article>`;
  }

  // ---------- login ----------
  // Login e senha: sem barra no topo, a marca fica no próprio cartão
  const topoSimples = () => '';
  const botaoEnviar = (texto) => `<button class="primario" type="submit" ${entrada.enviando ? 'disabled' : ''}>${entrada.enviando ? 'Aguarde…' : texto}</button>`;
  const erroEntrada = () => (entrada.erro ? `<div class="erro" role="alert">${esc(entrada.erro)}</div>` : '');

  function telaEntrar() {
    if (!entrada.pronto) return `${topoSimples()}<main class="conteudo"><p class="carregando"><span class="spin"></span> Abrindo…</p></main>`;
    if (entrada.primeiroAcesso && !entrada.daqui) {
      return `${topoSimples()}<main class="conteudo entrada"><div class="painel"><h3>Painel sem usuários</h3>
        <p>O primeiro acesso cria o administrador e só pode ser feito no computador onde o painel está rodando, em <b>http://localhost</b>.</p></div></main>`;
    }
    if (entrada.primeiroAcesso) {
      return `${topoSimples()}<main class="conteudo entrada"><form class="painel" data-acao="primeiro-acesso">
        <div class="marca-grande"><span class="logo"><img src="/logo.png" alt=""></span> JMS Telecom · Atendimento guiado</div><h3>Primeiro acesso</h3>
        <p class="dica sob">O painel ainda não tem usuários. Crie o seu: você será o <b>Administrador</b> e depois cadastra o resto da equipe.</p>
        <label class="campo"><span>Seu nome (aparece nas falas e no histórico)</span><input name="nome" required maxlength="60" autocomplete="name"></label>
        <label class="campo"><span>Usuário (para entrar)</span><input name="usuario" required maxlength="30" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="ex.: wesley"></label>
        <label class="campo"><span>Senha (mínimo 8 caracteres)</span><input name="senha" type="password" required minlength="8" autocomplete="new-password"></label>
        <label class="campo"><span>Repita a senha</span><input name="confirma" type="password" required minlength="8" autocomplete="new-password"></label>
        ${erroEntrada()}${botaoEnviar('Criar e entrar')}</form></main>`;
    }
    return `${topoSimples()}<main class="conteudo entrada"><form class="painel" data-acao="entrar">
      <div class="marca-grande"><span class="logo"><img src="/logo.png" alt=""></span> JMS Telecom · Atendimento guiado</div><h3>Entrar</h3>
      <label class="campo"><span>Usuário</span><input name="usuario" required maxlength="60" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(entrada.usuario)}" ${entrada.usuario ? '' : 'autofocus'}></label>
      <label class="campo"><span>Senha</span><input name="senha" type="password" required autocomplete="current-password" ${entrada.usuario ? 'autofocus' : ''}></label>
      ${erroEntrada()}${botaoEnviar('Entrar')}
      <p class="dica">Esqueceu a senha? Peça ao administrador para redefinir.</p></form></main>`;
  }

  function telaSenha() {
    const obrigatoria = eu.trocarSenha;
    return `${topoSimples()}<main class="conteudo entrada"><form class="painel" data-acao="nova-senha">
      <div class="marca-grande"><span class="logo"><img src="/logo.png" alt=""></span> JMS Telecom · Atendimento guiado</div>
      <h3>${obrigatoria ? 'Crie a sua senha' : 'Trocar a senha'}</h3>
      ${obrigatoria ? `<p class="dica sob">Olá, ${esc(primeiroNome(eu.nome))}. Troque a senha temporária por uma só sua para continuar.</p>` : ''}
      <input type="text" name="usuario" value="${esc(eu.usuario)}" autocomplete="username" hidden>
      <label class="campo"><span>${obrigatoria ? 'Senha temporária' : 'Senha atual'}</span><input name="atual" type="password" required autocomplete="current-password" autofocus></label>
      <label class="campo"><span>Senha nova (mínimo 8 caracteres)</span><input name="nova" type="password" required minlength="8" autocomplete="new-password"></label>
      <label class="campo"><span>Repita a senha nova</span><input name="confirma" type="password" required minlength="8" autocomplete="new-password"></label>
      ${erroEntrada()}<div class="acoes-final">${obrigatoria ? '<button class="secundario" type="button" data-acao="sair">Sair</button>' : '<button class="secundario" type="button" data-acao="cancelar-senha">Cancelar</button>'}${botaoEnviar('Salvar senha')}</div></form></main>`;
  }

  async function carregarStatus() {
    try { modo = await api('/api/status'); if (eu && modo.usuario) eu.temToken = modo.usuario.temToken; } catch (e) { /* o aviso aparece na própria tarefa */ }
  }

  // Depois de entrar: outra pessoa na mesma aba não herda o atendimento de quem saiu
  // acabouDeEntrar: veio da tela de login (não de um F5 com a sessão aberta), então o menu chega em onda
  async function aposEntrar(usuario, acabouDeEntrar = true) {
    const anterior = eu?.usuario || entrada.ultimo;
    eu = usuario;
    Object.assign(entrada, { erro: '', enviando: false, primeiroAcesso: false, ultimo: usuario.usuario, cascata: acabouDeEntrar });
    if (anterior && anterior !== usuario.usuario) { st = estadoInicial(); apagarRascunho(); }
    if (eu.trocarSenha) return render();
    await carregarStatus();
    if (!podeSalvar) { await recuperarRascunho(); podeSalvar = true; }
    render();
    carregarRetornos();
  }

  async function enviarEntrada(form) {
    const d = Object.fromEntries(new FormData(form));
    const acao = form.dataset.acao;
    if (d.confirma !== undefined && d.confirma !== (acao === 'nova-senha' ? d.nova : d.senha)) {
      entrada.erro = 'As duas senhas não são iguais.';
      return render();
    }
    entrada.usuario = d.usuario || entrada.usuario;
    entrada.enviando = true; entrada.erro = ''; render();
    try {
      if (acao === 'entrar') return await aposEntrar((await apiGravar('/api/entrar', { usuario: d.usuario, senha: d.senha })).usuario);
      if (acao === 'primeiro-acesso') return await aposEntrar((await apiGravar('/api/primeiro-acesso', { usuario: d.usuario, nome: d.nome, senha: d.senha })).usuario);
      const r = await apiGravar('/api/senha', { atual: d.atual, nova: d.nova });
      trocandoSenha = false;
      return await aposEntrar(r.usuario);
    } catch (e) {
      entrada.erro = e.message;
    }
    entrada.enviando = false;
    render();
  }

  async function sair() {
    if (!podeSairDaOnu() || (emAndamento() && !confirm(perguntaSair()))) return;
    try { await apiGravar('/api/sair'); } catch (e) { /* a sessão pode já ter acabado */ }
    entrada.ultimo = eu?.usuario;
    entrada.usuario = eu?.usuario || '';
    eu = null; trocandoSenha = false;
    limparRetornos();
    st = estadoInicial();
    apagarRascunho();
    Object.assign(entrada, { erro: '', enviando: false });
    render();
  }

  // ---------- usuários (administrador) ----------
  async function carregarUsuarios() {
    const u = st.usr || (st.usr = { dados: null, erro: '', aviso: null });
    try {
      u.dados = await api('/api/usuarios'); u.erro = '';
      eu.temToken = Boolean(u.dados.usuarios.find((x) => x.usuario === eu.usuario)?.temToken);
    } catch (e) { u.erro = e.message; }
    if (st.usr === u) render();
  }

  async function mudarUsuario(alvo, mudancas, pergunta) {
    const u = st.usr;
    if (pergunta && !confirm(pergunta)) return render(); // desfaz o select mudado na tela
    try {
      const r = await apiGravar(`/api/usuarios/${encodeURIComponent(alvo)}`, mudancas);
      u.aviso = r.senhaTemporaria ? { usuario: alvo, senha: r.senhaTemporaria } : null;
      u.erroAcao = '';
    } catch (e) { u.erroAcao = e.message; }
    carregarUsuarios();
  }

  // O token vai direto para o servidor: não fica guardado na página nem volta para a tela
  function abrirToken(usuario) {
    const x = st.usr.dados.usuarios.find((y) => y.usuario === usuario);
    abrirJanela(`Token do IXC de ${x.nome}`, `<p class="dica">Use o token do usuário do IXC de ${esc(x.nome)}. Tudo o que esta pessoa fizer no painel sai com esse acesso.</p>
      <label class="campo"><span>Token do IXC</span><input type="password" name="token" required maxlength="220" autocomplete="new-password" placeholder="ex.: 76:a1b2c3…"></label>
      <p class="dica">O painel testa o token antes de guardar. Pode levar alguns segundos.</p>`, 'Testar e guardar', async (d) => {
      const r = await apiGravar(`/api/usuarios/${encodeURIComponent(usuario)}/token`, { token: d.token });
      Object.assign(st.usr, { token: { nome: x.nome, ...r.teste }, aviso: null, erroAcao: '' });
      carregarUsuarios();
    });
  }

  async function testarToken(usuario) {
    const u = st.usr; const x = u.dados.usuarios.find((y) => y.usuario === usuario);
    try { u.token = { nome: x.nome, jaTinha: true, ...(await apiGravar(`/api/usuarios/${encodeURIComponent(usuario)}/testar-token`)).teste }; u.erroAcao = ''; } catch (e) { u.token = null; u.erroAcao = `${x.nome}: ${e.message}`; }
    if (st.usr === u) render();
  }

  async function removerToken(usuario) {
    const u = st.usr; const x = u.dados.usuarios.find((y) => y.usuario === usuario);
    if (!confirm(`Remover o token do IXC de ${x.nome}?\n\nSem token, a pessoa entra no painel, mas não consulta nem grava no IXC.`)) return;
    try { await apiGravar(`/api/usuarios/${encodeURIComponent(usuario)}/token`, { remover: true }); Object.assign(u, { token: null, erroAcao: '' }); } catch (e) { u.erroAcao = e.message; }
    carregarUsuarios();
  }

  function avisoToken(t) {
    if (!t) return '';
    const falta = t.semPermissao?.length ? `<br>Sem permissão para ver: <b>${esc(t.semPermissao.join(', '))}</b>. Libere no IXC e clique em Testar.` : '';
    const fora = t.semResposta?.length ? `<br>Não deu para testar agora: ${esc(t.semResposta.join(', '))}.` : '';
    return `<div class="aviso ${falta || fora ? '' : 'novidade'}" role="status"><b>Token de ${esc(t.nome)} ${t.jaTinha ? 'testado' : 'guardado'}.</b>${falta || fora ? falta + fora : ' Consegue consultar tudo o que o painel usa.'}
      <br><small>A permissão para gravar (OS, endereço, ONU) só aparece no uso.</small></div>`;
  }

  async function criarUsuario(form) {
    const u = st.usr;
    const d = Object.fromEntries(new FormData(form));
    const { tokenIxc, ...resto } = d;
    u.form = resto; // o token não fica na página
    const botao = form.querySelector('[type="submit"]'); botao.disabled = true;
    try {
      const r = await apiGravar('/api/usuarios', d);
      Object.assign(u, { token: r.teste && { nome: r.usuario.nome, ...r.teste }, aviso: { usuario: r.usuario.usuario, senha: r.senhaTemporaria, novo: true }, form: null, erroForm: '' });
    } catch (e) { u.erroForm = e.message; }
    carregarUsuarios();
  }

  async function pausarGravacao(pausada) {
    const u = st.usr;
    if (pausada && !confirm('Pausar a gravação de ONU para todos?\n\nQuem estiver com uma ONU liberada perde a liberação. Uma etapa que já começou termina normalmente.')) return;
    try { u.dados.gravacao = await apiGravar('/api/gravacao', { pausada }); u.erroAcao = ''; } catch (e) { u.erroAcao = e.message; }
    await carregarStatus();
    carregarUsuarios();
  }

  function painelGravacaoAdmin(g) {
    const texto = g.modo === 'desligada' ? 'Desligada no .env deste painel (GRAVACAO_ONU=desligada). Só leitura para todos.'
      : g.pausada ? 'Pausada. Ninguém grava ONU até você retomar.'
        : g.teste ? `Modo de teste: só a ONU ${g.teste.serial} com o login ${g.teste.login}.`
          : 'Ligada para Suporte/NOC e Administrador, uma ONU por vez para cada um.';
    const botao = g.modo === 'desligada' ? '' : g.pausada
      ? '<button class="primario" data-acao="gravacao-pausa" data-v="false">Retomar gravação</button>'
      : '<button class="secundario vermelho" data-acao="gravacao-pausa" data-v="true">Pausar gravação</button>';
    return `<div class="painel"><h3>Gravação de ONU <span class="situacao ${g.pausada || g.modo === 'desligada' ? 'ocupada' : 'vaga'}">${g.pausada ? 'Pausada' : g.modo === 'desligada' ? 'Desligada' : 'Ligada'}</span></h3>
      <p>${esc(texto)}</p>
      ${g.liberadas.length ? `<p class="dica sob">Liberadas agora: ${g.liberadas.map((l) => `<b>${esc(l.nome)}</b> com a ONU ${esc(l.serial)} (login ${esc(l.login)})`).join('; ')}.</p>` : ''}
      ${botao}</div>`;
  }

  const diaDoBackup = (d) => (d ? dataBr(d) : 'nenhuma ainda');
  function painelBackup(b) {
    const erro = (texto) => (texto ? `<div class="erro">A última tentativa falhou: ${esc(texto)}. O painel tenta de novo a cada hora.</div>` : '');
    return `<div class="painel"><h3>Backup dos dados <span class="situacao ${b.local.erro || b.fora?.erro || !b.local.ultimo ? 'ocupada' : 'vaga'}">${b.local.erro || b.fora?.erro ? 'Com falha' : b.local.ultimo ? 'Em dia' : 'Sem cópia'}</span></h3>
      <p>Neste computador: última cópia em <b>${esc(diaDoBackup(b.local.ultimo))}</b> (${b.local.copias} guardada(s)).<br><small>${esc(b.local.pasta)}</small></p>${erro(b.local.erro)}
      ${b.fora ? `<p>Na outra pasta: última cópia em <b>${esc(diaDoBackup(b.fora.ultimo))}</b>.<br><small>${esc(b.fora.pasta)}</small></p>${erro(b.fora.erro)}`
    : '<div class="aviso">Só existe cópia neste computador. Se o disco falhar, ela se perde junto. Preencha BACKUP_PASTA no .env com uma pasta de outro disco ou da rede.</div>'}</div>`;
  }

  // Para descobrir o que ajustar no IXC quando a OS não é aberta ou agendada
  function painelFalhasOs(itens) {
    if (!itens.length) return '';
    return `<div class="painel"><h3>Falhas ao gravar OS no IXC <small>${itens.length === 20 ? 'últimas 20' : itens.length}</small></h3>
      <div class="rolagem"><table class="tabela"><thead><tr><th>Quando</th><th>Tentativa</th><th>Contrato</th><th>Quem</th><th>O que o IXC respondeu</th></tr></thead><tbody>
      ${itens.map((x) => `<tr><td>${esc(dataHoraBr(x.quando))}</td><td>${{ agendar: 'Agendar', congelar: 'Congelar', desbloquear: 'Desbloquear' }[x.acao] || 'Abrir'} · ${esc(x.estado)}</td><td>${esc(x.contrato)}${x.osId ? `<br><small>OS ${esc(x.osId)}</small>` : ''}</td><td>${esc(x.usuario)}</td><td>${esc(x.causa)}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  function corpoUsuarios() {
    const u = st.usr;
    if (!u?.dados) return u?.erro ? `<div class="erro">${esc(u.erro)}</div>` : '<p class="carregando"><span class="spin"></span> Abrindo…</p>';
    const { usuarios, perfis, gravacao, backup, falhasOs, linhaChave } = u.dados;
    const f = u.form || {};
    const opcoesPerfil = (atual) => Object.entries(perfis).map(([k, v]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${esc(v)}</option>`).join('');
    const av = u.aviso;
    return `<div class="pilha">
      ${av ? `<div class="aviso" role="status">${av.novo ? `Usuário <b>${esc(av.usuario)}</b> criado.` : `Senha de <b>${esc(av.usuario)}</b> redefinida.`}
        Senha temporária: <b class="senha-temp">${esc(av.senha)}</b> <button class="mini" data-acao="copiar-texto" data-texto="${esc(av.senha)}">Copiar</button>
        <br><small>Passe para a pessoa. Ela cria a própria senha ao entrar. Esta senha não aparece de novo.</small></div>` : ''}
      ${avisoToken(u.token)}
      ${linhaChave ? `<div class="aviso"><b>Falta a chave que protege os tokens do IXC.</b><br>Copie esta linha, cole no arquivo .env do painel, salve e reinicie: <code>${esc(linhaChave)}</code> <button class="mini" data-acao="copiar-texto" data-texto="${esc(linhaChave)}">Copiar</button>
        <br><small>Faça uma vez só. Guarde uma cópia do .env: sem a chave, será preciso cadastrar os tokens de novo.</small></div>` : ''}
      ${u.erroAcao ? `<div class="erro">${esc(u.erroAcao)}</div>` : ''}
      ${u.erro ? `<div class="erro">${esc(u.erro)}</div>` : ''}
      ${painelGravacaoAdmin(gravacao)}
      ${backup ? painelBackup(backup) : ''}
      ${painelFalhasOs(falhasOs || [])}
      <div class="painel"><h3>Equipe <small>${usuarios.filter((x) => x.ativo).length} ativo(s)</small></h3>
        <div class="rolagem"><table class="tabela"><thead><tr><th>Nome</th><th>Usuário</th><th>Perfil</th><th>Token do IXC</th><th>Situação</th><th>Último acesso</th><th></th></tr></thead><tbody>
        ${usuarios.map((x) => {
    const proprio = x.usuario === eu.usuario;
    return `<tr class="${x.ativo ? '' : 'inativo'}"><td><b>${esc(x.nome)}</b>${proprio ? ' <small>(você)</small>' : ''}</td><td>${esc(x.usuario)}</td>
          <td><select data-acao="usr-perfil" data-id="${esc(x.usuario)}" aria-label="Perfil de ${esc(x.nome)}" ${proprio ? 'disabled' : ''}>${opcoesPerfil(x.perfil)}</select></td>
          <td>${x.temToken ? `<span class="situacao vaga">Cadastrado</span><br><small>usuário nº ${esc(x.idIxc)} do IXC</small>` : `<span class="situacao ocupada">${x.tokenIlegivel ? 'Cadastre de novo' : 'Falta'}</span>`}</td>
          <td>${x.ativo ? (x.trocarSenha ? '<span class="situacao propria">Aguardando 1º acesso</span>' : '<span class="situacao vaga">Ativo</span>') : '<span class="situacao ocupada">Desativado</span>'}</td>
          <td>${esc(x.ultimoAcesso ? dataHoraBr(x.ultimoAcesso) : '—')}</td>
          <td class="acoes"><button class="mini" data-acao="usr-token" data-id="${esc(x.usuario)}">${x.temToken ? 'Trocar token' : 'Cadastrar token'}</button>
            ${x.temToken ? `<button class="mini" data-acao="usr-token-testar" data-id="${esc(x.usuario)}">Testar</button> <button class="mini" data-acao="usr-token-remover" data-id="${esc(x.usuario)}">Remover token</button>` : ''}
            ${proprio ? '' : `<button class="mini" data-acao="usr-senha" data-id="${esc(x.usuario)}">Redefinir senha</button>
            <button class="mini" data-acao="usr-ativo" data-id="${esc(x.usuario)}" data-v="${x.ativo ? 'false' : 'true'}">${x.ativo ? 'Desativar' : 'Reativar'}</button>`}</td></tr>`;
  }).join('')}</tbody></table></div>
        <p class="dica">Atendente: atendimento e consultas, vê a lista de ONUs mas não grava. Suporte/NOC: também libera e grava ONU. Administrador: tudo, mais esta tela e o histórico de todos.</p></div>
      <form class="painel" data-acao="novo-usuario"><h3>Novo usuário</h3>
        <div class="form-linha">
          <label class="campo"><span>Nome</span><input name="nome" required maxlength="60" value="${esc(f.nome || '')}" placeholder="ex.: Maria Souza"></label>
          <label class="campo"><span>Usuário</span><input name="usuario" required maxlength="30" autocapitalize="none" spellcheck="false" value="${esc(f.usuario || '')}" placeholder="ex.: maria.souza"></label>
          <label class="campo"><span>Perfil</span><select name="perfil">${opcoesPerfil(f.perfil || 'atendente')}</select></label>
          <label class="campo"><span>Token do IXC</span><input type="password" name="tokenIxc" maxlength="220" autocomplete="new-password" placeholder="ex.: 76:a1b2c3…"></label>
        </div>
        ${u.erroForm ? `<div class="erro">${esc(u.erroForm)}</div>` : ''}
        <button class="primario" type="submit">Criar usuário</button>
        <p class="dica">Use o token do usuário do IXC da própria pessoa. Dá para cadastrar depois, mas sem ele a pessoa não atende. O painel gera uma senha temporária para você passar.</p></form></div>`;
  }

  // ---------- render ----------
  function avisosGerais() {
    const erros = modo.fluxo?.erros || [];
    return (erros.length ? `<div class="erro"><b>O arquivo flows.js tem ${erros.length} erro(s):</b><br>${erros.map(esc).join('<br>')}</div>` : '')
      + (eu && !eu.temToken ? `<div class="aviso" id="falta-token"><b>Falta o seu token do IXC.</b> Sem ele o painel não consulta nem grava nada no IXC.<br>${eu.perfil === 'admin' ? '<button class="mini" data-acao="tarefa" data-t="usuarios">Abrir Usuários e cadastrar</button>' : 'Peça ao administrador para cadastrar. <button class="mini" data-acao="recarregar">Já foi cadastrado</button>'}</div>` : '')
      + (recuperado ? '<div class="aviso">Atendimento recuperado após recarregar a página. Para descartar, clique em “Novo atendimento”.</div>' : '');
  }

  // ---------- movimento ----------
  // A tela inteira é redesenhada a cada clique. Para não repetir animação a cada tecla, só anima o que
  // é novo de verdade: a tela que acabou de abrir, ou um elemento com data-entra que não estava antes.
  let telaAnterior = null;
  let vistos = new Set();
  let direcao = 0; // 1 = avançou, -1 = voltou: a tela nova entra pelo lado certo

  function chaveTela() {
    if (!eu) return entrada.primeiroAcesso ? 'primeiro-acesso' : 'entrar';
    if (eu.trocarSenha || trocandoSenha) return 'senha';
    if (st.tarefa === 'atendimento') return st.finalizado ? 'finalizado' : `tela:${st.tela}`;
    if (!st.tarefa) return 'menu';
    return `${st.tarefa}:${st.aut ? `${st.aut.processo}:${st.aut.passo}` : st.hist ? 'historico' : ''}`;
  }

  function animar() {
    const main = app.querySelector('main');
    const chave = chaveTela();
    const novaTela = chave !== telaAnterior;
    if (main && novaTela) main.classList.add('entra', ...(direcao ? [direcao > 0 ? 'frente' : 'tras'] : []));
    telaAnterior = chave;
    direcao = 0;
    const agora = new Set();
    app.querySelectorAll('[data-entra]').forEach((el) => {
      const k = el.dataset.entra;
      agora.add(k);
      // Uma entrada por vez: se a tela toda está entrando, o que está dentro dela já vem junto
      if (!vistos.has(k) && !(novaTela && main?.contains(el))) el.classList.add('entra');
    });
    vistos = agora;
  }

  function render() {
    desenhar();
    animar();
    preencherLogins();
  }

  function desenhar() {
    if (!eu) fecharJanela(); // sessão vencida: a janela cobriria a tela de entrar
    if (!eu || eu.trocarSenha || trocandoSenha) {
      const f = document.activeElement;
      const foco = f?.matches?.('#app form input[name]') && f.name;
      app.innerHTML = eu ? telaSenha() : telaEntrar();
      const campo = (foco && app.querySelector(`input[name="${foco}"]`)) || app.querySelector('[autofocus]');
      if (campo && !entrada.enviando) campo.focus();
      return;
    }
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
        <span class="selo-ok">${icone('check', 'desenha')}</span>
        <h1>Atendimento finalizado</h1><p>Resultado: <b>${esc(st.resultado)}</b></p>
        ${painelTicket()}${avisoEnvio()}
        <pre class="resumo-txt">${esc(textoResumo())}</pre>
        <p class="dica">${st.campos.ixc_ticket?.concluido ? 'Resumo registrado no IXC simulado. Copie para o Opa Suite.' : 'Copie o resumo para registrar nos sistemas necessários.'}</p>
        <div class="acoes-final"><button class="mini" data-acao="copiar-resumo">${icone('copiar')} Copiar resumo</button>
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
        ${avisosGerais()}${avisoRetomado()}${painelTicket()}
        <div class="titulo"><h1>${esc(t.titulo)}</h1>
          <span class="ref">${st.contrato ? `Contrato ${esc(st.contrato.id)}${st.cliente ? ' · ' + esc(primeiroNome(st.cliente.nome)) : ''}` : ''}</span></div>
        <div class="fala"><span class="aspas">${icone('fala')}</span><div><small>Fala sugerida</small><p>${esc(falaDe(t))}</p></div>
          <button class="mini" data-acao="copiar-fala">${icone('copiar')} Copiar</button></div>
        ${corpo(t)}
      </main>
      <footer class="rodape">
        <button class="secundario" data-acao="voltar">${icone('esquerda')} ${st.historico.length ? 'Voltar' : 'Menu'}</button>
        <span class="status ${ok ? 'ok' : ''}">${esc(dica)}</span>
        ${podeAgendar() ? `<button class="secundario" data-acao="agendar-retorno" aria-label="Agendar retorno" title="Agendar retorno: o cliente não está em casa ou vai continuar depois">${icone('relogio')} <span class="texto-retorno">Agendar retorno</span></button>` : ''}
        <span class="num">Tela ${esc(t.num)}</span>
        <button class="primario" data-acao="avancar" ${ok ? '' : 'disabled'}>${esc(t.botao || 'Próximo')} ${icone('direita')}</button>
      </footer>`;
  }

  const iniciais = (nome) => String(nome || '').trim().split(/\s+/).filter(Boolean).map((p, i, a) => (i === 0 || i === a.length - 1 ? p[0] : '')).join('').slice(0, 2).toUpperCase();

  // Foto ou, sem ela, as iniciais. "foto" é o número da versão: muda quando a pessoa troca a imagem
  const avatar = (u, classe = '') => `<span class="avatar ${classe}" aria-hidden="true">${u.foto ? `<img src="/api/fotos/${encodeURIComponent(u.usuario)}?v=${Number(u.foto)}" alt="">` : esc(iniciais(u.nome))}</span>`;

  function abrirConta(abrir) {
    const l = app.querySelector('#lista-conta');
    if (!l || l.hidden === !abrir) return;
    l.hidden = !abrir;
    app.querySelector('[data-acao="conta"]').setAttribute('aria-expanded', String(abrir));
  }

  // Corta no centro e reduz: o que sobe tem uns 20 KB, qualquer que seja a foto original
  async function prepararFoto(arquivo) {
    const LADO = 256;
    let img;
    try { img = await createImageBitmap(arquivo); } catch { throw new Error('Não consegui abrir essa imagem. Use uma foto JPG ou PNG.'); }
    const c = document.createElement('canvas'); c.width = LADO; c.height = LADO;
    const g = c.getContext('2d'); const lado = Math.min(img.width, img.height);
    g.fillStyle = '#fff'; g.fillRect(0, 0, LADO, LADO); // PNG transparente
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, LADO, LADO);
    return c.toDataURL('image/jpeg', 0.85);
  }

  // Numa janela: dá para abrir no meio de um atendimento sem perder nada
  function abrirPerfil() {
    let foto; // undefined = não mexeu, null = tirar, texto = nova
    abrirJanela('Meu perfil', `<div class="perfil-foto"><span id="previa-foto">${avatar(eu, 'grande')}</span><div>
        <label class="mini escolher-foto">Escolher foto<input type="file" accept="image/*"></label>
        <button class="mini claro" type="button" id="tirar-foto" ${eu.foto ? '' : 'hidden'}>Remover foto</button></div></div>
      <label class="campo"><span>Nome (aparece nas falas e no resumo)</span><input name="nome" required minlength="2" maxlength="60" value="${esc(eu.nome)}" autocomplete="name"></label>
      <dl class="perfil-fixo"><div><dt>Usuário para entrar</dt><dd>${esc(eu.usuario)}</dd></div><div><dt>Perfil de acesso</dt><dd>${esc(eu.perfilNome)}</dd></div></dl>
      <p class="dica">${eu.perfil === 'admin' ? 'O usuário não pode ser mudado. O perfil, só por outro administrador.' : 'O usuário não pode ser mudado. O perfil, só pelo administrador.'}</p>
      <button class="mini" type="button" id="ir-senha">${icone('chave')} Trocar a senha</button>`, 'Salvar', async (d) => {
      const r = await apiGravar('/api/perfil', { nome: d.nome, ...(foto === undefined ? {} : { foto: foto && foto.split(',')[1] }) });
      eu = r.usuario;
      render();
      carregarRetornos();
    });
    const j = janela; const previa = j.querySelector('#previa-foto'); const tirar = j.querySelector('#tirar-foto'); const erro = j.querySelector('.erro');
    j.querySelector('[type="file"]').addEventListener('change', async (ev) => {
      const arquivo = ev.target.files[0];
      ev.target.value = ''; // permite escolher o mesmo arquivo de novo
      if (!arquivo) return;
      erro.hidden = true;
      try {
        foto = await prepararFoto(arquivo);
        previa.innerHTML = `<span class="avatar grande"><img src="${foto}" alt="Prévia da foto"></span>`;
        tirar.hidden = false;
      } catch (e) { erro.textContent = e.message; erro.hidden = false; }
    });
    tirar.addEventListener('click', () => { foto = null; tirar.hidden = true; previa.innerHTML = avatar({ ...eu, foto: null }, 'grande'); });
    j.querySelector('#ir-senha').addEventListener('click', () => {
      if (st.aut?.gravando) return;
      fecharJanela(); trocandoSenha = true; entrada.erro = ''; render();
    });
  }

  // Data e hora do computador da atendente, andando sozinhas. No celular fica só a hora
  function relogio() {
    const d = new Date();
    const semana = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    return `<span class="dia">${semana}, ${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)} · </span>${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
  }
  setInterval(() => {
    const el = document.getElementById('relogio'); const agora = relogio();
    if (el && el.innerHTML !== agora) el.innerHTML = agora;
  }, 1000);

  const avisoIxc = () => (ixcFora ? '<span class="modo fora" title="A última consulta ao IXC falhou. O painel tenta de novo sozinho.">IXC<span class="resto"> sem resposta</span></span>' : '');
  function desenharAvisoIxc() {
    const el = document.getElementById('aviso-ixc');
    if (el) el.innerHTML = avisoIxc();
  }

  function cabecalho() {
    return `<header class="topo"><div class="marca"><span class="logo"><img src="/logo.png" alt=""></span> JMS Telecom <span class="sep"></span> <span>Atendimento guiado</span></div>
      <div class="topo-dir">
        <span id="aviso-ixc" role="status">${avisoIxc()}</span>
        ${modo.modo === 'mock' ? '<span class="modo mock" title="Dados simulados">Dados simulados</span>' : ''}
        <time class="relogio" id="relogio">${relogio()}</time>
        ${st.tarefa ? `<button class="mini claro" data-acao="menu" title="Menu">${icone('menu')}<span class="rotulo">Menu</span></button>` : ''}
        ${st.aut ? '' : `<button class="mini claro" data-acao="novo" title="Novo atendimento">${icone('mais')}<span class="rotulo">Novo atendimento</span></button>`}
        <span class="topo-sep"></span>
        <div class="conta"><button class="quem" data-acao="conta" aria-expanded="false" aria-controls="lista-conta" aria-label="Sua conta: ${esc(eu.nome)}, ${esc(eu.perfilNome)}">${avatar(eu)}<span class="np"><b>${esc(eu.nome)}</b> · ${esc(eu.perfilNome)}</span>${icone('baixo')}</button>
          <div class="lista-conta" id="lista-conta" hidden>
            <p><b>${esc(eu.nome)}</b><small>${esc(eu.usuario)} · ${esc(eu.perfilNome)}</small></p>
            <button data-acao="meu-perfil">${icone('pessoa')} Meu perfil</button>
            ${MENU.filter((m) => m.conta).map((m) => `<button data-acao="abrir-da-conta" data-t="${esc(m.tarefa)}" ${emFinalizacao(m.tarefa) ? 'disabled' : ''}>${icone(ICONE_TAREFA[m.tarefa] || 'seta')} <span>${esc(m.label)}${emFinalizacao(m.tarefa) ? '<small>Em finalização</small>' : ''}</span></button>`).join('')}
            ${eu.perfil === 'admin' ? `<button data-acao="abrir-usuarios">${icone('usuarios')} Usuários</button>` : ''}
            <button data-acao="sair">${icone('sair')} Sair</button></div></div>
      </div></header>`;
  }

  // Barra de etapas: número, ou check quando feita; a linha entre elas preenche conforme avança
  function barraDeEtapas(nomes, atual, rotuloAria) {
    return nomes.map((nome, n) => `${n ? `<i class="${n <= atual ? 'feito' : ''}"></i>` : ''}<span class="passo ${n < atual ? 'feito' : n === atual ? 'atual' : ''}" ${n === atual ? 'aria-current="step"' : ''}>
      <span class="bola">${n < atual ? icone('check') : n + 1}</span><span class="rotulo">${esc(nome)}</span></span>`).join('');
  }

  function stepper(t) {
    return `<nav class="stepper" aria-label="Etapas do atendimento">${barraDeEtapas(ETAPAS, t.etapa)}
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
    if (st.ticketCarregando) return;
    const t = tela();
    switch (acao) {
      case 'opcao': {
        if (!opcaoDisponivel(t.opcoes?.[Number(el.dataset.i)])) break;
        const antes = checksDe(t);
        st.selecao[st.tela] = Number(el.dataset.i);
        if (checksDe(t) !== antes) delete st.checks[st.tela]; // as verificações são da outra opção
        render(); break;
      }
      case 'des-uso':
        Object.assign(st.campos, { des_contrato: String(st.contrato.id), des_uso: el.dataset.v });
        delete st.selecao[st.tela]; delete st.checks[st.tela];
        render(); break;
      case 'venda': {
        const { id, v, varias } = el.dataset; const c = st.campos;
        if (varias) { const m = c[id] || []; c[id] = m.includes(v) ? m.filter((x) => x !== v) : [...m, v]; } else c[id] = USO.some((u) => u.id === id) && c[id] === v ? '' : v; // clicar de novo no uso desmarca
        if (['vd_plano', 'pl_plano'].includes(id)) { const i = t.opcoes.findIndex((o) => o.valor === 'escolheu'); if (i >= 0) st.selecao[st.tela] = i; }
        render(); app.querySelector(`[data-acao="venda"][data-id="${id}"][data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }); break;
      }
      case 'tt-boleto': {
        const c = st.campos; c[el.dataset.id] = el.dataset.v;
        const g = gruposBoleto(); const valor = g.some((k) => c[k] === 'ninguem') ? 'para' : g.every((k) => c[k]) ? 'segue' : null;
        const i = t.opcoes.findIndex((o) => o.valor === valor);
        if (st.selecao[st.tela] !== i) delete st.checks[st.tela];
        if (i >= 0) st.selecao[st.tela] = i; else delete st.selecao[st.tela];
        render(); app.querySelector(`[data-acao="tt-boleto"][data-id="${el.dataset.id}"][data-v="${el.dataset.v}"]`)?.focus({ preventScroll: true }); break;
      }
      case 'ir-titularidade': st.historico.push(st.tela); st.tela = 's55'; st.resultado = null; direcao = 1; render(); window.scrollTo(0, 0); break;
      case 'copiar-cadastro': copiar(textoCadastro(), el); break;
      case 'copiar-mensagem': copiar(app.querySelector('#mensagem-cliente').textContent, el); break;
      case 'avancar': recuperado = false; avancar(); break;
      case 'confirmar-assinatura': confirmarAssinatura(); break;
      case 'voltar': voltar(); break;
      case 'agendar-retorno': abrirAgendar(); break;
      case 'reenviar-conclusao': concluirAtendimento(); break;
      case 'ret-retomar': retomarRetorno(el.dataset.id); break;
      case 'ret-nao-atendeu': abrirRemarcar(el.dataset.id, true); break;
      case 'ret-remarcar': abrirRemarcar(el.dataset.id, false); break;
      case 'ret-finalizar': abrirFinalizar(el.dataset.id); break;
      case 'ret-recarregar': carregarRetornos(); break;
      case 'novo': if (podeSairDaOnu()) sairPara('atendimento'); break;
      case 'menu': if (podeSairDaOnu()) sairPara(null); break;
      case 'tarefa': irPara(el.dataset.t); break;
      case 'dash-periodo': carregarDashboard(periodoDashboard(Number(el.dataset.dias))); break;
      case 'dash-atualizar': carregarDashboard(); break;
      case 'inc-atualizar': carregarIncidentes(true); break;
      case 'inc-confirmar': registrarIncidente(el.dataset.id); break;
      case 'inc-encerrar': encerrarIncidente(el.dataset.id); break;
      case 'os-preparar': prepararOs(); break;
      case 'os-agendar': abrirAgendamentoOs(); break;
      case 'end-conferir': delete st.campos.me_end; st.endErro = ''; desenharEndereco(); break;
      case 'desbloquear': liberarConfianca(); break;
      case 'congelar': mexerCongelamento(false); break;
      case 'religar': mexerCongelamento(true); break;
      case 'end-trocar': mudarEnderecoNoCadastro(false); break;
      case 'end-desfazer': mudarEnderecoNoCadastro(true); break;
      case 'os-remarcar': abrirAgendamentoOs(true); break;
      case 'iniciar-guiado': iniciarGuiado(); break;
      case 'autorizar': {
        const onu = st.lista.dados?.onus.find((o) => String(o.id) === el.dataset.id);
        if (!onu) break;
        escolherOnu(onu);
        window.scrollTo(0, 0);
        break;
      }
      case 'processo': abrirProcesso(el.dataset.p); break;
      case 'trocar-processo': trocarProcesso(el.dataset.p); break;
      case 'verificar-primaria': verificarPrimaria(); break;
      case 'primaria': responderPrimaria(el.dataset.v === 'true'); break;
      case 'passo-seguir': if (!faltaNoPasso()) mudarPasso(1); break;
      case 'passo-voltar': if (!st.aut.gravando && !st.aut.passos.length) mudarPasso(-1); break;
      case 'recarregar-opcoes': carregarOpcoes(onuDoProcesso()); break;
      case 'antiga-conferida': antigaConferida(); break;
      case 'repetir-onu': repetirOnu(); break;
      case 'copiar-registro': copiar(textoRegistro(), el); break;
      case 'concluir-processo': st.aut = null; carregarLista(); window.scrollTo(0, 0); break;
      case 'verificar-onu': acompanharConexao(); break;
      case 'abrir-historico': abrirHistorico(); break;
      case 'fechar-historico': st.hist = null; render(); atualizarOnus(); break;
      case 'gravar-etapa': gravarEtapa(el.dataset.n); break;
      case 'fechar-autorizar':
        if (!podeSairDaOnu()) break;
        st.aut = null; carregarLista(); break;
      case 'aut-login': buscarLogin(st.aut.textoLogin, el.dataset.id); break;
      case 'aut-sugestao': escolherSugestao(st.aut.sugestoes.find((c) => c.id === el.dataset.id)); break;
      case 'aut-caixa': escolherCaixa(st.aut.achadas.find((c) => c.id === el.dataset.id)); break;
      case 'aut-editar': st.aut.editar = !st.aut.editar; render(); break;
      case 'aut-listar': listarPortas(); break;
      case 'aut-sem-caixa': marcarSemCaixa(true); break;
      case 'aut-com-caixa': marcarSemCaixa(false); break;
      case 'aut-porta': Object.assign(st.aut, { porta: el.dataset.p, verPortas: false }); render(); break;
      case 'aut-fechar-portas': st.aut.verPortas = false; render(); break;
      case 'copiar-autorizacao': copiar(linhasAutorizacao().map(([k, v]) => `${k}: ${v}`).join('\n'), el); break;
      case 'recarregar-lista': carregarLista(); break;
      case 'consultar-olts': atualizarOnus(true); break;
      case 'pagina': carregarLista({ pagina: Number(el.dataset.p) }); break;
      case 'cliente': selecionarCliente(Number(el.dataset.i)); break;
      case 'contrato':
        if (st.contrato?.id !== el.dataset.id) limparDadosOs();
        st.contrato = st.contratos.find((c) => c.id === el.dataset.id); st.resumo = null; render(); carregarNaTarefa(); break;
      case 'pv-resposta':
        st.campos[el.dataset.id] = el.dataset.v;
        if (el.dataset.id === 'pv_os') st.campos.pv_os_texto = el.dataset.texto;
        render(); break;
      case 'pv-recarregar': st.osFeitas = null; render(); break;
      case 'hist-recarregar': carregarAnteriores(); mostrarHistorico(); break;
      case 'hist-abrir': st.linhaTempoAberta = !st.linhaTempoAberta; render(); app.querySelector('[data-acao="hist-abrir"]')?.focus({ preventScroll: true }); break;
      case 'hist-todos': st.anteriores.todos = true; mostrarHistorico(); break;
      case 'timeline-filtro': st.anteriores.filtro = el.dataset.v; st.anteriores.todos = false; mostrarHistorico(); break;
      case 'agenda-ir': carregarAgenda(dataLocal(somarDias(diaLocal(dataLocal(new Date())), Number(el.dataset.n)))); break;
      case 'agenda-visita': st.agenda.aberta = st.agenda.aberta === el.dataset.n ? '' : el.dataset.n; mostrarAgenda(); break;
      case 'agenda-dia': carregarAgenda(dataLocal(somarDias(diaLocal(st.agenda.dia), Number(el.dataset.n)))); break;
      case 'opa-conferir': conferirOpa(); break;
      case 'canc-pago':
        st.campos.canc_pago = el.dataset.v;
        if (el.dataset.v === 'outro' && !st.campos.canc_pago_valor && opcoesInstalacao().sugerida === 'outro') st.campos.canc_pago_valor = String(st.resumo.contrato.taxaInstalacao).replace('.', ',');
        render(); break;
      case 'produto': // outro produto tem outros motivos
        if (produtoFechado(el.dataset.v)) break;
        if (st.produto !== el.dataset.v) { delete st.selecao.s70; delete st.checks.s70; }
        st.produto = el.dataset.v; render(); break;
      case 'atualizar': carregarResumo(true); break;
      case 'copiar-fala': copiar(falaDe(t), el); break;
      case 'copiar-cancelamento': copiar(mensagemCancelamento(contaCancelamento()), el); break;
      case 'copiar-resumo': copiar(textoResumo(), el); break;
      case 'cobertura-local': st.cobLocal = true; render(); app.querySelector('[data-id$="_mapa"]')?.focus(); break;
      case 'copiar-texto': copiar(el.dataset.texto, el); break;
      case 'pix': pegarPix(el.dataset.id, el); break;
      case 'sair': sair(); break;
      case 'conta': abrirConta(app.querySelector('#lista-conta').hidden); break;
      case 'meu-perfil': abrirConta(false); abrirPerfil(); break;
      case 'abrir-da-conta': abrirConta(false); if (podeSairDaOnu()) sairPara(el.dataset.t); break;
      case 'abrir-usuarios': abrirConta(false); if (podeSairDaOnu()) sairPara('usuarios'); break;
      case 'cancelar-senha': trocandoSenha = false; entrada.erro = ''; render(); break;
      case 'recarregar': location.reload(); break;
      case 'usr-token': abrirToken(el.dataset.id); break;
      case 'usr-token-testar': el.disabled = true; testarToken(el.dataset.id); break;
      case 'usr-token-remover': removerToken(el.dataset.id); break;
      case 'usr-senha': mudarUsuario(el.dataset.id, { redefinirSenha: true }, `Redefinir a senha de ${el.dataset.id}?\n\nA senha atual deixa de valer e a pessoa sai de todos os computadores.`); break;
      case 'usr-ativo': mudarUsuario(el.dataset.id, { ativo: el.dataset.v === 'true' }, el.dataset.v === 'true' ? null : `Desativar ${el.dataset.id}?\n\nA pessoa sai na hora e não consegue mais entrar. Dá para reativar depois.`); break;
      case 'gravacao-pausa': pausarGravacao(el.dataset.v === 'true'); break;
      default: break;
    }
  });

  app.addEventListener('change', (ev) => {
    const el = ev.target;
    const acao = el.dataset.acao;
    if (acao === 'campo' && el.dataset.id === 'me_cidade' && tela().tipo === 'mudancaEndereco') {
      conferirCidade();
    } else if (acao === 'agenda-data') {
      if (el.value && el.value >= el.min) carregarAgenda(el.value); else mostrarAgenda();
    } else if (acao === 'check') {
      const arr = st.checks[st.tela] || [];
      arr[Number(el.dataset.i)] = el.checked;
      st.checks[st.tela] = arr;
      render();
    } else if (acao === 'validar') {
      confirmarIdentidade(el.checked);
    } else if (acao === 'aut-campo') {
      st.aut[el.dataset.id] = el.value.trim();
      render();
    } else if (acao === 'onu-olt') {
      st.lista.olt = el.value; desenharOnus();
    } else if (acao === 'onu-auto') {
      st.lista.auto = el.checked; atualizarOnus();
    } else if (acao === 'os-status') {
      carregarLista({ status: el.value, pagina: 1 });
    } else if (acao === 'os-ordem') {
      carregarLista({ ordem: el.value, pagina: 1 });
    } else if (acao === 'ret-passar') {
      passarRetorno(el.dataset.id, el.value);
    } else if (acao === 'ret-meus') {
      retornos.meus = el.checked; desenharRetornos();
    } else if (acao === 'inc-todos') {
      st.incidentes.todos = el.checked; render();
    } else if (acao === 'neg-fatura') {
      const ids = new Set(st.campos.neg_ids); ids[el.checked ? 'add' : 'delete'](el.dataset.id);
      st.campos.neg_ids = [...ids]; atualizarAcordo('neg_ids');
    } else if (acao === 'boleto') {
      st.boletoId = el.dataset.id; render();
    } else if (acao === 'usr-perfil') {
      const x = st.usr?.dados?.usuarios.find((y) => y.usuario === el.dataset.id);
      if (x) mudarUsuario(x.usuario, { perfil: el.value }, `Mudar ${x.nome} para ${st.usr.dados.perfis[el.value]}?`);
    }
  });

  app.addEventListener('input', (ev) => {
    const el = ev.target;
    const acao = el.dataset.acao;
    if (acao === 'campo') {
      st.campos[el.dataset.id] = el.value;
      if (el.dataset.id === 'os_numero') {
        if (st.campos.os_confirmado && st.campos.os_confirmado !== el.value) { delete st.campos.os_confirmado; delete st.campos.os_atendimento; delete st.campos.os_estado; delete st.campos.os_contrato; delete st.campos.os_agendada; delete st.campos.os_periodo_confirmado; const marcados = st.checks[st.tela]; if (marcados && ['s17', 's76'].includes(st.tela)) { marcados[2] = false; const check = app.querySelector('[data-acao="check"][data-i="2"]'); if (check) check.checked = false; } }
        const painel = app.querySelector('.painel-abrir-os');
        if (painel) painel.outerHTML = painelAbrirOs();
        if (st.tela === 's52') atualizarMudanca();
      }
      if (el.dataset.id === 'os_janela' && st.campos.os_agendada && st.campos.os_periodo_confirmado !== el.value) {
        st.campos.os_agendada = false; delete st.campos.os_periodo_confirmado;
        if (['s17', 's76'].includes(st.tela) && st.checks[st.tela]) st.checks[st.tela][2] = false;
        const check = app.querySelector('[data-acao="check"][data-i="2"]'); if (check) check.checked = false;
        const painel = app.querySelector('.painel-abrir-os');
        if (painel) painel.outerHTML = painelAbrirOs();
      }
      if (el.dataset.id.startsWith('canc_')) atualizarCancelamento();
      if (el.dataset.id.startsWith('cob_')) atualizarCompromisso();
      if (el.dataset.id.startsWith('neg_')) atualizarAcordo(el.dataset.id);
      if (['me_cep', 'vd_cep', 'me_mapa', 'vd_mapa'].includes(el.dataset.id)) limparCobertura(el.dataset.id);
      if (el.dataset.id.startsWith('vd_')) atualizarVenda();
      if (el.dataset.id.startsWith('pl_')) atualizarPlano();
      if (el.dataset.id.startsWith('cg_')) atualizarCongela();
      if (el.dataset.id === 'me_cidade') mostrarCidade();
      if (el.dataset.id.startsWith('ch_')) atualizarRodape();
      if (el.dataset.id.startsWith('tt_') || (el.dataset.id.startsWith('me_') && TELAS_TITULAR.includes(tela().tipo))) atualizarTitular();
      else if (el.dataset.id.startsWith('me_')) atualizarMudanca();
      if (el.dataset.id === 'opa_protocolo') { app.querySelector('.resumo-txt').textContent = textoResumo(); atualizarRodape(); mostrarOpa(); }
    }
    else if (acao === 'hist-filtro') { st.hist.filtro = el.value; app.querySelector('#lista-hist').innerHTML = listaHistorico(); } else if (acao === 'aut-confirma') st.aut.confirma = el.value;
    else if (acao === 'onu-filtro') { st.lista.filtro = el.value; desenharOnus(); } else if (acao === 'aut-texto') {
      // Texto mudou: o que estava escolhido deixa de valer até buscar de novo
      if (el.dataset.id === 'login') {
        Object.assign(st.aut, { textoLogin: el.value, login: null, logins: null });
        digitandoLogin();
      }
      else {
        Object.assign(st.aut, { textoCaixa: el.value, caixa: null, ocupadas: null });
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

  // Lista do nome: Esc ou clique fora fecham
  document.addEventListener('mousedown', (ev) => { if (!ev.target.closest('.conta')) abrirConta(false); });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !app.querySelector('#lista-conta:not([hidden])')) return;
    abrirConta(false);
    app.querySelector('[data-acao="conta"]').focus();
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
    if (['entrar', 'primeiro-acesso', 'nova-senha'].includes(ev.target.dataset.acao)) { if (!entrada.enviando) enviarEntrada(ev.target); }
    else if (ev.target.dataset.acao === 'novo-usuario') criarUsuario(ev.target);
    else if (ev.target.dataset.acao === 'buscar') buscarCliente();
    else if (ev.target.dataset.acao === 'cobertura') consultarCobertura('local');
    else if (ev.target.dataset.acao === 'cobertura-cep') consultarCobertura('cep');
    else if (ev.target.dataset.acao === 'dash-filtrar') carregarDashboard(Object.fromEntries(new FormData(ev.target)));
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
    if (s) { s.textContent = dica; s.classList.toggle('ok', ok); }
  }

  // ---------- início ----------
  // Primeiro: quem está usando. Sem login, só a tela de entrar
  async function iniciar() {
    try {
      const r = await api('/api/eu');
      Object.assign(entrada, { primeiroAcesso: r.primeiroAcesso, daqui: r.daqui });
      if (r.usuario) { entrada.pronto = true; return await aposEntrar(r.usuario, false); }
    } catch (e) { entrada.erro = `Não consegui falar com o painel: ${e.message}`; }
    entrada.pronto = true;
    render();
  }
  render();
  iniciar();
})();
