// Abertura de OS confirmada pelo atendente. Escrita real depende da configuração explícita do IXC.
const config = require('./env');
const servicos = require('./servicos');
const usuarios = require('./usuarios');
const { abrir } = require('./armazenamento');
const agendaOs = require('./agenda-os');
const ticketsGuiados = require('./atendimentos-ixc');
const falhasOs = require('./falhas-os');
const { datasParaGravar } = require('./ixc');

const emCurso = new Set();
let travada = ''; // o IXC estragou uma data: ninguém grava OS até o administrador conferir e reiniciar o painel
const pausar = () => { travada = 'A gravação de OS foi pausada: o IXC mudou outras datas da OS. O administrador precisa conferir.'; };
// Datas que já estavam preenchidas e não faziam parte do pedido
const datasMudadas = (antes, depois, campos) => Object.keys(antes).filter((k) => !(k in campos) && k !== 'ultima_atualizacao' && /^(?!0000)\d{4}-\d{2}-\d{2}/.test(String(antes[k] ?? '')) && String(antes[k]) !== String(depois[k] ?? ''));
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const id = (v) => /^[1-9]\d{0,14}$/.test(String(v || '')) ? String(v) : '';
const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const agora = () => new Date().toISOString();
const causaDe = (e) => [e.message, e.detalhe].filter(Boolean).join(' — ');
// Quais campos o IXC guardou diferente do que foi pedido
const divergencias = (lida, pedido) => Object.entries(pedido).filter(([k, v]) => String(lida?.[k] ?? '') !== String(v ?? '')).map(([k, v]) => `${k}: pedido "${v}", no IXC "${lida?.[k] ?? ''}"`).join('; ');

function situacao() {
  if (!config.usarIxc) return { habilitada: true, agendaHabilitada: true, simulada: true };
  const c = config.os;
  if (travada) return { habilitada: false, agendaHabilitada: false, simulada: false, mensagem: travada };
  const habilitada = c.modo === 'tela' && Boolean(id(c.setor) && c.origemEndereco && c.prioridade && c.tipo && c.assuntos.length && c.tecnicos.length);
  return { habilitada, agendaHabilitada: habilitada && c.agendamento === 'campos', simulada: false, mensagem: habilitada ? '' : 'A abertura no IXC precisa ser configurada pelo administrador. Você pode registrar o número da OS criada manualmente.' };
}

function validarAtendimento(valor) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(String(valor || ''))) throw erro('Identificador do atendimento inválido.');
  return String(valor);
}

function buscarRegistro(atendimento, contrato) {
  const r = abrir().prepare('SELECT dados FROM aberturas_os WHERE modo=? AND atendimento=? AND contrato=?').get(config.modo, atendimento, contrato);
  return r ? JSON.parse(r.dados) : null;
}

function salvar(registro) {
  abrir().prepare(`INSERT INTO aberturas_os(modo,atendimento,contrato,estado,os_id,dados) VALUES(?,?,?,?,?,?)
    ON CONFLICT(modo,atendimento,contrato) DO UPDATE SET estado=excluded.estado,os_id=excluded.os_id,dados=excluded.dados`)
    .run(config.modo, registro.atendimento, registro.contrato, registro.estado, registro.osId || null, JSON.stringify(registro));
}

function publico(r) {
  if (!r) return null;
  const ag = r.osId && buscarAgenda(r.osId);
  const confirmado = ag?.estado === 'confirmada' ? ag : r.agendada ? r : null;
  return { estado: r.estado, osId: r.osId || null, idTecnico: confirmado?.tecnico || r.tecnico, quando: r.quando, simulada: !config.usarIxc, motivo: r.motivo || '', periodo: confirmado?.agendamento?.periodo || r.periodo || '', agendada: Boolean(confirmado), agendamento: confirmado?.agendamento || null, atendimentoIxc: r.atendimentoIxc || null };
}

function buscarAgenda(osId) {
  const r = abrir().prepare('SELECT dados FROM agendamentos_os WHERE modo=? AND os_id=?').get(config.modo, String(osId));
  return r ? JSON.parse(r.dados) : null;
}

function salvarAgenda(registro) {
  abrir().prepare(`INSERT INTO agendamentos_os(modo,os_id,estado,dados) VALUES(?,?,?,?)
    ON CONFLICT(modo,os_id) DO UPDATE SET estado=excluded.estado,dados=excluded.dados`).run(config.modo, registro.osId, registro.estado, JSON.stringify(registro));
}

