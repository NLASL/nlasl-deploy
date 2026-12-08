// ============================================================
// INFORMES-PRINT v1 — Helper comú d'impressió / PDF
// Un sol lloc per a tots els llistats filtrables (reparacions, tractaments, ...).
//
// ÚS en una vista:
//   1) Posar el contingut a imprimir dins un contenidor amb id propi (p.ex. 'rep-consulta-imprimible').
//   2) Dins del contenidor, començar amb printCapcalera('Títol', [['Finca','X'], ...]).
//   3) Els elements que NO han de sortir al PDF (botons, columna d'accions) porten class="no-print".
//   4) Botó: onclick="imprimirBloc('rep-consulta-imprimible', 'Nom_fitxer')".
// Al diàleg d'impressió cal triar «Desa com a PDF».
// ============================================================

(function injectarEstilsImpressioComu() {
    const antic = document.getElementById('estils-print-comu');
    if (antic) antic.remove();
    const style = document.createElement('style');
    style.id = 'estils-print-comu';
    style.textContent = `
        .print-header { display: none; }
        @media print {
            @page { size: A4 landscape; margin: 12mm; }
            html, body.imprimint-bloc { height: auto !important; min-height: 0 !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; }
            /* El que no és del bloc es treu del flux (no només s'amaga): així no queden pàgines en blanc */
            body.imprimint-bloc .print-amaga { display: none !important; }
            body.imprimint-bloc .print-cami {
                display: block !important; position: static !important; float: none !important;
                height: auto !important; min-height: 0 !important; max-height: none !important;
                overflow: visible !important; margin: 0 !important; padding: 0 !important;
                border: 0 !important; box-shadow: none !important; width: auto !important; transform: none !important;
            }
            body.imprimint-bloc .print-actiu .print-header { display: block !important; }
            body.imprimint-bloc .print-actiu .no-print { display: none !important; }
            body.imprimint-bloc .print-actiu table { width: 100%; font-size: 11px; }
            body.imprimint-bloc .print-actiu tr { page-break-inside: avoid; }
            body.imprimint-bloc .print-actiu thead { display: table-header-group; }
            body.imprimint-bloc .print-actiu * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
    `;
    document.head.appendChild(style);
})();

function printEsc(v) {
    return String(v === null || v === undefined ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Capçalera del PDF. filtres: [[etiqueta, valor], ...]; els buits s'ignoren.
// Sense cap filtre, ho diu explícitament (un PDF filtrat i un de complet no s'han de poder confondre).
function printCapcalera(titol, filtres, nota) {
    const actius = (filtres || []).filter(function(f) { return f && f[1] !== '' && f[1] !== null && f[1] !== undefined; });
    const text = actius.length
        ? actius.map(function(f) { return '<strong>' + printEsc(f[0]) + ':</strong> ' + printEsc(f[1]); }).join(' · ')
        : '<strong>Sense filtres</strong>';
    return '<div class="print-header">' +
        '<h2 style="margin:0 0 4px 0;">' + printEsc(titol) + '</h2>' +
        '<p style="margin:0 0 4px 0;">' + text + '</p>' +
        (nota ? '<p style="margin:0 0 4px 0;color:#666;font-size:12px;">' + printEsc(nota) + '</p>' : '') +
        '<p style="margin:0 0 12px 0;color:#666;font-size:12px;">Generat el ' + new Date().toLocaleDateString('ca-ES') + '</p>' +
        '</div>';
}

function netejarImpressioBloc() {
    document.body.classList.remove('imprimint-bloc');
    document.querySelectorAll('.print-actiu, .print-cami, .print-amaga').forEach(function(el) {
        el.classList.remove('print-actiu', 'print-cami', 'print-amaga');
    });
    if (window._printTitolOriginal) {
        document.title = window._printTitolOriginal;
        window._printTitolOriginal = null;
    }
}
window.addEventListener('afterprint', netejarImpressioBloc);

// Marca el camí del bloc fins al body: els germans de cada nivell s'amaguen (display:none)
// i els ascendents es "planxen" (sense alçada, marges ni overflow).
function prepararCamiImpressio(bloc) {
    bloc.classList.add('print-actiu');
    let node = bloc;
    while (node && node !== document.body) {
        const pare = node.parentElement;
        if (!pare) break;
        Array.prototype.forEach.call(pare.children, function(fill) {
            if (fill !== node) fill.classList.add('print-amaga');
        });
        if (pare !== document.body) pare.classList.add('print-cami');
        node = pare;
    }
}

// Imprimeix només el bloc indicat. nomFitxer: nom que proposarà el navegador per al PDF.
function imprimirBloc(idBloc, nomFitxer) {
    const bloc = document.getElementById(idBloc);
    if (!bloc) {
        if (typeof mostrarNotificacio === 'function') mostrarNotificacio('No hi ha res per imprimir', 'warning');
        return false;
    }
    netejarImpressioBloc();
    window._printTitolOriginal = document.title;
    if (nomFitxer) document.title = nomFitxer;
    document.body.classList.add('imprimint-bloc');
    prepararCamiImpressio(bloc);
    window.print();
    setTimeout(netejarImpressioBloc, 1500); // per navegadors que no llancen afterprint
    return true;
}
window.imprimirBloc = imprimirBloc;
window.printCapcalera = printCapcalera;

console.log('✅ Informes-print v1 carregat');
