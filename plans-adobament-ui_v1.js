// ============================================================
// PLANS ADOBAMENT - UI v2
// Vista principal, modal nou pla, detall amb línies en edició
// (patró "staging" com a Compres: edició en memòria + X per
// descartar files + un únic botó Guardar que persisteix tot)
// Requereix: plans-adobament_v1.js (lògica CRUD + candidats)
// ============================================================

let plansAdobamentCache = [];
let plaAdobamentActual = null;
let liniesPlaOriginals = [];   // tal com són a la BD (per detectar eliminacions)
let liniesPlaStaging = [];
let filtrePla = { cultiu: '', regim: '', precedent: '', estat: '' };   // filtres de visualització (no afecten el que es guarda)     // còpia editable en memòria (encara no guardada)

// ============================================================
// ENTRADA DE VISTA
// (afegir a canviarVista(): case 'plans-adobament': carregarVistaPlansAdobament(); break;)
// ============================================================

async function carregarVistaPlansAdobament() {
    const container = document.getElementById('view-container');
    container.innerHTML = '<p>⏳ Carregant plans d\'adobament...</p>';
    try {
        plansAdobamentCache = await getPlansAdobament();
        filtrePla = { cultiu: '', regim: '', precedent: '', estat: '' };
        mostrarLlistaPlansAdobament();
    } catch (error) {
        mostrarNotificacio('Error carregant plans d\'adobament: ' + error.message, 'error');
        container.innerHTML = '<p style="color:#c00;">Error carregant les dades.</p>';
    }
}

function mostrarLlistaPlansAdobament() {
    const container = document.getElementById('view-container');

    let html = '<h2>🌱 Plans d\'Adobament</h2>';
    html += '<p style="color:#666; font-size:13px; margin-bottom:20px;">RD 1051/2022 — Pla d\'adobament (regadiu i secà a partir de 10 Ha). Un pla per campanya, corregible per circumstàncies sobrevingudes (sequera, calamarsada, pluja excessiva...).</p>';

    if (hasPermission('insert')) {
        html += '<button class="btn-primary" onclick="obrirModalNouPlaAdobament()" style="margin-bottom:20px;">➕ Nou Pla</button>';
    }

    if (plansAdobamentCache.length === 0) {
        html += '<p style="color:#999;">No hi ha cap pla d\'adobament creat encara.</p>';
        container.innerHTML = html;
        return;
    }

    html += '<table class="taula-dades"><thead><tr>';
    html += '<th>Campanya</th><th>Nom</th><th>Assessor tècnic</th><th>Data elaboració</th><th>Estat</th><th>Accions</th>';
    html += '</tr></thead><tbody>';

    plansAdobamentCache.forEach(pla => {
        const estatColor = pla.estat === 'validat' ? '#2e7d32' : (pla.estat === 'presentat' ? '#1565c0' : '#999');
        html += '<tr>';
        html += '<td><strong>' + pla.campanya + '</strong></td>';
        html += '<td>' + (pla.nom || '-') + '</td>';
        html += '<td>' + (pla.assessor_tecnic || '<span style="color:#c00;">Pendent</span>') + '</td>';
        html += '<td>' + (pla.data_elaboracio ? formatData(pla.data_elaboracio) : '-') + '</td>';
        html += '<td><span style="color:' + estatColor + '; font-weight:bold;">' + (pla.estat || 'esborrany') + '</span></td>';
        html += '<td>';
        html += '<button class="btn-secondary" onclick="obrirDetallPlaAdobament(\'' + pla.id + '\')">📋 Obrir</button> ';
        if (hasPermission('delete')) {
            html += '<button class="btn-danger" onclick="eliminarPlaAdobamentAccio(\'' + pla.id + '\')">🗑️</button>';
        }
        html += '</td>';
        html += '</tr>';
    });

    html += '</tbody></table>';
    container.innerHTML = html;
}

// ============================================================
// MODAL NOU PLA
// ============================================================

function obrirModalNouPlaAdobament() {
    const campanyaDefecte = (typeof obtenirCampanyaActual === 'function') ? obtenirCampanyaActual() : new Date().getFullYear();

    let html = '<div class="modal-overlay" id="modal-nou-pla-adobament">';
    html += '<div class="modal-content">';
    html += '<h3>➕ Nou Pla d\'Adobament</h3>';
    html += '<div class="form-group"><label>Campanya *</label><input type="number" id="pla-campanya" value="' + campanyaDefecte + '" required></div>';
    html += '<div class="form-group"><label>Nom (opcional)</label><input type="text" id="pla-nom" placeholder="Pla adobament ' + campanyaDefecte + '"></div>';
    html += '<div class="form-group"><label>Assessor tècnic</label><input type="text" id="pla-assessor" placeholder="Nom i núm. col·legiat"></div>';
    html += '<div class="form-group"><label>Data elaboració</label><input type="date" id="pla-data-elaboracio"></div>';
    html += '<div class="form-group"><label>Observacions</label><textarea id="pla-observacions" rows="3"></textarea></div>';
    html += '<div class="modal-actions">';
    html += '<button class="btn-primary" onclick="guardarNouPlaAdobament()">Guardar</button>';
    html += '<button class="btn-secondary" onclick="tancarModal(\'modal-nou-pla-adobament\')">Cancel·lar</button>';
    html += '</div></div></div>';

    document.body.insertAdjacentHTML('beforeend', html);
}

async function guardarNouPlaAdobament() {
    const campanya = parseInt(document.getElementById('pla-campanya').value);
    if (!campanya) {
        mostrarNotificacio('La campanya és obligatòria', 'warning');
        return;
    }

    const pla = {
        campanya: campanya,
        nom: document.getElementById('pla-nom').value || null,
        assessor_tecnic: document.getElementById('pla-assessor').value || null,
        data_elaboracio: document.getElementById('pla-data-elaboracio').value || null,
        observacions: document.getElementById('pla-observacions').value || null,
        estat: 'esborrany'
    };

    try {
        const nouPla = await createPlaAdobament(pla);
        tancarModal('modal-nou-pla-adobament');
        mostrarNotificacio('Pla d\'adobament creat correctament', 'success');
        await carregarVistaPlansAdobament();
        obrirDetallPlaAdobament(nouPla.id);
    } catch (error) {
        mostrarNotificacio('Error creant el pla: ' + error.message, 'error');
    }
}

async function eliminarPlaAdobamentAccio(id) {
    if (!confirm('Segur que vols eliminar aquest pla d\'adobament? Aquesta acció es pot desfer contactant amb l\'administrador.')) return;
    try {
        await deletePlaAdobament(id);
        mostrarNotificacio('Pla eliminat', 'success');
        await carregarVistaPlansAdobament();
    } catch (error) {
        mostrarNotificacio('Error eliminant el pla: ' + error.message, 'error');
    }
}

