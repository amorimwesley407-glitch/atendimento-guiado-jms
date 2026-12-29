(function () {
  'use strict';
  const tipos = { todos: 'Todos', atendimento: 'Atendimentos', os: 'Ordens de serviço', conexao: 'Conexão' };
  const identificar = (valor) => {
    if (!valor || /^0000/.test(String(valor))) return null;
    const data = new Date(String(valor).replace(' ', 'T'));
    return Number.isNaN(data.getTime()) ? null : data;
  };
  function eventosConexao(resumo) {
    return (resumo?.conexao || []).flatMap((l) => {
      const eventos = [];
      for (const s of l.ultimosEventos || []) if (identificar(s.fim)) eventos.push({ tipo: 'conexao', quando: s.fim, titulo: 'Sessão PPPoE encerrada', detalhe: s.causa || 'Causa não informada', referencia: l.login });
      const f = l.fibra;
      if (identificar(f?.dataLeitura)) eventos.push({ tipo: 'conexao', quando: f.dataLeitura, titulo: 'Leitura de potência óptica', detalhe: `RX ${f.rxUltimo ?? '—'} dBm · TX ${f.txUltimo ?? '—'} dBm`, referencia: l.login });
      return eventos;
    });
  }
  window.renderLinhaTempo = (estado, resumo, { esc, dataHoraBr }) => {
    const { dados, erro, todos, filtro = 'todos' } = estado;
    if (erro) return `<p class="dica">Não consegui abrir a linha do tempo: ${esc(erro)} <button class="mini" data-acao="hist-recarregar">Tentar de novo</button></p>`;
    if (!dados) return '<p class="dica"><span class="spin"></span> Consultando histórico…</p>';
    const local = dados.itens.map((x) => ({ tipo: 'painel', quando: x.quando, titulo: `${x.ligacao ? 'Ligação da JMS · ' : ''}${x.motivo || 'Atendimento no painel'}`, detalhe: x.resultado || 'Sem resultado', referencia: [x.contrato && `Contrato ${x.contrato}`, x.atendente && `Atendente: ${x.atendente}`, x.avaliacao?.os && `OS ${x.avaliacao.os}`, x.avaliacao?.funciona && `Internet ${x.avaliacao.funciona === 'sim' ? 'funcionando bem' : 'com problema'}`, ['bom', 'ruim'].includes(x.avaliacao?.tecnico) && `Técnico ${x.avaliacao.tecnico}`].filter(Boolean).join(' · '), protocolo: x.protocoloOpa }));
    const pendentes = dados.abertos.map((x) => `<div class="timeline-retorno"><b>Retorno agendado</b> · ${esc(dataHoraBr(x.quando))} · ${esc(x.motivo)} · ${esc(x.responsavelNome || '—')}${x.contrato ? ` · contrato ${esc(x.contrato)}` : ''}</div>`).join('');
    const eventos = [...local, ...(dados.eventos || []), ...eventosConexao(resumo)].filter((x) => filtro === 'todos' || (filtro === 'atendimento' ? ['painel', 'ixc'].includes(x.tipo) : x.tipo === filtro));
    eventos.sort((a, b) => (identificar(b.quando)?.getTime() || 0) - (identificar(a.quando)?.getTime() || 0));
    const lista = todos ? eventos : eventos.slice(0, 12);
    const origem = { painel: 'Painel JMS', ixc: 'IXC', os: 'Ordem de serviço', conexao: 'Conexão' };
    return `${pendentes}<div class="timeline-filtros" aria-label="Tipos de evento">${Object.entries(tipos).map(([v, label]) => `<button class="mini ${filtro === v ? 'dashboard-ativo' : ''}" data-acao="timeline-filtro" data-v="${v}" aria-pressed="${filtro === v}">${label}</button>`).join('')}</div>
      ${(dados.avisos || []).map((a) => `<p class="aviso">${esc(a)}</p>`).join('')}
      <p class="dica">Atendimentos e OS do cliente · conexão do contrato selecionado (sessões recentes e última leitura óptica).</p>
      ${lista.length ? `<ol class="timeline-lista">${lista.map((x) => `<li class="timeline-evento timeline-${x.tipo}"><time>${identificar(x.quando) ? esc(dataHoraBr(identificar(x.quando).toISOString())) : 'Data não informada'}</time><div><span class="timeline-origem">${esc(origem[x.tipo] || 'Evento')}</span><b>${esc(x.titulo)}</b>${x.detalhe ? `<p>${esc(x.detalhe)}</p>` : ''}${x.referencia ? `<small>${esc(x.referencia)}</small>` : ''}${x.protocolo ? `<button class="mini" data-acao="copiar-texto" data-texto="${esc(x.protocolo)}">${esc(x.protocolo)}</button>` : ''}</div></li>`).join('')}</ol>` : '<p class="dica">Nenhum evento encontrado para este filtro.</p>'}
      ${lista.length < eventos.length ? `<button class="mini" data-acao="hist-todos">Ver todos (${eventos.length})</button>` : ''}${dados.total > dados.itens.length ? `<p class="dica">Histórico local: ${dados.itens.length} atendimentos mais recentes de ${dados.total}.</p>` : ''}`;
  };
})();