async function dadosDoContrato(contrato, token) {
  usuarios.exigirConsulta(token, 'contrato', contrato);
  const r = await servicos.fonte.listar('cliente_contrato', { query: contrato, oper: '=', rp: 1 });
  const c = r.registros[0];
  if (!c || String(c.id) !== contrato) throw erro('Contrato não encontrado.', 404);
  usuarios.exigirConsulta(token, 'contrato', contrato, c.id_cliente);
  return c;
}

// A tela do IXC copia o endereço do cadastro para dentro da OS; pela API ele fica vazio se não for enviado (OS 142857).
// Mesmo formato da tela: "SP Osasco 06010-000 Centro - Rua das Flores, 120"
async function enderecoDaOs(contrato) {
  const doCliente = servicos.usaEnderecoDoCliente(contrato);
  const e = doCliente ? (await servicos.fonte.listar('cliente', { query: contrato.id_cliente, oper: '=', rp: 1 })).registros[0] : contrato;
  const v = (campo) => texto(e?.[campo], 300);
  const origem = { origem_endereco: doCliente ? config.os.origemEndereco || 'C' : 'CC' };
  if (!e || (doCliente && String(e.id) !== String(contrato.id_cliente)) || !v('endereco')) return origem;
  const cidade = id(e.cidade) && (await servicos.fonte.listar('cidade', { query: e.cidade, oper: '=', rp: 1 })).registros[0];
  const uf = id(cidade?.uf) && (await servicos.fonte.listar('uf', { query: cidade.uf, oper: '=', rp: 1 })).registros[0];
  const campos = {
    endereco: `${[uf?.sigla, cidade?.nome, v('cep'), v('bairro')].filter(Boolean).join(' ')} - ${[v('endereco'), v('numero')].filter(Boolean).join(', ')}`.replace(/^ - /, ''),
    id_cidade: id(e.cidade), id_condominio: id(e.id_condominio),
    ...Object.fromEntries(['bairro', 'complemento', 'referencia', 'latitude', 'longitude', 'bloco', 'apartamento'].map((k) => [k, v(k)])),
  };
  return { ...origem, ...Object.fromEntries(Object.entries(campos).filter(([, x]) => x)) };
}

async function lista(tabela, consulta) {
  const r = await servicos.fonte.listar(tabela, consulta);
  if (r.formato || r.total > r.registros.length || (r.totalInformado === false && r.registros.length >= consulta.rp)) throw erro(`Consulta incompleta de ${tabela}. Confira no IXC antes de abrir uma OS.`, 502);
  return r.registros;
}

async function opcoes(contrato, atendimento, token) {
  const c = await dadosDoContrato(contrato, token);
  const [logins, assuntos, tecnicos, abertas] = await Promise.all([
    lista('radusuarios', { qtype: 'radusuarios.id_contrato', query: contrato, oper: '=', rp: 100 }),
    lista('su_oss_assunto', { query: '1', oper: '>=', rp: 1000 }),
    lista('funcionarios', { query: '1', oper: '>=', rp: 1000 }),
    lista('su_oss_chamado', { qtype: 'su_oss_chamado.id_cliente', query: c.id_cliente, oper: '=', rp: 200, grid: [{ TB: 'su_oss_chamado.status', OP: '!=', P: 'F' }] }),
  ]);
  usuarios.exigirConsulta(token, 'contrato', contrato, c.id_cliente);
  const idsLogin = new Set(logins.filter((l) => l.ativo !== 'N' && id(l.id) && String(l.id_cliente) === String(c.id_cliente)).map((l) => String(l.id)));
  const doContrato = (o) => id(o.id_contrato_kit) ? String(o.id_contrato_kit) === contrato : idsLogin.has(String(o.id_login));
  const registro = publico(buscarRegistro(atendimento, contrato));
  if (registro?.osId) {
    const atual = abertas.find((o) => String(o.id) === registro.osId && doContrato(o));
    if (atual) {
      const agenda = ['AG', 'DS', 'EX', 'AS'].includes(atual.status) ? agendaOs.doRegistro(atual) : null;
      Object.assign(registro, { agendada: Boolean(agenda), agendamento: agenda, periodo: agenda?.periodo || registro.periodo, idTecnico: String(atual.id_tecnico || registro.idTecnico || '') });
    }
  }
  return {
    ...situacao(), ligaAtendimento: ticketsGuiados.ligaNaOs(), ativo: c.status === 'A', idCliente: String(c.id_cliente), filial: id(c.id_filial) || id(config.os.filial),
    logins: logins.filter((l) => idsLogin.has(String(l.id))).map((l) => ({ id: String(l.id), nome: l.login })),
    assuntos: assuntos.filter((a) => (config.usarIxc || a.tipo !== 'A') && a.ativo !== 'N' && id(a.id) && (!config.usarIxc || config.os.assuntos.includes(String(a.id)))).map((a) => ({ id: String(a.id), nome: a.assunto || `Assunto #${a.id}` })),
    tecnicos: tecnicos.filter((t) => t.ativo !== 'N' && id(t.id) && (!config.usarIxc || config.os.tecnicos.includes(String(t.id)))).map((t) => ({ id: String(t.id), nome: t.funcionario || `Responsável #${t.id}` })),
    abertas: abertas.map((o) => ({ id: String(o.id), idLogin: String(o.id_login || ''), idAssunto: String(o.id_assunto || ''), idTecnico: String(o.id_tecnico || ''), status: o.status, agendamento: o.status === 'AG' ? agendaOs.doRegistro(o) : null, doContrato: doContrato(o), assunto: assuntos.find((a) => String(a.id) === String(o.id_assunto))?.assunto || `Assunto #${o.id_assunto}` })),
    registro,
  };
}

