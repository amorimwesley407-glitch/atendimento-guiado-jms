const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('instalação, troca e mudança de ONU preservam a autorização e a leitura óptica', async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jms-onu-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, '../src'), path.join(pasta, 'src'), { recursive: true });
  fs.writeFileSync(path.join(pasta, '.env'), 'MODO=mock\nGRAVACAO_ONU=tela\n');
  const config = require(path.join(pasta, 'src', 'env'));
  assert.equal(config.usarIxc, false);
  const usuarios = require(path.join(pasta, 'src', 'usuarios'));
  const autorizar = require(path.join(pasta, 'src', 'autorizar'));
  const { usuario, token } = usuarios.criarPrimeiro({ usuario: 'teste', nome: 'Teste', senha: 'senha-simulada-123' });
  const executar = async (dados, etapas) => {
    assert.equal((await autorizar.liberar(dados, usuario, token)).ativa, true);
    let final;
    for (const etapa of etapas) {
      final = await autorizar.executar(etapa, dados, usuario, token);
      assert.equal(final.ok, true, `${etapa}: ${final.mensagem}`);
    }
    assert.equal(autorizar.situacao(usuario, token).ativa, false);
    const sinal = await autorizar.sinal({ idFibra: final.idFibra, tentativa: dados.tentativa }, usuario);
    assert.equal(sinal.rx, -19.4);
    return final.idFibra;
  };
  const comum = { semCaixa: true, idProjeto: '3', vlan: '100' };
  // Cada processo é executado no ambiente simulado e o cadastro original é preservado fora dele.
  const nova = await executar({ ...comum, serial: '54504C47AA0001', confirma: '0001', idLogin: '95200', processo: 'instalacao', tentativa: 'instalacao', idOlt: '1', idPerfil: '21' }, ['1', '2', '3']);
  assert.ok(nova);
  const troca = { ...comum, serial: 'ZTEGAA000002', confirma: '0002', idLogin: '3001', idAntigo: '4001', processo: 'troca', tentativa: 'troca', idOlt: '2', idPerfil: '30' };
  const substituida = await executar(troca, ['desautorizar', 'apagar', '1', '2', '3']);
  assert.notEqual(substituida, nova);
  const mudanca = { ...troca, idAntigo: substituida, processo: 'mudanca', tentativa: 'mudanca', semCaixa: false, idCaixa: '139', porta: '8' };
  await executar(mudanca, ['caixa']);
  assert.equal(autorizar.historico(usuario).itens.filter(item => item.resultado === 'autorizada').length, 3);
});
