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

// Cultius permanents (arbres): el cultiu de la campanya següent és el mateix.
// La resta (cereals, lleguminoses...) són anuals: en una campanya sense DUN
// s'han de confirmar (cultiu pendent) abans de calcular necessitats.
const CULTIUS_PERMANENTS_PLA = ['PRESSEC', 'NECTARINA', 'ALBERCOC', 'PARAGUAYO', 'PRUNER',
    'CIRERER', 'POMERA', 'PERERA', 'OLIVERA', 'AMETLLER'];

function esCultiuPermanent(cultiu) {
    return CULTIUS_PERMANENTS_PLA.includes(normalitzarText(cultiu));
}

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
 * Clau polígon:parcel·la:recinte d'una parcel·la (p.ex. "23:226:2"), a partir del
 * camp sigpac o, si no, del nom ("... 23-226-Rec.2"). Serveix per creuar amb la sembra.
 */
function clauSigpacParcella(parcella) {
    const clau = (text, re) => {
        const m = (text || '').toString().match(re);
        return m ? (+m[1]) + ':' + (+m[2]) + ':' + (+m[3]) : null;
    };
    return clau(parcella.sigpac, /(\d+):(\d+):(\d+)\s*$/) || clau(parcella.nom, /(\d+)-(\d+)-Rec\.(\d+)/i);
}

/** Etiqueta "CULTIU VARIETAT" d'una parcel·la (format del cultiu precedent). */
function etiquetaCultiuParcella(parcella) {
    return ((parcella.cultiu || '') + (parcella.varietat ? ' ' + parcella.varietat : '')).trim();
}

/**
 * Carrega les parcel·les actives de la campanya (regadiu i secà). Si la campanya
 * encara no té parcel·les (DUN pendent d'importar), usa la campanya anterior com a BASE.
 * - totes: totes les parcel·les (també guaret/forestal...)
 * - conreus: totes menys els cultius exclosos (guaret, forestal, improductiu)
 * - automatiques: les que s'han de proposar al pla:
 *     · campanya amb DUN: tot el regadiu + el secà només si supera LLINDAR_SECA_HA
 *     · campanya base (sense DUN): tot (regadiu i secà), perquè el cultiu real encara
 *       no és a la taula i la sembra el determinarà
 */
async function obtenirParcellesPla(campanya) {
    const consulta = async (c) => {
        const { data, error } = await supabaseClient
            .from('parcelles')
            .select('*')
            .eq('actiu', true)
            .eq('campanya', c);
        if (error) throw error;
        return data || [];
    };

    let totes = await consulta(campanya);
    let campanyaBase = campanya;
    if (totes.length === 0) {
        totes = await consulta(campanya - 1);
        campanyaBase = campanya - 1;
    }
    const esBase = campanyaBase !== campanya;

    const conreus = totes.filter(p =>
        !CULTIUS_EXCLOSOS_PLA_ADOBAMENT.includes(normalitzarText(p.cultiu))
    );
    const superficieSeca = conreus
        .filter(p => !p.regadiu)
        .reduce((suma, p) => suma + (parseFloat(p.superficie) || 0), 0);
    const secaObligat = esBase || superficieSeca > LLINDAR_SECA_HA;
    const automatiques = conreus.filter(p => p.regadiu || secaObligat);

    return { totes, conreus, automatiques, superficieSeca, secaObligat, campanyaBase, esBase };
}

async function carregarReferenciesNpk() {
    const { data: npkDefault, error: errNpk } = await supabaseClient
        .from('npk_valors_defecte').select('*').eq('actiu', true);
    if (errNpk) throw errNpk;
    const { data: alies, error: errAlies } = await supabaseClient
        .from('npk_alies_varietat').select('*');
    if (errAlies) throw errAlies;
    return { npkDefault: npkDefault || [], alies: alies || [] };
}

/** Primer número d'un SIGPAC complet de 6 parts (p.ex. "25900:0:0:23:226:2" → "25900"), o null. */
function municipiSigpac(text) {
    const m = (text || '').toString().match(/^\s*(\d+):\d+:\d+:\d+:\d+:\d+\s*$/);
    return m ? m[1] : null;
}

/**
 * Llegeix el registre de sembra del Quadern de Camp (taula cereal_sembrat) d'una campanya,
 * en el mateix format que fa servir aplicarSembraAPla.
 */
