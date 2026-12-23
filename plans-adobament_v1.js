// ============================================================
// PLANS ADOBAMENT v2 (regadiu + secà > llindar, previsió de producció)
// Lògica CRUD + generació automàtica de línies (RD 1051/2022)
// Sense UI — vegeu plans-adobament-ui_v1.js
// ============================================================

// Cultius que NO entren al Pla d'Adobament (terreny no fertilitzable / no conreat).
// Cereals i olivera ENTREN: depenen del règim (regadiu / secà) i del llindar de secà.
const CULTIUS_EXCLOSOS_PLA_ADOBAMENT = [
    'GUARET', 'FORESTAL', 'FORESTALS', 'IMPRODUCTIU'
];

// RD 1051/2022 (mod. RD 934/2025): estan exemptes les unitats de producció de secà
// de fins a 10 Ha. Per sobre, el secà ha de tenir pla d'adobament.
// El titular defineix les unitats de producció (nota aclaridora MAPA 11/02/2026);
// aquí, per defecte, se suma tot el secà de la campanya. Ajustar si cal.
const LLINDAR_SECA_HA = 10;

// ============================================================
// UTILITATS DE NORMALITZACIÓ / MATCHING
// ============================================================

/**
 * Normalitza text per comparacions: majúscules, sense accents, sense espais sobrants.
 * Necessari perquè parcelles.cultiu/varietat té variants d'escriptura
 * (PRESSEC/PRÉSSEC, GUAYOX/GUAYOX 35 (VIFMPB 1 258), etc.)
 */
function normalitzarText(text) {
    if (!text) return '';
    return text
        .toString()
        .toUpperCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .trim();
}

/**
 * Entre diverses files NPK candidates (mateix cultiu+varietat), tria la que correspon
 * al règim de la parcel·la. Requereix (opcionalment) una columna `regadiu` (boolean)
 * a npk_valors_defecte: true = només regadiu, false = només secà, null = tots dos.
 * Si la taula no té la columna, tot es comporta com abans.
 */
function triarNpkPerRegim(candidats, parcella) {
    const regim = !!parcella.regadiu;
    const compatibles = candidats.filter(n =>
        n.regadiu === null || n.regadiu === undefined || !!n.regadiu === regim
    );
    return compatibles.find(n => n.regadiu !== null && n.regadiu !== undefined)
        || compatibles[0]
        || null;
}

/**
 * Busca el valor NPK per defecte corresponent a una parcel·la.
 * 1r intent: match directe cultiu+varietat normalitzats contra npk_valors_defecte
 *            (tenint en compte el règim regadiu/secà si la taula el distingeix).
 * 2n intent (fallback): taula d'àlies npk_alies_varietat.
 */
function trobarNpkPerParcella(parcella, npkDefault, alies) {
    const cultiuNorm = normalitzarText(parcella.cultiu);
    const varietatNorm = normalitzarText(parcella.varietat);

    const directes = npkDefault.filter(n =>
        normalitzarText(n.cultiu) === cultiuNorm &&
        normalitzarText(n.varietat) === varietatNorm
    );
    const npk = triarNpkPerRegim(directes, parcella);
    if (npk) return npk;

    const aliesMatch = alies.filter(a =>
        normalitzarText(a.alies_cultiu) === cultiuNorm &&
        normalitzarText(a.alies_varietat) === varietatNorm
    );
    for (const a of aliesMatch) {
        const trobat = triarNpkPerRegim(npkDefault.filter(n => n.id === a.npk_id), parcella);
        if (trobat) return trobat;
    }

    return null;
}

/**
 * Carrega les parcel·les actives de la campanya (regadiu i secà) i en separa:
 * - conreus: totes menys els cultius exclosos (guaret, forestal, improductiu)
 * - automatiques: les que s'han de proposar al pla:
 *     · totes les de regadiu
 *     · les de secà NOMÉS si la superfície total de secà supera LLINDAR_SECA_HA
 */
