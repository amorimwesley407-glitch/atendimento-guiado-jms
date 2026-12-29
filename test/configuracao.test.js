const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('configuração legada preserva ONU por tela e mantém novas gravações reais desativadas', (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-config-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, '../src'), path.join(pasta, 'src'), { recursive: true });
  const env = { ...process.env, MODO: 'ixc' };
  for (const chave of Object.keys(env)) {
    if (/^(IXC_|GRAVACAO_|ONU_TESTE_)/i.test(chave)) delete env[chave];
  }
  const consultar = () => JSON.parse(execFileSync(process.execPath, ['-e', `
    const config = require('./src/env');
    const ticket = require('./src/atendimentos-ixc').situacao();
    const os = require('./src/ordens').situacao();
    console.log(JSON.stringify({ onu: config.gravacaoOnu.modo, ticket: ticket.habilitada, os: os.habilitada }));
  `], { cwd: pasta, env, encoding: 'utf8' }));
  assert.deepEqual(consultar(), { onu: 'tela', ticket: false, os: false });
  fs.writeFileSync(path.join(pasta, '.env'), 'MODO=ixc\nGRAVACAO_ONU=desligada\n');
  assert.deepEqual(consultar(), { onu: 'desligada', ticket: false, os: false });
});