async function obtenirSembraCampanya(campanya) {
    const { data, error } = await supabaseClient
        .from('cereal_sembrat')
        .select('cultiu, finca, sigpac, superficie_ha, regadiu')
        .eq('campanya', campanya)
        .eq('eliminat', false);
    if (error) throw error;

    const files = [], errors = [];
    (data || []).forEach(r => {
        const m = (r.sigpac || '').toString().match(/(\d+):(\d+):(\d+)\s*$/);
        if (!m || !r.cultiu) {
            errors.push((r.finca || '') + ' ' + (r.sigpac || '(sense SIGPAC)') + ' ' + (r.cultiu || '(sense cultiu)'));
            return;
        }
        files.push({
            clau: (+m[1]) + ':' + (+m[2]) + ':' + (+m[3]),
            municipi: municipiSigpac(r.sigpac),
            cultiu: r.cultiu.toString().trim().toUpperCase(),
            ha: Number(r.superficie_ha) || null,
            regadiu: r.regadiu === null || r.regadiu === undefined ? undefined : !!r.regadiu
        });
    });
    return { files, errors, total: (data || []).length };
}

/**
 * Llegeix el text de sembra enganxat. Format, una línia per recinte:
 *     SIGPAC ; CULTIU ; HECTÀREES (opcional)
 *     25900:0:0:23:226:2;ORDI;1,81
 * Les línies buides o que comencen per # s'ignoren.
 */
function parsejarSembra(text) {
    const files = [], errors = [];
    (text || '').split(/\r?\n/).forEach((linia, i) => {
        const net = linia.trim();
        if (!net || net.startsWith('#')) return;
        const camps = net.split(/[;\t]/).map(c => c.trim());
        const m = (camps[0] || '').match(/(\d+):(\d+):(\d+)\s*$/);
        if (!m || !camps[1]) { errors.push('Línia ' + (i + 1) + ': ' + net); return; }
        files.push({
            clau: (+m[1]) + ':' + (+m[2]) + ':' + (+m[3]),
            municipi: municipiSigpac(camps[0]),
            cultiu: camps[1].toUpperCase(),
            ha: camps[2] ? (parseFloat(camps[2].replace(',', '.')) || null) : null
        });
    });
    return { files, errors };
}

/**
 * Aplica la sembra (cultiu real de la campanya) a les línies del pla en edició (staging).
 * Creua per polígon:parcel·la:recinte, canvia el cultiu de la línia, omple el cultiu
 * precedent (cultiu de la campanya base) si és buit i recalcula N/P/K i rendiment.
 * Si el recinte és una parcel·la de guaret/forestal de la base, també l'afegeix.
 * Retorna un informe amb tot el que no ha pogut creuar o no quadra.
 */