async function obtenirParcellesPla(campanya) {
    const { data, error } = await supabaseClient
        .from('parcelles')
        .select('*')
        .eq('actiu', true)
        .eq('campanya', campanya);
    if (error) throw error;

    const conreus = (data || []).filter(p =>
        !CULTIUS_EXCLOSOS_PLA_ADOBAMENT.includes(normalitzarText(p.cultiu))
    );
    const superficieSeca = conreus
        .filter(p => !p.regadiu)
        .reduce((suma, p) => suma + (parseFloat(p.superficie) || 0), 0);
    const secaObligat = superficieSeca > LLINDAR_SECA_HA;
    const automatiques = conreus.filter(p => p.regadiu || secaObligat);

    return { conreus, automatiques, superficieSeca, secaObligat };
}

// ============================================================
// PLANS ADOBAMENT — CAPÇALERA
// ============================================================

async function getPlansAdobament() {
    const { data, error } = await supabaseClient
        .from('plans_adobament')
        .select('*')
        .eq('eliminat', false)
        .order('campanya', { ascending: false });
    if (error) throw error;
    return data || [];
}

async function getPlaAdobament(id) {
    const { data, error } = await supabaseClient
        .from('plans_adobament')
        .select('*')
        .eq('id', id)
        .single();
    if (error) throw error;
    return data;
}

async function createPlaAdobament(pla) {
    const plaAudit = {
        ...pla,
        created_by: currentUser ? currentUser.id : null
    };
    const { data, error } = await supabaseClient
        .from('plans_adobament')
        .insert([plaAudit])
        .select();
    if (error) throw error;
    return data[0];
}

async function updatePlaAdobament(id, pla) {
    const plaAudit = {
        ...pla,
        modificat_per: currentUser ? currentUser.id : null,
        modificat_at: new Date().toISOString()
    };
    const { data, error } = await supabaseClient
        .from('plans_adobament')
        .update(plaAudit)
        .eq('id', id)
        .select();
    if (error) throw error;
    return data[0];
}

async function deletePlaAdobament(id) {
    const { error } = await supabaseClient
        .from('plans_adobament')
        .update({
            eliminat: true,
            eliminat_per: currentUser ? currentUser.id : null,
            eliminat_at: new Date().toISOString()
        })
        .eq('id', id);
    if (error) throw error;
}

// ============================================================
// PLANS ADOBAMENT — LÍNIES (per parcel·la)
// ============================================================

async function getLiniesPla(plaId) {
    const { data, error } = await supabaseClient
        .from('plans_adobament_linies')
        .select('*, parcelles(nom, sigpac, cultiu, varietat, superficie, finca, regadiu)')
        .eq('pla_id', plaId);
    if (error) throw error;
    return data || [];
}

async function createLiniaPla(linia) {
    const liniaAudit = {
        ...linia,
        creat_per: currentUser ? currentUser.id : null
    };
    const { data, error } = await supabaseClient
        .from('plans_adobament_linies')
        .insert([liniaAudit])
        .select();
    if (error) throw error;
    return data[0];
}

async function updateLiniaPla(id, linia) {
    const liniaAudit = {
        ...linia,
        modificat_per: currentUser ? currentUser.id : null,
        modificat_at: new Date().toISOString()
    };
    const { data, error } = await supabaseClient
        .from('plans_adobament_linies')
        .update(liniaAudit)
        .eq('id', id)
        .select();
    if (error) throw error;
    return data[0];
}

async function deleteLiniaPla(id) {
    const { error } = await supabaseClient
        .from('plans_adobament_linies')
        .delete()
        .eq('id', id);
    if (error) throw error;
}

// ============================================================
// CANDIDATS DE LÍNIES A PARTIR DE PARCEL·LES DE REGADIU
// ============================================================

/**
 * Calcula els candidats de línia a partir de les parcel·les de regadiu
 * actives de la campanya indicada. NOMÉS CALCULA, no insereix res a la BD
 * — la UI els mostra en una taula d'edició (staging) amb opció de descartar
 * cada fila (X) abans de confirmar el guardat conjunt (guardarLiniesPla).
 * Inclou el regadiu i el secà (cereal, olivera, etc.) només si el secà total supera
 * LLINDAR_SECA_HA. Exclou guaret/forestal/improductiu.
 * No repeteix parcel·les que ja tenen línia creada al pla.
 */