function simular(registro, payload) {
  const osId = String(abrir().prepare("SELECT COALESCE(MAX(CAST(os_id AS INTEGER)), 800000) + 1 AS id FROM aberturas_os WHERE modo='mock' AND os_id IS NOT NULL").get().id);
  const os = { ...payload, id: osId, data_abertura: agendaOs.dataIxc() };
  const final = { ...registro, estado: 'confirmada', osId, agendada: Boolean(registro.agendamento), osSimulada: os };
  salvar(final);
  servicos.fonte.registrarOsSimulada(os);
  return publico(final);
}

function restaurarSimuladas() {
  if (config.usarIxc) return;
  const linhas = abrir().prepare("SELECT dados FROM aberturas_os WHERE modo='mock' AND estado='confirmada'").all();
  for (const linha of linhas) {
    const os = JSON.parse(linha.dados).osSimulada;
    if (os) servicos.fonte.registrarOsSimulada(os);
  }
  const agendadas = abrir().prepare("SELECT dados FROM agendamentos_os WHERE modo='mock' AND estado='confirmada'").all();
  for (const linha of agendadas) {
    const r = JSON.parse(linha.dados);
    servicos.fonte.atualizarOsSimulada(r.osId, agendaOs.campos(r.agendamento, r.tecnico));
  }
}

async function disponibilidade(contrato, corpo, token) {
  validarAtendimento(corpo.atendimento);
  const c = await dadosDoContrato(contrato, token);
  const tecnico = id(corpo.tecnico);
  if (!tecnico || (config.usarIxc && !config.os.tecnicos.includes(tecnico))) throw erro('Escolha um responsável elegível.');
  const profissional = (await servicos.fonte.listar('funcionarios', { query: tecnico, oper: '=', rp: 1 })).registros[0];
  if (!profissional || String(profissional.id) !== tecnico || profissional.ativo === 'N') throw erro('Responsável não encontrado ou inativo.');
  const dia = String(corpo.dia || '');
  if (!agendaOs.diaValido(dia)) throw erro('Escolha uma data válida.');
  const intervaloValido = Boolean(corpo.horaInicio && corpo.horaFim);
  const agenda = intervaloValido ? agendaOs.normalizar(corpo, true) : { dia, dataInicio: `${dia} 00:00:00`, dataFim: `${dia} 23:59:59` };
  let excluirId = '';
  if (id(corpo.osId)) {
    const os = (await servicos.fonte.listar('su_oss_chamado', { query: corpo.osId, oper: '=', rp: 1 })).registros[0];
    if (os && String(os.id) === String(corpo.osId) && String(os.id_cliente) === String(c.id_cliente)) {
      if (String(os.id_contrato_kit) === contrato) excluirId = String(os.id);
      else if (!id(os.id_contrato_kit) && id(os.id_login)) {
        const l = (await servicos.fonte.listar('radusuarios', { query: os.id_login, oper: '=', rp: 1 })).registros[0];
        if (l && String(l.id_contrato) === contrato && String(l.id_cliente) === String(c.id_cliente)) excluirId = String(os.id);
      }
    }
  }
  const consulta = await agendaOs.consultar(tecnico, agenda, excluirId);
  usuarios.exigirConsulta(token, 'contrato', contrato, c.id_cliente);
  return { ...consulta, conflitos: intervaloValido ? consulta.conflitos : [], intervaloValido };
}

