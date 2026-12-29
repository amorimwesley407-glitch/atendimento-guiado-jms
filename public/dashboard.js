(function () {
  'use strict';
  window.criarVisualDashboard = ({ esc, periodoDashboard, icone, carregandoHtml, dataHoraBr }) => {
    function corpoDashboard(d) {
      const usuarios = d.dados?.usuarios || [];
      const periodo = [[1, 'Hoje'], [7, 'Últimos 7 dias'], [30, 'Últimos 30 dias']];
      return `<div class="dashboard">
        <div class="painel dashboard-filtros">
          <div class="dashboard-periodos" aria-label="Períodos rápidos">${periodo.map(([dias, label]) => {
            const p = periodoDashboard(dias);
            const ativo = p.inicio === d.inicio && p.fim === d.fim;
            return `<button class="mini ${ativo ? 'dashboard-ativo' : ''}" data-acao="dash-periodo" data-dias="${dias}" aria-pressed="${ativo}">${label}</button>`;
          }).join('')}</div>
          <form data-acao="dash-filtrar" class="dashboard-form">
            <label class="campo"><span>De</span><input type="date" name="inicio" required value="${esc(d.inicio)}"></label>
            <label class="campo"><span>Até</span><input type="date" name="fim" required value="${esc(d.fim)}"></label>
            <label class="campo"><span>Atendente</span><select name="usuario"><option value="">Toda a equipe</option>${usuarios.map((u) => `<option value="${esc(u.usuario)}" ${d.usuario === u.usuario ? 'selected' : ''}>${esc(u.nome)}${u.ativo ? '' : ' (inativo)'}</option>`).join('')}</select></label>
            <button class="primario" type="submit" ${d.carregando ? 'disabled' : ''}>Aplicar filtros</button>
          </form>
        </div><div id="dashboard-resultados" aria-live="polite">${resultadosDashboard(d)}</div></div>`;
    }

    function resultadosDashboard(estado) {
      if (estado.carregando) return carregandoHtml('Carregando indicadores…');
      if (estado.erro) return `<div class="erro">${esc(estado.erro)} <button class="mini" data-acao="dash-atualizar">Tentar novamente</button></div>`;
      const d = estado.dados;
      if (!d) return '';
      const numero = (n) => Number(n).toLocaleString('pt-BR');
      const taxa = d.taxaResolucao == null ? '—' : `${Math.round(d.taxaResolucao * 100)}%`;
      const tempo = d.tempoMedioMin == null ? '—' : `${numero(Math.round(d.tempoMedioMin * 10) / 10)} min`;
      const nomes = new Map(d.usuarios.map((u) => [u.usuario, u.nome]));
      const cards = [
        ['Finalizados', numero(d.finalizados), 'No período selecionado', 'atendimento', ''],
        ['Taxa de resolução', taxa, `${numero(d.resolvidos)} resolvido(s) no período`, 'check', 'verde'],
        ['Tempo médio', tempo, `${numero(d.amostraDuracao)} atendimento(s) sem retorno`, 'relogio', ''],
        ['Retornos pendentes', numero(d.retornosPendentes), 'Fila atual', 'agenda', ''],
        ['Retornos atrasados', numero(d.retornosAtrasados), 'Horário combinado já passou', 'relogio', d.retornosAtrasados ? 'vermelho' : ''],
        ['OS em aberto', d.osAbertas == null ? '—' : numero(d.osAbertas), d.osAbertas == null ? 'IXC indisponível' : 'Total atual no IXC · toda a equipe', 'os', ''],
      ];
      const barras = (itens, vazio) => {
        if (!itens.length) return `<p class="dashboard-vazio">${esc(vazio)}</p>`;
        const max = Math.max(...itens.map((x) => x.total), 1);
        return `<div class="dashboard-barras">${itens.map((x) => `<div class="dashboard-barra"><div><span>${esc(x.label)}</span><strong>${numero(x.total)}</strong></div><div class="dashboard-trilho"><span style="width:${x.total / max * 100}%"></span></div></div>`).join('')}</div>`;
      };
      const porHora = d.horas?.length > 0;
      const tituloGrafico = porHora ? 'Atendimentos por hora' : 'Atendimentos por dia';
      const pontos = porHora ? d.horas.map((x) => ({ ...x, label: `${String(x.hora).padStart(2, '0')}h` })) : d.serie.map((x) => ({ ...x, label: x.dia.slice(8, 10) + '/' + x.dia.slice(5, 7) }));
      const maxDia = Math.max(...pontos.map((x) => x.total), 1);
      const historico = d.finalizados ? `<div class="dashboard-legenda"><span><i></i> Resolvidos</span><span><i></i> Outros resultados</span></div><div class="dashboard-grafico" role="group" aria-label="${tituloGrafico}">${pontos.map((x) => `<div class="dashboard-coluna" title="${esc(x.label)}: ${x.total} finalizado(s), ${x.resolvidos} resolvido(s)"><strong>${numero(x.total)}</strong><div class="dashboard-coluna-trilho"><span style="height:${x.total / maxDia * 100}%"><i style="height:${x.total ? x.resolvidos / x.total * 100 : 0}%"></i></span></div><small>${esc(x.label)}</small></div>`).join('')}</div>` : '<p class="dashboard-vazio">Nenhum atendimento finalizado no período. Os indicadores serão preenchidos conforme a equipe concluir os atendimentos.</p>';
      return `<div class="dashboard-status"><span>Atualizado ${esc(dataHoraBr(d.atualizadoEm))}</span><button class="mini" data-acao="dash-atualizar">${icone('atualizar')} Atualizar</button></div>
        <div class="dashboard-cards">${cards.map(([label, valor, detalhe, simbolo, cor]) => `<div class="painel dashboard-card ${cor}"><div>${esc(label)}${icone(simbolo)}</div><strong>${esc(valor)}</strong><small>${esc(detalhe)}</small></div>`).join('')}</div>
        <div class="painel dashboard-evolucao"><h3>${tituloGrafico}</h3>${historico}</div>
        <div class="dashboard-grade"><div class="painel"><h3>Principais motivos</h3>${barras(d.motivos, 'Nenhum motivo registrado no período.')}</div><div class="painel"><h3>Resultados</h3>${barras(d.resultados, 'Nenhum resultado registrado no período.')}</div></div>
        <div class="painel"><h3>Atendimentos por atendente</h3>${barras(d.equipe.map((x) => ({ ...x, label: nomes.get(x.label) || x.label })), 'Nenhum atendimento registrado no período.')}</div>`;
    }

    return { corpoDashboard, resultadosDashboard };
  };
})();
