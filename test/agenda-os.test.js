const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizar, sobrepoe, doRegistro } = require('../src/agenda-os');

test('valida horários futuros e intervalos de agendamento', () => {
  const dia = '2099-01-15';
  const a = normalizar({ dia, horaInicio: '09:00', horaFim: '10:00' });
  assert.equal(a.dataInicio, `${dia} 09:00:00`);
  assert.throws(() => normalizar({ dia, horaInicio: '10:00', horaFim: '09:00' }), { status: 400 });
  assert.throws(() => normalizar({ dia: '2020-01-01', horaInicio: '09:00', horaFim: '10:00' }), { status: 400 });
  assert.throws(() => normalizar({ dia: '2099-02-30', horaInicio: '09:00', horaFim: '10:00' }), { status: 400 });
  assert.equal(sobrepoe(a, normalizar({ dia, horaInicio: '10:00', horaFim: '11:00' })), false);
  assert.equal(sobrepoe(a, normalizar({ dia, horaInicio: '09:30', horaFim: '11:00' })), true);
  assert.equal(sobrepoe(a, doRegistro({ data_agenda: `${dia} 09:15:00` })), true);
});
