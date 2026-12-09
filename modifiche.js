// Modifiche fatte nel pannello admin rispetto a catalog.json e rules.json pubblicati:
// elenco, annullamento di una voce, nuovo codice per un articolo (con i riferimenti), controllo.
// Usato dalla pagina (variabile globale Modifiche) e da tools/verifica.mjs (require).
(function (radice) {
  "use strict";

  /** Sezioni del catalogo con i dati del wizard, confrontate voce per voce. */
  const SEZIONI = ["motori", "cavi", "connettori", "hawse", "contenitori"];
  /** Sezioni con la chiave uguale al codice dell'articolo: col nuovo codice cambia anche la chiave. */
  const CHIAVE_CODICE = ["hawse", "contenitori"];

  const ordina = (v) => {
    if (Array.isArray(v)) return v.map(ordina);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordina(v[k])]));
    return v;
  };
  const json = (v) => JSON.stringify(ordina(v));
  const clona = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const leggi = (o, p) => p.reduce((x, k) => (x == null ? undefined : x[k]), o);

  /** Sostituisce ovunque (anche in profondità) la stringa `da` con `a`. Restituisce il numero di sostituzioni. */
  function sostituisci(obj, da, a) {
    let n = 0;
    const giro = (o) => {
      if (!o || typeof o !== "object") return;
      for (const k of Object.keys(o)) {
        if (o[k] === da) {
          o[k] = a;
          n++;
        } else giro(o[k]);
      }
    };
    giro(obj);
    return n;
  }
  const cita = (v, codice) => sostituisci(clona(v), codice, "\u0000") > 0;

  /** Rinomina una chiave di un oggetto tenendo l'ordine delle chiavi. */
  function rinominaChiave(obj, da, a) {
    if (!obj || !(da in obj) || a in obj) return;
    const voci = Object.entries(obj);
    for (const k of Object.keys(obj)) delete obj[k];
    for (const [k, v] of voci) obj[k === da ? a : k] = v;
  }

  /** Dove è citato un codice: altri articoli (sostituto), dati del wizard, kit preconfigurati, regole. */
  function riferimenti(catalog, rules, codice) {
    const out = [];
    for (const a of catalog.catalogo || []) if (a.cod !== codice && a.sostituito_da === codice) out.push(`${a.cod} (sostituto)`);
    for (const s of SEZIONI) {
      for (const [k, v] of Object.entries(catalog[s] || {})) if (k === codice || cita(v, codice)) out.push(`${s}.${k}`);
    }
    for (const k of catalog.kit_preset || []) if (cita(k.bom, codice)) out.push(`kit «${k.name}»`);
    (rules?.vincoli || []).forEach((r, i) => cita(r, codice) && out.push(`vincolo ${i + 1}${r.id ? ` «${r.id}»` : ""}`));
    (rules?.suggerimenti || []).forEach((r, i) => cita(r, codice) && out.push(`suggerimento ${i + 1}`));
    return out;
  }

  /** Dà il codice `a` all'articolo `da` e aggiorna i riferimenti (sostituti, wizard, kit, regole). */
  function cambiaCodice(catalog, rules, da, a) {
    const art = (catalog.catalogo || []).find((x) => x.cod === da);
    if (!art) throw new Error(`${da}: articolo non trovato`);
    if (!a || catalog.catalogo.some((x) => x.cod === a)) throw new Error(`${a}: codice già presente`);
    art.cod = a;
    // Il codice vecchio resta tra i precedenti: i kit salvati che lo usano si possono aggiornare.
    const prec = (art.codici_precedenti || []).filter((c) => c !== a);
    if (!prec.includes(da)) prec.push(da);
    art.codici_precedenti = prec;
    for (const x of catalog.catalogo) if (x.sostituito_da === da) x.sostituito_da = a;
    for (const s of SEZIONI) {
      if (CHIAVE_CODICE.includes(s)) rinominaChiave(catalog[s], da, a);
      sostituisci(catalog[s], da, a);
    }
    for (const k of catalog.kit_preset || []) sostituisci(k.bom, da, a);
    sostituisci(rules, da, a);
    // Memoria dei codici cambiati (codice pubblicato → codice nuovo): serve a riconoscere l'articolo.
    const meta = (catalog._meta = catalog._meta || {});
    const ren = (meta.rinominati = meta.rinominati || {});
    const origine = Object.keys(ren).find((k) => ren[k] === da) || da;
    if (origine === a) delete ren[origine];
    else ren[origine] = a;
    if (!Object.keys(ren).length) delete meta.rinominati;
  }

  const testo = (v) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  function cambiArticolo(o, b) {
    const c = [];
    const norm = { attivo: (x) => (x.attivo === false ? "no" : "sì"), sostituito_da: (x) => x.sostituito_da || "" };
    const campi = ["d", "d_en", "cat", "attivo", "sostituito_da"];
    const altri = [...new Set([...Object.keys(o), ...Object.keys(b)])].filter((k) => !campi.includes(k) && k !== "cod" && k !== "codici_precedenti");
    for (const f of [...campi, ...altri]) {
      const vo = norm[f] ? norm[f](o) : testo(o[f]);
      const vb = norm[f] ? norm[f](b) : testo(b[f]);
      if (vo !== vb) c.push({ campo: f, da: vo, a: vb });
    }
    return c;
  }

  /**
   * Voci di modifica: { id, tipo: "articolo"|"kit"|"wizard"|"regola", azione: "nuovo"|"modificato"|"rimosso"|"codice",
   * nome, da?, cambi?: [{campo, da, a}] }. `orig` e `bozza` sono { catalog, rules }.
   */
  function elencoModifiche(orig, bozza) {
    const voci = [];
    const ren = bozza.catalog._meta?.rinominati || {};
    const perNuovo = Object.fromEntries(Object.entries(ren).map(([da, a]) => [a, da]));
    const po = new Map((orig.catalog.catalogo || []).map((a) => [a.cod, a]));
    const pb = new Map((bozza.catalog.catalogo || []).map((a) => [a.cod, a]));
    for (const b of bozza.catalog.catalogo || []) {
      const da = perNuovo[b.cod];
      if (da && po.has(da) && !pb.has(da)) voci.push({ id: `a:${b.cod}`, tipo: "articolo", azione: "codice", nome: b.cod, da, cambi: cambiArticolo(po.get(da), b) });
      else if (!po.has(b.cod)) voci.push({ id: `a:${b.cod}`, tipo: "articolo", azione: "nuovo", nome: b.cod });
      else {
        const cambi = cambiArticolo(po.get(b.cod), b);
        if (cambi.length) voci.push({ id: `a:${b.cod}`, tipo: "articolo", azione: "modificato", nome: b.cod, cambi });
      }
    }
    for (const o of orig.catalog.catalogo || []) {
      if (!pb.has(o.cod) && !(ren[o.cod] && pb.has(ren[o.cod]))) voci.push({ id: `a:${o.cod}`, tipo: "articolo", azione: "rimosso", nome: o.cod });
    }
    for (const s of SEZIONI) {
      const so = orig.catalog[s] || {}, sb = bozza.catalog[s] || {};
      const chiaveOrig = (k) => (CHIAVE_CODICE.includes(s) && perNuovo[k] && perNuovo[k] in so && !(perNuovo[k] in sb) ? perNuovo[k] : k);
      const viste = new Set();
      for (const k of Object.keys(sb)) {
        const ko = chiaveOrig(k);
        viste.add(ko);
        if (!(ko in so)) voci.push({ id: `w:${s}.${k}`, tipo: "wizard", azione: "nuovo", nome: `${s}.${k}`, sezione: s, chiave: k });
        else if (json(so[ko]) !== json(sb[k]) || ko !== k) voci.push({ id: `w:${s}.${k}`, tipo: "wizard", azione: "modificato", nome: `${s}.${k}`, sezione: s, chiave: k, chiaveOrig: ko });
      }
      for (const k of Object.keys(so)) if (!viste.has(k)) voci.push({ id: `w:${s}.${k}`, tipo: "wizard", azione: "rimosso", nome: `${s}.${k}`, sezione: s, chiaveOrig: k });
    }
    const ko = new Map((orig.catalog.kit_preset || []).map((k) => [k.id, k]));
    const kb = new Map((bozza.catalog.kit_preset || []).map((k) => [k.id, k]));
    for (const [id, k] of kb) {
      if (!ko.has(id)) voci.push({ id: `k:${id}`, tipo: "kit", azione: "nuovo", nome: k.name });
      else if (json(ko.get(id)) !== json(k)) voci.push({ id: `k:${id}`, tipo: "kit", azione: "modificato", nome: k.name });
    }
    for (const [id, k] of ko) if (!kb.has(id)) voci.push({ id: `k:${id}`, tipo: "kit", azione: "rimosso", nome: k.name });
    const chiaviRegole = [...new Set([...Object.keys(orig.rules || {}), ...Object.keys(bozza.rules || {})])].filter((k) => k !== "_meta");
    for (const k of chiaviRegole) {
      const vo = orig.rules?.[k], vb = bozza.rules?.[k];
      if (json(vo) === json(vb)) continue;
      voci.push({ id: `r:${k}`, tipo: "regola", azione: vo === undefined ? "nuovo" : vb === undefined ? "rimosso" : "modificato", nome: k, percorso: [k] });
    }
    return voci;
  }

  /** Riporta una voce com'era nel pubblicato. Modifica `bozza` (catalog e rules). */
  function annulla(orig, bozza, voce) {
    const cat = bozza.catalog;
    const arts = (cat.catalogo = cat.catalogo || []);
    if (voce.tipo === "articolo") {
      const codice = voce.id.slice(2);
      if (voce.azione === "codice") {
        cambiaCodice(cat, bozza.rules, codice, voce.da);
        const i = arts.findIndex((a) => a.cod === voce.da);
        arts[i] = clona(orig.catalog.catalogo.find((a) => a.cod === voce.da));
      } else if (voce.azione === "nuovo") arts.splice(arts.findIndex((a) => a.cod === codice), 1);
      else if (voce.azione === "rimosso") {
        const posizione = orig.catalog.catalogo.findIndex((a) => a.cod === codice);
        arts.splice(Math.min(posizione, arts.length), 0, clona(orig.catalog.catalogo[posizione]));
      } else arts[arts.findIndex((a) => a.cod === codice)] = clona(orig.catalog.catalogo.find((a) => a.cod === codice));
    } else if (voce.tipo === "wizard") {
      const s = voce.sezione;
      const sez = (cat[s] = cat[s] || {});
      if (voce.azione === "nuovo") delete sez[voce.chiave];
      else if (voce.azione === "rimosso") sez[voce.chiaveOrig] = clona(orig.catalog[s][voce.chiaveOrig]);
      else {
        if (voce.chiave !== voce.chiaveOrig) rinominaChiave(sez, voce.chiave, voce.chiaveOrig);
        sez[voce.chiaveOrig] = clona(orig.catalog[s][voce.chiaveOrig]);
      }
    } else if (voce.tipo === "kit") {
      const id = voce.id.slice(2);
      const kit = (cat.kit_preset = cat.kit_preset || []);
      const i = kit.findIndex((k) => k.id === id);
      const o = (orig.catalog.kit_preset || []).find((k) => k.id === id);
      if (i < 0) kit.push(clona(o));
      else if (!o) kit.splice(i, 1);
      else kit[i] = clona(o);
    } else {
      const k = voce.percorso[0];
      const v = leggi(orig.rules, voce.percorso);
      if (v === undefined) delete bozza.rules[k];
      else bozza.rules[k] = clona(v);
    }
  }

  /**
   * Controllo di catalogo e regole: { errori, avvisi }. Con errori l'esportazione è bloccata.
   * `Regole` è il modulo regole.js (per il controllo di rules.json).
   */
  function valida(catalog, rules, Regole) {
    const errori = [];
    const avvisi = [];
    if (!catalog || !Array.isArray(catalog.catalogo)) return { errori: ["catalog.json: manca l'elenco «catalogo»"], avvisi };
    const arts = catalog.catalogo;
    const per = new Map();
    arts.forEach((a, i) => {
      const dove = a && a.cod ? `Articolo ${a.cod}` : `Articolo n. ${i + 1}`;
      if (!a || typeof a !== "object") return errori.push(`${dove}: non valido`);
      if (!String(a.cod || "").trim()) errori.push(`${dove}: manca il codice`);
      else if (per.has(a.cod)) errori.push(`${dove}: codice ripetuto`);
      else per.set(a.cod, a);
      if (!String(a.d || "").trim()) errori.push(`${dove}: manca la descrizione`);
      if (!String(a.cat || "").trim()) errori.push(`${dove}: manca la categoria`);
    });
    const precedenti = new Map();
    for (const a of arts) {
      if (!a || !a.cod) continue;
      if (a.sostituito_da) {
        const s = per.get(a.sostituito_da);
        if (a.sostituito_da === a.cod) errori.push(`Articolo ${a.cod}: è indicato come sostituto di se stesso`);
        else if (!s) errori.push(`Articolo ${a.cod}: il sostituto ${a.sostituito_da} non è nel catalogo`);
        else if (s.attivo === false) avvisi.push(`Articolo ${a.cod}: il sostituto ${a.sostituito_da} è disattivato`);
      }
      for (const c of a.codici_precedenti || []) {
        if (per.has(c)) errori.push(`Articolo ${a.cod}: il codice precedente ${c} è anche il codice di un altro articolo`);
        else if (precedenti.has(c)) errori.push(`Codice precedente ${c} indicato per ${precedenti.get(c)} e per ${a.cod}`);
        else precedenti.set(c, a.cod);
      }
    }
    // Un codice usato dal wizard o da un kit: assente dal catalogo è un avviso, disattivato è un errore.
    const usa = (codice, dove) => {
      if (!codice) return;
      const a = per.get(codice);
      if (!a) {
        const nuovo = precedenti.get(codice);
        if (nuovo) errori.push(`${dove}: ${codice} ha cambiato codice in ${nuovo}`);
        else avvisi.push(`${dove}: ${codice} non è nel catalogo articoli`);
      } else if (a.attivo === false) errori.push(`${dove}: ${codice} è disattivato${a.sostituito_da ? ` (sostituto: ${a.sostituito_da})` : ""}`);
    };
    const codiciIn = (o, dove) => {
      if (Array.isArray(o)) return o.forEach((x) => codiciIn(x, dove));
      if (!o || typeof o !== "object") return;
      for (const [k, v] of Object.entries(o)) {
        if ((k === "cod" || k === "cap") && typeof v === "string") usa(v, dove);
        else codiciIn(v, dove);
      }
    };
    for (const [id, m] of Object.entries(catalog.motori || {})) {
      for (const [t, c] of Object.entries(m.tensioni || m.t || {})) usa(c, `Motore ${id} ${t}`);
      for (const [campo, sez] of [["cavi_ids", "cavi"], ["hawse_ids", "hawse"], ["cont_ids", "contenitori"]]) {
        for (const k of m[campo] || []) if (!(catalog[sez] || {})[k]) errori.push(`Motore ${id}: «${campo}» cita ${k}, che non è in «${sez}»`);
      }
    }
    for (const [id, c] of Object.entries(catalog.cavi || {})) {
      for (const l of c.lun || []) usa(l.c, `Cavo ${id} ${l.m}m`);
      usa(c.attrs?.richiede_kit, `Cavo ${id} (kit richiesto)`);
      if (c.conn && !(catalog.connettori || {})[c.conn]) errori.push(`Cavo ${id}: gruppo connettori ${c.conn} inesistente`);
    }
    for (const [id, c] of Object.entries(catalog.connettori || {})) codiciIn(c, `Connettori ${id}`);
    for (const [id, h] of Object.entries(catalog.hawse || {})) usa(h.c, `Hawse ${id}`);
    for (const [id, h] of Object.entries(catalog.contenitori || {})) usa(h.c, `Contenitore ${id}`);
    const idKit = new Set();
    for (const k of catalog.kit_preset || []) {
      const dove = `Kit «${k.name || k.id}»`;
      if (!k.id) errori.push(`${dove}: manca l'id`);
      else if (idKit.has(k.id)) errori.push(`${dove}: id ${k.id} ripetuto`);
      idKit.add(k.id);
      if (!Array.isArray(k.bom) || !k.bom.length) errori.push(`${dove}: nessun articolo`);
      for (const r of k.bom || []) {
        if (!r.cod) errori.push(`${dove}: riga senza codice`);
        usa(r.cod, dove);
        if (r.qty !== undefined && !(Number.isInteger(r.qty) && r.qty > 0)) errori.push(`${dove}: quantità non valida per ${r.cod}`);
      }
    }
    if (Regole) {
      const DB = { motori: catalog.motori || {}, cavi: catalog.cavi || {}, connettori: catalog.connettori || {}, hawse: catalog.hawse || {}, cont: catalog.contenitori || {} };
      const r = Regole.valida(rules, arts, DB);
      errori.push(...r.errori.map((e) => `Regole — ${e}`));
      avvisi.push(...r.avvisi.map((e) => `Regole — ${e}`));
    }
    return { errori, avvisi };
  }

  /** Testo per la descrizione della pull request di pubblicazione. */
  function riassunto(voci) {
    const segno = { nuovo: "+", modificato: "~", rimosso: "−", codice: "→" };
    const tipo = { articolo: "articolo", kit: "kit", wizard: "dati wizard", regola: "regole" };
    return voci.map((v) => `- ${segno[v.azione]} ${tipo[v.tipo]} \`${v.azione === "codice" ? `${v.da} → ${v.nome}` : v.nome}\`${v.cambi && v.cambi.length ? `: ${v.cambi.map((c) => c.campo).join(", ")}` : ""}`).join("\n");
  }

  const api = { riferimenti, cambiaCodice, elencoModifiche, annulla, valida, riassunto };
  if (typeof module === "object" && module.exports) module.exports = api;
  else radice.Modifiche = api;
})(typeof self !== "undefined" ? self : this);
