const config = require('./env');
const servicos = require('./servicos');
const { abrir } = require('./armazenamento');

const ocupados = new Set();
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
const fuso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

function dataIxc() { return fuso.format(new Date()); }
const diaValido = (dia) => /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(Date.parse(dia)) && new Date(dia).toISOString().slice(0, 10) === dia;

function normalizar(corpo, obrigatorio = false) {
  const dia = String(corpo.dia || '');
  const inicio = String(corpo.horaInicio || '');
  const fim = String(corpo.horaFim || '');
  if (!dia && !inicio && !fim && !obrigatorio) return null;
  if (!diaValido(dia) || !hora.test(inicio) || !hora.test(fim) || fim <= inicio) throw erro('Escolha uma data válida e um horário de término posterior ao início.');
  const dataInicio = `${dia} ${inicio}:00`;
  const dataFim = `${dia} ${fim}:00`;
  if (dataInicio < dataIxc()) throw erro('O horário de início já passou. Escolha um horário futuro.');
  return { dia, inicio, fim, dataInicio, dataFim, periodo: `${dia.slice(8)}/${dia.slice(5, 7)}/${dia.slice(0, 4)} · ${inicio} às ${fim}` };
}

function doRegistro(os) {
  const normalizar = (v) => {
    const s = String(v || '').replace('T', ' ');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(s) || !diaValido(s.slice(0, 10)) || !hora.test(s.slice(11, 16))) return '';
    return s.length === 16 ? `${s}:00` : s;
  };
  const inicio = normalizar(os?.data_agenda);
  const fim = normalizar(os?.data_agenda_final);
  if (!inicio || inicio.startsWith('0000')) return null;
  const validoFim = fim && fim > inicio;
  const dia = inicio.slice(0, 10);
  return { dia, inicio: inicio.slice(11, 16), fim: validoFim ? fim.slice(11, 16) : '', dataInicio: inicio, dataFim: validoFim ? fim : null, periodo: `${dia.slice(8)}/${dia.slice(5, 7)}/${dia.slice(0, 4)} · ${inicio.slice(11, 16)}${validoFim ? ` às ${fim.slice(11, 16)}` : ' (término não informado)'}` };
}

function campos(agenda, tecnico) {
  return { id_tecnico: String(tecnico), status: 'AG', data_agenda: agenda.dataInicio, data_agenda_final: agenda.dataFim };
}

function confere(os, agenda, tecnico) {
  const lida = doRegistro(os);
  return os.status === 'AG' && String(os.id_tecnico) === String(tecnico) && lida?.dataInicio === agenda.dataInicio && lida?.dataFim === agenda.dataFim;
}

const sobrepoe = (a, b) => a.dataInicio < (b.dataFim || `${b.dia} 23:59:59`) && b.dataInicio < a.dataFim;

async function consultar(tecnico, agenda, excluirId = '') {
  const base = { qtype: 'su_oss_chamado.id_tecnico', query: tecnico, oper: '=', rp: 500 };
  const ler = async (grid) => {
    const r = await servicos.fonte.listar('su_oss_chamado', { ...base, grid });
    if (r.formato || r.total > r.registros.length || (r.totalInformado === false && r.registros.length >= base.rp)) throw erro('A agenda veio incompleta. Não foi possível conferir os horários.', 502);
    return r.registros;
  };
  const campo = 'su_oss_chamado.data_agenda';
  const inicioDia = `${agenda.dia} 00:00:00`;
  const [dia, anteriores] = await Promise.all([
    ler([{ TB: campo, OP: '>=', P: inicioDia }, { TB: campo, OP: '<=', P: `${agenda.dia} 23:59:59` }]),
    ler([{ TB: campo, OP: '<', P: inicioDia }, { TB: 'su_oss_chamado.data_agenda_final', OP: '>', P: inicioDia }]),
  ]);
  const visitas = [...new Map([...dia, ...anteriores].map((o) => [String(o.id), o])).values()]
    .filter((o) => o.status !== 'F' && String(o.id) !== String(excluirId))
    .map((o) => ({ osId: String(o.id), status: o.status, ...doRegistro(o) })).filter((o) => o.dataInicio);
  // Uma solicitação externa não confirmada pode ter reservado o horário.
  const db = abrir();
  const pendentes = [...db.prepare("SELECT dados FROM aberturas_os WHERE modo=? AND estado IN ('pendente','incerta')").all(config.modo), ...db.prepare("SELECT dados FROM agendamentos_os WHERE modo=? AND estado IN ('pendente','incerta')").all(config.modo)];
  for (const linha of pendentes) {
    const r = JSON.parse(linha.dados);
    if (String(r.tecnico) === String(tecnico) && r.agendamento?.dia === agenda.dia) visitas.push({ ...r.agendamento, osId: r.osId || '', status: 'Pendente de conferência' });
  }
  return { visitas: visitas.sort((a, b) => a.dataInicio.localeCompare(b.dataInicio)), conflitos: visitas.filter((v) => sobrepoe(agenda, v)) };
}

function reservar(tecnico, agenda) {
  const chave = `${tecnico}:${agenda.dia}`;
  if (ocupados.has(chave)) throw erro('Outro agendamento deste técnico está sendo conferido. Tente novamente.', 409);
  ocupados.add(chave);
  return () => ocupados.delete(chave);
}

module.exports = { dataIxc, diaValido, normalizar, doRegistro, campos, confere, consultar, reservar, sobrepoe };
