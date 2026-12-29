const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

test('falhas de OS no IXC guardam a causa sem dados do cliente nem travar o atendimento', async (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-falhas-'));
  let aoGravar; // o que o IXC falso responde às gravações
  const os_ = [];
  const tabelas = {
    cliente_contrato: [{ id: '10', id_cliente: '1', id_filial: '1', status: 'A' }],
    radusuarios: [{ id: '30', id_cliente: '1', id_contrato: '10', login: 'teste', ativo: 'S' }],
    cliente: [{ id: '1', endereco: 'Rua das Flores', numero: '120', bairro: 'Centro', cep: '06010-000', cidade: '3653', complemento: 'Casa 2', referencia: '', latitude: '-23.5', longitude: '-46.7' }],
    cidade: [{ id: '3653', nome: 'Osasco', uf: '4' }], uf: [{ id: '4', sigla: 'SP' }], su_oss_assunto: [{ id: '5', assunto: 'Reparo' }], funcionarios: [{ id: '7', funcionario: 'Técnico' }], su_oss_chamado: os_,
  };
  // Como o IXC real: lê a data pela posição dd/mm/aaaa, venha como vier, e guarda aaaa-mm-dd
  const lerData = (s) => { const [d, h] = s.split(' '); const [a, m, x] = `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`.split('-').filter(Boolean).map(Number); return `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(x).padStart(2, '0')}${h ? ` ${h}` : ''}`; };
  let protocoloGerado = '20261229000000000500'; let aoAbrirAtendimento; let atendimentos = 0; tabelas.su_ticket = [];
  let enviado; let rota; const comoIxc = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, /^data_/.test(k) && v && !v.startsWith('0000') ? lerData(v) : v]));
  const ixc = http.createServer(async (req, res) => {
    let corpo = ''; for await (const c of req) corpo += c;
    const tabela = req.url.split('/')[3];
    const pedido = JSON.parse(corpo);
    if (tabela === 'gerar_protocolo_atendimento') return res.end(JSON.stringify(protocoloGerado));
    if (req.method === 'PUT' && tabela === 'su_ticket') { Object.assign(tabelas.su_ticket.find((x) => x.id === req.url.split('/')[4]), comoIxc(pedido)); return res.end(JSON.stringify({ type: 'success' })); }
    if (req.method !== 'GET' && tabela === 'su_ticket') { atendimentos++; const [status, r] = aoAbrirAtendimento(comoIxc(pedido), pedido); res.writeHead(status); return res.end(JSON.stringify(r)); }
    if (req.method !== 'GET') { enviado = pedido; rota = `${req.method} ${tabela}`;
      // O comando reagendar é o único que muda o horário de uma OS que já existe
      const { id_chamado: _, data_agendamento, data_agendamento_final, mensagem, ...resto } = comoIxc(pedido);
      const [status, r] = aoGravar(tabela === 'su_oss_chamado_reagendar' ? { ...resto, data_agenda: data_agendamento, data_agenda_final: data_agendamento_final } : comoIxc(pedido)); res.writeHead(status); return res.end(JSON.stringify(r)); }
    let registros = tabelas[tabela] || [];
    if (pedido.oper === '=') registros = registros.filter((x) => String(x[pedido.qtype.split('.')[1]]) === pedido.query);
    if (/data_agenda/.test(pedido.grid_param || '')) registros = [];
    res.end(JSON.stringify({ total: registros.length, registros }));
  });
  ixc.listen(0, '127.0.0.1'); await once(ixc, 'listening');
  fs.cpSync(path.join(__dirname, '../src'), path.join(raiz, 'src'), { recursive: true });
  fs.writeFileSync(path.join(raiz, '.env'), ['MODO=ixc', `IXC_URL=http://127.0.0.1:${ixc.address().port}`, 'IXC_TOKEN=1:x', 'GRAVACAO_OS=tela', 'IXC_OS_AGENDAMENTO=campos',
    'IXC_OS_SETOR=1', 'IXC_OS_FILIAL=1', 'IXC_OS_ORIGEM_ENDERECO=C', 'IXC_OS_PRIORIDADE=N', 'IXC_OS_TIPO=C', 'IXC_OS_ASSUNTOS=5', 'IXC_OS_TECNICOS=7'].join('\n'));
  const usuarios = require(path.join(raiz, 'src/usuarios.js'));
  const ordens = require(path.join(raiz, 'src/ordens.js'));
  const { comToken } = require(path.join(raiz, 'src/acesso-ixc.js'));
  for (const nome of ['abrirOs', 'agendarOs']) { const original = ordens[nome]; ordens[nome] = (...a) => comToken('1:y', () => original(...a)); }
  const falhas = require(path.join(raiz, 'src/falhas-os.js'));
  const armazenamento = require(path.join(raiz, 'src/armazenamento.js'));
  t.after(() => { armazenamento.fechar(); ixc.close(); ixc.closeAllConnections(); fs.rmSync(raiz, { recursive: true, force: true }); });
  const { token, usuario } = usuarios.criarPrimeiro({ usuario: 'ana', nome: 'Ana', senha: 'senhaboa123' });
  usuarios.registrarConsulta(token, '1', [{ id: '10' }]);
  const corpo = (atendimento) => ({ atendimento, confirmado: true, login: '30', assunto: '5', tecnico: '7', relato: 'Sem conexão', periodo: 'Amanhã de manhã' });
  const abrir = (a) => ordens.abrirOs('10', corpo(a), usuario, token);
  const limparTentativas = () => armazenamento.abrir().exec('DELETE FROM aberturas_os; DELETE FROM agendamentos_os');

  aoGravar = () => [200, { type: 'error', message: '<b>Preencha o campo setor</b> do cliente 123.456.789-00' }];
  assert.equal((await abrir('a1')).estado, 'recusada');
  assert.equal(falhas.listar()[0].causa, 'Preencha o campo setor do cliente ***');
  limparTentativas();

  aoGravar = () => [400, { message: 'Campo origem_endereco inválido' }];
  const r = await abrir('a2');
  assert.equal(r.estado, 'incerta');
  assert.doesNotMatch(JSON.stringify(r), /origem_endereco/); // a atendente continua vendo só o aviso simples
  assert.match(falhas.listar()[0].causa, /HTTP 400.*origem_endereco/);
  limparTentativas();

  aoGravar = () => [200, { type: 'success' }];
  assert.equal((await abrir('a3')).estado, 'incerta');
  assert.match(falhas.listar()[0].causa, /sem o número da OS/);
  limparTentativas();

  aoGravar = (p) => { os_.push({ ...p, id: '900', id_login: '0' }); return [200, { type: 'success', id: '900' }]; };
  assert.equal((await abrir('a4')).estado, 'incerta');
  assert.match(falhas.listar()[0].causa, /id_login: pedido "30", no IXC "0"/);
  assert.equal(falhas.listar()[0].osId, '900');
  limparTentativas(); os_.length = 0;

  const dia = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const horario = { dia, horaInicio: '09:00', horaFim: '09:30' };
  aoGravar = (p) => { os_.push({ ...p, id: '901', status: 'A' }); return [200, { type: 'success', id: '901' }]; };
  const semAgenda = await ordens.abrirOs('10', { ...corpo('a5'), ...horario }, usuario, token);
  assert.equal(semAgenda.estado, 'confirmada');
  assert.equal(semAgenda.agendada, false);
  assert.match(falhas.listar()[0].causa, /status: pedido "AG", no IXC "A"/);
  limparTentativas();

  const agendar = () => ordens.agendarOs('10', { ...corpo('a6'), ...horario, osId: '901' }, usuario, token);
  aoGravar = () => [200, { type: 'error', message: 'Técnico sem permissão no setor' }];
  await assert.rejects(agendar(), /recusou o agendamento/);
  assert.deepEqual([falhas.listar()[0].acao, falhas.listar()[0].causa], ['agendar', 'Técnico sem permissão no setor']);
  limparTentativas();
  aoGravar = () => [200, { type: 'success' }]; // aceita, mas não muda nada
  assert.equal((await agendar()).estado, 'incerta');
  assert.match(falhas.listar()[0].causa, /não guardou o agendamento.*status: pedido "AG"/);
  assert.equal(falhas.listar().length, 7);

  limparTentativas(); os_.length = 0;
  aoGravar = (p) => { os_.push({ ...p, id: '902' }); return [200, { type: 'success', id: '902' }]; };
  assert.equal((await abrir('a7')).estado, 'confirmada');
  assert.match(enviado.data_abertura, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/);
  assert.match(os_[0].data_abertura, /^\d{4}-\d{2}-\d{2} /);
  assert.equal(falhas.listar().length, 7, 'OS que deu certo não gera falha');
  assert.equal(atendimentos, 0, 'desligado: não abre atendimento');
  const doEndereco = (p) => ['origem_endereco', 'endereco', 'bairro', 'id_cidade', 'complemento', 'referencia', 'latitude'].map((k) => p[k]);
  assert.doesNotMatch(enviado.mensagem, /Opa/);
  assert.deepEqual(doEndereco(enviado), ['C', 'SP Osasco 06010-000 Centro - Rua das Flores, 120', 'Centro', '3653', 'Casa 2', undefined, '-23.5'], 'a OS leva o endereço do cadastro, como na tela do IXC');

  // Remarcar: só com o horário que a pessoa viu, e conferindo o que ficou gravado
  Object.assign(os_[0], { status: 'AG', data_agenda: `${dia} 09:00:00`, data_agenda_final: `${dia} 09:30:00`, data_prazo_limite: '2027-01-20 18:00:00', data_fechamento: '0000-00-00 00:00:00', data_reservada: '2026-12-28' });
  const abertura = os_[0].data_abertura;
  let gravacoes = 0;
  aoGravar = (p) => { gravacoes++; Object.assign(os_[0], p); return [200, { type: 'success' }]; };
  const remarcar = (extra) => ordens.agendarOs('10', { ...corpo('a8'), dia, horaInicio: '14:00', horaFim: '14:30', osId: '902', ...extra }, usuario, token);
  assert.equal((await remarcar({})).estado, 'existente', 'sem pedir para remarcar, mantém o horário');
  await assert.rejects(remarcar({ remarcarDe: `${dia} 08:00:00` }), /mudou no IXC/);
  assert.equal(gravacoes, 0);
  const nova = await remarcar({ remarcarDe: `${dia} 09:00:00` });
  assert.deepEqual([nova.estado, nova.agendamento.inicio, os_[0].data_agenda, gravacoes], ['confirmada', '14:00', `${dia} 14:00:00`, 1]);
  const br = `${dia.slice(8)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
  assert.equal(rota, 'POST su_oss_chamado_reagendar');
  assert.deepEqual(enviado, { id_chamado: '902', id_tecnico: '7', data_agendamento: `${br} 14:00:00`, data_agendamento_final: `${br} 14:30:00`, status: 'AG', mensagem: 'Remarcado pelo painel de atendimento por Ana.' });
  assert.deepEqual([os_[0].data_abertura, os_[0].data_prazo_limite, os_[0].data_reservada], [abertura, '2027-01-20 18:00:00', '2026-12-28'], 'as outras datas da OS ficam iguais');

  // OS aberta sem horário usa o mesmo comando
  limparTentativas(); Object.assign(os_[0], { status: 'A', data_agenda: '0000-00-00 00:00:00', data_agenda_final: '0000-00-00 00:00:00' });
  assert.equal((await remarcar({})).estado, 'confirmada');
  assert.deepEqual([rota, enviado.mensagem, os_[0].status], ['POST su_oss_chamado_reagendar', 'Agendado pelo painel de atendimento por Ana.', 'AG']);

  // Atendimento aberto junto e ligado à OS
  const config = require(path.join(raiz, 'src/env.js'));
  Object.assign(config.os, { atendimento: 'tela', atendimentoSetor: '4' });
  const guardada = os_.splice(0); let pedidoAt;
  const abrirAt = (p, cru) => { pedidoAt = cru; tabelas.su_ticket.push({ ...p, id: '500', status: 'C', su_status: 'EP' }); return [200, { type: 'success', id: '500' }]; };
  let osPedidas = 0; const contar = (f) => (p) => { osPedidas++; return f(p); };

  // Atendimento recusado ou sem resposta clara: a OS nem é pedida
  aoGravar = contar((p) => { os_.push({ ...p, id: '910' }); return [200, { type: 'success', id: '910' }]; });
  aoAbrirAtendimento = () => [200, { type: 'error', message: 'Preencha o setor' }];
  assert.match((await abrir('t1')).motivo, /recusou o atendimento, e a OS não foi aberta/);
  assert.equal(falhas.listar()[0].causa, 'Atendimento: Preencha o setor');
  protocoloGerado = { type: 'error', message: 'indisponível' };
  assert.equal((await abrir('t1')).estado, 'recusada', 'sem protocolo não abre nada');
  assert.match(falhas.listar()[0].causa, /não gerou o protocolo.*indisponível/);
  assert.equal(atendimentos, 1); protocoloGerado = '20261229000000000500';
  aoAbrirAtendimento = () => [500, {}];
  assert.equal((await abrir('t2')).estado, 'incerta');
  assert.equal(osPedidas, 0);
  await assert.rejects(abrir('t3'), /ainda não confirmada/, 'não abre um segundo atendimento sem conferir');
  limparTentativas(); atendimentos = 0;

  // OS recusada depois do atendimento: a nova tentativa usa o mesmo
  aoAbrirAtendimento = abrirAt;
  aoGravar = contar(() => [200, { type: 'error', message: 'Recusada' }]);
  assert.equal((await ordens.abrirOs('10', { ...corpo('t4'), protocoloOpa: 'OPA20261234567' }, usuario, token)).estado, 'recusada');
  aoGravar = contar((p) => { os_.push({ ...p, id: '911' }); return [200, { type: 'success', id: '911' }]; });
  await assert.rejects(ordens.abrirOs('10', { ...corpo('t4'), protocoloOpa: 'OPA 1;x' }, usuario, token), /Confira o protocolo do Opa/);
  const ligada = await ordens.abrirOs('10', { ...corpo('t4'), protocoloOpa: ' OPA20261234567 ' }, usuario, token);
  assert.match(enviado.mensagem, /Período combinado: Amanhã de manhã\nProtocolo Opa: OPA20261234567$/);
  assert.deepEqual([ligada.estado, ligada.atendimentoIxc, enviado.id_ticket, atendimentos], ['confirmada', { id: '500', protocolo: '20261229000000000500' }, '500', 1]);
  assert.deepEqual([pedidoAt.id_assunto, pedidoAt.titulo, pedidoAt.id_ticket_setor, pedidoAt.id_usuarios, pedidoAt.id_login, pedidoAt.id_contrato], ['5', 'Reparo', '4', '1', '30', '10'], 'no nome de quem abre');
  assert.equal(pedidoAt.menssagem, enviado.mensagem);
  assert.equal(pedidoAt.endereco, enviado.endereco);
  const situacaoAt = () => tabelas.su_ticket[0].status;
  assert.equal(situacaoAt(), 'OSAB');
  const criado = tabelas.su_ticket[0].data_criacao;
  aoGravar = (p) => { Object.assign(os_[0], p); return [200, { type: 'success' }]; };
  Object.assign(os_[0], { status: 'A' });
  assert.equal((await ordens.agendarOs('10', { ...corpo('t4'), ...horario, osId: '911' }, usuario, token)).estado, 'confirmada');
  assert.deepEqual([situacaoAt(), tabelas.su_ticket[0].data_criacao], ['OSAG', criado], 'agendar muda só a situação do atendimento');
  assert.match(pedidoAt.data_criacao, /^\d{2}\/\d{2}\/\d{4} /);

  // O IXC criou a OS mas ignorou a ligação: vale a OS, sem dizer que está ligada
  limparTentativas(); os_.length = 0; tabelas.su_ticket.length = 0;
  Object.assign(tabelas.cliente_contrato[0], { endereco_padrao_cliente: 'N', endereco: 'Rua Nova', numero: '50', bairro: 'Jardim', cep: '06020-000', cidade: '3653' });
  aoGravar = (p) => { os_.push({ ...p, id: '912', id_ticket: '0' }); return [200, { type: 'success', id: '912' }]; };
  const solta = await abrir('t5');
  assert.deepEqual([solta.estado, solta.osId, solta.atendimentoIxc], ['confirmada', '912', null]);
  assert.deepEqual(doEndereco(enviado).slice(0, 4), ['CC', 'SP Osasco 06020-000 Jardim - Rua Nova, 50', 'Jardim', '3653'], 'contrato com endereço próprio usa o dele');
  assert.match(falhas.listar()[0].causa, /não ficou ligada ao atendimento/);
  limparTentativas(); os_.length = 0; os_.push(...guardada); config.os.atendimento = 'desligada';

  // Data estragada: não confirma e para todo mundo
  aoGravar = (p) => { Object.assign(os_[0], p, { data_prazo_limite: '0007-02-20 18:00:00' }); return [200, { type: 'success' }]; };
  assert.equal((await remarcar({ remarcarDe: `${dia} 14:00:00`, horaInicio: '15:00', horaFim: '15:30' })).estado, 'incerta');
  assert.match(falhas.listar()[0].causa, /mudou outras datas da OS: data_prazo_limite/);
  await assert.rejects(remarcar({ remarcarDe: `${dia} 15:00:00` }), /pausada/);
  await assert.rejects(abrir('a9'), /pausada/);
});