async function aplicarSembraAPla(plaId, campanya, filesSembra, liniesStaging) {
    const { totes } = await obtenirParcellesPla(campanya);
    const { npkDefault, alies } = await carregarReferenciesNpk();

    const perClau = {};
    filesSembra.forEach(f => {
        if (!perClau[f.clau]) perClau[f.clau] = { cultius: [], ha: 0, haComplet: true, municipi: f.municipi || null, regadiu: undefined };
        const g = perClau[f.clau];
        if (g.regadiu === undefined && f.regadiu !== undefined) g.regadiu = f.regadiu;
        if (!g.cultius.includes(f.cultiu)) g.cultius.push(f.cultiu);
        if (f.ha === null) g.haComplet = false; else g.ha += f.ha;
    });

    const parcellesPerClau = {};
    totes.forEach(p => {
        const k = clauSigpacParcella(p);
        if (k) (parcellesPerClau[k] = parcellesPerClau[k] || []).push(p);
    });

    const informe = { actualitzades: 0, afegides: 0, senseParcella: [], superficieDiferent: [],
        cultiusEnConflicte: [], senseNpk: [], regimDiferent: [] };

    for (const clau of Object.keys(perClau)) {
        const g = perClau[clau];
        const cultiu = g.cultius[0];
        if (g.cultius.length > 1) informe.cultiusEnConflicte.push(clau + ': ' + g.cultius.join(' / '));

        // Si els dos SIGPAC són complets i el municipi no coincideix, no és la mateixa parcel·la
        const parcs = (parcellesPerClau[clau] || []).filter(p => {
            const mp = municipiSigpac(p.sigpac);
            return !g.municipi || !mp || mp === g.municipi;
        });
        if (parcs.length === 0) { informe.senseParcella.push(clau + ' (' + cultiu + (g.haComplet ? ', ' + g.ha.toFixed(2) + ' Ha' : '') + ')'); continue; }

        const haParcelles = parcs.reduce((suma, p) => suma + (parseFloat(p.superficie) || 0), 0);
        if (g.haComplet && Math.abs(haParcelles - g.ha) > 0.02) {
            informe.superficieDiferent.push(clau + ': sembra ' + g.ha.toFixed(2) + ' Ha, parcel·les ' + haParcelles.toFixed(2) + ' Ha');
        }

        for (const parcella of parcs) {
            const delsBase = Number(parcella.campanya) < Number(campanya);
            let linia = liniesStaging.find(l => l.parcella_id === parcella.id);
            if (!linia) {
                linia = {
                    _key: 'sembra-' + parcella.id, pla_id: plaId, parcella_id: parcella.id,
                    cultiu: parcella.cultiu, rendiment_esperat: null,
                    n_necessari: null, p_necessari: null, k_necessari: null,
                    ph: null, n_sol: null, p_sol: null, k_sol: null, materia_organica: null,
                    cultiu_precedent: null, mesures_emissions: null, aplicacions_previstes: [],
                    parcelles: parcella
                };
                liniesStaging.push(linia);
                informe.afegides++;
            } else {
                informe.actualitzades++;
            }

            const canviaCultiu = normalitzarText(linia.cultiu) !== normalitzarText(cultiu);
            if (g.regadiu !== undefined && !!g.regadiu !== !!parcella.regadiu) {
                informe.regimDiferent.push(clau + ': sembra ' + (g.regadiu ? 'regadiu' : 'secà') + ', parcel·la ' + (parcella.regadiu ? 'regadiu' : 'secà'));
            }
            linia.cultiu = cultiu;
            linia._cultiuPendent = false;
            if (!linia.cultiu_precedent && delsBase) linia.cultiu_precedent = etiquetaCultiuParcella(parcella);

            const varietat = normalitzarText(cultiu) === normalitzarText(parcella.cultiu) ? parcella.varietat : '';
            const npk = trobarNpkPerParcella({ cultiu: cultiu, varietat: varietat, regadiu: parcella.regadiu }, npkDefault, alies);
            // Si el cultiu no canvia, no es trepitgen els valors que ja hi hagi (només s'omplen els buits)
            const posar = (camp, valor) => {
                if (canviaCultiu || linia[camp] === null || linia[camp] === undefined) linia[camp] = valor;
            };
            posar('rendiment_esperat', npk ? npk.rendiment_kg_ha : null);
            posar('n_necessari', npk ? npk.n_kg_ha : null);
            posar('p_necessari', npk ? npk.p2o5_kg_ha : null);
            posar('k_necessari', npk ? npk.k2o_kg_ha : null);
            linia._senseNpk = !npk;
            if (!npk) informe.senseNpk.push(cultiu + (parcella.regadiu ? ' (regadiu)' : ' (secà)'));
        }
    }
    return informe;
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
        .select('*, parcelles(nom, sigpac, cultiu, varietat, superficie, finca, regadiu, campanya)')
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
    const { automatiques: parcelles, superficieSeca, secaObligat, campanyaBase, esBase } = await obtenirParcellesPla(campanya);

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
    let pendentsCultiu = 0;

    for (const parcella of parcelles) {
        if (jaAfegides.has(parcella.id)) continue;

        // Parcel·la de la campanya base (sense DUN nova): el cultiu precedent és el de la base.
        // Si és un cultiu anual no se sap què hi haurà: cultiu pendent, sense N/P/K automàtic.
        const delsBase = Number(parcella.campanya) < Number(campanya);
        const pendentCultiu = delsBase && !esCultiuPermanent(parcella.cultiu);
        const npk = pendentCultiu ? null : trobarNpkPerParcella(parcella, npkDefault, alies);

        if (pendentCultiu) {
            pendentsCultiu++;
        } else if (!npk) {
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
            _senseNpk: !npk && !pendentCultiu,
            _cultiuPendent: pendentCultiu,
            ph: null, n_sol: null, p_sol: null, k_sol: null, materia_organica: null,
            cultiu_precedent: delsBase ? etiquetaCultiuParcella(parcella) : null,
            mesures_emissions: null, aplicacions_previstes: [],
            parcelles: parcella
        });
    }

    return { candidats, parcellesJaExistents: jaAfegides.size, senseNpk, superficieSeca, secaObligat, campanyaBase, esBase, pendentsCultiu };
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

    const campsEditables = ['cultiu', 'cultiu_precedent', 'ph', 'n_sol', 'p_sol', 'k_sol',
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
