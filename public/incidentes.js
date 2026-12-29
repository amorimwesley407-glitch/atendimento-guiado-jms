(function () {
  'use strict';
  const pct = (g) => `${Math.round(g.proporcao * 100)}%`;
  window.avisoIncidentes = (resumo, esc) => {
    if (!resumo) return '';
    const aviso = resumo.incidentesAviso ? `<p class="aviso">${esc(resumo.incidentesAviso)}</p>` : '';
    const ordem = { Caixa: 3, PON: 2, OLT: 1 };
    const [principal, ...outros] = (resumo.incidentes || []).slice().sort((a, b) => Number(b.estado === 'confirmado') - Number(a.estado === 'confirmado') || (ordem[b.tipo] || 0) - (ordem[a.tipo] || 0));
    if (!principal) return aviso;
    const i = principal;
    return aviso + `<div class="incidente-aviso ${i.estado === 'confirmado' ? 'confirmado' : ''}"><span class="incidente-badge">${i.estado === 'confirmado' ? 'Incidente confirmado' : 'Possível falha coletiva'}</span><strong>${esc(i.nome)}</strong><p>${i.offline} de ${i.total} sessões offline na conferência${i.confirmadoEm ? ' registrada' : ' recente'}. ${i.estado === 'confirmado' ? 'Verifique a ocorrência com o NOC antes de abrir outra OS.' : 'Confirme com o NOC antes de concluir que é uma falha coletiva.'}</p>${i.observacao ? `<p>${esc(i.observacao)}</p>` : ''}${outros.length ? `<details><summary>Outros grupos relacionados (${outros.length})</summary>${outros.map((g) => `<p>${esc(g.nome)} · ${g.offline}/${g.total} offline · ${g.estado === 'confirmado' ? 'confirmado' : 'suspeita'}</p>`).join('')}</details>` : ''}</div>`;
  };

  window.renderIncidentes = (estado, { esc, icone, dataHoraBr }) => {
    const d = estado?.dados;
    const analise = d?.analise;
    const registrados = d?.registrados || [];
    const ativos = registrados.filter((x) => x.estado === 'confirmado');
    const encerrados = registrados.filter((x) => x.estado === 'encerrado');
    const suspeitas = analise?.itens.filter((x) => x.suspeita) || [];
    const itens = estado?.todos ? analise?.itens || [] : suspeitas;
    const disponivel = d?.atualizada && !d.erro;
    const horario = analise && new Date(analise.consultadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dia = analise && new Date(analise.consultadoEm).toLocaleDateString('pt-BR');
    const retorno = estado?.carregando ? 'Consultando os dados de infraestrutura…' : d?.atualizacao === 'realizada' ? `Análise concluída às ${horario}. ${suspeitas.length} grupo(s) com suspeita de falha.` : d?.atualizacao === 'aguarde' ? `A análise anterior ainda está disponível. Aguarde ${d.aguardeSegundos} segundos para atualizar novamente.` : '';
    const registro = (i) => `<div class="incidente-registro"><div><span class="incidente-badge ${i.estado === 'encerrado' ? 'encerrado' : 'confirmado'}">${i.estado === 'encerrado' ? 'Encerrado' : 'Confirmado'}</span><b>${esc(i.nome)}</b><small>${esc(dataHoraBr(i.confirmadoEm))} · ${esc(i.confirmadoPor)} · ${i.offline}/${i.total} offline ao confirmar</small>${i.observacao ? `<p>${esc(i.observacao)}</p>` : ''}${i.encerradoEm ? `<p>${esc(dataHoraBr(i.encerradoEm))} · ${esc(i.encerradoPor)} — ${esc(i.encerramento)}</p>` : ''}</div>${d.podeGerenciar && i.estado === 'confirmado' ? `<button class="mini" data-acao="inc-encerrar" data-id="${esc(i.id)}">Encerrar</button>` : ''}</div>`;
    return `<div class="incidentes-layout"><div class="painel incidente-intro"><div><h3>Monitoramento de infraestrutura</h3><p class="dica">A análise compara sessões PPPoE de contratos ativos e sem bloqueio. Confirme as suspeitas com o NOC.</p>${analise ? `<small>Última análise: ${esc(dia)} às ${esc(horario)}${!disponivel ? ' · dados desatualizados' : ''}</small>` : ''}</div><button class="primario" data-acao="inc-atualizar" ${estado?.carregando ? 'disabled' : ''}>${icone('atualizar')} ${estado?.carregando ? 'Consultando IXC…' : 'Atualizar análise'}</button></div>
      ${retorno ? `<div class="incidente-feedback ${d?.atualizacao === 'aguarde' ? 'espera' : ''}" role="status">${esc(retorno)}</div>` : ''}
      ${estado?.erro || d?.erro ? `<div class="aviso">${esc(estado?.erro || d.erro)}</div>` : ''}
      <div class="incidente-cards"><div class="painel"><small>Possíveis falhas</small><strong>${analise ? suspeitas.length : '—'}</strong></div><div class="painel"><small>Confirmados em aberto</small><strong>${ativos.length}</strong></div><div class="painel"><small>Grupos analisados</small><strong>${analise ? analise.itens.length : '—'}</strong></div></div>
      <div class="painel"><div class="incidente-titulo"><h3>Resultado da análise</h3><label class="check"><input type="checkbox" data-acao="inc-todos" ${estado?.todos ? 'checked' : ''}> Mostrar todos os grupos</label></div>
        ${analise ? `<p class="dica">Suspeita a partir de ${d.criterios.minimoOffline} sessões offline e ${Math.round(d.criterios.proporcao * 100)}% do grupo. OLTs, PONs e caixas podem incluir as mesmas sessões.</p>${itens.length ? `<div class="incidente-tabela"><table class="tabela"><thead><tr><th>Infraestrutura</th><th>Sessões offline</th><th>Proporção</th><th>Situação</th><th></th></tr></thead><tbody>${itens.map((g) => { const ativo = ativos.some((x) => x.chave === g.chave); return `<tr><td><b>${esc(g.nome)}</b><br><small>${esc(g.tipo)}${g.desconhecidos ? ` · ${g.desconhecidos} sem estado` : ''}</small></td><td>${g.offline} / ${g.total}</td><td><div class="incidente-proporcao"><span>${pct(g)}</span><div class="dashboard-trilho"><span style="width:${pct(g)}"></span></div></div></td><td><span class="diag-selo ${ativo ? 'diag-critico' : g.suspeita ? `diag-${g.nivel}` : 'diag-normal'}">${ativo ? 'Confirmado' : g.encerradoDepois ? 'Encerrado ap?s an?lise' : g.suspeita ? 'Suspeita' : 'Abaixo do alerta'}</span></td><td>${d.podeGerenciar && disponivel && g.suspeita && !ativo ? `<button class="mini" data-acao="inc-confirmar" data-id="${esc(g.chave)}">Confirmar</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="dica">Nenhuma suspeita encontrada nesta análise.</p>'}` : '<p class="dica">Atualize a análise para consultar a infraestrutura.</p>'}</div>
      <div class="painel"><h3>Incidentes confirmados em aberto</h3>${ativos.length ? ativos.map(registro).join('') : '<p class="dica">Nenhum incidente confirmado em aberto.</p>'}</div>
      <div class="painel"><h3>Histórico de incidentes encerrados</h3>${encerrados.length ? encerrados.slice(0, 20).map(registro).join('') : '<p class="dica">Nenhum incidente encerrado.</p>'}</div></div>`;
  };
})();
