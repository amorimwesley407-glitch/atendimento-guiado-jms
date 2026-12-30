// Atendimento Guiado JMS — servidor local (Node.js 22.13+, sem dependências).
// Uso: node server.js   →   http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./src/env');
const servicos = require('./src/servicos');
const opa = require('./src/opa');
const autorizar = require('./src/autorizar');
const usuarios = require('./src/usuarios');
const acesso = require('./src/acesso-ixc');
const permissoes = require('./src/permissoes-ixc');
const andamento = require('./src/andamento');
const incidentes = require('./src/incidentes');
const cobertura = require('./src/cobertura');
const endereco = require('./src/endereco');
const congelamento = require('./src/congelar');
const desbloqueio = require('./src/desbloqueio');
const ordens = require('./src/ordens');
const ticketsGuiados = require('./src/atendimentos-ixc');
const backup = require('./src/backup');
const falhasOs = require('./src/falhas-os');
const { validarFluxo, opcoesEstatisticas } = require('./src/validar-fluxo');

const PUBLICO = path.join(__dirname, 'public');
const INICIO = new Date().toLocaleString('pt-BR');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};
const COOKIE = 'jms_sessao';

// Tabelas que o modo de depuração pode listar (somente leitura)
const TABELAS_DEBUG = ['cliente', 'cliente_contrato', 'radusuarios', 'radpop_radio_cliente_fibra', 'radacct', 'fn_areceber', 'su_oss_chamado', 'su_oss_assunto', 'su_ticket'];

