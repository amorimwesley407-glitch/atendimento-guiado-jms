// Confere a árvore de decisão (public/flows.js) e devolve { erros, avisos, telas }.
// Erro = o atendente trava em alguma tela. Aviso = funciona, mas merece revisão.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ARQUIVO = path.join(__dirname, '..', 'public', 'flows.js');
const TELAS_FIXAS = ['s01', 's04', 's06', 's19', 's34', 's40', 's41', 's46', 's52', 's53', 's55', 's62', 's63', 's69', 's70', 's76', 's77', 's82']; // usadas diretamente pelo app.js
// O programa depende destes passos: só os textos são livres
const PASSOS_ONU = {
  instalacao: ['onu', 'login', 'dados', 'conferir', 'gravar', 'final'],
  troca: ['login', 'onu', 'dados', 'conferir', 'gravar', 'final'],
  mudanca: ['login', 'primaria', 'onu', 'dados', 'conferir', 'gravar', 'final'],
};
const TAREFAS = ['atendimento', 'consulta', 'boletos', 'onus', 'os', 'atendimentos', 'andamento', 'agenda', 'dashboard', 'incidentes'];

function carregar(arquivo) {
  const contexto = { window: {} };
  vm.runInNewContext(fs.readFileSync(arquivo, 'utf8'), contexto, { filename: 'flows.js', timeout: 2000 });
  return contexto.window;
}