async function obtenirCandidatsLiniesPla(plaId, campanya) {
    const { automatiques: parcelles, superficieSeca, secaObligat } = await obtenirParcellesPla(campanya);

    const { data: npkDefault, error: errNpk } = await supabaseClient
        .from('npk_valors_defecte')
        .select('*')
        .eq('actiu', true);
    if (errNpk) throw errNpk;

    const { data: alies, error: errAlies } = await supabaseClient
        .from('npk_alies_varietat')
        .select('*');
    if (errAlies) throw errAlies;

    const { data: liniesExistents, error: errLinies } = await supabaseClient
        .from('plans_adobament_linies')
        .select('parcella_id')
        .eq('pla_id', plaId);
    if (errLinies) throw errLinies;
    const jaAfegides = new Set((liniesExistents || []).map(l => l.parcella_id));

    const candidats = [];
    const senseNpk = [];

    for (const parcella of parcelles) {
        if (jaAfegides.has(parcella.id)) continue;

        const npk = trobarNpkPerParcella(parcella, npkDefault, alies);
        if (!npk) {
            senseNpk.push({
                parcella_id: parcella.id,
                nom: parcella.nom,
                cultiu: parcella.cultiu,
                varietat: parcella.varietat
            });
            // NO es descarta: s'afegeix igualment amb N/P/K i rendiment buits (marcada
            // amb _senseNpk) perquè l'usuari ho ompli a la taula sense afegir-la a mà.
        }

        // NOTA: id absent expressament — indica a la UI que és una línia
        // encara no persistida (staging). Es genera un _key local per al DOM.
        candidats.push({
            _key: 'nova-' + parcella.id,
            pla_id: plaId,
            parcella_id: parcella.id,
            cultiu: parcella.cultiu,
            rendiment_esperat: npk ? npk.rendiment_kg_ha : null,
            n_necessari: npk ? npk.n_kg_ha : null,
            p_necessari: npk ? npk.p2o5_kg_ha : null,
            k_necessari: npk ? npk.k2o_kg_ha : null,
            _senseNpk: !npk,
            ph: null, n_sol: null, p_sol: null, k_sol: null, materia_organica: null,
            cultiu_precedent: null, mesures_emissions: null, aplicacions_previstes: [],
            parcelles: parcella
        });
    }

    return { candidats, parcellesJaExistents: jaAfegides.size, senseNpk, superficieSeca, secaObligat };
}

/**
 * Persisteix en bloc l'estat d'edició (staging) d'un pla:
 * - línies sense id -> INSERT
 * - línies amb id -> UPDATE (es sobreescriuen tots els camps editables)
 * - línies originals que ja no són al staging (descartades amb X) -> DELETE
 */
async function guardarLiniesPla(plaId, liniesStaging, liniesOriginals) {
    const idsOriginals = new Set(liniesOriginals.map(l => l.id));
    const idsStaging = new Set(liniesStaging.filter(l => l.id).map(l => l.id));

    const idsEliminar = [...idsOriginals].filter(id => !idsStaging.has(id));
    for (const id of idsEliminar) {
        await deleteLiniaPla(id);
    }

    const campsEditables = ['cultiu_precedent', 'ph', 'n_sol', 'p_sol', 'k_sol',
        'materia_organica', 'n_necessari', 'p_necessari', 'k_necessari',
        'rendiment_esperat', 'mesures_emissions', 'aplicacions_previstes'];

    for (const linia of liniesStaging) {
        const dades = {};
        campsEditables.forEach(camp => { dades[camp] = linia[camp] ?? null; });

        if (linia.id) {
            await updateLiniaPla(linia.id, dades);
        } else {
            await createLiniaPla({
                pla_id: plaId,
                parcella_id: linia.parcella_id,
                cultiu: linia.cultiu,
                ...dades
            });
        }
    }

    return { creades: liniesStaging.filter(l => !l.id).length, actualitzades: liniesStaging.filter(l => l.id).length, eliminades: idsEliminar.length };
}

// ============================================================
// SUGGERIMENT DE CULTIU PRECEDENT (mai auto-assignat)
// ============================================================