// ============================================================
// DETALL DEL PLA — LÍNIES EN EDICIÓ (STAGING)
// ============================================================

async function obrirDetallPlaAdobament(plaId) {
    const container = document.getElementById('view-container');
    container.innerHTML = '<p>⏳ Carregant pla...</p>';

    try {
        plaAdobamentActual = await getPlaAdobament(plaId);
        liniesPlaOriginals = await getLiniesPla(plaId);
        // Còpia profunda per a l'edició en memòria — no toca la BD fins a "Guardar"
        liniesPlaStaging = liniesPlaOriginals.map(l => ({ ...l, aplicacions_previstes: l.aplicacions_previstes ? [...l.aplicacions_previstes] : [] }));
        mostrarDetallPlaAdobament();
    } catch (error) {
        mostrarNotificacio('Error carregant el pla: ' + error.message, 'error');
    }
}

function hiHaCanvisPendents() {
    // Hi ha canvis si el nombre de línies difereix, o si hi ha alguna sense id (nova)
    if (liniesPlaStaging.length !== liniesPlaOriginals.length) return true;
    if (liniesPlaStaging.some(l => !l.id)) return true;
    return JSON.stringify(liniesPlaStaging) !== JSON.stringify(liniesPlaOriginals.map(l => ({ ...l })));
}

