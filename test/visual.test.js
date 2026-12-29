const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function carregar(nome) {
  const contexto = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public', nome), 'utf8'), contexto);
  return contexto.window;
}

test('componente de diagnóstico apresenta evidências e próxima ação', () => {
  const { renderDiagnostico } = carregar('diagnostico.js');
  const html = renderDiagnostico({ nivel: 'critico', motivo: 'Sinal crítico', acao: 'Conferir fibra', alertas: [], logins: [{ login: 'teste', nivel: 'critico', evidencias: [{ nivel: 'critico', texto: 'RX -30 dBm' }] }] }, String);
  assert.match(html, /Crítico/);
  assert.match(html, /RX -30 dBm/);
  assert.match(html, /Conferir fibra/);
});

test('diagnóstico integrado reúne os dados e apresenta evidências sob demanda', () => {
  const { renderDiagnostico } = carregar('diagnostico.js');
  const html = renderDiagnostico({ nivel: 'critico', motivo: 'Sinal crítico', acao: 'Conferir fibra', alertas: ['2 boleto(s) vencido(s)'], logins: [{ login: 'teste', nivel: 'critico', evidencias: [{ nivel: 'critico', texto: 'RX -30 dBm' }] }] }, String, { titulo: 'Financeiro e conexão', integrado: true, dados: '<dl><dt>Boletos em aberto</dt><dd>2 vencidos</dd></dl>' });
  assert.match(html, /Financeiro e conexão/);
  assert.match(html, /Boletos em aberto/);
  assert.match(html, /<details class="diag-evidencias">/);
  assert.doesNotMatch(html, /2 boleto\(s\) vencido\(s\)/);
});

test('módulo de dashboard mantém os filtros e resultados', () => {
  const { criarVisualDashboard } = carregar('dashboard.js');
  const periodo = { inicio: '2026-12-28', fim: '2026-12-28' };
  const visual = criarVisualDashboard({ esc: String, periodoDashboard: () => periodo, icone: () => '', carregandoHtml: String, dataHoraBr: String });
  const html = visual.corpoDashboard({ ...periodo, usuario: '', dados: { usuarios: [], finalizados: 1, resolvidos: 1, taxaResolucao: 1, tempoMedioMin: 5, amostraDuracao: 1, retornosPendentes: 0, retornosAtrasados: 0, osAbertas: 1, horas: [{ hora: 10, total: 1, resolvidos: 1 }], motivos: [], resultados: [], equipe: [] } });
  assert.match(html, /Aplicar filtros/);
  assert.match(html, /100%/);
  assert.match(html, /Atendimentos por hora/);
});

test('linha do tempo reúne fontes e filtra eventos de conexão', () => {
  const { renderLinhaTempo } = carregar('linha-tempo.js');
  const estado = { dados: { itens: [{ quando: '2026-12-28T10:00:00Z', motivo: 'Suporte técnico', resultado: 'Resolvido' }], abertos: [], eventos: [{ tipo: 'os', quando: '2026-12-28T11:00:00Z', titulo: 'OS #1' }] } };
  const resumo = { conexao: [{ login: 'teste', ultimosEventos: [{ fim: '2026-12-28T12:00:00Z', causa: 'Lost-Carrier' }] }] };
  const html = renderLinhaTempo(estado, resumo, { esc: String, dataHoraBr: String });
  assert.match(html, /OS #1/);
  assert.match(html, /Lost-Carrier/);
  assert.match(html, /Suporte técnico/);
  const filtrado = renderLinhaTempo({ ...estado, filtro: 'conexao' }, resumo, { esc: String, dataHoraBr: String });
  assert.doesNotMatch(filtrado, /OS #1/);
  assert.match(filtrado, /Lost-Carrier/);
});

test('alerta de incidente prioriza ocorrência confirmada e agrupa outros grupos relacionados', () => {
  const { avisoIncidentes } = carregar('incidentes.js');
  const html = avisoIncidentes({ incidentes: [{ estado: 'suspeita', tipo: 'Caixa', nome: 'Caixa 201', offline: 6, total: 7 }, { estado: 'confirmado', tipo: 'PON', nome: 'PON 0/2/3', offline: 6, total: 7 }] }, String);
  assert.match(html, /Incidente confirmado/);
  assert.match(html, /PON 0\/2\/3/);
  assert.match(html, /Outros grupos relacionados \(1\)/);
});
