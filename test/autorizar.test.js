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

  // Número 0 é a primeira ONU da PON: tem de sair da OLT antes de apagar o cadastro
  const mock = require(path.join(pasta, 'src', 'mock')); const fonte = require(path.join(pasta, 'src', 'servicos')).fonte;
  const chamadas = []; const original = fonte.gravar; fonte.gravar = (...a) => { chamadas.push(a[1]); return original(...a); };
  const ler = async (id) => (await mock.listar('radpop_radio_cliente_fibra', { query: id, oper: '=' })).registros[0];
  const zero = { ...comum, serial: '54504C47AA0013', confirma: '0013', idLogin: '3003', idAntigo: '4003', processo: 'troca', tentativa: 'zero', idOlt: '1', idPerfil: '21' };
  const passo = (etapa) => autorizar.executar(etapa, zero, usuario, token);
  await autorizar.liberar(zero, usuario, token);
  const antiga = await ler('4003'); const vizinha = await ler('4103'); const guardada = { ...vizinha };
  // Outro cliente com o mesmo número na PON, ou número que nunca foi lido: não mexe na OLT
  Object.assign(vizinha, { ponid: '0/2/13', onu_numero: '0' });
  const parada = await passo('desautorizar'); assert.deepEqual([parada.ok, parada.incerta], [false, true]); assert.match(parada.mensagem, /4103.*outro cliente/);
  Object.assign(vizinha, guardada); if (!('onu_numero' in guardada)) delete vizinha.onu_numero;
  const leitura = antiga.data_sinal; antiga.data_sinal = '0000-00-00 00:00:00';
  assert.match((await passo('desautorizar')).mensagem, /nunca leu o sinal/); antiga.data_sinal = leitura;
  assert.equal(chamadas.length, 0); await assert.rejects(passo('apagar'), /ainda não foi desautorizada/);
  assert.equal((await passo('desautorizar')).ok, true); assert.deepEqual(chamadas, ['botao_excluir_dispositivo_22434'], 'a antiga sai da OLT');
  for (const etapa of ['apagar', '1', '2']) assert.equal((await passo(etapa)).ok, true, etapa);
  // O erro visto no IXC em 2026-12-30: explica, guarda a resposta e deixa repetir
  const falha = await passo('3'); assert.deepEqual([falha.ok, falha.podeTentar], [false, true]); assert.match(falha.mensagem, /não deu um número/);
  const guardado = autorizar.historico(usuario).itens.find((x) => x.tentativa === 'zero'); assert.equal(guardado.resultado, 'falhou'); assert.match(guardado.resposta, /Falha ao autorizar ONU/);
  const certa = await passo('3'); assert.equal(certa.ok, true); assert.match(certa.mensagem, /Número 0/);
  assert.equal(autorizar.historico(usuario).itens.find((x) => x.tentativa === 'zero').resultado, 'autorizada');
});