function validarFluxo(arquivo = ARQUIVO) {
  const erros = [];
  const avisos = [];
  let fluxo;
  let etapas;
  let menu;
  let processos;
  let cancelamento;
  let cobranca;
  let comercial;
  let mudanca;
  let cobertura;
  let chip;
  let plano;
  let congela;
  try {
    ({ FLUXO: fluxo, ETAPAS: etapas, MENU: menu, PROCESSOS_ONU: processos, REGRAS_CANCELAMENTO: cancelamento, REGRAS_COBRANCA: cobranca, COMERCIAL: comercial, REGRAS_MUDANCA: mudanca, REGRAS_COBERTURA: cobertura, REGRAS_CHIP: chip, REGRAS_PLANO: plano, REGRAS_CONGELAMENTO: congela } = carregar(arquivo));
  } catch (e) {
    const linha = String(e.stack || '').match(/flows\.js:(\d+)/);
    return { erros: [`flows.js não abre${linha ? ` (linha ${linha[1]})` : ''}: ${e.message}`], avisos, telas: 0 };
  }
  if (!fluxo || !Array.isArray(etapas)) {
    return { erros: ['flows.js precisa definir window.ETAPAS e window.FLUXO'], avisos, telas: 0 };
  }

  if (!Array.isArray(menu) || !menu.length) erros.push('Falta a lista do menu inicial (window.MENU)');
  else {
    menu.forEach((m, i) => {
      if (!m.label) erros.push(`Menu, item ${i + 1}: sem texto (label)`);
      if (!TAREFAS.includes(m.tarefa)) erros.push(`Menu, item "${m.label || i + 1}": tarefa "${m.tarefa}" não existe`);
    });
    if (!menu.some((m) => m.tarefa === 'atendimento')) avisos.push('Menu: não há item para iniciar o atendimento');
  }

  for (const [id, tipos] of Object.entries(PASSOS_ONU)) {
    const p = processos?.[id];
    if (!p?.nome) { erros.push(`Autorizar ONU: falta o processo "${id}" ou o nome dele`); continue; }
    if ((p.passos || []).map((x) => x.tipo).join() !== tipos.join()) erros.push(`Autorizar ONU, "${p.nome}": os passos precisam ser, nesta ordem: ${tipos.join(', ')}`);
    for (const x of p.passos || []) if (!x.curto || !x.titulo || !x.instrucao) erros.push(`Autorizar ONU, "${p.nome}", passo "${x.tipo}": falta curto, titulo ou instrucao`);
  }

  for (const k of ['mesesFidelidade', 'taxaInstalacao', 'taxaComDesconto', 'diasUteisEfetivar', 'diasDevolucao', 'multaEquipamento']) {
    if (!(Number.isFinite(cancelamento?.[k]) && cancelamento[k] > 0)) erros.push(`Regras do cancelamento: "${k}" precisa ser um número maior que zero`);
  }

  for (const k of ['multaPorcento', 'jurosMesPorcento', 'diasSuspensao', 'diasEncerramento', 'diasPrazoSemSupervisor', 'descontoSemSupervisorPorcento', 'diasDesbloqueio']) {
    if (!(Number.isFinite(cobranca?.[k]) && cobranca[k] >= 0)) erros.push(`Regras da cobrança: "${k}" precisa ser um número, zero ou maior`);
  }

  if (!Array.isArray(comercial?.planos) || !comercial.planos.length) erros.push('Comercial: falta a lista de planos (window.COMERCIAL)');
  else {
    comercial.planos.forEach((p, i) => {
      const onde = `Comercial, plano "${p.nome || i + 1}"`;
      if (!p.nome) erros.push(`${onde}: sem nome`);
      if (comercial.planos.findIndex((x) => x.nome === p.nome) !== i) erros.push(`${onde}: nome repetido`);
      if (!(Number.isFinite(p.preco) && p.preco > 0)) erros.push(`${onde}: "preco" precisa ser um número, com ponto nos centavos (119.99)`);
      if (p.emDia != null && !(Number.isFinite(p.emDia) && p.emDia > 0 && p.emDia <= p.preco)) erros.push(`${onde}: "emDia" precisa ser null ou um número até o valor de "preco"`);
    });
  }
  if (!Array.isArray(comercial?.vencimentos) || !comercial.vencimentos.length || comercial.vencimentos.some((d) => !(Number.isInteger(d) && d >= 1 && d <= 31))) erros.push('Comercial: "vencimentos" precisa ser uma lista de dias, de 1 a 31');
  if (!comercial?.textoMulta) erros.push('Comercial: falta o "textoMulta"');

  for (const k of ['textoCheia', 'pedirLocalizacao']) if (!cobertura?.[k]) erros.push(`Cobertura: falta o "${k}" (window.REGRAS_COBERTURA)`);
  for (const t of Object.values(fluxo).filter((x) => ['cobertura', 'mudancaEndereco'].includes(x.tipo))) {
    for (const r of ['tem', 'nao']) if (t.opcoes?.filter((o) => o.cobertura === r).length !== 1) erros.push(`Tela ${t.num}: precisa de uma opção com cobertura "${r}"`);
  }
  for (const k of ['valorChip', 'diasBloqueio', 'segundosAviao']) if (!(Number.isFinite(chip?.[k]) && chip[k] >= 0)) erros.push(`Chip: "${k}" precisa ser um número (window.REGRAS_CHIP)`);
  for (const [k, v] of Object.entries({ fidelidade: ['recomeca', 'continua'], multaMenor: ['nao'], comVencido: ['pode', 'pagar'], custoAparelho: ['nao'] })) if (!['', ...v].includes(plano?.[k])) erros.push(`Troca de plano: "${k}" precisa ser '' ou ${v.map((x) => `'${x}'`).join(' ou ')} (window.REGRAS_PLANO)`);
  for (const [k, v] of Object.entries({ fidelidade: ['aumenta', 'igual'], comVencido: ['pode', 'pagar'], volta: ['avisa', 'sozinha'] })) if (!['', ...v].includes(congela?.[k])) erros.push(`Congelamento: "${k}" precisa ser '' ou ${v.map((x) => `'${x}'`).join(' ou ')} (window.REGRAS_CONGELAMENTO)`);
  for (const k of ['prazoMinimoDias', 'prazoMaximoDias', 'diasLembrete']) if (!(Number.isFinite(congela?.[k]) && congela[k] >= 0)) erros.push(`Congelamento: "${k}" precisa ser um número, zero ou maior`);
  if (!mudanca?.textoCusto) erros.push('Mudança de endereço: falta o "textoCusto" (window.REGRAS_MUDANCA)');

  for (const id of TELAS_FIXAS) if (!fluxo[id]) erros.push(`Falta a tela obrigatória "${id}"`);

  // Valores que cada variável de estado pode assumir (ex.: situacao), para testar os "next" que são função
  const variaveis = {};
  for (const t of Object.values(fluxo)) {
    if (t.salvarComo) variaveis[t.salvarComo] = [...(variaveis[t.salvarComo] || []), ...(t.opcoes || []).map((o) => o.valor)];
  }

  variaveis.campos = [{ pl_aparelho: 'troca' }];
  variaveis.produto = (fluxo.s04?.produtos || []).map((p) => p.label);

  for (const p of variaveis.produto) if (!fluxo.s70?.opcoes?.some((o) => !o.so || o.so.includes(p))) erros.push(`Motivo do contato: nenhum motivo para o produto "${p}"`);
  for (const o of fluxo.s70?.opcoes || []) for (const p of o.so || []) if (!variaveis.produto.includes(p)) erros.push(`Motivo "${o.label}": o produto "${p}" não existe na tela 04`);

  const destinos = (next) => {
    if (typeof next !== 'function') return [next];
    const estados = [{}];
    for (const [nome, valores] of Object.entries(variaveis)) valores.forEach((v) => estados.push({ [nome]: v }));
    return [...new Set(estados.map((st) => next(st)))];
  };

  const ligacoes = {};
  const numeros = {};
  for (const [id, t] of Object.entries(fluxo)) {
    const onde = `Tela ${t.num || '?'} (${id})`;
    ligacoes[id] = [];
    const conferir = (next, origem) => {
      let lista;
      try { lista = destinos(next); } catch (e) { erros.push(`${origem}: a regra de destino falhou (${e.message})`); return; }
      for (const d of lista) {
        if (d && fluxo[d]) ligacoes[id].push(d);
        else erros.push(d ? `${origem} aponta para "${d}", que não existe` : `${origem} não tem destino (next)`);
      }
    };

    if (!t.titulo) erros.push(`${onde}: sem título`);
    if (!t.fala) avisos.push(`${onde}: sem fala sugerida`);
    if (!(Number.isInteger(t.etapa) && t.etapa >= 0 && t.etapa < etapas.length)) erros.push(`${onde}: etapa inválida (${t.etapa})`);
    // O resumo do atendimento é indexado pelo número: repetido, uma tela apaga o registro da outra
    if (!t.num) erros.push(`${onde}: sem número`);
    else if (numeros[t.num]) erros.push(`${onde}: número repetido, já usado em ${numeros[t.num]}`);
    else numeros[t.num] = id;

    if (t.opcoes) {
      if (!t.opcoes.length) erros.push(`${onde}: lista de opções vazia`);
      t.opcoes.forEach((o, i) => {
        const origem = `${onde}, opção "${o.label || i + 1}"`;
        if (!o.label) erros.push(`${origem}: sem texto (label)`);
        if (t.salvarComo && !o.valor) erros.push(`${origem}: falta "valor" (a tela usa salvarComo)`);
        if (t.tipo === 'finalizacao' && o.next === null) return; // encerra o atendimento
        conferir(o.next, origem);
      });
    } else {
      conferir(t.next, onde);
    }
  }

  // Telas que nenhum caminho alcança a partir do início
  const vistas = new Set();
  const fila = fluxo.s01 ? ['s01'] : [];
  while (fila.length) {
    const id = fila.pop();
    if (vistas.has(id)) continue;
    vistas.add(id);
    fila.push(...ligacoes[id]);
  }
  for (const [id, t] of Object.entries(fluxo)) {
    if (fluxo.s01 && !vistas.has(id)) avisos.push(`Tela ${t.num} (${id}): nenhum caminho leva até ela`);
  }

  return { erros, avisos, telas: Object.keys(fluxo).length };
}

function opcoesEstatisticas(arquivo = ARQUIVO) {
  const { FLUXO } = carregar(arquivo);
  const labels = (opcoes) => new Set((opcoes || []).map((o) => o.label));
  return {
    motivo: labels(FLUXO.s70?.opcoes), produto: labels(FLUXO.s04?.produtos), ligacao: labels(FLUXO.s40?.opcoes),
    avaliacao: labels(FLUXO.s41?.opcoes), resultado: labels(FLUXO.s46?.opcoes?.filter((o) => o.next === null)),
  };
}

module.exports = { validarFluxo, opcoesEstatisticas };
