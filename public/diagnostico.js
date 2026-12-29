(function () {
  'use strict';
  const niveis = { normal: 'Normal', atencao: 'Atenção', degradado: 'Degradado', critico: 'Crítico' };
  window.renderDiagnostico = (d, esc, { titulo = 'Diagnóstico técnico', controles = '', dados = '', integrado = false } = {}) => {
    if (!d?.nivel) return '';
    const selo = (nivel) => `<span class="diag-selo diag-${niveis[nivel] ? nivel : 'atencao'}">${esc(niveis[nivel] || 'Atenção')}</span>`;
    const evidencias = (l) => `<ul>${l.evidencias.map((e) => `<li><span class="diag-ponto diag-${niveis[e.nivel] ? e.nivel : 'atencao'}" aria-label="${esc(niveis[e.nivel] || 'Atenção')}"></span>${esc(e.texto)}</li>`).join('')}</ul>`;
    return `<section class="diag-avancado ${integrado ? 'diag-integrado' : ''}" aria-label="${esc(titulo)}">
      <div class="diag-cabecalho"><h3>${esc(titulo)}</h3><div class="diag-controles">${selo(d.nivel)}${controles}</div></div>
      <p class="diag-motivo">${esc(d.motivo)}</p>
      <div class="diag-acao"><b>Próxima ação sugerida</b><p>${esc(d.acao)}</p></div>
      ${dados}
      ${integrado && d.logins.length ? `<details class="diag-evidencias"><summary><span>Ver evidências do diagnóstico</span><span class="diag-expansor" aria-hidden="true">⌄</span></summary>${d.logins.map((l) => `<div class="diag-login"><div>${esc(l.login)} ${selo(l.nivel)}</div>${evidencias(l)}</div>`).join('')}</details>` : d.logins.map((l) => `<details class="diag-evidencias" ${d.logins.length === 1 ? 'open' : ''}><summary><span>${esc(l.login)}</span>${selo(l.nivel)}</summary>${evidencias(l)}</details>`).join('')}
      ${d.alertas.filter((a) => integrado ? /múltiplos/.test(a) : /financeira|boleto|Consulta de OS|múltiplos/.test(a)).map((a) => `<p class="diag-nota">${esc(a)}</p>`).join('')}
    </section>`;
  };
})();