function mostrarDetallPlaAdobament() {
    const container = document.getElementById('view-container');
    const pla = plaAdobamentActual;
    const linies = liniesPlaStaging;
    const resum = calcularResumPla(linies);
    const pendent = hiHaCanvisPendents();

    let html = '<button class="btn-secondary" onclick="tornarLlistaPlansAmbAvis()" style="margin-bottom:15px;">⬅️ Tornar al llistat</button>';
    html += '<h2>🌱 Pla d\'Adobament — Campanya ' + pla.campanya + '</h2>';

    // Capçalera resum
    html += '<div style="display:flex; gap:15px; margin-bottom:20px; flex-wrap:wrap;">';
    html += statCardAdobament('📏', resum.superficieTotal.toFixed(2) + ' Ha', 'Superfície (regadiu ' + resum.superficieRegadiu.toFixed(2) + ' / secà ' + resum.superficieSeca.toFixed(2) + ')');
    html += statCardAdobament('🌾', (resum.produccioTotalKg / 1000).toFixed(1) + ' t', 'Producció esperada');
    html += statCardAdobament('🌿', resum.numLinies, 'Parcel·les al pla');
    html += statCardAdobament('N', resum.nTotalKg.toFixed(0) + ' kg', 'Nitrogen total');
    html += statCardAdobament('P₂O₅', resum.pTotalKg.toFixed(0) + ' kg', 'Fòsfor total');
    html += statCardAdobament('K₂O', resum.kTotalKg.toFixed(0) + ' kg', 'Potassi total');
    if (resum.liniesSenseRendiment > 0) {
        html += statCardAdobament('⚠️', resum.liniesSenseRendiment, 'Sense rendiment esperat', '#e65100');
    }
    if (resum.liniesSenseSol > 0) {
        html += statCardAdobament('⚠️', resum.liniesSenseSol, 'Sense dades de sòl', '#e65100');
    }
    html += '</div>';

    // Dades capçalera del pla
    html += '<div class="card" style="margin-bottom:20px; padding:15px;">';
    html += '<div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:10px;">';
    html += '<div><label style="display:block; font-size:12px; color:#666;">Assessor tècnic</label>';
    html += '<input type="text" value="' + (pla.assessor_tecnic || '') + '" onblur="guardarCampCapcaleraPla(\'assessor_tecnic\', this.value)"></div>';
    html += '<div><label style="display:block; font-size:12px; color:#666;">Data elaboració</label>';
    html += '<input type="date" value="' + (pla.data_elaboracio || '') + '" onchange="guardarCampCapcaleraPla(\'data_elaboracio\', this.value)"></div>';
    html += '<div><label style="display:block; font-size:12px; color:#666;">Estat</label>';
    html += '<select onchange="guardarCampCapcaleraPla(\'estat\', this.value)">';
    ['esborrany', 'validat', 'presentat'].forEach(e => {
        html += '<option value="' + e + '"' + (pla.estat === e ? ' selected' : '') + '>' + e + '</option>';
    });
    html += '</select></div>';
    html += '</div></div>';
    // Nota: la capçalera del pla (assessor/data/estat) es continua desant a l'instant (onblur),
    // ja que no forma part de les línies en edició. Només les línies segueixen el patró staging.

    const campanyesBase = [...new Set(linies.map(l => l.parcelles && l.parcelles.campanya)
        .filter(c => c && Number(c) < Number(pla.campanya)))];
    if (campanyesBase.length > 0) {
        html += '<div style="background:#fff8e1; border:1px solid #ffe082; border-radius:6px; padding:8px 12px; margin-bottom:12px; font-size:12px;">' +
            'ℹ️ Algunes línies es basen en parcel·les de la campanya ' + campanyesBase.join(', ') +
            ' (DUN ' + pla.campanya + ' pendent d\'importar). El cultiu precedent és el d\'aquella campanya; cal confirmar el cultiu actual.</div>';
    }

    // Accions
    html += '<div style="margin-bottom:15px; display:flex; align-items:center; gap:10px;">';
    html += '<button class="btn-secondary" onclick="afegirCandidatsLiniesPlaAccio(\'' + pla.id + '\', ' + pla.campanya + ')">⚙️ Afegir línies (regadiu + secà)</button>';
    html += '<button class="btn-secondary" onclick="obrirSelectorAfegirParcellaManual()">➕ Afegir parcel·la manualment</button>';
    html += '<button class="btn-secondary" onclick="importarSembraQuadernAccio()">🌾 Importar sembra del quadern</button>';
    html += '<button class="btn-secondary" onclick="obrirModalSembraAccio()">📝 Sembra manual (enganxar llista)</button>';
    html += '<button class="btn-secondary" onclick="exportarResumPlaAdobamentCSV()">📥 Exportar CSV</button>';
    html += '<button class="btn-secondary" onclick="exportarPrevisioCultiusCSV()">📊 Previsió cultius (gestoria)</button>';
    html += '<button class="btn-secondary" onclick="imprimirPlaAdobament()">🖨️ Imprimir / PDF per signar</button>';
    html += '<div style="flex:1;"></div>';
    html += '<button class="btn-primary" onclick="guardarLiniesPlaAccio()"' + (pendent ? '' : ' disabled') + '>💾 Guardar canvis' + (pendent ? ' <span style="color:#ffeb3b;">●</span>' : '') + '</button>';
    html += '</div>';

    if (pendent) {
        html += '<p style="color:#e65100; font-size:12px; margin-top:-10px; margin-bottom:15px;">⚠️ Tens canvis sense guardar a les línies.</p>';
    }

    if (linies.length === 0) {
        html += '<p style="color:#999;">Aquest pla encara no té línies. Prem "Afegir línies" per proposar-les a partir de les parcel·les de la campanya ' + pla.campanya + '.</p>';
        container.innerHTML = html;
        return;
    }

    html += htmlFiltresPla(linies);

    // Taula de línies (edició en memòria)
    html += '<div style="overflow-x:auto;"><table class="taula-dades" style="min-width:1750px;"><thead><tr>';
    html += '<th>Parcel·la</th><th>Cultiu/Var.</th><th>Règim</th><th>Ha</th><th>Rend. esperat (kg/ha)</th><th>Producció (kg)</th>';
    html += '<th>Cultiu precedent</th>';
    html += '<th>pH</th><th>N sòl</th><th>P sòl</th><th>K sòl</th><th>M.O. %</th>';
    html += '<th>N nec. (kg/ha)</th><th>P nec. (kg/ha)</th><th>K nec. (kg/ha)</th>';
    html += '<th>Tipus adob</th><th>Mesures reducció emissions</th><th></th>';
    html += '</tr></thead><tbody>';

    linies.forEach((linia, index) => {
        if (!liniaPassaFiltre(linia)) return;
        const p = linia.parcelles || {};
        const esNova = !linia.id;
        const faltenValors = [linia.rendiment_esperat, linia.n_necessari, linia.p_necessari, linia.k_necessari]
            .some(v => v === null || v === undefined);
        const fonsFila = (faltenValors || linia._cultiuPendent) ? '#fff3e0' : (esNova ? '#f0f7ff' : '');
        html += '<tr' + (fonsFila ? ' style="background:' + fonsFila + ';"' : '') + '>';
        html += '<td>' + (p.nom || '-') + (esNova ? ' <span style="font-size:10px; color:#1565c0;">(nova)</span>' : '') + (p.finca ? '<br><small style="color:#999;">' + p.finca + '</small>' : '') + '</td>';
        const etCultiu = etiquetaCultiuLinia(linia);
        html += '<td><input type="text" list="llista-cultius-pla" value="' + etCultiu.cultiu.replace(/"/g, '&quot;') + '" ' +
            'style="width:110px;' + (linia._cultiuPendent ? ' border:2px solid #e65100;' : '') + '" ' +
            'onchange="canviarCultiuLiniaAccio(' + index + ', this.value)">' +
            (linia._cultiuPendent ? '<br><small style="color:#e65100;">⚠ confirmar cultiu</small>' : '') +
            '<br><small>' + etCultiu.varietat + '</small></td>';
        html += '<td>' + (p.regadiu ? 'Regadiu' : 'Secà') +
            '<br><a href="#" style="font-size:11px;" onclick="aplicarValorsMateixCultiuAccio(' + index + '); return false;">⇊ copiar a mateix cultiu</a></td>';
        html += '<td>' + (p.superficie || '-') + '</td>';
        html += campEditableNumeric(index, 'rendiment_esperat', linia.rendiment_esperat, 80);
        const produccioActual = produccioLiniaKg(linia);
        html += '<td id="prod-' + index + '">' + (produccioActual === null ? '-' : produccioActual.toLocaleString('ca-ES')) + '</td>';

        // Cultiu precedent + suggeriment (el suggeriment només emplena el camp en memòria)
        html += '<td>';
        html += '<input type="text" value="' + (linia.cultiu_precedent || '') + '" style="width:110px;" ';
        html += 'oninput="actualitzarCampStaging(' + index + ', \'cultiu_precedent\', this.value)">';
        html += '<br><a href="#" style="font-size:11px;" onclick="suggerirPrecedentAccio(' + index + '); return false;">🔍 suggerir</a>';
        html += '<div id="suggeriments-' + index + '"></div>';
        html += '</td>';

        html += campEditableNumeric(index, 'ph', linia.ph, 60);
        html += campEditableNumeric(index, 'n_sol', linia.n_sol, 60);
        html += campEditableNumeric(index, 'p_sol', linia.p_sol, 60);
        html += campEditableNumeric(index, 'k_sol', linia.k_sol, 60);
        html += campEditableNumeric(index, 'materia_organica', linia.materia_organica, 60);

        html += campEditableNumeric(index, 'n_necessari', linia.n_necessari, 70);
        html += campEditableNumeric(index, 'p_necessari', linia.p_necessari, 70);
        html += campEditableNumeric(index, 'k_necessari', linia.k_necessari, 70);

        const tipusAdobActual = (linia.aplicacions_previstes && linia.aplicacions_previstes[0] && linia.aplicacions_previstes[0].tipus_adob) || '';
        html += '<td><input type="text" value="' + tipusAdobActual + '" placeholder="tipus adob" style="width:110px;" ';
        html += 'oninput="actualitzarTipusAdobStaging(' + index + ', this.value)"></td>';
        html += '<td><input type="text" value="' + (linia.mesures_emissions || '') + '" placeholder="p.ex. incorporació &lt;4h" style="width:130px;" ';
        html += 'oninput="actualitzarCampStaging(' + index + ', \'mesures_emissions\', this.value)"></td>';

        html += '<td><button type="button" onclick="eliminarLiniaStagingAccio(' + index + ')" ';
        html += 'style="background:none;border:none;color:#f44336;cursor:pointer;font-size:16px;" title="Descartar línia">✕</button></td>';
        html += '</tr>';
    });

    html += '</tbody></table></div>';

    html += '<div style="margin-top:15px; display:flex; justify-content:flex-end;">';
    html += '<button class="btn-primary" onclick="guardarLiniesPlaAccio()"' + (pendent ? '' : ' disabled') + '>💾 Guardar canvis</button>';
    html += '</div>';

    container.innerHTML = html;
}

// ============================================================
// FILTRES DE VISUALITZACIÓ (cultiu, règim, cultiu precedent, estat)
// Només amaguen files: l'índex del staging es conserva, així que
// editar, descartar i guardar funciona igual amb filtres actius.
// ============================================================

function liniaFaltenValors(l) {
    return [l.rendiment_esperat, l.n_necessari, l.p_necessari, l.k_necessari]
        .some(v => v === null || v === undefined);
}

function liniaPassaFiltre(l) {
    const p = l.parcelles || {};
    if (filtrePla.cultiu && normalitzarText(l.cultiu) !== filtrePla.cultiu) return false;
    if (filtrePla.regim === 'regadiu' && !p.regadiu) return false;
    if (filtrePla.regim === 'seca' && p.regadiu) return false;

    const precedent = normalitzarText(l.cultiu_precedent);
    if (filtrePla.precedent === '__BUIT__') {
        if (precedent !== '') return false;
    } else if (filtrePla.precedent && precedent !== filtrePla.precedent) {
        return false;
    }

    if (filtrePla.estat === 'falten_valors' && !liniaFaltenValors(l)) return false;
    if (filtrePla.estat === 'sense_sol' && l.ph !== null && l.ph !== undefined) return false;
    if (filtrePla.estat === 'noves' && l.id) return false;
    return true;
}

function htmlFiltresPla(linies) {
    const cultius = {}, precedents = {};
    linies.forEach(l => {
        const c = normalitzarText(l.cultiu);
        if (c) cultius[c] = l.cultiu;
        const pr = normalitzarText(l.cultiu_precedent);
        if (pr) precedents[pr] = l.cultiu_precedent;
    });
    const opcions = (obj, actual) => Object.keys(obj).sort().map(k =>
        '<option value="' + k.replace(/"/g, '&quot;') + '"' + (actual === k ? ' selected' : '') + '>' + obj[k] + '</option>'
    ).join('');
    const sel = (valor, actual) => (valor === actual ? ' selected' : '');
    const visibles = linies.filter(liniaPassaFiltre).length;

    let h = '<div class="card" style="margin-bottom:12px; padding:10px 15px; display:flex; gap:12px; align-items:flex-end; flex-wrap:wrap;">';

    h += '<div><label style="display:block; font-size:12px; color:#666;">Cultiu</label>';
    h += '<select onchange="canviarFiltrePla(\'cultiu\', this.value)"><option value="">Tots</option>' + opcions(cultius, filtrePla.cultiu) + '</select></div>';

    h += '<div><label style="display:block; font-size:12px; color:#666;">Règim</label>';
    h += '<select onchange="canviarFiltrePla(\'regim\', this.value)">' +
        '<option value="">Tots</option>' +
        '<option value="regadiu"' + sel('regadiu', filtrePla.regim) + '>Regadiu</option>' +
        '<option value="seca"' + sel('seca', filtrePla.regim) + '>Secà</option></select></div>';

    h += '<div><label style="display:block; font-size:12px; color:#666;">Cultiu precedent</label>';
    h += '<select onchange="canviarFiltrePla(\'precedent\', this.value)"><option value="">Tots</option>' +
        '<option value="__BUIT__"' + sel('__BUIT__', filtrePla.precedent) + '>(sense indicar)</option>' +
        opcions(precedents, filtrePla.precedent) + '</select></div>';

    h += '<div><label style="display:block; font-size:12px; color:#666;">Estat</label>';
    h += '<select onchange="canviarFiltrePla(\'estat\', this.value)">' +
        '<option value="">Totes</option>' +
        '<option value="falten_valors"' + sel('falten_valors', filtrePla.estat) + '>Falten N/P/K o rendiment</option>' +
        '<option value="sense_sol"' + sel('sense_sol', filtrePla.estat) + '>Sense dades de sòl</option>' +
        '<option value="noves"' + sel('noves', filtrePla.estat) + '>Noves (sense guardar)</option></select></div>';

    h += '<button type="button" class="btn-secondary" onclick="netejarFiltresPla()">Netejar filtres</button>';
    h += '<span style="font-size:12px; color:#666;">Mostrant ' + visibles + ' de ' + linies.length + ' línies (els totals de dalt són del pla complet)</span>';
    h += '</div>';
    const suggerits = Object.assign({ 'ORDI': 'ORDI', 'BLAT': 'BLAT', 'BLAT TOU': 'BLAT TOU', 'TRITICALE': 'TRITICALE',
        'PÈSOL': 'PÈSOL', 'GUARET': 'GUARET' }, cultius);
    h += '<datalist id="llista-cultius-pla">' + Object.keys(suggerits).sort().map(k => '<option value="' + suggerits[k] + '">').join('') + '</datalist>';
    return h;
}

function canviarFiltrePla(camp, valor) {
    filtrePla[camp] = valor;
    mostrarDetallPlaAdobament();
}

function netejarFiltresPla() {
    filtrePla = { cultiu: '', regim: '', precedent: '', estat: '' };
    mostrarDetallPlaAdobament();
}

function tornarLlistaPlansAmbAvis() {
    if (hiHaCanvisPendents() && !confirm('Tens canvis sense guardar. Vols sortir igualment i perdre\'ls?')) return;
    carregarVistaPlansAdobament();
}

function statCardAdobament(icona, valor, etiqueta, color) {
    return '<div class="stat-card"><div class="stat-icon">' + icona + '</div>' +
        '<div class="stat-info"><div class="stat-value"' + (color ? ' style="color:' + color + ';"' : '') + '>' + valor + '</div>' +
        '<div class="stat-label">' + etiqueta + '</div></div></div>';
}

function campEditableNumeric(index, camp, valor, amplada) {
    return '<td><input type="number" step="0.01" value="' + (valor === null || valor === undefined ? '' : valor) + '" ' +
        'style="width:' + amplada + 'px;" ' +
        'oninput="actualitzarCampStaging(' + index + ', \'' + camp + '\', this.value)"></td>';
}

// ============================================================
// EDICIÓ EN MEMÒRIA (STAGING) — cap crida a la BD fins a "Guardar"
// ============================================================

function actualitzarCampStaging(index, camp, valorRaw) {
    const campsNumerics = ['ph', 'n_sol', 'p_sol', 'k_sol', 'materia_organica', 'n_necessari', 'p_necessari', 'k_necessari', 'rendiment_esperat'];
    const valor = campsNumerics.includes(camp)
        ? (valorRaw === '' ? null : parseFloat(valorRaw))
        : (valorRaw || null);

    liniesPlaStaging[index][camp] = valor;
    if (camp === 'rendiment_esperat') {
        const celaProd = document.getElementById('prod-' + index);
        const prod = produccioLiniaKg(liniesPlaStaging[index]);
        if (celaProd) celaProd.textContent = prod === null ? '-' : prod.toLocaleString('ca-ES');
    }
    actualitzarEstatBotoGuardar();
}

function actualitzarTipusAdobStaging(index, valor) {
    liniesPlaStaging[index].aplicacions_previstes = valor ? [{ tipus_adob: valor }] : [];
    actualitzarEstatBotoGuardar();
}

function eliminarLiniaStagingAccio(index) {
    const linia = liniesPlaStaging[index];
    const nomParcella = (linia.parcelles && linia.parcelles.nom) || 'aquesta parcel·la';
    if (!confirm('Descartar la línia de ' + nomParcella + '? No s\'aplicarà fins que premis "Guardar canvis".')) return;
    liniesPlaStaging.splice(index, 1);
    mostrarDetallPlaAdobament();
}

/**
 * Actualitza només l'estat visual del botó Guardar sense re-renderitzar
 * tota la taula (per no perdre el focus mentre s'escriu).
 */
function actualitzarEstatBotoGuardar() {
    document.querySelectorAll('[onclick^="guardarLiniesPlaAccio"]').forEach(btn => {
        btn.removeAttribute('disabled');
        if (!btn.innerHTML.includes('●')) {
            btn.innerHTML = btn.innerHTML.replace('Guardar canvis', 'Guardar canvis <span style="color:#ffeb3b;">●</span>');
        }
    });
}

// ============================================================
// GUARDAT DE LA CAPÇALERA DEL PLA (aquest sí, a l'instant)
// ============================================================

async function guardarCampCapcaleraPla(camp, valor) {
    try {
        const canvi = {};
        canvi[camp] = valor || null;
        await updatePlaAdobament(plaAdobamentActual.id, canvi);
        plaAdobamentActual[camp] = valor || null;
        mostrarNotificacio('Desat', 'success');
    } catch (error) {
        mostrarNotificacio('Error desant: ' + error.message, 'error');
    }
}

// ============================================================
// GUARDAR TOT (persisteix el staging: insert/update/delete en bloc)
// ============================================================

async function guardarLiniesPlaAccio() {
    if (!hiHaCanvisPendents()) {
        mostrarNotificacio('No hi ha canvis per guardar', 'info');
        return;
    }

    const boto = event ? event.target.closest('button') : null;
    if (boto) { boto.disabled = true; boto.textContent = '⏳ Guardant...'; }

    try {
        const resultat = await guardarLiniesPla(plaAdobamentActual.id, liniesPlaStaging, liniesPlaOriginals);

        let missatge = 'Canvis guardats: ';
        const parts = [];
        if (resultat.creades) parts.push(resultat.creades + ' noves');
        if (resultat.actualitzades) parts.push(resultat.actualitzades + ' actualitzades');
        if (resultat.eliminades) parts.push(resultat.eliminades + ' eliminades');
        missatge += parts.length ? parts.join(', ') : 'cap canvi';
        mostrarNotificacio(missatge, 'success');

        // Recarregar des de la BD per tenir ids reals a les línies noves
        await obrirDetallPlaAdobament(plaAdobamentActual.id);
    } catch (error) {
        mostrarNotificacio('Error guardant els canvis: ' + error.message, 'error');
        mostrarDetallPlaAdobament();
    }
}

// ============================================================
// AFEGIR CANDIDATS (proposta automàtica, s'afegeixen al staging sense guardar)
// ============================================================

async function afegirCandidatsLiniesPlaAccio(plaId, campanya) {
    const boto = event ? event.target : null;
    if (boto) { boto.disabled = true; boto.textContent = '⏳ Cercant parcel·les...'; }

    try {
        const resultat = await obtenirCandidatsLiniesPla(plaId, campanya);

        // Evita duplicar parcel·les que ja són al staging (encara no guardades)
        const idsStaging = new Set(liniesPlaStaging.map(l => l.parcella_id));
        resultat.candidats = resultat.candidats.filter(c => !idsStaging.has(c.parcella_id));
        resultat.senseNpk = resultat.senseNpk.filter(p => !idsStaging.has(p.parcella_id));

        if (resultat.candidats.length === 0) {
            mostrarNotificacio('No hi ha parcel·les noves per afegir (totes ja són al pla, o cap coincideix).', 'info');
        } else {
            liniesPlaStaging = liniesPlaStaging.concat(resultat.candidats);
            mostrarNotificacio(resultat.candidats.length + ' línies proposades afegides (revisa-les i prem "Guardar canvis").', 'success');
        }

        if (resultat.senseNpk && resultat.senseNpk.length > 0) {
            const grups = {};
            resultat.senseNpk.forEach(p => {
                const clau = (p.cultiu || '-') + ' / ' + (p.varietat || '(sense varietat)');
                grups[clau] = (grups[clau] || 0) + 1;
            });
            const llista = Object.keys(grups).map(k => '• ' + k + ': ' + grups[k] + ' parcel·les').join('\n');
            alert('⚠️ ' + resultat.senseNpk.length + ' parcel·les s\'han afegit SENSE valors NPK ni rendiment de referència (files en taronja).\n' +
                'Omple N/P/K i rendiment a la taula (hi ha l\'enllaç "copiar a mateix cultiu"), o afegeix aquests cultius/varietats a npk_valors_defecte:\n\n' + llista);
        }

        if (resultat.esBase) {
            mostrarNotificacio('La campanya ' + campanya + ' encara no té parcel·les (DUN pendent): s\'ha usat la base ' + resultat.campanyaBase + '. ' +
                resultat.pendentsCultiu + ' línies tenen el cultiu per confirmar: usa "Aplicar sembra" o edita el cultiu.', 'info');
        }

        if (resultat.superficieSeca > 0 && !resultat.secaObligat) {
            mostrarNotificacio('Secà total: ' + resultat.superficieSeca.toFixed(2) + ' Ha (≤ ' + LLINDAR_SECA_HA +
                ' Ha). No s\'ha proposat; si cal, afegeix-lo manualment.', 'info');
        }

        mostrarDetallPlaAdobament();
    } catch (error) {
        mostrarNotificacio('Error cercant parcel·les: ' + error.message, 'error');
        if (boto) { boto.disabled = false; boto.textContent = '⚙️ Afegir línies (regadiu + secà)'; }
    }
}

// ============================================================
// AFEGIR PARCEL·LA MANUALMENT (per casos sense NPK automàtic)
// ============================================================

async function obrirSelectorAfegirParcellaManual() {
    try {
        const { conreus } = await obtenirParcellesPla(plaAdobamentActual.campanya);
        const parcelles = conreus.slice().sort((a, b) =>
            (a.finca || '').localeCompare(b.finca || '') || (a.nom || '').localeCompare(b.nom || ''));

        const jaAlPla = new Set(liniesPlaStaging.map(l => l.parcella_id));
        const disponibles = parcelles.filter(p => !jaAlPla.has(p.id));

        if (disponibles.length === 0) {
            mostrarNotificacio('Totes les parcel·les ja són al pla', 'info');
            return;
        }

        let html = '<div class="modal-overlay" id="modal-afegir-parcella-manual">';
        html += '<div class="modal-content">';
        html += '<h3>➕ Afegir parcel·la manualment</h3>';
        html += '<div class="form-group"><label>Parcel·la</label><select id="select-parcella-manual">';
        disponibles.forEach(p => {
            html += '<option value="' + p.id + '">' + p.nom + ' — ' + p.cultiu + (p.varietat ? '/' + p.varietat : '') + ' (' + p.superficie + ' Ha, ' + (p.regadiu ? 'regadiu' : 'secà') + ')</option>';
        });
        html += '</select></div>';
        html += '<div class="modal-actions">';
        html += '<button class="btn-primary" onclick="confirmarAfegirParcellaManual(' + JSON.stringify(disponibles).replace(/"/g, '&quot;') + ')">Afegir</button>';
        html += '<button class="btn-secondary" onclick="tancarModal(\'modal-afegir-parcella-manual\')">Cancel·lar</button>';
        html += '</div></div></div>';

        document.body.insertAdjacentHTML('beforeend', html);
    } catch (error) {
        mostrarNotificacio('Error carregant parcel·les: ' + error.message, 'error');
    }
}

function confirmarAfegirParcellaManual(disponibles) {
    const parcellaId = document.getElementById('select-parcella-manual').value;
    const parcella = disponibles.find(p => p.id === parcellaId);
    if (!parcella) return;

    liniesPlaStaging.push({
        _key: 'manual-' + parcella.id,
        pla_id: plaAdobamentActual.id,
        parcella_id: parcella.id,
        cultiu: parcella.cultiu,
        rendiment_esperat: null,
        n_necessari: null, p_necessari: null, k_necessari: null,
        ph: null, n_sol: null, p_sol: null, k_sol: null, materia_organica: null,
        cultiu_precedent: Number(parcella.campanya) < Number(plaAdobamentActual.campanya) ? etiquetaCultiuParcella(parcella) : null,
        _cultiuPendent: Number(parcella.campanya) < Number(plaAdobamentActual.campanya) && !esCultiuPermanent(parcella.cultiu),
        mesures_emissions: null, aplicacions_previstes: [],
        parcelles: parcella
    });

    tancarModal('modal-afegir-parcella-manual');
    mostrarNotificacio('Parcel·la afegida (sense NPK de referència, omple-ho manualment). Prem "Guardar canvis" per confirmar.', 'info');
    mostrarDetallPlaAdobament();
}

// ============================================================
// SUGGERIMENT DE CULTIU PRECEDENT (opera sobre el staging, per índex)
// ============================================================

async function suggerirPrecedentAccio(index) {
    const contenidor = document.getElementById('suggeriments-' + index);
    contenidor.innerHTML = '<small>⏳ Cercant...</small>';

    try {
        const linia = liniesPlaStaging[index];
        const parcella = linia.parcelles;
        if (!parcella) {
            contenidor.innerHTML = '<small style="color:#c00;">Sense dades de parcel·la</small>';
            return;
        }

        const candidats = await suggerirCultiuPrecedent(parcella, plaAdobamentActual.campanya);

        if (candidats.length === 0) {
            contenidor.innerHTML = '<small style="color:#999;">Cap candidat trobat a la campanya anterior</small>';
            return;
        }

        let html = '<div style="border:1px solid #ddd; border-radius:4px; padding:6px; margin-top:4px; background:#fafafa;">';
        html += '<small style="color:#666;">Candidats campanya ' + (plaAdobamentActual.campanya - 1) + ':</small><br>';
        candidats.slice(0, 5).forEach(c => {
            const etiqueta = (c.cultiu + (c.varietat ? ' ' + c.varietat : '')).replace(/'/g, "\\'");
            html += '<a href="#" style="font-size:11px; display:block;" ';
            html += 'onclick="confirmarPrecedentAccio(' + index + ', \'' + etiqueta + '\'); return false;">';
            html += '✓ ' + c.cultiu + (c.varietat ? ' ' + c.varietat : '') + ' (' + c.nom + ', ' + c.superficie + ' Ha)';
            html += '</a>';
        });
        html += '</div>';
        contenidor.innerHTML = html;
    } catch (error) {
        contenidor.innerHTML = '<small style="color:#c00;">Error: ' + error.message + '</small>';
    }
}

function confirmarPrecedentAccio(index, valor) {
    liniesPlaStaging[index].cultiu_precedent = valor;
    document.getElementById('suggeriments-' + index).innerHTML = '';
    mostrarDetallPlaAdobament();
}

// ============================================================
// EXPORTACIÓ CSV
// ============================================================

function exportarResumPlaAdobamentCSV() {
    const pla = plaAdobamentActual;
    const linies = liniesPlaStaging;

    let csv = 'Parcel·la;Finca;Cultiu;Varietat;Règim;Superfície (Ha);Rendiment esperat (kg/ha);Producció esperada (kg);Cultiu precedent;pH;N sòl;P sòl;K sòl;M.O.%;N necessari (kg/ha);P necessari (kg/ha);K necessari (kg/ha)\n';

    linies.forEach(l => {
        const p = l.parcelles || {};
        csv += [
            p.nom || '', p.finca || '', etiquetaCultiuLinia(l).cultiu, etiquetaCultiuLinia(l).varietat, p.regadiu ? 'Regadiu' : 'Secà',
            p.superficie ?? '', l.rendiment_esperat ?? '', produccioLiniaKg(l) ?? '',
            l.cultiu_precedent || '', l.ph ?? '', l.n_sol ?? '', l.p_sol ?? '', l.k_sol ?? '',
            l.materia_organica ?? '', l.n_necessari ?? '', l.p_necessari ?? '', l.k_necessari ?? ''
        ].join(';') + '\n';
    });

    descarregarCSVAdobament(csv, 'pla_adobament_' + pla.campanya + '.csv');
}

/**
 * Previsió de cultius i produccions esperades per a la gestoria:
 * una fila per cultiu (superfície regadiu/secà, rendiment mitjà ponderat, producció).
 */
function exportarPrevisioCultiusCSV() {
    const pla = plaAdobamentActual;
    const resum = calcularResumPla(liniesPlaStaging);

    let csv = 'Cultiu;Superfície regadiu (Ha);Superfície secà (Ha);Superfície total (Ha);Rendiment mitjà (kg/ha);Producció esperada (kg)\n';
    resum.perCultiu.forEach(c => {
        const rendimentMig = c.superficieAmbRendiment > 0 ? Math.round(c.produccioKg / c.superficieAmbRendiment) : '';
        csv += [
            c.cultiu, c.superficieRegadiu.toFixed(2), c.superficieSeca.toFixed(2), c.superficie.toFixed(2),
            rendimentMig, Math.round(c.produccioKg)
        ].join(';') + '\n';
    });
    csv += ['TOTAL', resum.superficieRegadiu.toFixed(2), resum.superficieSeca.toFixed(2),
        resum.superficieTotal.toFixed(2), '', Math.round(resum.produccioTotalKg)].join(';') + '\n';

    if (resum.liniesSenseRendiment > 0) {
        mostrarNotificacio(resum.liniesSenseRendiment + ' línies no tenen rendiment esperat: la producció és parcial.', 'warning');
    }
    descarregarCSVAdobament(csv, 'previsio_cultius_' + pla.campanya + '.csv');
}

function descarregarCSVAdobament(csv, nomFitxer) {
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nomFitxer;
    a.click();
    URL.revokeObjectURL(url);
}

/**
 * Copia rendiment i N/P/K de la línia indicada a les altres línies del mateix cultiu
 * i règim (regadiu/secà) que encara els tinguin buits. No sobreescriu valors existents.
 */
function aplicarValorsMateixCultiuAccio(index) {
    const origen = liniesPlaStaging[index];
    const regim = !!(origen.parcelles && origen.parcelles.regadiu);
    const cultiu = normalitzarText(origen.cultiu);
    const camps = ['rendiment_esperat', 'n_necessari', 'p_necessari', 'k_necessari'];
    let afectades = 0;

    liniesPlaStaging.forEach((l, i) => {
        if (i === index) return;
        if (normalitzarText(l.cultiu) !== cultiu) return;
        if (!!(l.parcelles && l.parcelles.regadiu) !== regim) return;
        let canviada = false;
        camps.forEach(c => {
            if ((l[c] === null || l[c] === undefined) && origen[c] !== null && origen[c] !== undefined) {
                l[c] = origen[c];
                canviada = true;
            }
        });
        if (canviada) afectades++;
    });

    mostrarNotificacio(afectades + ' línies actualitzades amb els valors de ' + ((origen.parcelles && origen.parcelles.nom) || 'la línia') + '. Revisa-ho i guarda.', 'info');
    mostrarDetallPlaAdobament();
}

// ============================================================
// CULTIU DE LA LÍNIA (pot ser diferent del de la parcel·la base) + SEMBRA
// ============================================================

function etiquetaCultiuLinia(l) {
    const p = l.parcelles || {};
    const cultiu = l.cultiu || p.cultiu || '';
    const varietat = normalitzarText(cultiu) === normalitzarText(p.cultiu) ? (p.varietat || '') : '';
    return { cultiu: cultiu, varietat: varietat };
}

async function canviarCultiuLiniaAccio(index, valor) {
    const linia = liniesPlaStaging[index];
    const nou = (valor || '').trim().toUpperCase();
    if (!nou || normalitzarText(nou) === normalitzarText(linia.cultiu)) { mostrarDetallPlaAdobament(); return; }

    linia.cultiu = nou;
    linia._cultiuPendent = false;
    try {
        const { npkDefault, alies } = await carregarReferenciesNpk();
        const p = linia.parcelles || {};
        const varietat = normalitzarText(nou) === normalitzarText(p.cultiu) ? p.varietat : '';
        const npk = trobarNpkPerParcella({ cultiu: nou, varietat: varietat, regadiu: p.regadiu }, npkDefault, alies);
        linia.rendiment_esperat = npk ? npk.rendiment_kg_ha : null;
        linia.n_necessari = npk ? npk.n_kg_ha : null;
        linia.p_necessari = npk ? npk.p2o5_kg_ha : null;
        linia.k_necessari = npk ? npk.k2o_kg_ha : null;
        mostrarNotificacio(npk
            ? 'Valors NPK de referència aplicats per a ' + nou + '.'
            : 'No hi ha NPK de referència per a ' + nou + ': omple N/P/K i rendiment (s\'han buidat els del cultiu anterior).',
            npk ? 'success' : 'warning');
    } catch (error) {
        mostrarNotificacio('Error buscant NPK: ' + error.message, 'error');
    }
    mostrarDetallPlaAdobament();
}

function obrirModalSembraAccio() {
    let html = '<div class="modal-overlay" id="modal-sembra-pla">';
    html += '<div class="modal-content" style="max-width:640px;">';
    html += '<h3>🌾 Aplicar sembra (cultiu de la campanya ' + plaAdobamentActual.campanya + ')</h3>';
    html += '<p style="font-size:12px; color:#666;">Una línia per recinte: <code>SIGPAC;CULTIU;HA</code> (les Ha són opcionals i serveixen per validar). ' +
        'Exemple: <code>25900:0:0:23:226:2;ORDI;1,81</code>. Canvia el cultiu de la línia, omple el cultiu precedent ' +
        '(cultiu de la campanya base) i recalcula N/P/K. Els canvis no es guarden fins que premis "Guardar canvis".</p>';
    html += '<textarea id="sembra-text" rows="14" style="width:100%; font-family:monospace; font-size:12px;"></textarea>';
    html += '<div class="modal-actions">';
    html += '<button class="btn-primary" onclick="confirmarSembraAccio()">Aplicar</button>';
    html += '<button class="btn-secondary" onclick="tancarModal(\'modal-sembra-pla\')">Cancel·lar</button>';
    html += '</div></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
}

function informeSembraText(informe, errors) {
    let msg = 'Sembra aplicada: ' + informe.actualitzades + ' línies actualitzades, ' + informe.afegides + ' afegides.\n';
    const bloc = (titol, llista) => { if (llista.length) msg += '\n' + titol + ':\n• ' + llista.join('\n• ') + '\n'; };
    bloc('⚠️ Sense parcel·la a la base (cal crear-la o importar la DUN)', informe.senseParcella);
    bloc('⚠️ Superfície diferent entre sembra i parcel·les', informe.superficieDiferent);
    bloc('⚠️ Règim (regadiu/secà) diferent entre sembra i parcel·la', informe.regimDiferent);
    bloc('⚠️ Més d\'un cultiu pel mateix recinte (s\'ha usat el primer)', informe.cultiusEnConflicte);
    bloc('⚠️ Registres no reconeguts (sense SIGPAC o cultiu)', errors);
    bloc('ℹ️ Sense NPK de referència (omple-ho a la taula)', [...new Set(informe.senseNpk)]);
    return msg;
}

async function confirmarSembraAccio() {
    const text = document.getElementById('sembra-text').value;
    const { files, errors } = parsejarSembra(text);
    if (files.length === 0) {
        mostrarNotificacio('No s\'ha reconegut cap línia. Format: SIGPAC;CULTIU;HA', 'warning');
        return;
    }

    try {
        const informe = await aplicarSembraAPla(plaAdobamentActual.id, plaAdobamentActual.campanya, files, liniesPlaStaging);
        tancarModal('modal-sembra-pla');
        alert(informeSembraText(informe, errors));
        mostrarDetallPlaAdobament();
    } catch (error) {
        mostrarNotificacio('Error aplicant la sembra: ' + error.message, 'error');
    }
}

/**
 * Importa la sembra de la campanya del pla directament des del Quadern de Camp
 * (taula cereal_sembrat), sense copiar res a mà.
 */
async function importarSembraQuadernAccio() {
    const campanya = plaAdobamentActual.campanya;
    try {
        const { files, errors, total } = await obtenirSembraCampanya(campanya);
        if (total === 0) {
            mostrarNotificacio('El quadern no té sembra registrada per a la campanya ' + campanya + '.', 'warning');
            return;
        }
        const ha = files.reduce((suma, f) => suma + (f.ha || 0), 0);
        if (!confirm('Importar ' + files.length + ' recintes (' + ha.toFixed(2) + ' Ha) de la sembra ' + campanya +
            ' del quadern?\nEs canviarà el cultiu de les línies afectades i s\'ompliran els valors buits (res es guarda fins que premis "Guardar canvis").')) return;

        const informe = await aplicarSembraAPla(plaAdobamentActual.id, campanya, files, liniesPlaStaging);
        alert(informeSembraText(informe, errors));
        mostrarDetallPlaAdobament();
    } catch (error) {
        mostrarNotificacio('Error important la sembra: ' + error.message, 'error');
    }
}

console.log('✅ Plans adobament UI v2 carregat (patró staging)');

// ============================================================
// IMPRESSIÓ / PDF (mateix patró que collita-ui_v1.js: CSS @media
// print temporal + window.print(); l'usuari desa com a PDF des
// del diàleg d'impressió del navegador)
// ============================================================

/**
 * Imprimeix el pla d'adobament (per signar: assessor tècnic + titular).
 * Com que la vista normal té <input> editables, es construeix una vista
 * de només lectura en text pla dins un contenidor ocult, es mostra només
 * aquest contenidor durant la impressió, i es neteja després.
 */
function imprimirPlaAdobament() {
    const pla = plaAdobamentActual;
    const linies = liniesPlaStaging;
    const resum = calcularResumPla(linies);

    let html = '<div id="pla-adobament-imprimir">';
    html += '<h2 style="margin-bottom:2px;">NADAL LAVERNIA AGRÍCOLA SL</h2>';
    html += '<p style="margin-top:0; font-size:12px;">NIF: B25630930</p>';
    html += '<h3>Pla d\'Adobament — Campanya ' + pla.campanya + '</h3>';
    html += '<p style="font-size:11px; color:#555;">RD 1051/2022, modificat pel RD 934/2025</p>';

    html += '<table style="width:100%; font-size:11px; margin-bottom:10px;"><tr>';
    html += '<td><strong>Assessor tècnic:</strong> ' + (pla.assessor_tecnic || '________________') + '</td>';
    html += '<td><strong>Data elaboració:</strong> ' + (pla.data_elaboracio ? formatData(pla.data_elaboracio) : '____/____/______') + '</td>';
    html += '<td><strong>Estat:</strong> ' + (pla.estat || 'esborrany') + '</td>';
    html += '</tr><tr>';
    html += '<td><strong>Superfície total:</strong> ' + resum.superficieTotal.toFixed(2) + ' Ha</td>';
    html += '<td><strong>N total:</strong> ' + resum.nTotalKg.toFixed(0) + ' kg</td>';
    html += '<td><strong>P₂O₅ / K₂O total:</strong> ' + resum.pTotalKg.toFixed(0) + ' / ' + resum.kTotalKg.toFixed(0) + ' kg</td>';
    html += '</tr></table>';

    html += '<table border="1" cellspacing="0" cellpadding="3" style="width:100%; border-collapse:collapse; font-size:9px;">';
    html += '<thead><tr style="background:#2e5a2e; color:#fff;">';
    ['Parcel·la', 'Finca', 'Cultiu/Var.', 'Règim', 'Ha', 'Rend. kg/ha', 'Prod. kg', 'Precedent', 'pH', 'N sòl', 'P sòl', 'K sòl', 'M.O.%',
     'N nec.', 'P nec.', 'K nec.', 'Tipus adob', 'Mesures emissions'].forEach(t => {
        html += '<th>' + t + '</th>';
    });
    html += '</tr></thead><tbody>';

    linies.forEach(l => {
        const p = l.parcelles || {};
        const tipusAdob = (l.aplicacions_previstes && l.aplicacions_previstes[0] && l.aplicacions_previstes[0].tipus_adob) || '';
        html += '<tr>';
        [
            p.nom || '', p.finca || '', etiquetaCultiuLinia(l).cultiu + (etiquetaCultiuLinia(l).varietat ? '/' + etiquetaCultiuLinia(l).varietat : ''),
            p.regadiu ? 'Regadiu' : 'Secà', p.superficie ?? '', l.rendiment_esperat ?? '', produccioLiniaKg(l) ?? '', l.cultiu_precedent || '',
            l.ph ?? '', l.n_sol ?? '', l.p_sol ?? '', l.k_sol ?? '', l.materia_organica ?? '',
            l.n_necessari ?? '', l.p_necessari ?? '', l.k_necessari ?? '',
            tipusAdob, l.mesures_emissions || ''
        ].forEach(v => { html += '<td>' + v + '</td>'; });
        html += '</tr>';
    });
    html += '</tbody></table>';

    html += '<h4 style="margin:14px 0 4px;">Previsió per cultiu</h4>';
    html += '<table border="1" cellspacing="0" cellpadding="3" style="width:60%; border-collapse:collapse; font-size:10px;">';
    html += '<thead><tr style="background:#2e5a2e; color:#fff;"><th>Cultiu</th><th>Ha regadiu</th><th>Ha secà</th><th>Ha total</th><th>Producció (kg)</th></tr></thead><tbody>';
    resum.perCultiu.forEach(c => {
        html += '<tr><td>' + c.cultiu + '</td><td>' + c.superficieRegadiu.toFixed(2) + '</td><td>' + c.superficieSeca.toFixed(2) +
            '</td><td>' + c.superficie.toFixed(2) + '</td><td>' + Math.round(c.produccioKg).toLocaleString('ca-ES') + '</td></tr>';
    });
    html += '<tr style="font-weight:bold;"><td>Total</td><td>' + resum.superficieRegadiu.toFixed(2) + '</td><td>' + resum.superficieSeca.toFixed(2) +
        '</td><td>' + resum.superficieTotal.toFixed(2) + '</td><td>' + Math.round(resum.produccioTotalKg).toLocaleString('ca-ES') + '</td></tr>';
    html += '</tbody></table>';

    html += '<table style="width:100%; margin-top:40px; font-size:11px;"><tr>';
    html += '<td style="width:50%;">_______________________________<br>Assessor tècnic' +
        (pla.assessor_tecnic ? ' — ' + pla.assessor_tecnic : '') + '<br>Data: ____/____/______</td>';
    html += '<td style="width:50%;">_______________________________<br>Titular de l\'explotació — Nadal Lavernia Agrícola SL<br>Data: ____/____/______</td>';
    html += '</tr></table>';
    html += '</div>';

    document.body.insertAdjacentHTML('beforeend', html);

    const style = document.createElement('style');
    style.id = 'print-style-pla-adobament';
    style.innerHTML = `
        @media print {
            body > *:not(#pla-adobament-imprimir) { display: none !important; }
            #pla-adobament-imprimir { display: block !important; }
            table { page-break-inside: avoid; }
            tr { page-break-inside: avoid; }
            @page { margin: 12mm; size: A4 landscape; }
        }
        @media screen {
            #pla-adobament-imprimir { display: none; }
        }
    `;
    document.head.appendChild(style);

    window.print();

    setTimeout(function () {
        const el = document.getElementById('print-style-pla-adobament');
        if (el) el.remove();
        const contingut = document.getElementById('pla-adobament-imprimir');
        if (contingut) contingut.remove();
    }, 1000);
}