function json(res, status, dados, cabecalhos = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Ixc': servicos.ixcSemResposta() ? 'sem-resposta' : 'ok', ...cabecalhos });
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

const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

function estatisticaPermitida(entrada, opcoes) {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const permitido = (valor, lista) => lista.has(valor) ? valor : '';
  return { ...e, motivo: permitido(e.motivo, opcoes.motivo), produto: permitido(e.produto, opcoes.produto), ligacao: permitido(e.ligacao, opcoes.ligacao), avaliacao: e.avaliacao && { ...e.avaliacao, resultado: permitido(e.avaliacao.resultado, opcoes.avaliacao) } };
}

// ---------- rotas ----------
// [método, caminho, função, permissão]. Sem permissão: qualquer usuário logado.
// GET recebe (parâmetros da URL, partes do caminho, usuário); POST recebe (corpo, partes do caminho, usuário).
const rotas = [
  ['GET', /^\/api\/status$/, async (q, m, u, token) => ({
    modo: config.usarIxc ? 'ixc' : 'mock',
    ixcConfigurado: config.ixcConfigurado,
    debug: config.debugApi,
    iniciadoEm: INICIO,
    usuario: u,
    // Detalhes da instalação só para o administrador
    ...(usuarios.pode(u, 'admin') ? {
      ixcUrl: config.usarIxc ? config.ixcUrl : null,
      pid: process.pid,
      env: {
        arquivo: config.infoEnv.arquivo,
        encontrado: config.infoEnv.encontrado,
        modoLido: config.modo,
        chavesLidas: config.infoEnv.chavesLidas,
        ixcUrlPreenchido: Boolean(config.ixcUrl),
        chaveTokensPreenchida: acesso.chavePronta(),
        aviso: config.infoEnv.aviso,
      },
    } : {}),
    fluxo: validarFluxo(),
    emFinalizacao: config.emFinalizacao,
    gravacaoOnu: autorizar.situacao(u, token),
    gravacaoOs: ordens.situacao(),
    gravacaoEndereco: endereco.situacao(),
    gravacaoCongelamento: congelamento.situacao(),
    gravacaoDesbloqueio: desbloqueio.situacao(),
    gravacaoAtendimento: ticketsGuiados.situacao(),
    opa: opa.disponivel(),
  })],

  ['GET', /^\/api\/opa\/protocolo$/, async (q, m, u, token) => {
    if (q.get('cliente')) usuarios.exigirConsulta(token, 'cliente', q.get('cliente'));
    return opa.conferirProtocolo((q.get('protocolo') || '').trim(), q.get('cliente'));
  }],

  ['GET', /^\/api\/teste-conexao$/, async () => {
    const inicio = Date.now();
    const r = await servicos.fonte.listar('cliente', { qtype: 'cliente.id', query: '1', oper: '>=', rp: 1 });
    return { ok: true, modo: config.usarIxc ? 'ixc' : 'mock', totalClientes: r.total, tempoMs: Date.now() - inicio };
  }],

  ['GET', /^\/api\/clientes$/, async (q) => {
    const termo = q.get('busca') || '';
    if (termo.replace(/\D/g, '').length < 3) throw erro('Informe CPF/CNPJ ou número do contrato');
    return { clientes: (await servicos.buscarClientes(termo)).map(servicos.clienteParaIdentificacao) };
  }],

  ['POST', /^\/api\/clientes\/(\d+)\/identificar$/, async (corpo, m, u, token) => {
    if (corpo.confirmado !== true) throw erro('Confirme a identidade ou a consulta interna para continuar');
    const cliente = await servicos.clientePorId(m[1]);
    if (!cliente) throw erro('Cliente não encontrado', 404);
    const contratos = await servicos.contratosDoCliente(m[1]);
    usuarios.registrarConsulta(token, m[1], contratos);
    log(`Identificação confirmada por ${u.usuario} (${corpo.interna === true ? 'consulta interna' : 'atendimento'})`);
    return { cliente: servicos.mapCliente(cliente), contratos };
  }],
  ['POST', /^\/api\/clientes\/(\d+)\/revogar$/, async (corpo, m, u, token) => {
    usuarios.revogarConsulta(token, m[1]);
    return { ok: true };
  }],
  ['GET', /^\/api\/clientes\/(\d+)\/identificado$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'cliente', m[1]);
    const [cliente, contratos] = await Promise.all([servicos.clientePorId(m[1]), servicos.contratosDoCliente(m[1])]);
    if (!cliente) throw erro('Cliente não encontrado', 404);
    return { cliente: servicos.mapCliente(cliente), contratos };
  }],

  ['GET', /^\/api\/clientes\/(\d+)\/contratos$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'cliente', m[1]);
    return { contratos: await servicos.contratosDoCliente(m[1]) };
  }],

  ['GET', /^\/api\/clientes\/(\d+)\/os-finalizadas$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'cliente', m[1]);
    return servicos.osFinalizadasDoCliente(m[1]);
  }],

  ['GET', /^\/api\/contratos\/(\d+)\/resumo$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'contrato', m[1]);
    const resumo = await servicos.resumoDoContrato(m[1]);
    usuarios.exigirConsulta(token, 'contrato', m[1], resumo.contrato.idCliente);
    usuarios.registrarBoletos(token, m[1], resumo.financeiro);
    try { resumo.incidentes = resumo.conexao.length ? incidentes.doContrato(resumo.conexao) : []; }
    catch { resumo.incidentesAviso = 'Não foi possível consultar os incidentes registrados.'; }
    return resumo;
  }],

  ['GET', /^\/api\/contratos\/(\d+)\/financeiro$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'contrato', m[1]);
    const r = await servicos.fonte.listar('cliente_contrato', { query: m[1], oper: '=', rp: 1 });
    const contrato = r.registros[0];
    if (!contrato) throw erro('Contrato não encontrado', 404);
    usuarios.exigirConsulta(token, 'contrato', m[1], contrato.id_cliente);
    const financeiro = await servicos.financeiroDoContrato(m[1], contrato.id_cliente);
    usuarios.registrarBoletos(token, m[1], financeiro);
    return financeiro;
  }],

  ['POST', /^\/api\/contratos\/(\d+)\/atendimento\/abrir$/, async (c, m, u, token) => ticketsGuiados.criar(m[1], c, u, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/atendimento\/assinatura$/, async (c, m, u, token) => ticketsGuiados.confirmarAssinatura(m[1], c, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/atendimento\/concluir$/, async (c, m, u, token) => ticketsGuiados.concluir(m[1], c, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/endereco\/cidade$/, async (corpo, m, u, token) => endereco.conferirCidade(m[1], corpo, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/endereco\/conferir$/, async (corpo, m, u, token) => endereco.conferir(m[1], corpo, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/endereco\/trocar$/, async (corpo, m, u, token) => endereco.trocar(m[1], corpo, u, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/endereco\/desfazer$/, async (corpo, m, u, token) => endereco.desfazer(m[1], corpo, u, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/(congelar|religar)$/, async (corpo, m, u, token) => {
    const r = await congelamento[m[2]](m[1], corpo, u, token);
    log(`${m[2].toUpperCase()} contrato ${m[1]} por ${u.usuario}: ${r.estado}`);
    return r;
  }],
  ['POST', /^\/api\/contratos\/(\d+)\/desbloquear$/, async (corpo, m, u, token) => {
    const r = await desbloqueio.liberar(m[1], corpo, u, token);
    log(`DESBLOQUEIO contrato ${m[1]} por ${u.usuario}: ${r.estado}`);
    return r;
  }],
  ['GET', /^\/api\/contratos\/(\d+)\/os\/preparar$/, async (q, m, u, token) => ordens.opcoes(m[1], ordens.validarAtendimento(q.get('atendimento')), token)],
  ['POST', /^\/api\/contratos\/(\d+)\/os\/abrir$/, async (corpo, m, u, token) => ordens.abrirOs(m[1], corpo, u, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/os\/disponibilidade$/, async (corpo, m, u, token) => ordens.disponibilidade(m[1], corpo, token)],
  ['POST', /^\/api\/contratos\/(\d+)\/os\/agendar$/, async (corpo, m, u, token) => ordens.agendarOs(m[1], corpo, u, token)],

  ['GET', /^\/api\/os$/, async (q) => servicos.osEmAberto({
    status: q.get('status') || '', ordem: q.get('ordem') || 'asc', pagina: Number(q.get('pagina')) || 1,
  })],

  ['GET', /^\/api\/agenda$/, async (q) => {
    const dia = q.get('dia') || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(Date.parse(dia))) throw erro('Dia inválido');
    return servicos.agendaDoDia(dia);
  }],

  ['GET', /^\/api\/atendimentos$/, async (q) => servicos.atendimentosEmAberto({
    status: q.get('status') || '', ordem: q.get('ordem') || 'asc', pagina: Number(q.get('pagina')) || 1,
  })],

  ['GET', /^\/api\/onus$/, async (q) => servicos.onusNaoAutorizadas({ consultar: q.get('consultar') === '1' })],

  ['GET', /^\/api\/onus\/historico$/, async (q, m, u) => autorizar.historico(u)],

  ['GET', /^\/api\/onus\/conexao\/(\d+)$/, async (q, m) => servicos.conexaoDaOnu(m[1])],

  ['GET', /^\/api\/onus\/opcoes$/, async (q) => {
    const idOlt = q.get('olt') || '';
    const pon = q.get('pon') || '';
    if (!/^\d+$/.test(idOlt) || !/^[\d/-]{3,12}$/.test(pon)) throw erro('OLT ou PON não identificada');
    return servicos.opcoesAutorizacao({ idOlt, pon });
  }],

  ['GET', /^\/api\/caixas$/, async (q) => {
    const termo = (q.get('busca') || '').trim();
    if (!termo) throw erro('Digite o código ou o nome da caixa');
    return servicos.buscarCaixas(termo.slice(0, 60));
  }],

  ['GET', /^\/api\/caixas\/(\d+)\/portas$/, async (q, m) => servicos.portasOcupadas(m[1])],

  // POST para a localização do cliente não ficar em endereço de página nem em registro
  ['POST', /^\/api\/cobertura$/, async (corpo) => (corpo?.cep !== undefined ? cobertura.consultarCep(corpo.cep) : cobertura.consultar(corpo?.local))],

  ['GET', /^\/api\/logins$/, async (q) => {
    const termo = (q.get('busca') || '').trim();
    if (termo.length < 3) throw erro('Digite pelo menos 3 letras do login');
    return q.get('sugerir') ? servicos.sugerirLogins(termo.slice(0, 80)) : servicos.buscarLogins(termo.slice(0, 80));
  }],

  ['GET', /^\/api\/logins\/nomes$/, async (q) => {
    const ids = (q.get('ids') || '').split(',');
    if (ids.length > 100 || ids.some((x) => !/^[1-9]\d{0,9}$/.test(x))) throw erro('Logins inválidos');
    return { logins: await servicos.nomesDosLogins(ids) };
  }],

  ['GET', /^\/api\/logins\/(\d+)$/, async (q, m) => servicos.loginPorId(m[1])],

  ['GET', /^\/api\/boletos\/(\d+)\/pix$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'boleto', m[1]);
    return servicos.pixDoBoleto(m[1]);
  }],

  ['GET', /^\/api\/debug\/([a-z_]+)$/, async (q, m) => {
    if (!config.debugApi) throw erro('Modo de depuração desligado (DEBUG_API=false)', 403);
    const tabela = m[1];
    if (!TABELAS_DEBUG.includes(tabela)) throw erro('Tabela não permitida');
    const campo = q.get('campo') || 'id';
    return servicos.fonte.listar(tabela, {
      qtype: `${tabela}.${campo}`, query: q.get('valor') || '', oper: q.get('oper') || '=', rp: Math.min(Number(q.get('rp') || 5), 50),
    });
  }, 'admin'],

  // ---- Em andamento (retornos combinados; fica só no painel) ----
  ['GET', /^\/api\/clientes\/(\d+)\/historico$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'cliente', m[1]);
    const h = andamento.historicoDoCliente(m[1]);
    const nomes = new Map(usuarios.listar().map((x) => [x.usuario, x.nome]));
    return { ...h, itens: h.itens.map((x) => ({ ...x, atendente: nomes.get(x.usuario) || x.usuario })) };
  }],

  ['GET', /^\/api\/clientes\/(\d+)\/linha-tempo$/, async (q, m, u, token) => {
    usuarios.exigirConsulta(token, 'cliente', m[1]);
    const h = andamento.historicoDoCliente(m[1]);
    const nomes = new Map(usuarios.listar().map((x) => [x.usuario, x.nome]));
    const ixc = await servicos.eventosCliente(m[1]);
    usuarios.exigirConsulta(token, 'cliente', m[1]);
    return { ...h, itens: h.itens.map((x) => ({ ...x, atendente: nomes.get(x.usuario) || x.usuario })), ...ixc };
  }],

  ['GET', /^\/api\/incidentes$/, async (q, m, u) => ({ ...incidentes.estado(), podeGerenciar: usuarios.pode(u, 'incidentes') })],
  ['POST', /^\/api\/incidentes\/atualizar$/, async (corpo, m, u) => ({ ...(await incidentes.atualizar()), podeGerenciar: usuarios.pode(u, 'incidentes') })],
  ['POST', /^\/api\/incidentes\/confirmar$/, async (corpo, m, u) => incidentes.confirmar(corpo, u), 'incidentes'],
  ['POST', /^\/api\/incidentes\/([a-f0-9-]{36})\/encerrar$/, async (corpo, m, u) => incidentes.encerrar(m[1], corpo, u), 'incidentes'],

  ['GET', /^\/api\/andamento$/, async () => ({ ...andamento.listar(), equipe: usuarios.listar().filter((x) => x.ativo).map(({ usuario, nome, foto }) => ({ usuario, nome, foto })) })],

  ['GET', /^\/api\/dashboard$/, async (q) => {
    const usuario = q.get('usuario') || '';
    const equipe = usuarios.listar().map(({ usuario, nome, ativo }) => ({ usuario, nome, ativo }));
    if (usuario && !equipe.some((x) => x.usuario === usuario)) throw erro('Atendente inválido.');
    const dados = andamento.indicadores({ inicio: q.get('inicio') || undefined, fim: q.get('fim') || undefined, usuario });
    let osAbertas = null;
    try {
      const r = await servicos.fonte.listar('su_oss_chamado', { query: '1', oper: '>=', rp: 1, grid: [{ TB: 'su_oss_chamado.status', OP: '!=', P: 'F' }] });
      osAbertas = r.total;
    } catch { /* as métricas locais continuam disponíveis */ }
    return { ...dados, osAbertas, usuarios: equipe, atualizadoEm: new Date().toISOString() };
  }],

  ['POST', /^\/api\/andamento$/, async (corpo, m, u, token) => {
    if (corpo.contrato && !corpo.idCliente) throw erro('Contrato sem cliente identificado.');
    if (corpo.idCliente) usuarios.exigirConsulta(token, 'cliente', corpo.idCliente);
    if (corpo.contrato) usuarios.exigirConsulta(token, 'contrato', corpo.contrato, corpo.idCliente);
    if (Boolean(corpo.idCliente) !== Boolean(corpo.dados?.identidadeValidada)) throw erro('Confirme a identidade antes de guardar o cadastro.');
    return andamento.agendar({ ...corpo, estatistica: estatisticaPermitida(corpo.estatistica, opcoesEstatisticas()) }, u);
  }],

  ['POST', /^\/api\/andamento\/concluir$/, async (corpo, m, u, token) => {
    if (corpo.contrato && !corpo.idCliente) throw erro('Contrato sem cliente identificado.');
    if (corpo.idCliente) usuarios.exigirConsulta(token, 'cliente', corpo.idCliente);
    if (corpo.contrato) usuarios.exigirConsulta(token, 'contrato', corpo.contrato, corpo.idCliente);
    const opcoes = opcoesEstatisticas();
    if (!opcoes.resultado.has(corpo.resultado) && !andamento.RESULTADOS.includes(corpo.resultado)) throw erro('Escolha um resultado válido para o atendimento.');
    return andamento.concluir({ ...corpo, estatistica: estatisticaPermitida(corpo.estatistica, opcoes) }, u);
  }],

  ['POST', /^\/api\/andamento\/([a-f0-9]{16})\/(retomar|soltar|remarcar|passar|finalizar)$/, async (corpo, m, u, token) => {
    const [, id, acao] = m;
    if (acao === 'soltar') return andamento.soltar(id, u);
    if (acao === 'retomar') {
      const identificacao = andamento.identificacaoRetorno(id, corpo, u);
      if (!identificacao.idCliente) return andamento.retomar(id, corpo, u);
      const [cliente, contratos] = await Promise.all([servicos.clientePorId(identificacao.idCliente), servicos.contratosDoCliente(identificacao.idCliente)]);
      if (!cliente) throw erro('Cadastro do retorno não encontrado. Confira no IXC.', 404);
      const contrato = contratos.find((c) => String(c.id) === String(identificacao.contrato)) || null;
      if (identificacao.contrato && !contrato) throw erro('O contrato do retorno mudou. Confira no IXC.', 409);
      const retorno = andamento.retomar(id, corpo, u);
      if (String(retorno.idCliente) !== String(identificacao.idCliente) || String(retorno.contrato) !== String(identificacao.contrato)) {
        andamento.soltar(id, u);
        throw erro('O cadastro do retorno mudou. Abra novamente.', 409);
      }
      usuarios.registrarConsulta(token, identificacao.idCliente, contratos);
      return { ...retorno, dados: { ...retorno.dados, busca: '', cliente: servicos.mapCliente(cliente), contratos, contrato, identidadeValidada: true } };
    }
    if (acao !== 'passar') return andamento[acao](id, corpo, u);
    const para = usuarios.listar().find((x) => x.ativo && x.usuario === corpo.usuario);
    if (!para) throw erro('Escolha alguém da equipe que esteja ativo');
    return andamento.passar(id, para, u);
  }],

  // ---- Autorizar ONU (grava no IXC e na OLT) ----
  ['POST', /^\/api\/onus\/autorizar\/liberar$/, async (corpo, m, u, token) => {
    const g = await autorizar.liberar(corpo, u, token);
    log(`GRAVAÇÃO liberada por ${u.usuario}: ONU ${g.serial}, login ${g.login}`);
    return g;
  }, 'gravar'],

  ['POST', /^\/api\/onus\/autorizar\/sinal$/, async (corpo, m, u) => autorizar.sinal(corpo, u), 'gravar'],

  ['POST', /^\/api\/onus\/autorizar\/([123]|desautorizar|apagar|caixa)$/, async (corpo, m, u, token) => {
    const r = await autorizar.executar(m[1], corpo, u, token);
    log(`GRAVAÇÃO etapa ${m[1]} por ${u.usuario}: ${r.ok ? 'ok' : 'NÃO CONFIRMADA'} — ${r.mensagem}`);
    return r;
  }, 'gravar'],

  // ---- Conta e administração ----
  ['POST', /^\/api\/senha$/, async (corpo, m, u, token) => ({ usuario: usuarios.trocarSenha(u.usuario, corpo.atual, corpo.nova, token) })],

  ['POST', /^\/api\/perfil$/, async (corpo, m, u) => ({ usuario: usuarios.mudarPerfil(u.usuario, { nome: corpo.nome, foto: corpo.foto }) })],

  ['GET', /^\/api\/usuarios$/, async () => ({ usuarios: usuarios.listar(), perfis: usuarios.PERFIS, gravacao: autorizar.configuracao(), backup: backup.estado(), falhasOs: falhasOs.listar(), linhaChave: acesso.chavePronta() ? '' : acesso.linhaChave() }), 'admin'],

  ['POST', /^\/api\/usuarios$/, async (corpo, m, u) => {
    // Token ruim não deixa um usuário pela metade: testa antes de criar
    const token = corpo.tokenIxc ? usuarios.validarToken(corpo.tokenIxc, corpo.usuario) : '';
    const teste = token ? await permissoes.testar(token) : null;
    const r = usuarios.criar({ usuario: corpo.usuario, nome: corpo.nome, perfil: corpo.perfil });
    if (token) r.usuario = usuarios.guardarToken(r.usuario.usuario, token);
    log(`USUÁRIO ${r.usuario.usuario} criado por ${u.usuario} (${r.usuario.perfilNome}, ${token ? 'com' : 'sem'} token do IXC)`);
    return { ...r, teste };
  }, 'admin'],

  ['POST', /^\/api\/usuarios\/([a-z0-9._-]{1,30})\/token$/, async (corpo, m, u) => {
    if (corpo.remover === true) {
      log(`TOKEN DO IXC de ${m[1]} removido por ${u.usuario}`);
      return { usuario: usuarios.guardarToken(m[1], null) };
    }
    const token = usuarios.validarToken(corpo.token, m[1]);
    const teste = await permissoes.testar(token);
    const usuario = usuarios.guardarToken(m[1], token);
    log(`TOKEN DO IXC de ${m[1]} cadastrado por ${u.usuario}`);
    return { usuario, teste };
  }, 'admin'],

  ['POST', /^\/api\/usuarios\/([a-z0-9._-]{1,30})\/testar-token$/, async (corpo, m) => {
    const token = usuarios.tokenIxc(m[1]);
    if (!token) throw erro('Este usuário ainda não tem token do IXC.');
    return { teste: await permissoes.testar(token) };
  }, 'admin'],

  ['POST', /^\/api\/usuarios\/([a-z0-9._-]{1,30})$/, async (corpo, m, u) => {
    const mudancas = Object.fromEntries(['nome', 'perfil', 'ativo', 'redefinirSenha'].filter((k) => k in corpo).map((k) => [k, corpo[k]]));
    const r = usuarios.alterar(u, m[1], mudancas);
    if (!r.usuario.ativo || 'perfil' in mudancas) autorizar.esquecer(r.usuario); // liberação de gravação não sobrevive à mudança
    log(`USUÁRIO ${m[1]} alterado por ${u.usuario}: ${Object.keys(mudancas).join(', ')}`);
    return r;
  }, 'admin'],

  ['POST', /^\/api\/gravacao$/, async (corpo, m, u) => {
    const g = autorizar.pausar(corpo.pausada === true, u);
    log(`GRAVAÇÃO ${g.pausada ? 'PAUSADA' : 'retomada'} por ${u.usuario}`);
    return g;
  }, 'admin'],
];

// O que funciona sem token do IXC: a conta, os usuários e o que fica só no painel. O resto consulta ou grava no IXC
const SEM_IXC = /^\/api\/(status|senha|perfil|gravacao|dashboard|usuarios(\/.*)?|clientes\/\d+\/revogar|andamento(\/concluir|\/[a-f0-9]{16}\/(soltar|remarcar|passar|finalizar))?|incidentes(\/[a-f0-9-]{36}\/encerrar)?)$/;
const faltaToken = (u) => Object.assign(erro(usuarios.pode(u, 'admin') ? 'Falta o seu token do IXC. Clique no seu nome, abra Usuários e cadastre.' : 'Falta o seu token do IXC. Peça ao administrador para cadastrar.', 403), { semToken: true });

// ---------- proteção ----------
// Só responde pelos endereços conhecidos: um site que aponte o próprio nome para esta máquina é recusado
function hostPermitido(req) {
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  return config.hostsPermitidos.includes(host);
}

// POST só da própria página do painel. O cabeçalho próprio obriga o navegador a pedir permissão
// quando a origem é outro site, e o servidor nunca a concede.
function pedidoDoPainel(req) {
  const host = req.headers.host || '';
  return [`http://${host}`, `https://${host}`].includes(req.headers.origin) && req.headers['x-painel'] === '1';
}

// Pelo túnel da Cloudflare (ou outro intermediário), toda conexão chega de 127.0.0.1: estes cabeçalhos mostram que veio de fora
const veioDeFora = (req) => ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-proto', 'x-real-ip', 'forwarded'].some((h) => h in req.headers);
const doProprioComputador = (req) => !veioDeFora(req) && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
// Como o navegador chegou ao intermediário: 'https', 'http' ou '' (acesso direto, sem intermediário)
const protocoloDeFora = (req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();

function lerToken(req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`));
  return m ? m[1] : null;
}

// HttpOnly: o JavaScript da página não lê. SameSite=Strict: outro site não consegue usar
// Secure: com HTTPS, o navegador nunca manda a sessão por HTTP. No localhost não há HTTPS
const cookieSessao = (token, req) => `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${12 * 3600}${protocoloDeFora(req) === 'https' ? '; Secure' : ''}`;
const cookieApagado = `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;

function lerCorpo(req, maximo = 10000) {
  return new Promise((resolve, reject) => {
    let t = '';
    req.on('data', (c) => { t += c; if (t.length > maximo) { reject(erro('Pedido grande demais', 413)); req.destroy(); } });
    req.on('end', () => { try { const d = JSON.parse(t || '{}'); resolve(d && typeof d === 'object' ? d : {}); } catch { reject(erro('Pedido inválido')); } });
    req.on('error', reject);
  });
}

async function tratarApi(req, res, url) {
  if (!hostPermitido(req)) return json(res, 403, { erro: `Endereço "${req.headers.host}" não permitido. Acrescente-o em PAINEL_HOSTS no .env.` });
  if (req.method === 'POST' && !pedidoDoPainel(req)) return json(res, 403, { erro: 'Pedido recusado: não veio do painel' });
  const token = lerToken(req);
  const u = usuarios.daSessao(token);
  const rota = `${req.method} ${url.pathname}`;
  try {
    // ---- sem login ----
    if (rota === 'GET /api/eu') {
      return json(res, 200, { usuario: u, primeiroAcesso: !usuarios.existeAlgum(), daqui: doProprioComputador(req) });
    }
    if (rota === 'POST /api/entrar') {
      const c = await lerCorpo(req);
      try {
        const r = usuarios.entrar(c.usuario, c.senha);
        log(`ENTROU ${r.usuario.usuario}`);
        return json(res, 200, { usuario: r.usuario }, { 'Set-Cookie': cookieSessao(r.token, req) });
      } catch (e) {
        log(`LOGIN recusado para "${String(c.usuario || '').slice(0, 30)}": ${e.message}`);
        throw e;
      }
    }
    if (rota === 'POST /api/primeiro-acesso') {
      // Só no computador onde o painel roda: ninguém da rede vira administrador
      if (!doProprioComputador(req)) throw erro('O primeiro acesso só pode ser feito no computador onde o painel está rodando.', 403);
      const c = await lerCorpo(req);
      const r = usuarios.criarPrimeiro({ usuario: c.usuario, nome: c.nome, senha: c.senha });
      log(`PRIMEIRO ACESSO: administrador ${r.usuario.usuario} criado`);
      return json(res, 200, { usuario: r.usuario }, { 'Set-Cookie': cookieSessao(r.token, req) });
    }
    if (rota === 'POST /api/sair') {
      autorizar.esquecer(u, token);
      andamento.soltarDe(u);
      usuarios.sair(token);
      if (u) log(`SAIU ${u.usuario}`);
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieApagado });
    }

    // ---- com login ----
    if (!u) return json(res, 401, { erro: 'Sua sessão terminou. Entre de novo.', sessao: false }, token ? { 'Set-Cookie': cookieApagado } : {});
    if (u.trocarSenha && rota !== 'POST /api/senha') return json(res, 403, { erro: 'Troque a sua senha para continuar', trocarSenha: true });

    // Boleto em PDF (resposta binária)
    const mPdf = url.pathname.match(/^\/api\/boletos\/(\d+)\/pdf$/);
    if (req.method === 'GET' && mPdf) {
      if (!u.temToken) throw faltaToken(u);
      usuarios.exigirConsulta(token, 'boleto', mPdf[1]);
      const pdf = await servicos.pdfDoBoleto(mPdf[1]);
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="boleto-${mPdf[1]}.pdf"`, 'Cache-Control': 'no-store' });
      return res.end(pdf);
    }

    const mFoto = url.pathname.match(/^\/api\/fotos\/([a-z0-9._-]{1,30})$/);
    if (req.method === 'GET' && mFoto) {
      const foto = usuarios.fotoDe(mFoto[1]);
      if (!foto) return json(res, 404, { erro: 'Sem foto' });
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' });
      return res.end(foto);
    }

    for (const [metodo, padrao, fn, permissao] of rotas) {
      const m = url.pathname.match(padrao);
      if (!m || req.method !== metodo) continue;
      if (permissao && !usuarios.pode(u, permissao)) {
        const mensagensPermissao = { gravar: 'O seu perfil não grava ONU. Peça a alguém do Suporte/NOC.', incidentes: 'A confirmação e o encerramento de incidentes são feitos pelo Suporte/NOC ou Administrador.' };
        throw erro(mensagensPermissao[permissao] || 'Só o administrador pode fazer isso.', 403);
      }
      if (!u.temToken && !SEM_IXC.test(url.pathname)) throw faltaToken(u);
      const entrada = metodo === 'POST' ? await lerCorpo(req, ['/api/andamento', '/api/perfil'].includes(url.pathname) ? 100000 : undefined) : url.searchParams; // o ponto do atendimento e a foto são maiores
      return json(res, 200, await fn(entrada, m, u, token));
    }
    return json(res, 404, { erro: 'Rota não encontrada' });
  } catch (e) {
    if (e.status !== 401) log('ERRO', url.pathname, `HTTP ${e.status || 502}`);
    return json(res, e.status || 502, { erro: e.message, ...(e.identificacaoNecessaria ? { identificacaoNecessaria: true } : {}), ...(e.sessao === false ? { sessao: false } : {}), ...(e.semToken ? { semToken: true } : {}) });
  }
}

function servirArquivo(res, url) {
  let caminho;
  try { caminho = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end('Endereço inválido'); }
  if (caminho === '/') caminho = '/index.html';
  const arquivo = path.normalize(path.join(PUBLICO, caminho));
  const relativo = path.relative(PUBLICO, arquivo);
  if (relativo === '..' || relativo.startsWith(`..${path.sep}`) || path.isAbsolute(relativo)) { res.writeHead(403); return res.end(); }
  fs.readFile(arquivo, (err, dados) => {
    if (err) { res.writeHead(404); return res.end('Não encontrado'); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(dados);
  });
}

const servidor = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://painel'); } catch { res.writeHead(400); return res.end(); }
  // Pela internet, só HTTPS: a senha não pode passar aberta
  const protocolo = protocoloDeFora(req);
  if (protocolo === 'http') {
    if (!hostPermitido(req) || !['GET', 'HEAD'].includes(req.method)) return json(res, 403, { erro: 'Abra o painel pelo endereço com https://' });
    res.writeHead(308, { Location: `https://${req.headers.host}${url.pathname}${url.search}`, 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (protocolo === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (url.pathname.startsWith('/api/')) {
    const inicio = Date.now();
    res.on('finish', () => log(req.method, urlParaLog(url), res.statusCode, `${Date.now() - inicio}ms`));
    // Tudo o que este pedido fizer no IXC sai com o token de quem está logado
    const u = usuarios.daSessao(lerToken(req));
    return acesso.comToken(u ? usuarios.tokenIxc(u.usuario) : '', () => tratarApi(req, res, url));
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
  try { ticketsGuiados.restaurarSimulados(); ordens.restaurarSimuladas(); endereco.restaurarSimuladas(); } catch (e) { console.log('  AVISO: Não foi possível recuperar os registros simulados:', e.message); }
  console.log('');
  console.log('  Atendimento Guiado JMS');
  console.log(`  Painel:  http://localhost:${config.porta}`);
  console.log(`  Modo:    ${config.usarIxc ? 'IXC (dados reais) — ' + config.ixcUrl : 'MOCK (dados simulados)'}`);
  console.log(`  .env:    ${config.infoEnv.encontrado ? config.infoEnv.arquivo : 'NÃO ENCONTRADO'} · MODO lido = "${config.modo}"`);
  if (config.infoEnv.aviso) console.log(`  ATENÇÃO: ${config.infoEnv.aviso}`);
  if (config.usarIxc && !config.ixcConfigurado) {
    console.log('  ATENÇÃO: MODO=ixc mas IXC_URL não está preenchido no .env');
  }
  if (config.usarIxc && !acesso.chavePronta()) console.log('  ATENÇÃO: falta CHAVE_TOKENS no .env. A tela Usuários mostra a linha para copiar');
  if (config.tokensAntigos.length) console.log(`  AVISO:   ${config.tokensAntigos.join(', ')} não é mais usado: cada usuário tem o próprio token. Pode apagar do .env`);
  if (config.ixcIgnorarSsl) console.log('  ATENÇÃO: verificação de certificado SSL do IXC desligada (IXC_IGNORAR_SSL=true)');
  const ativos = usuarios.listar().filter((x) => x.ativo).length;
  const semToken = usuarios.listar().filter((x) => x.ativo && !x.temToken).length;
  if (semToken) console.log(`  ATENÇÃO: ${semToken} usuário(s) ativo(s) sem token do IXC não conseguem atender`);
  console.log(`  Usuários: ${usuarios.existeAlgum() ? `${ativos} ativo(s)` : 'nenhum — abra o painel NESTE computador para criar o administrador'}`);
  const g = autorizar.configuracao();
  console.log(`  Gravar:  ${g.modo === 'desligada' ? 'desligado (somente leitura)'
    : g.pausada ? 'PAUSADO pelo administrador'
      : g.teste ? `TESTE LIGADO — só a ONU ${g.teste.serial} com o login ${g.teste.login}`
        : 'Suporte/NOC e Administrador, liberando na tela, uma ONU por vez'}`);
  if (g.modo === 'teste' && !g.teste) console.log('  ATENÇÃO: GRAVACAO_ONU=teste sem ONU_TESTE_SERIAL e ONU_TESTE_LOGIN no .env. A gravação está bloqueada.');
  const fluxo = validarFluxo();
  if (fluxo.erros.length) {
    console.log(`  ERRO:    ${fluxo.erros.length} problema(s) em public/flows.js — o atendente vai travar nestes pontos:`);
    fluxo.erros.forEach((e) => console.log(`             - ${e}`));
  } else {
    console.log(`  Fluxo:   ${fluxo.telas} telas conferidas, sem erros`);
  }
  fluxo.avisos.forEach((a) => console.log(`  Aviso:   ${a}`));
  console.log('');
  backup.iniciar();
});