/**
 * Suggereix candidats de la campanya anterior per determinar cultiu_precedent.
 * NOMÉS SUGGERIMENT — cal confirmació manual a la UI.
 * No hi ha clau estable entre campanyes (SIGPAC inconsistent, sense FK finques),
 * per això es compara per finca (text normalitzat) + superfície similar (±15%).
 */
async function suggerirCultiuPrecedent(parcella, campanyaActual) {
    const { data: candidats, error } = await supabaseClient
        .from('parcelles')
        .select('id, nom, cultiu, varietat, superficie, finca, sigpac')
        .eq('campanya', campanyaActual - 1)
        .eq('actiu', true);
    if (error) throw error;

    const MARGE_SUPERFICIE = 0.15;
    const fincaNorm = normalitzarText(parcella.finca);

    return (candidats || [])
        .filter(c => {
            if (!c.finca || !parcella.finca) return false;
            const mateixaFinca = normalitzarText(c.finca) === fincaNorm;
            if (!mateixaFinca) return false;
            if (!parcella.superficie) return true;
            const diferencia = Math.abs(c.superficie - parcella.superficie) / parcella.superficie;
            return diferencia <= MARGE_SUPERFICIE;
        })
        .sort((a, b) =>
            Math.abs(a.superficie - parcella.superficie) - Math.abs(b.superficie - parcella.superficie)
        );
}

// ============================================================
// RESUM / TOTALS DEL PLA
// ============================================================

/**
 * Producció esperada d'una línia en kg (superfície × rendiment esperat kg/ha).
 * Retorna null si falta la superfície o el rendiment.
 */
function produccioLiniaKg(linia) {
    const superficie = parseFloat(linia.parcelles ? linia.parcelles.superficie : NaN);
    const rendiment = parseFloat(linia.rendiment_esperat);
    if (isNaN(superficie) || isNaN(rendiment)) return null;
    return Math.round(superficie * rendiment);
}

/**
 * Calcula els totals del pla: superfície (total, regadiu, secà), N/P/K necessaris
 * (kg totals), producció esperada, resum per cultiu i línies sense dades de sòl
 * o sense rendiment.
 */
function calcularResumPla(linies) {
    let superficieTotal = 0, superficieRegadiu = 0, superficieSeca = 0;
    let nTotal = 0, pTotal = 0, kTotal = 0;
    let produccioTotalKg = 0;
    let liniesSenseSol = 0, liniesSenseRendiment = 0;
    const perCultiu = {};

    linies.forEach(l => {
        const p = l.parcelles || {};
        const superficie = parseFloat(p.superficie) || 0;
        superficieTotal += superficie;
        if (p.regadiu) superficieRegadiu += superficie; else superficieSeca += superficie;

        nTotal += (parseFloat(l.n_necessari) || 0) * superficie;
        pTotal += (parseFloat(l.p_necessari) || 0) * superficie;
        kTotal += (parseFloat(l.k_necessari) || 0) * superficie;
        if (l.ph === null || l.ph === undefined) liniesSenseSol++;

        const produccio = produccioLiniaKg(l);
        if (produccio === null) liniesSenseRendiment++; else produccioTotalKg += produccio;

        const nomCultiu = l.cultiu || p.cultiu || 'Sense cultiu';
        const clau = normalitzarText(nomCultiu);
        if (!perCultiu[clau]) {
            perCultiu[clau] = { cultiu: nomCultiu, superficie: 0, superficieRegadiu: 0,
                superficieSeca: 0, superficieAmbRendiment: 0, produccioKg: 0 };
        }
        const c = perCultiu[clau];
        c.superficie += superficie;
        if (p.regadiu) c.superficieRegadiu += superficie; else c.superficieSeca += superficie;
        if (produccio !== null) { c.produccioKg += produccio; c.superficieAmbRendiment += superficie; }
    });

    return {
        numLinies: linies.length,
        superficieTotal,
        superficieRegadiu,
        superficieSeca,
        nTotalKg: nTotal,
        pTotalKg: pTotal,
        kTotalKg: kTotal,
        produccioTotalKg,
        liniesSenseSol,
        liniesSenseRendiment,
        perCultiu: Object.values(perCultiu).sort((a, b) => a.cultiu.localeCompare(b.cultiu))
    };
}

console.log('✅ Plans adobament v2 carregat');
