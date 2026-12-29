// Campos de dia e hora sempre no padrão brasileiro. O navegador desenha <input type="date"> no idioma dele
// (12/29/2026 no Chrome em inglês), e 05/01 podia virar 1º de maio.
// O campo original continua na página, escondido, com o valor de sempre (aaaa-mm-dd e hh:mm): o resto do painel não muda.
(function () {
  const TIPOS = {
    date: { dica: 'dd/mm/aaaa', tamanho: 10, incompleto: 'Escreva dia, mês e ano, como 29/12/2026.', errado: 'Essa data não existe.' },
    time: { dica: 'hh:mm', tamanho: 5, incompleto: 'Escreva a hora e os minutos, como 14:30.', errado: 'Esse horário não existe.' },
  };
  const valorNativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const paraBr = (tipo, v) => (tipo === 'date' ? String(v || '').split('-').reverse().join('/') : String(v || '').slice(0, 5));

  // Vai pondo as barras (ou os dois-pontos) enquanto a pessoa digita. "5/1/" vira "05/01/"
  function mascara(tipo, texto, apagando) {
    const iso = tipo === 'date' && /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(texto);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    const s = tipo === 'date' ? '/' : ':';
    const n = texto.replace(/[-.\s]/g, s).split(s).map((p, i, l) => (i < l.length - 1 && i < 2 && /^\d$/.test(p) ? `0${p}` : p)).join('').replace(/\D/g, '');
    const partes = (tipo === 'date' ? [n.slice(0, 2), n.slice(2, 4), n.slice(4, 8)] : [n.slice(0, 2), n.slice(2, 4)]).filter(Boolean);
    const pede = !apagando && (tipo === 'date' ? [2, 4] : [2]).includes(n.length);
    return partes.join(s) + (pede ? s : '');
  }

  // Ao sair do campo: 29/12/26 vira 29/12/2026, 9 vira 09:00 e 930 vira 09:30
  function completar(tipo, texto) {
    const n = texto.replace(/\D/g, '');
    if (tipo === 'date') return n.length === 6 ? `${n.slice(0, 2)}/${n.slice(2, 4)}/20${n.slice(4)}` : texto;
    if (n.length === 1 || n.length === 2) return `${n.padStart(2, '0')}:00`;
    return n.length === 3 ? `0${n[0]}:${n.slice(1)}` : texto;
  }

  /** '' se faltar algo, null se não existir (31/02, 25:00) */
  function paraValor(tipo, texto) {
    if (tipo === 'time') {
      const m = /^(\d{2}):(\d{2})$/.exec(texto);
      return !m ? '' : Number(m[1]) < 24 && Number(m[2]) < 60 ? texto : null;
    }
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
    if (!m) return '';
    const iso = `${m[3]}-${m[2]}-${m[1]}`; const d = new Date(`${iso}T12:00:00Z`);
    return Number(m[3]) >= 1900 && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
  }

  function preparar(campo) {
    const tipo = campo.type; const t = TIPOS[tipo];
    const caixa = document.createElement('span'); caixa.className = 'campo-br';
    const texto = document.createElement('input');
    Object.assign(texto, { type: 'text', inputMode: 'numeric', autocomplete: 'off', placeholder: t.dica, maxLength: 20, className: 'campo-br-texto', required: campo.required, disabled: campo.disabled });
    if (campo.getAttribute('aria-label')) texto.setAttribute('aria-label', campo.getAttribute('aria-label'));
    const aviso = document.createElement('small'); aviso.className = 'campo-br-aviso'; aviso.setAttribute('role', 'alert'); aviso.hidden = true;
    campo.replaceWith(caixa);
    campo.dataset.br = '1'; campo.tabIndex = -1; campo.setAttribute('aria-hidden', 'true'); campo.required = false;
    caixa.append(texto);
    if (tipo === 'date') {
      const botao = document.createElement('button');
      Object.assign(botao, { type: 'button', className: 'campo-br-botao', title: 'Abrir o calendário', disabled: campo.disabled });
      botao.setAttribute('aria-label', 'Abrir o calendário');
      botao.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
      botao.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); try { campo.showPicker(); } catch { texto.focus(); } });
      caixa.append(botao);
    }
    caixa.append(campo, aviso);

    const ler = () => valorNativo.get.call(campo);
    function conferir(mostrar) {
      const v = paraValor(tipo, texto.value);
      const erro = !texto.value ? '' : v === null ? t.errado : !v ? t.incompleto
        : campo.min && v < campo.min ? `Escolha a partir de ${paraBr(tipo, campo.min)}.` : campo.max && v > campo.max ? `Escolha até ${paraBr(tipo, campo.max)}.` : '';
      texto.setCustomValidity(erro);
      // Enquanto digita, só some ou mostra o que já dá para saber. Incompleto aparece ao sair do campo
      const visivel = erro && (mostrar || (erro !== t.incompleto && texto.value.length >= t.tamanho)) ? erro : '';
      aviso.textContent = visivel; aviso.hidden = !visivel;
      texto.setAttribute('aria-invalid', String(Boolean(visivel)));
      return v || '';
    }
    function sincronizar() { if (!digitando) texto.value = paraBr(tipo, ler()); conferir(false); }
    // O painel ouve o campo original. "change" sai com a data completa ou ao deixar o campo, para não redesenhar no meio da digitação
    let digitando = false; let avisado = ler();
    function gravar(saiu) {
      const v = conferir(saiu); const mudou = v !== ler();
      if (mudou) valorNativo.set.call(campo, v);
      digitando = true;
      try {
        if (mudou) campo.dispatchEvent(new Event('input', { bubbles: true }));
        if (v !== avisado && (v || saiu)) { avisado = v; campo.dispatchEvent(new Event('change', { bubbles: true })); }
      } finally { digitando = false; }
    }

    texto.addEventListener('input', (ev) => {
      ev.stopPropagation();
      const apagando = String(ev.inputType || '').startsWith('delete');
      const noFim = texto.selectionStart === texto.value.length;
      const antes = texto.value.slice(0, texto.selectionStart).replace(/\D/g, '').length;
      texto.value = mascara(tipo, texto.value, apagando);
      if (!noFim) { let i = 0; for (let n = 0; i < texto.value.length && n < antes; i++) if (/\d/.test(texto.value[i])) n++; texto.setSelectionRange(i, i); }
      gravar(false);
    });
    texto.addEventListener('change', (ev) => ev.stopPropagation());
    texto.addEventListener('blur', () => { if (!texto.isConnected) return; texto.value = completar(tipo, texto.value); gravar(true); });
    // Escolheu no calendário
    campo.addEventListener('input', sincronizar);
    campo.addEventListener('change', () => { avisado = ler(); sincronizar(); });
    campo.addEventListener('focus', () => texto.focus());
    // O painel também preenche e trava o campo por código
    Object.defineProperty(campo, 'value', { configurable: true, get: ler, set(v) { valorNativo.set.call(campo, v); sincronizar(); } });
    new MutationObserver(() => { texto.disabled = campo.disabled; const b = caixa.querySelector('button'); if (b) b.disabled = campo.disabled; }).observe(campo, { attributes: true, attributeFilter: ['disabled'] });
    sincronizar();
  }

  const prepararTodos = () => document.querySelectorAll('input[type="date"]:not([data-br]), input[type="time"]:not([data-br])').forEach(preparar);
  // Telas e janelas são redesenhadas o tempo todo: prepara os campos novos antes de aparecerem
  new MutationObserver(prepararTodos).observe(document.body, { childList: true, subtree: true });
  prepararTodos();
  window.CAMPOS_BR = { mascara, completar, paraValor };
}());
