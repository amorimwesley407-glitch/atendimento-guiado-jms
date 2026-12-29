const config = require('./env');
const servicos = require('./servicos');
const usuarios = require('./usuarios');
const { abrir } = require('./armazenamento');
const { dataIxc } = require('./agenda-os');
const { datasParaGravar } = require('./ixc');
const { tokenAtual } = require('./acesso-ixc');

const categorias = {
  suporte: ['161', 'Suporte técnico'], financeiro: ['162', 'Financeiro'],
  alteracao: ['163', 'Alteração / mudança'], cancelamento: ['164', 'Cancelamento'],
  comercial: ['165', 'Contratação'], informacoes: ['166', 'Informações / reclamação'],
  cobranca: ['167', 'Cobrança'], posvenda: ['168', 'Pós-venda'],
  instalacao: ['133', 'INSTALAÇÃO/VERIFICAÇÃO DE ASSINATURA'],
};
const erro = (mensagem, status = 400) => Object.assign(new Error(mensagem), { status });
const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const idValido = (v) => /^[1-9]\d{0,14}$/.test(String(v || ''));

function situacao() {
  return { habilitada: !config.usarIxc, simulada: !config.usarIxc, mensagem: config.usarIxc ? 'Registro automático no IXC aguardando validação da configuração de escrita.' : '' };
}
function validar(atendimento) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(String(atendimento || ''))) throw erro('Identificador de atendimento inválido.');
  return String(atendimento);
}
function buscar(atendimento, contrato) {
  const r = abrir().prepare('SELECT dados FROM tickets_guiados WHERE modo=? AND atendimento=? AND contrato=?').get(config.modo, validar(atendimento), contrato);
  return r ? JSON.parse(r.dados) : null;
}
function salvar(r) {
  abrir().prepare(`INSERT INTO tickets_guiados(modo,atendimento,contrato,ticket_id,dados) VALUES(?,?,?,?,?)
    ON CONFLICT(modo,atendimento,contrato) DO UPDATE SET dados=excluded.dados`).run(config.modo, r.atendimento, r.contrato, r.ticket.id, JSON.stringify(r));
  servicos.fonte.registrarAtendimentoSimulado(r.ticket);
  for (const os of r.os) {
    servicos.fonte.registrarOsSimulada(os);
    if (os.status === 'F') servicos.fonte.atualizarOsSimulada(os.id, { status: 'F', data_fechamento: os.data_fechamento });
  }
}
function publico(r) {
  return { id: r.ticket.id, protocolo: r.ticket.protocolo, categoria: r.categoria, assunto: r.ticket.titulo, processo: r.categoria === 'instalacao' ? '4' : null, status: r.ticket.su_status, concluido: Boolean(r.concluido), simulada: true, os: r.os.map(o => ({ id: o.id, tarefa: o.id_wfl_tarefa, status: o.status })) };
}
async function contratoValidado(contrato, token) {
  usuarios.exigirConsulta(token, 'contrato', contrato);
  const c = (await servicos.fonte.listar('cliente_contrato', { query: contrato, oper: '=', rp: 1 })).registros[0];
  if (!c || String(c.id) !== contrato) throw erro('Contrato não encontrado.', 404);
  usuarios.exigirConsulta(token, 'contrato', contrato, c.id_cliente);
  return c;
}
function exigirSimulacao() {
  if (config.usarIxc) throw erro(situacao().mensagem, 403);
}
function osProcesso(r, tarefa) {
  const assinatura = tarefa === '15';
  return { id: String(Number(r.ticket.id) * 10 + (assinatura ? 1 : 2)), id_ticket: r.ticket.id, id_cliente: r.ticket.id_cliente, id_contrato_kit: r.contrato, id_login: r.ticket.id_login, id_assunto: assinatura ? '133' : '134', id_wfl_tarefa: tarefa, status: 'A', mensagem: assinatura ? 'Verificação de assinatura' : 'Instalação fibra', data_abertura: dataIxc() };
}
async function criar(contrato, corpo, usuario, token) {
  exigirSimulacao();
  const atendimento = validar(corpo.atendimento);
  if (corpo.confirmado !== true || !Object.hasOwn(categorias, corpo.categoria)) throw erro('Confirme o motivo do atendimento.');
  const c = await contratoValidado(contrato, token);
  const logins = (await servicos.fonte.listar('radusuarios', { qtype: 'radusuarios.id_contrato', query: contrato, oper: '=', rp: 100 })).registros.filter(l => l.ativo !== 'N' && String(l.id_cliente) === String(c.id_cliente));
  const anterior = buscar(atendimento, contrato);
  if (anterior) {
    if (anterior.categoria !== corpo.categoria && [anterior.categoria, corpo.categoria].includes('instalacao')) throw erro('Inicie um novo atendimento para mudar de processo de instalação.', 409);
    return publico(anterior);
  }
  const outro = abrir().prepare('SELECT 1 FROM tickets_guiados WHERE modo=? AND atendimento=?').get(config.modo, atendimento);
  if (outro) throw erro('Este atendimento já está vinculado a outro contrato.', 409);
  const instalacao = corpo.categoria === 'instalacao';
  if (instalacao && logins.length !== 1) throw erro('A instalação simulada exige um único login no contrato.');
  const [assunto, titulo] = categorias[corpo.categoria];
  const id = String(abrir().prepare("SELECT COALESCE(MAX(CAST(ticket_id AS INTEGER)),600000)+1 AS id FROM tickets_guiados WHERE modo='mock'").get().id);
  const ticket = { id, protocolo: `SIM-${id}`, id_cliente: String(c.id_cliente), id_contrato: contrato, id_login: logins.length === 1 ? String(logins[0].id) : '0', id_assunto: assunto, titulo, id_wfl_processo: instalacao ? '4' : '0', su_status: 'EP', menssagem: texto(corpo.relato, 3500) || titulo, data_criacao: dataIxc(), data_ultima_alteracao: dataIxc() };
  const r = { atendimento, contrato, categoria: corpo.categoria, usuario: usuario.usuario, ticket, os: [] };
  if (instalacao) r.os.push(osProcesso(r, '15'));
  salvar(r);
  return publico(r);
}
async function confirmarAssinatura(contrato, corpo, token) {
  exigirSimulacao();
  await contratoValidado(contrato, token);
  const r = buscar(corpo.atendimento, contrato);
  if (!r || r.categoria !== 'instalacao' || corpo.confirmado !== true || r.concluido) throw erro('Confirme a verificação de assinatura de um atendimento de instalação aberto.');
  if (!r.os.some(o => o.id_wfl_tarefa === '16')) {
    Object.assign(r.os[0], { status: 'F', data_fechamento: dataIxc() });
    r.os.push(osProcesso(r, '16'));
    salvar(r);
  }
  return publico(r);
}
async function concluir(contrato, corpo, token) {
  exigirSimulacao();
  await contratoValidado(contrato, token);
  const r = buscar(corpo.atendimento, contrato);
  if (!r) throw erro('Atendimento IXC não encontrado.', 404);
  if (r.concluido) return publico(r);
  const resultado = texto(corpo.resultado, 100);
  if (!['Resolvido e confirmado', 'Pedido concluído', 'Encaminhado / agendado'].includes(resultado)) throw erro('Resultado inválido.');
  const os = (await servicos.fonte.listar('su_oss_chamado', { qtype: 'su_oss_chamado.id_ticket', query: r.ticket.id, oper: '=', rp: 100 })).registros;
  if (r.categoria === 'instalacao' && !os.some(o => o.id_wfl_tarefa === '16' && o.status === 'AG')) throw erro('Agende a OS de instalação antes de concluir.', 409);
  r.ticket.menssagem = `${r.ticket.menssagem}\n\nRegistro guiado:\n${texto(corpo.resumo, 12000)}\nResultado: ${resultado}${os.length ? `\nOS vinculadas: ${os.map(o => '#' + o.id).join(', ')}` : ''}`;
  r.ticket.su_status = r.categoria === 'instalacao' || resultado === 'Encaminhado / agendado' || os.some(o => o.status !== 'F') ? 'EP' : 'S';
  r.ticket.data_ultima_alteracao = dataIxc();
  r.concluido = true;
  salvar(r);
  return publico(r);
}
function restaurarSimulados() {
  if (config.usarIxc) return;
  for (const linha of abrir().prepare("SELECT dados FROM tickets_guiados WHERE modo='mock'").all()) {
    const r = JSON.parse(linha.dados);
    servicos.fonte.registrarAtendimentoSimulado(r.ticket);
    for (const os of r.os) servicos.fonte.registrarOsSimulada(os);
  }
}
function vinculo(atendimento, contrato) {
  const r = buscar(atendimento, contrato);
  return r ? { id: r.ticket.id, protocolo: r.ticket.protocolo || '', categoria: r.categoria, login: idValido(r.ticket.id_login) ? r.ticket.id_login : null, concluido: r.concluido } : null;
}
// Atendimento aberto junto com a OS, como a equipe faz no IXC: mesmo assunto e texto, em nome de quem abre.
// O número é guardado assim que o IXC responde: se a OS falhar, a próxima tentativa usa o mesmo atendimento
const ligaNaOs = () => !config.usarIxc || (config.os.atendimento === 'tela' && idValido(config.os.atendimentoSetor));
async function criarParaOs({ atendimento, contrato, idCliente, login, assunto, filial, mensagem, local }, usuario) {
  const base = { id_cliente: idCliente, id_contrato: contrato, id_login: login, id_assunto: assunto.id, titulo: texto(assunto.nome, 100), menssagem: mensagem, data_criacao: dataIxc() };
  const r = { atendimento: validar(atendimento), contrato, categoria: 'os', usuario: usuario.usuario, os: [] };
  if (!config.usarIxc) {
    const id = String(abrir().prepare("SELECT COALESCE(MAX(CAST(ticket_id AS INTEGER)),600000)+1 AS id FROM tickets_guiados WHERE modo='mock'").get().id);
    salvar({ ...r, ticket: { ...base, id, protocolo: `SIM-${id}`, id_wfl_processo: '0', su_status: 'EP', data_ultima_alteracao: dataIxc() } });
    return vinculo(atendimento, contrato);
  }
  // Quem gera o número é o IXC; sem ele o atendimento fica sem protocolo (330380, 2026-12-29). Nada foi gravado ainda: pode tentar de novo
  let gerado; let causa = '';
  try { gerado = await servicos.fonte.requisicao('gerar_protocolo_atendimento', {}, { metodo: 'POST' }); } catch (e) { causa = [e.message, e.detalhe].filter(Boolean).join(' — '); }
  const protocolo = /^\d{10,30}$/.test(String(gerado ?? '').trim()) ? String(gerado).trim() : '';
  if (!protocolo) throw Object.assign(new Error(`O IXC não gerou o protocolo do atendimento. ${causa || gerado?.message || ''}`), { recusado: true });
  const pedido = { ...base, protocolo, tipo: 'C', id_filial: filial, id_ticket_setor: config.os.atendimentoSetor, id_ticket_origem: 'I', id_usuarios: tokenAtual().split(':')[0], prioridade: 'M', ...Object.fromEntries(['origem_endereco', 'endereco', 'latitude', 'longitude'].filter((k) => local[k]).map((k) => [k, local[k]])), status: 'T', su_status: 'N' };
  const resposta = await servicos.fonte.requisicao('su_ticket', datasParaGravar(pedido), { metodo: 'POST' });
  if (resposta?.type === 'error') throw Object.assign(new Error(`Atendimento: ${resposta.message || 'recusado'}`), { recusado: true });
  const id = String(resposta?.id || '');
  if (!idValido(id)) throw new Error('O IXC respondeu sem o número do atendimento');
  const guardar = (ticket) => abrir().prepare(`INSERT INTO tickets_guiados(modo,atendimento,contrato,ticket_id,dados) VALUES(?,?,?,?,?)
    ON CONFLICT(modo,atendimento,contrato) DO UPDATE SET dados=excluded.dados`).run(config.modo, r.atendimento, contrato, id, JSON.stringify({ ...r, ticket }));
  guardar({ id, id_login: login, protocolo: '' });
  const lido = (await servicos.fonte.listar('su_ticket', { query: id, oper: '=', rp: 1 })).registros[0];
  if (!lido || String(lido.id) !== id || String(lido.id_cliente) !== idCliente || String(lido.id_contrato) !== contrato) throw new Error(`O atendimento ${id} não ficou como pedido no IXC`);
  guardar({ id, id_login: login, protocolo: texto(lido.protocolo, 40) });
  return vinculo(atendimento, contrato);
}
// A tela do IXC marca no atendimento que há OS aberta (OSAB) ou agendada (OSAG); pela API é preciso gravar
async function marcarOs(idTicket, agendada) {
  const status = agendada ? 'OSAG' : 'OSAB';
  const ler = async () => (await servicos.fonte.listar('su_ticket', { query: idTicket, oper: '=', rp: 1 })).registros[0];
  const atual = await ler();
  if (!atual || String(atual.id) !== String(idTicket)) throw new Error(`Atendimento ${idTicket} não encontrado`);
  if (atual.status === status || atual.su_status === 'S') return;
  const r = await servicos.fonte.requisicao(`su_ticket/${idTicket}`, datasParaGravar({ ...atual, status }), { metodo: 'PUT' });
  if (r?.type === 'error') throw new Error(r.message || 'recusado');
  if ((await ler())?.status !== status) throw new Error('A situação do atendimento não ficou como pedida');
}
module.exports = { marcarOs, ligaNaOs, criarParaOs, situacao, criar, confirmarAssinatura, concluir, restaurarSimulados, vinculo };