// Só um detalhe do atendimento: se falhar, a OS vale do mesmo jeito
async function marcarAtendimento(idTicket, agendada, anotar) {
  if (!id(idTicket) || !ticketsGuiados.ligaNaOs()) return;
  try { await ticketsGuiados.marcarOs(String(idTicket), agendada); } catch (e) { anotar('situação do atendimento', causaDe(e)); }
}

async function agendarOs(contrato, corpo, usuario, token) {
  usuarios.exigirConsulta(token, 'contrato', contrato);
  if (corpo.confirmado !== true) throw erro('Confirme os dados do agendamento.');
  if (!situacao().agendaHabilitada) throw erro(travada || 'O agendamento real precisa ser habilitado e validado no IXC.', 403);
  const atendimento = validarAtendimento(corpo.atendimento);
  const osId = id(corpo.osId);
  const agenda = agendaOs.normalizar(corpo, true);
  const dados = await opcoes(contrato, atendimento, token);
  const tecnico = dados.tecnicos.find((t) => t.id === id(corpo.tecnico));
  const osCliente = dados.abertas.find((o) => o.id === osId && o.doContrato);
  if (!tecnico || !osCliente || !dados.ativo) throw erro('OS, contrato ou responsável inválido para o agendamento.');
  const chaveOs = `agendamento:${osId}`;
  if (emCurso.has(chaveOs)) throw erro('Já existe um agendamento em andamento para esta OS.', 409);
  emCurso.add(chaveOs);
  let liberar = null;
  try {
    liberar = agendaOs.reservar(tecnico.id, agenda);
    const r = await servicos.fonte.listar('su_oss_chamado', { query: osId, oper: '=', rp: 1 });
    const atual = r.registros[0];
    if (!atual || String(atual.id) !== osId || String(atual.id_cliente) !== dados.idCliente || !(id(atual.id_contrato_kit) ? String(atual.id_contrato_kit) === contrato : dados.logins.some((l) => l.id === String(atual.id_login)))) throw erro('A OS não pertence ao contrato selecionado.');
    const existente = agendaOs.doRegistro(atual);
    // Remarcar: só se o horário ainda for o que a pessoa viu na tela
    const remarcar = corpo.remarcarDe && atual.status === 'AG' && existente;
    if (remarcar && corpo.remarcarDe !== existente.dataInicio) throw erro('O horário desta OS mudou no IXC. Feche esta janela e confira o agendamento atual.', 409);
    if (atual.status === 'AG' && existente && !remarcar) return { estado: 'existente', osId, agendada: true, agendamento: existente, idTecnico: String(atual.id_tecnico), periodo: existente.periodo, motivo: 'A OS já tem agendamento. Confira o horário registrado antes de informar o cliente.' };
    if (!remarcar && !['A', 'RAG'].includes(atual.status)) throw erro('O status atual da OS não permite agendá-la por este roteiro. Confira no IXC.', 409);
    const anterior = buscarAgenda(osId);
    if (anterior && ['pendente', 'incerta'].includes(anterior.estado)) throw erro('Existe um agendamento anterior ainda não confirmado. Confira a OS no IXC.', 409);
    const consulta = await agendaOs.consultar(tecnico.id, agenda, osId);
    if (consulta.conflitos.length) throw erro('O horário conflita com outra OS do técnico. Escolha um período disponível.', 409);
    usuarios.exigirConsulta(token, 'contrato', contrato, dados.idCliente);
    const registro = { osId, atendimento, contrato, tecnico: tecnico.id, agendamento: agenda, usuario: usuario.usuario, quando: agora(), estado: 'pendente' };
    const campos = agendaOs.campos(agenda, tecnico.id);
    if (!config.usarIxc) {
      salvarAgenda({ ...registro, estado: 'confirmada' });
      servicos.fonte.atualizarOsSimulada(osId, campos);
      return { estado: 'confirmada', osId, agendada: true, agendamento: agenda, idTecnico: tecnico.id, periodo: agenda.periodo };
    }
    salvarAgenda(registro);
    const anotar = (estado, causa) => falhasOs.registrar({ acao: 'agendar', estado, contrato, osId, usuario: usuario.usuario, causa });
    try {
      // Mesmo efeito de arrastar na tela "Agendamento de serviço". Editar a OS (PUT) responde sucesso e não muda o horário (OS 142828, 2026-12-29)
      const pedido = { id_chamado: osId, id_tecnico: tecnico.id, data_agendamento: agenda.dataInicio, data_agendamento_final: agenda.dataFim, status: 'AG', mensagem: `${remarcar ? 'Remarcado' : 'Agendado'} pelo painel de atendimento por ${usuario.nome || usuario.usuario}.` };
      const resposta = await servicos.fonte.requisicao('su_oss_chamado_reagendar', datasParaGravar(pedido), { metodo: 'POST' });
      if (resposta?.type === 'error') { salvarAgenda({ ...registro, estado: 'recusada' }); anotar('recusada', resposta.message); throw erro('O IXC recusou o agendamento. Confira os dados.'); }
      const leitura = (await servicos.fonte.listar('su_oss_chamado', { query: osId, oper: '=', rp: 1 })).registros[0];
      if (!leitura || String(leitura.id) !== osId || String(leitura.id_cliente) !== dados.idCliente || !agendaOs.confere(leitura, agenda, tecnico.id)) throw new Error(leitura ? `O IXC não guardou o agendamento como pedido. ${divergencias(leitura, { id: osId, id_cliente: dados.idCliente, ...campos })}` : 'A OS não foi encontrada na releitura');
      const estragadas = datasMudadas(atual, leitura, campos);
      if (estragadas.length) { pausar(); throw new Error(`O IXC mudou outras datas da OS: ${estragadas.join(', ')}`); }
      salvarAgenda({ ...registro, estado: 'confirmada' });
      if (!remarcar) await marcarAtendimento(leitura.id_ticket, true, anotar);
      return { estado: 'confirmada', osId, agendada: true, agendamento: agenda, idTecnico: tecnico.id, periodo: agenda.periodo };
    } catch (e) {
      if (buscarAgenda(osId)?.estado === 'recusada') throw e;
      salvarAgenda({ ...registro, estado: 'incerta' });
      anotar('incerta', causaDe(e));
      return { estado: 'incerta', osId, agendada: false, motivo: 'O agendamento não foi confirmado pelo IXC. Confira a OS antes de tentar novamente.' };
    }
  } finally { if (liberar) liberar(); emCurso.delete(chaveOs); }
}

