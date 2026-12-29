// Testa um token do IXC antes de guardar: uma leitura pequena em cada parte que o painel usa.
// Permissão de gravar não dá para testar sem gravar: aparece só no uso.
const servicos = require('./servicos');
const { comToken } = require('./acesso-ixc');

const PARTES = [
  ['Clientes', ['cliente']], ['Contratos', ['cliente_contrato']], ['Logins e conexão', ['radusuarios', 'radacct']],
  ['Contas a receber', ['fn_areceber']], ['OS e assuntos', ['su_oss_chamado', 'su_oss_assunto']], ['Atendimentos', ['su_ticket']],
  ['Técnicos', ['funcionarios']], ['ONUs', ['radpop_radio_cliente_fibra', 'radpop_radio_cliente_fibra_perfil']],
  ['Caixas, OLTs e projetos', ['rad_caixa_ftth', 'radpop_radio', 'df_projeto']], ['Cidades e estados', ['cidade', 'uf']],
];
const recusar = (msg, status = 400) => Object.assign(new Error(msg), { status });
const foraDoAr = (e) => (e.ixcStatus ? e.ixcStatus >= 500 : !/^(IXC:|O IXC devolveu)/.test(e.message));

/** { semPermissao: [...], semResposta: [...] }. Token que não lê nada é recusado */
async function testar(token) {
  const tabelas = PARTES.flatMap(([, t]) => t); const resultado = new Map();
  await comToken(token, async () => {
    for (let i = 0; i < tabelas.length; i += 5) {
      await Promise.all(tabelas.slice(i, i + 5).map((t) => servicos.fonte.listar(t, { ...(t === 'radacct' ? { qtype: 'radacct.username', oper: '=', sortname: 'radacct.radacctid' } : { oper: '>' }), query: '0', rp: 1 })
        .then(() => resultado.set(t, 'ok'), (e) => resultado.set(t, foraDoAr(e) ? 'fora' : 'recusada'))));
    }
  });
  const estados = [...resultado.values()];
  if (!estados.includes('ok')) throw estados.includes('fora') ? recusar('O IXC não respondeu, e não deu para testar o token. Tente de novo.', 502) : recusar('O IXC não aceitou este token. Confira se ele foi copiado inteiro e se o usuário está ativo no IXC.');
  const com = (estado) => PARTES.filter(([, t]) => t.some((x) => resultado.get(x) === estado)).map(([nome]) => nome);
  return { semPermissao: com('recusada'), semResposta: com('fora') };
}

module.exports = { testar };
