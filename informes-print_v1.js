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
    if (document.getElementById('estils-print-comu')) return;
    const style = document.createElement('style');
    style.id = 'estils-print-comu';
    style.textContent = `
        .print-header { display: none; }
        @media print {
            @page { size: A4 landscape; margin: 12mm; }
            body.imprimint-bloc * { visibility: hidden !important; }
            body.imprimint-bloc .print-actiu,
            body.imprimint-bloc .print-actiu * { visibility: visible !important; }
            body.imprimint-bloc .print-actiu { position: absolute; left: 0; top: 0; width: 100%; }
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
    document.querySelectorAll('.print-actiu').forEach(function(el) { el.classList.remove('print-actiu'); });
    if (window._printTitolOriginal) {
        document.title = window._printTitolOriginal;
        window._printTitolOriginal = null;
    }
}
window.addEventListener('afterprint', netejarImpressioBloc);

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
    bloc.classList.add('print-actiu');
    window.print();
    setTimeout(netejarImpressioBloc, 1500); // per navegadors que no llancen afterprint
    return true;
}
window.imprimirBloc = imprimirBloc;
window.printCapcalera = printCapcalera;

console.log('✅ Informes-print v1 carregat');