async function abrirOs(contrato, corpo, usuario, token) {
  usuarios.exigirConsulta(token, 'contrato', contrato);
  if (corpo.confirmado !== true) throw erro('Confirme os dados da OS antes de abrir.');
  const atendimento = validarAtendimento(corpo.atendimento);
  const anterior = buscarRegistro(atendimento, contrato);
  let ticket = ticketsGuiados.vinculo(atendimento, contrato);
  if (ticket?.categoria === 'instalacao') throw erro('A OS de instalação é gerada pelo processo de instalação.');
  if (ticket?.concluido) throw erro('Este atendimento já foi concluído.');
  if (anterior && anterior.estado !== 'recusada') return publico(anterior);
  const situ = situacao();
  if (!situ.habilitada) throw erro(situ.mensagem, 403);
  const agendamento = agendaOs.normalizar(corpo);
  if (agendamento && !situ.agendaHabilitada) throw erro('O agendamento real precisa ser habilitado e validado no IXC.', 403);
  const chave = `${contrato}:${id(corpo.login)}:${id(corpo.assunto)}`;
  if (emCurso.has(chave)) throw erro('Uma abertura para este login e assunto está em andamento. Aguarde e consulte novamente.', 409);
  emCurso.add(chave);
  let liberarAgenda = null;
  try {
    const dados = await opcoes(contrato, atendimento, token);
    if (!dados.ativo) throw erro('O contrato precisa estar ativo para abrir a OS.');
    const login = dados.logins.find((l) => l.id === id(corpo.login));
    if (ticket?.login && ticket.login !== login?.id) throw erro('O login deve corresponder ao atendimento vinculado.');
    const assunto = dados.assuntos.find((a) => a.id === id(corpo.assunto));
    const tecnico = dados.tecnicos.find((t) => t.id === id(corpo.tecnico));
    const relato = texto(corpo.relato, 3500);
    const periodo = agendamento?.periodo || texto(corpo.periodo, 120);
    const opa = texto(corpo.protocoloOpa, 60);
    if (!/^[\w./-]{0,40}$/.test(opa)) throw erro('Confira o protocolo do Opa: use só letras, números, ponto, barra e traço.');
    if (!login || !assunto || !tecnico || !relato || !periodo) throw erro('Confira login, assunto, responsável, período e relato.');
    if (config.usarIxc && !dados.filial) throw erro('Filial do contrato não configurada. Confira no IXC.');
    const atual = buscarRegistro(atendimento, contrato);
    if (atual && atual.estado !== 'recusada') return publico(atual);
    const incertas = abrir().prepare("SELECT dados FROM aberturas_os WHERE modo=? AND contrato=? AND estado IN ('pendente','incerta')").all(config.modo, contrato);
    if (incertas.some((x) => { const r = JSON.parse(x.dados); return r.login === login.id && r.assunto === assunto.id; })) throw erro('Há uma tentativa de abertura ainda não confirmada para este login e assunto. Confira as OS no IXC.', 409);
    const duplicada = dados.abertas.find((o) => o.doContrato && o.idAssunto === assunto.id && (!o.idLogin || o.idLogin === '0' || o.idLogin === login.id));
    if (duplicada) {
      if (duplicada.agendamento) return { estado: 'existente', osId: duplicada.id, agendada: true, idTecnico: duplicada.idTecnico, agendamento: duplicada.agendamento, periodo: duplicada.agendamento.periodo, motivo: 'Já existe uma OS agendada para esse assunto neste login. Confira o horário registrado.' };
      if (agendamento && ['A', 'RAG'].includes(duplicada.status)) return await agendarOs(contrato, { ...corpo, osId: duplicada.id }, usuario, token);
      return { estado: 'existente', osId: duplicada.id, agendada: false, periodo, motivo: 'Já existe uma OS aberta com o mesmo assunto neste login. Utilize esse número e confira o agendamento.' };
    }
    if (agendamento) {
      liberarAgenda = agendaOs.reservar(tecnico.id, agendamento);
      const consulta = await agendaOs.consultar(tecnico.id, agendamento);
      if (consulta.conflitos.length) throw erro('O horário conflita com outra OS do técnico. Escolha um período disponível.', 409);
    }
    const registro = { atendimento, contrato, login: login.id, assunto: assunto.id, tecnico: tecnico.id, idCliente: dados.idCliente, usuario: usuario.usuario, quando: agora(), periodo, agendamento, estado: 'pendente' };
    const marcador = `[JMS:${atendimento}:${contrato}]`;
    const local = await enderecoDaOs(await dadosDoContrato(contrato, token));
    const mensagem = `${marcador}\n${relato}\nPeríodo combinado: ${periodo}${opa ? `\nProtocolo Opa: ${opa}` : ''}`;
    const payload = { ...local, id_cliente: dados.idCliente, id_contrato_kit: contrato, id_login: login.id, id_assunto: assunto.id, id_tecnico: tecnico.id, status: 'A', mensagem, data_abertura: agendaOs.dataIxc(), ...(agendamento ? agendaOs.campos(agendamento, tecnico.id) : {}) };
    usuarios.exigirConsulta(token, 'contrato', contrato, dados.idCliente);
    const registroConcorrente = buscarRegistro(atendimento, contrato);
    if (registroConcorrente && registroConcorrente.estado !== 'recusada') return publico(registroConcorrente);
    const ligar = async () => {
      if (!ticket && ticketsGuiados.ligaNaOs()) ticket = await ticketsGuiados.criarParaOs({ atendimento, contrato, idCliente: dados.idCliente, login: login.id, assunto, filial: dados.filial, mensagem, local }, usuario);
      if (!ticket) return;
      payload.id_ticket = ticket.id;
      registro.atendimentoIxc = { id: ticket.id, protocolo: ticket.protocolo };
    };
    if (!config.usarIxc) { await ligar(); return simular(registro, payload); }
    salvar(registro); // A tentativa é persistida antes de qualquer gravação externa.
    const anotar = (estado, causa, osId) => falhasOs.registrar({ acao: 'abrir', estado, contrato, osId, usuario: usuario.usuario, causa });
    let osId = '';
    try {
      try { await ligar(); } catch (e) {
        // A OS ainda não foi pedida: sem o atendimento, ela não é aberta
        const parou = { ...registro, estado: e.recusado ? 'recusada' : 'incerta', motivo: e.recusado ? 'O IXC recusou o atendimento, e a OS não foi aberta. Fale com o administrador.' : 'O atendimento não foi confirmado pelo IXC, e a OS não foi aberta. Confira os atendimentos do cliente no IXC antes de continuar.' };
        salvar(parou); anotar(parou.estado, causaDe(e)); return publico(parou);
      }
      const c = config.os;
      const resposta = await servicos.fonte.requisicao('su_oss_chamado', datasParaGravar({ ...payload, id_filial: dados.filial, setor: c.setor, prioridade: c.prioridade, tipo: c.tipo }), { metodo: 'POST' });
      if (resposta?.type === 'error') {
        const recusada = { ...registro, estado: 'recusada', motivo: 'O IXC recusou a OS. Confira o assunto e a configuração antes de tentar novamente.' };
        salvar(recusada); anotar('recusada', resposta.message); return publico(recusada);
      }
      osId = id(resposta?.id || resposta?.id_os);
      if (!osId) throw new Error(`O IXC respondeu sem o número da OS: ${typeof resposta === 'string' ? resposta : JSON.stringify(resposta)}`);
      const leitura = osId && (await servicos.fonte.listar('su_oss_chamado', { query: osId, oper: '=', rp: 1 })).registros[0];
      if (!leitura || String(leitura.id) !== osId || String(leitura.id_cliente) !== dados.idCliente || String(leitura.id_login) !== login.id || String(leitura.id_contrato_kit) !== contrato) throw new Error(leitura ? `O IXC guardou a OS diferente do pedido. ${divergencias(leitura, { id: osId, id_cliente: dados.idCliente, id_login: login.id, id_contrato_kit: contrato })}` : 'A OS não foi encontrada na releitura');
      if (payload.id_ticket && String(leitura.id_ticket) !== String(payload.id_ticket)) { registro.atendimentoIxc = null; anotar('sem atendimento', `A OS foi criada, mas não ficou ligada ao atendimento. ${divergencias(leitura, { id_ticket: payload.id_ticket })}`, osId); }
      if (local.endereco && !String(leitura.endereco || '').trim()) anotar('sem endereço', 'A OS foi criada, mas o IXC não guardou o endereço', osId);
      // A hora pode ser a do IXC; o dia tem de ser o mesmo
      if (String(leitura.data_abertura ?? '').slice(0, 10) !== payload.data_abertura.slice(0, 10)) { pausar(); anotar('data errada', `A OS foi criada com a data de abertura errada. ${divergencias(leitura, { data_abertura: payload.data_abertura })}`, osId); }
      const agendada = Boolean(agendamento && agendaOs.confere(leitura, agendamento, tecnico.id));
      if (agendamento && !agendada) {
        salvarAgenda({ ...registro, osId, estado: 'incerta' });
        anotar('sem agendamento', `A OS foi criada, mas não com o horário pedido. ${divergencias(leitura, agendaOs.campos(agendamento, tecnico.id))}`, osId);
      }
      const final = { ...registro, estado: 'confirmada', osId, agendada, ...(agendamento && !agendada ? { motivo: 'OS criada, mas o agendamento não foi confirmado. Confira a OS no IXC.' } : {}) };
      salvar(final);
      if (registro.atendimentoIxc) await marcarAtendimento(registro.atendimentoIxc.id, agendada, (estado, causa) => anotar(estado, causa, osId));
      return publico(final);
    } catch (e) {
      anotar('incerta', causaDe(e), osId);
      const incerta = { ...registro, estado: 'incerta', motivo: 'O IXC pode ter recebido a solicitação. Confira as OS do cliente antes de informar o número manualmente.' };
      salvar(incerta); return publico(incerta);
    }
  } finally { if (liberarAgenda) liberarAgenda(); emCurso.delete(chave); }
}

module.exports = { opcoes, abrirOs, agendarOs, disponibilidade, validarAtendimento, restaurarSimuladas, situacao };
