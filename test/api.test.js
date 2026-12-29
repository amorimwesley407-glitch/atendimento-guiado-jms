const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

test('a API protege consultas, mantém sessões isoladas e agrega indicadores', { timeout: 15000 }, async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-api-'));
  let processo;
  t.after(async () => {
    if (processo && processo.exitCode === null && processo.signalCode === null) {
      const saiu = once(processo, 'exit');
      processo.kill();
      await saiu;
    }
    fs.rmSync(pasta, { recursive: true, force: true });
  });
  const raiz = path.join(__dirname, '..');
  fs.cpSync(path.join(raiz, 'src'), path.join(pasta, 'src'), { recursive: true });
  fs.cpSync(path.join(raiz, 'public'), path.join(pasta, 'public'), { recursive: true });
  fs.copyFileSync(path.join(raiz, 'server.js'), path.join(pasta, 'server.js'));

  const reserva = net.createServer();
  reserva.listen(0, '127.0.0.1');
  await once(reserva, 'listening');
  const porta = reserva.address().port;
  await new Promise((resolve) => reserva.close(resolve));
  processo = spawn(process.execPath, ['server.js'], {
    cwd: pasta, env: { ...process.env, MODO: 'mock', PORTA: String(porta), GRAVACAO_ONU: 'tela' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    let saida = '';
    processo.stdout.on('data', (dados) => {
      saida += dados;
      if (saida.includes('Painel:')) resolve();
    });
    processo.once('error', reject);
    processo.once('exit', (codigo) => reject(new Error(`Servidor encerrou: ${codigo}`)));
  });

  const base = `http://127.0.0.1:${porta}`;
  let cookie = '';
  const pedir = (rota, corpo) => fetch(base + rota, {
    method: corpo ? 'POST' : 'GET',
    headers: { Cookie: cookie, ...(corpo ? { Origin: base, 'X-Painel': '1', 'Content-Type': 'application/json' } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  const busca = '/api/clientes?busca=1234';
  assert.equal((await pedir(busca)).status, 401);
  const cadastro = await pedir('/api/primeiro-acesso', { usuario: 'teste', nome: 'Teste', senha: 'senha-simulada-123' });
  assert.equal(cadastro.status, 200);
  cookie = cadastro.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await pedir(busca)).json()).semToken, true, 'sem token do IXC não consulta');
  assert.equal((await pedir('/api/usuarios/teste/token', { token: `10:${'a'.repeat(64)}` })).status, 200);
  const resposta = await pedir(busca);
  assert.equal(resposta.status, 200);
  const { clientes } = await resposta.json();
  const cliente = clientes[0];
  assert.deepEqual(Object.keys(cliente).sort(), ['documento', 'id', 'nome']);
  assert.match(cliente.documento, /\*/);

  const rota = `/api/clientes/${cliente.id}/identificar`;
  assert.equal((await pedir('/api/contratos/1234/resumo')).status, 403);
  assert.equal((await pedir('/api/contratos/1234/os/preparar?atendimento=teste-os')).status, 403);
  assert.equal((await pedir(`/api/clientes/${cliente.id}/historico`)).status, 403);
  assert.equal((await pedir(`/api/clientes/${cliente.id}/linha-tempo`)).status, 403);
  assert.equal((await pedir('/api/boletos/1/pdf')).status, 403);
  assert.equal((await pedir(rota, {})).status, 400);
  const identificacao = await pedir(rota, { confirmado: true });
  assert.equal(identificacao.status, 200);
  const dados = await identificacao.json();
  assert.equal(dados.cliente.id, cliente.id);
  assert.ok(dados.cliente.telefone);
  assert.ok(dados.contratos.length > 0);
  assert.equal((await pedir('/api/contratos/1234/resumo')).status, 200);
  assert.equal((await pedir('/api/contratos/2001/resumo')).status, 403);
  const timeline = await (await pedir(`/api/clientes/${cliente.id}/linha-tempo`)).json();
  assert.ok(timeline.eventos.some((x) => x.tipo === 'os'));
  assert.ok(timeline.eventos.some((x) => x.tipo === 'ixc'));
  const osPreparar = await (await pedir('/api/contratos/1234/os/preparar?atendimento=teste-os')).json();
  assert.equal(osPreparar.habilitada, true);
  assert.equal(osPreparar.simulada, true);
  assert.deepEqual(osPreparar.logins.map((l) => l.id), ['3001']);
  assert.ok(osPreparar.abertas.some((o) => o.id === '7002' && o.doContrato));
  const diaVisita = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const novaOs = { confirmado: true, atendimento: 'teste-os', login: '3001', assunto: '12', tecnico: '20', dia: diaVisita, horaInicio: '09:00', horaFim: '10:00', relato: 'Teste de reparo após conferência do sinal.' };
  const rotaOs = '/api/contratos/1234/os/abrir';
  const rotaTicket = '/api/contratos/1234/atendimento/abrir';
  const dadosTicket = { atendimento: 'teste-os', confirmado: true, categoria: 'suporte', relato: 'Teste de reparo' };
  const ticket = await (await pedir(rotaTicket, dadosTicket)).json();
  assert.match(ticket.protocolo, /^SIM-/);
  assert.equal(ticket.status, 'EP');
  assert.equal((await (await pedir(rotaTicket, dadosTicket)).json()).id, ticket.id);
  assert.equal((await pedir('/api/contratos/2001/atendimento/abrir', dadosTicket)).status, 403);
  const disponibilidade = await (await pedir('/api/contratos/1234/os/disponibilidade', novaOs)).json();
  assert.deepEqual(disponibilidade.conflitos, []);
  assert.equal((await pedir(rotaOs, { ...novaOs, confirmado: false })).status, 400);
  assert.equal((await pedir(rotaOs, { ...novaOs, login: '3003' })).status, 400);
  const osCriada = await (await pedir(rotaOs, novaOs)).json();
  assert.equal(osCriada.estado, 'confirmada');
  assert.equal(osCriada.agendada, true);
  assert.equal(osCriada.agendamento.dia, diaVisita);
  assert.ok(osCriada.osId);
  assert.deepEqual(osCriada.atendimentoIxc, { id: ticket.id, protocolo: ticket.protocolo }, 'a OS fica ligada ao atendimento já aberto');
  assert.equal((await (await pedir(rotaOs, novaOs)).json()).osId, osCriada.osId);
  assert.equal((await (await pedir(rotaOs, { ...novaOs, atendimento: 'segundo-atendimento' })).json()).estado, 'existente');
  const ocupado = await (await pedir('/api/contratos/1234/os/disponibilidade', novaOs)).json();
  assert.ok(ocupado.conflitos.some((v) => v.osId === osCriada.osId));
  assert.equal((await pedir('/api/contratos/1235/os/abrir', { ...novaOs, atendimento: 'conflito', login: '3002', assunto: '20' })).status, 409);
  const existente = await (await pedir('/api/contratos/1234/os/agendar', { ...novaOs, atendimento: 'agendar-existente', osId: '7002', horaInicio: '10:00', horaFim: '11:00' })).json();
  assert.equal(existente.estado, 'confirmada');
  assert.equal(existente.agendada, true);
  assert.equal(existente.osId, '7002');
  const agendaDia = await (await pedir(`/api/agenda?dia=${diaVisita}`)).json();
  const visitas = agendaDia.tecnicos.flatMap((t) => t.visitas);
  assert.ok(visitas.some((v) => v.id === osCriada.osId && v.status === 'AG' && v.hora === '09:00' && v.fim === '10:00'));
  assert.ok(visitas.some((v) => v.id === '7002' && v.status === 'AG' && v.hora === '10:00' && v.fim === '11:00'));
  const resumoComOs = await (await pedir('/api/contratos/1234/resumo')).json();
  assert.equal(resumoComOs.os.filter((o) => String(o.id) === osCriada.osId).length, 1);
  const ticketFinal = await (await pedir('/api/contratos/1234/atendimento/concluir', { atendimento: 'teste-os', resultado: 'Encaminhado / agendado', resumo: 'Reparo agendado' })).json();
  assert.equal(ticketFinal.concluido, true);
  assert.equal(ticketFinal.status, 'EP');
  const instalacao = await (await pedir(rotaTicket, { ...dadosTicket, atendimento: 'teste-instalacao', categoria: 'instalacao' })).json();
  assert.equal(instalacao.processo, '4');
  assert.equal(instalacao.os.length, 1);
  const confirmar = { atendimento: 'teste-instalacao', confirmado: true };
  const assinatura = await (await pedir('/api/contratos/1234/atendimento/assinatura', confirmar)).json();
  assert.equal(assinatura.os[0].status, 'F');
  assert.equal(assinatura.os[1].tarefa, '16');
  assert.deepEqual((await (await pedir('/api/contratos/1234/atendimento/assinatura', confirmar)).json()).os, assinatura.os);
  assert.equal((await pedir('/api/contratos/1234/atendimento/concluir', { atendimento: 'teste-instalacao', resultado: 'Encaminhado / agendado' })).status, 409);
  const visitaInstalacao = await (await pedir('/api/contratos/1234/os/agendar', { ...novaOs, ...confirmar, osId: assinatura.os[1].id, horaInicio: '11:00', horaFim: '12:00' })).json();
  assert.equal(visitaInstalacao.agendada, true);
  const finalInstalacao = await (await pedir('/api/contratos/1234/atendimento/concluir', { atendimento: 'teste-instalacao', resultado: 'Encaminhado / agendado' })).json();
  assert.equal(finalInstalacao.concluido, true);
  assert.equal(finalInstalacao.status, 'EP');
  const monitor = await (await pedir('/api/incidentes/atualizar', {})).json();
  assert.equal(monitor.atualizacao, 'realizada');
  assert.equal((await (await pedir('/api/incidentes/atualizar', {})).json()).atualizacao, 'realizada');
  assert.equal(monitor.erro, '');
  const grupo = monitor.analise.itens.find((x) => x.chave === 'pon:2:0/2/3');
  assert.equal(grupo.total, 7);
  assert.equal(grupo.offline, 6);
  assert.equal(grupo.suspeita, true);
  assert.ok((await (await pedir('/api/contratos/1235/resumo')).json()).incidentes.some((x) => x.chave === grupo.chave && x.estado === 'suspeita'));
  const confirmado = await pedir('/api/incidentes/confirmar', { chave: grupo.chave, observacao: 'NOC confirmou no teste' });
  assert.equal(confirmado.status, 200);
  const incidente = await confirmado.json();
  assert.ok((await (await pedir('/api/contratos/1235/resumo')).json()).incidentes.some((x) => x.id === incidente.id && x.estado === 'confirmado'));

  const financeiro = await (await pedir('/api/contratos/1234/financeiro')).json();
  const outro = await (await pedir('/api/clientes?busca=2001')).json();
  const comClienteIncorreto = await (await pedir(`/api/contratos/1234/financeiro?cliente=${outro.clientes[0].id}`)).json();
  assert.deepEqual(comClienteIncorreto, financeiro);

  const adminCookie = cookie;
  const outroLogin = await pedir('/api/entrar', { usuario: 'teste', senha: 'senha-simulada-123' });
  const outraSessao = outroLogin.headers.get('set-cookie').split(';')[0];
  cookie = outraSessao;
  assert.equal((await pedir('/api/contratos/1234/resumo')).status, 403);
  cookie = adminCookie;

  const conclusao = { idAtendimento: 'teste-dashboard', resultado: 'Resolvido e confirmado', contrato: '1234', idCliente: cliente.id, estatistica: { motivo: 'Suporte técnico', inicio: new Date(Date.now() - 300000).toISOString() } };
  assert.equal((await pedir('/api/andamento/concluir', conclusao)).status, 200);
  assert.equal((await pedir('/api/andamento/concluir', conclusao)).status, 200);
  const retorno = await pedir('/api/andamento', { nome: 'Cliente fictício', telefone: '11999999999', motivo: 'Outro', quando: new Date(Date.now() + 3600000).toISOString(), idCliente: cliente.id, contrato: '1234', dados: { tela: 's04', historico: ['s01'], identidadeValidada: true, cliente: dados.cliente, contratos: dados.contratos } });
  assert.equal(retorno.status, 200);
  const item = await retorno.json();
  const { DatabaseSync } = require('node:sqlite');
  const banco = new DatabaseSync(path.join(pasta, 'dados', 'atendimentos.sqlite'), { readOnly: true });
  const salvo = JSON.parse(banco.prepare('SELECT dados FROM retornos').get().dados);
  const auditoriaOs = banco.prepare('SELECT estado, os_id FROM aberturas_os WHERE atendimento=?').get('teste-os');
  assert.equal(auditoriaOs.estado, 'confirmada');
  assert.equal(auditoriaOs.os_id, osCriada.osId);
  banco.close();
  const configRestaurada = require(path.join(pasta, 'src', 'env.js'));
  configRestaurada.modo = 'mock'; configRestaurada.usarIxc = false;
  const ordensRestauradas = require(path.join(pasta, 'src', 'ordens.js'));
  try {
    ordensRestauradas.restaurarSimuladas();
    const r = await require(path.join(pasta, 'src', 'mock.js')).listar('su_oss_chamado', { query: osCriada.osId, oper: '=', rp: 1 });
    assert.equal(r.registros[0].id, osCriada.osId);
    assert.equal(r.registros[0].data_agenda, `${diaVisita} 09:00:00`);
    const anteriorAgendada = await require(path.join(pasta, 'src', 'mock.js')).listar('su_oss_chamado', { query: '7002', oper: '=', rp: 1 });
    assert.equal(anteriorAgendada.registros[0].data_agenda, `${diaVisita} 10:00:00`);
  } finally { require(path.join(pasta, 'src', 'armazenamento.js')).fechar(); }
  assert.equal(salvo.dados.cliente, undefined);
  assert.equal(salvo.dados.contratos, undefined);
  const dashboard = await (await pedir('/api/dashboard')).json();
  assert.equal(dashboard.finalizados, 1);
  assert.equal(dashboard.taxaResolucao, 1);
  assert.equal(dashboard.retornosPendentes, 1);
  assert.ok(dashboard.tempoMedioMin >= 5);
  assert.equal(dashboard.motivos[0].label, 'Suporte técnico');
  assert.equal(dashboard.horas.length, 24);
  assert.equal(dashboard.horas.reduce((total, hora) => total + hora.total, 0), 1);
  assert.equal((await pedir('/api/andamento/concluir', { ...conclusao, idAtendimento: 'invalido', resultado: 'Nome de pessoa' })).status, 400);
  assert.equal((await pedir('/api/dashboard?inicio=2026-02-30')).status, 400);
  assert.equal((await pedir(`/api/clientes/${cliente.id}/revogar`, {})).status, 200);
  assert.equal((await pedir('/api/contratos/1234/resumo')).status, 403);
  const retomada = await pedir(`/api/andamento/${item.id}/retomar`, {});
  assert.equal(retomada.status, 200);
  assert.ok((await retomada.json()).dados.cliente.telefone);
  assert.equal((await pedir('/api/contratos/1234/resumo')).status, 200);

  const liberacao = { serial: 'ZTEGAA000002', confirma: '0002', idLogin: '3001', idAntigo: '4001', processo: 'troca' };
  assert.equal((await pedir('/api/onus/autorizar/liberar', liberacao)).status, 200);
  const status = await (await pedir('/api/status')).json();
  assert.equal(status.gravacaoOnu.ativa, true);
  assert.equal(status.gravacaoOnu.sessao, undefined);
  assert.equal((await pedir('/api/onus/autorizar/1', { ...liberacao, processo: 'instalacao' })).status, 400);
  assert.equal((await pedir('/api/onus/autorizar/sinal', { idFibra: '4001', tentativa: 'sem-autorizacao' })).status, 400);
  cookie = outraSessao;
  assert.equal((await (await pedir('/api/status')).json()).gravacaoOnu.ativa, false);
  cookie = adminCookie;
  const conta = await pedir('/api/usuarios', { usuario: 'atendente', nome: 'Atendente', perfil: 'atendente' });
  const senhaTemporaria = (await conta.json()).senhaTemporaria;
  const loginAtendente = await pedir('/api/entrar', { usuario: 'atendente', senha: senhaTemporaria });
  cookie = loginAtendente.headers.get('set-cookie').split(';')[0];
  assert.equal((await pedir('/api/senha', { atual: senhaTemporaria, nova: 'nova-senha-teste' })).status, 200);
  assert.equal((await pedir('/api/onus/autorizar/liberar', liberacao)).status, 403);
  assert.equal((await pedir('/api/usuarios')).status, 403);
  assert.equal((await pedir('/api/incidentes/confirmar', { chave: grupo.chave })).status, 403);
  assert.equal((await pedir(`/api/incidentes/${incidente.id}/encerrar`, { observacao: 'Teste' })).status, 403);
  assert.equal((await pedir('/api/dashboard')).status, 200);
  assert.equal((await (await pedir('/api/dashboard?usuario=atendente')).json()).finalizados, 0);
  cookie = adminCookie;
  assert.equal((await pedir(`/api/incidentes/${incidente.id}/encerrar`, { observacao: 'Restabelecido' })).status, 200);
  assert.ok(!(await (await pedir('/api/contratos/1235/resumo')).json()).incidentes.some((x) => x.chave === grupo.chave));
  assert.equal((await pedir('/api/incidentes/confirmar', { chave: grupo.chave })).status, 409);
  assert.equal((await pedir('/api/gravacao', { pausada: true })).status, 200);
  assert.equal((await pedir('/api/onus/autorizar/1', liberacao)).status, 400);

  assert.equal((await pedir('/%E0%A4%A')).status, 400);
  assert.equal((await pedir('/%2e%2e%2fpackage.json')).status, 403);
  assert.equal((await pedir('/')).status, 200);
});
