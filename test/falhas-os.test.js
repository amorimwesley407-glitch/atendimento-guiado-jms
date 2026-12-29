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
    su_oss_assunto: [{ id: '5', assunto: 'Reparo' }], funcionarios: [{ id: '7', funcionario: 'Técnico' }], su_oss_chamado: os_,
  };
  const ixc = http.createServer(async (req, res) => {
    let corpo = ''; for await (const c of req) corpo += c;
    const tabela = req.url.split('/')[3];
    const pedido = JSON.parse(corpo);
    if (req.method !== 'GET') { const [status, r] = aoGravar(pedido); res.writeHead(status); return res.end(JSON.stringify(r)); }
    let registros = tabelas[tabela] || [];
    if (pedido.oper === '=') registros = registros.filter((x) => String(x[pedido.qtype.split('.')[1]]) === pedido.query);
    if (/data_agenda/.test(pedido.grid_param || '')) registros = [];
    res.end(JSON.stringify({ total: registros.length, registros }));
  });
  ixc.listen(0, '127.0.0.1'); await once(ixc, 'listening');
  fs.cpSync(path.join(__dirname, '../src'), path.join(raiz, 'src'), { recursive: true });
  fs.writeFileSync(path.join(raiz, '.env'), ['MODO=ixc', `IXC_URL=http://127.0.0.1:${ixc.address().port}`, 'IXC_TOKEN=1:x', 'GRAVACAO_OS=tela', 'IXC_OS_AGENDAMENTO=campos', 'IXC_TOKEN_OS=1:y',
    'IXC_OS_SETOR=1', 'IXC_OS_FILIAL=1', 'IXC_OS_ORIGEM_ENDERECO=C', 'IXC_OS_PRIORIDADE=N', 'IXC_OS_TIPO=C', 'IXC_OS_ASSUNTOS=5', 'IXC_OS_TECNICOS=7'].join('\n'));
  const usuarios = require(path.join(raiz, 'src/usuarios.js'));
  const ordens = require(path.join(raiz, 'src/ordens.js'));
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
  assert.equal(falhas.listar().length, 7, 'OS que deu certo não gera falha');

  // Remarcar: só com o horário que a pessoa viu, e conferindo o que ficou gravado
  Object.assign(os_[0], { status: 'AG', data_agenda: `${dia} 09:00:00`, data_agenda_final: `${dia} 09:30:00` });
  let gravacoes = 0;
  aoGravar = (p) => { gravacoes++; Object.assign(os_[0], p); return [200, { type: 'success' }]; };
  const remarcar = (extra) => ordens.agendarOs('10', { ...corpo('a8'), dia, horaInicio: '14:00', horaFim: '14:30', osId: '902', ...extra }, usuario, token);
  assert.equal((await remarcar({})).estado, 'existente', 'sem pedir para remarcar, mantém o horário');
  await assert.rejects(remarcar({ remarcarDe: `${dia} 08:00:00` }), /mudou no IXC/);
  assert.equal(gravacoes, 0);
  const nova = await remarcar({ remarcarDe: `${dia} 09:00:00` });
  assert.deepEqual([nova.estado, nova.agendamento.inicio, os_[0].data_agenda, gravacoes], ['confirmada', '14:00', `${dia} 14:00:00`, 1]);
});
