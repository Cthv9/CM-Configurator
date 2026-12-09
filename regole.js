// Regole del configuratore (rules.json): vincoli e suggerimenti con una condizione «quando».
// Nessuna condizione è scritta nel codice: per una regola nuova basta rules.json.
// Usato dalla pagina (variabile globale Regole) e da tools/verifica.mjs (require).
(function (radice) {
  "use strict";

  /** Campi della configurazione usabili nelle condizioni. */
  const CAMPI = {
    motore: "motore (CM4, CM7, CM8…)",
    tensione: "tensione scelta (12V, 24V, 24V s/HP…)",
    avvolgicavo: "codice dell'avvolgicavo",
    cavo: "tipo di cavo (es. 50A_3c_Y)",
    amp: "ampere del cavo",
    poli: "conduttori del cavo",
    od: "diametro esterno del cavo (mm)",
    lun_m: "lunghezza del cavo (m)",
    gruppo_conn: "gruppo connettori del cavo (es. CONN_63A)",
    connettore: "variante di connettori scelta (main, alt, alt2, alt3), assente se saltato",
    hawse: "hawse pipe scelto, assente se saltato",
    hawse_incluso: "true se l'hawse pipe è già nell'avvolgicavo",
    contenitore: "contenitore scelto, assente se saltato",
  };
  const OPERATORI = [">=", "<=", ">", "<", "!="];
  /** Tipo dei valori per campo: i numeri e il sì/no; tutto il resto è testo (anche i codici come 05010). */
  const TIPI = { amp: "numero", poli: "numero", od: "numero", lun_m: "numero", hawse_incluso: "sino" };
  const tipoGiusto = (k, v) => (TIPI[k] === "numero" ? typeof v === "number" : TIPI[k] === "sino" ? typeof v === "boolean" : typeof v === "string");

  /** Condizione: valore esatto, lista di valori ammessi, oppure {">=": n, "<=": n, ">": n, "<": n, "!=": v}. Vuota = sempre. */
  function soddisfa(quando, ctx) {
    for (const [k, atteso] of Object.entries(quando || {})) {
      const v = ctx[k];
      if (Array.isArray(atteso)) {
        if (!atteso.includes(v)) return false;
      } else if (atteso && typeof atteso === "object") {
        for (const [op, x] of Object.entries(atteso)) {
          if (op === ">=" && !(v >= x)) return false;
          if (op === "<=" && !(v <= x)) return false;
          if (op === ">" && !(v > x)) return false;
          if (op === "<" && !(v < x)) return false;
          if (op === "!=" && v === x) return false;
        }
      } else if (v !== atteso) return false;
    }
    return true;
  }

  /** Contesto delle condizioni a partire dal catalogo (DB) e dalle scelte del wizard (W). */
  function contesto(DB, W) {
    const m = (DB.motori || {})[W.motore] || null;
    const ten = m ? m.tensioni || m.t || {} : {};
    const cavo = (DB.cavi || {})[W.cavo] || null;
    const at = cavo ? cavo.attrs || {} : {};
    const avv = ten[W.ten];
    const ctx = {
      motore: W.motore || undefined,
      tensione: W.ten || undefined,
      avvolgicavo: avv || undefined,
      cavo: W.cavo || undefined,
      amp: cavo ? at.amp ?? cavo.amp : undefined,
      poli: cavo ? at.poli ?? cavo.poli : undefined,
      od: cavo ? at.od ?? cavo.od : undefined,
      lun_m: W.lun ? W.lun.m : undefined,
      gruppo_conn: cavo ? at.gruppo_conn || cavo.conn || undefined : undefined,
      connettore: W.conn ? W.conn_variant || "main" : undefined,
      hawse: W.hawse || undefined,
      hawse_incluso: !!(m && avv && (m.hawse_incluso || {})[avv]),
      contenitore: W.cont || undefined,
    };
    return ctx;
  }

  /**
   * Righe obbligatorie (vincoli) e suggerite (suggerimenti) per un contesto.
   * `catalogo`: articoli {cod, d, cat} per descrizione e categoria mancanti.
   * `giaPresenti`: codici già in distinta, da non suggerire di nuovo.
   * `lingua`: "it" (predefinita) o "en"; messaggi, categorie e descrizioni possono essere {it, en}
   * e gli articoli del catalogo avere d_en.
   */
  function valuta(rules, ctx, catalogo, giaPresenti, lingua) {
    const en = lingua === "en";
    const testo = (o) => (o && typeof o === "object" ? (en ? o.en : o.it) || o.it || o.en || "" : o || "");
    const per = new Map((catalogo || []).map((a) => [a.cod, a]));
    const riga = (a, motivo) => {
      const art = per.get(a.cod);
      const dArt = art && ((en && art.d_en) || art.d);
      const r = { cat: testo(a.cat) || (art && art.cat) || (en ? "Accessory" : "Accessorio"), cod: a.cod, d: testo(a.d) || dArt || a.cod, qty: Number.isInteger(a.qty) && a.qty > 0 ? a.qty : 1 };
      if (motivo) r.motivo = motivo;
      return r;
    };
    // Una regola vale solo con «quando» (vuoto = sempre): una regola del formato vecchio non vale mai.
    const attiva = (r) => r && r.quando && typeof r.quando === "object" && !Array.isArray(r.quando) && soddisfa(r.quando, ctx);
    const articoli = (r) => (Array.isArray(r.articoli) ? r.articoli : []).filter((a) => a && a.cod && a.se === undefined && soddisfa(a.quando, ctx));
    const obbligatori = [];
    const visti = new Set(giaPresenti || []);
    for (const v of (rules && rules.vincoli) || []) {
      if (!attiva(v)) continue;
      for (const a of articoli(v)) {
        if (visti.has(a.cod)) continue;
        visti.add(a.cod);
        obbligatori.push(riga(a));
      }
    }
    const suggeriti = [];
    for (const s of (rules && rules.suggerimenti) || []) {
      if (!attiva(s)) continue;
      for (const a of articoli(s)) {
        if (visti.has(a.cod)) continue;
        visti.add(a.cod);
        suggeriti.push(riga(a, testo(s.messaggio)));
      }
    }
    return { obbligatori, suggeriti };
  }

  /** Valori noti per ciascun campo (per i controlli e per i suggerimenti dell'editor). */
  function valoriNoti(DB) {
    const motori = DB.motori || {};
    const cavi = DB.cavi || {};
    const uniq = (xs) => [...new Set(xs.filter((x) => x !== undefined && x !== null && x !== ""))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    const attr = (k) => uniq(Object.values(cavi).map((c) => (c.attrs || {})[k] ?? c[k]));
    return {
      motore: uniq(Object.keys(motori)),
      tensione: uniq(Object.values(motori).flatMap((m) => Object.keys(m.tensioni || m.t || {}))),
      avvolgicavo: uniq(Object.values(motori).flatMap((m) => Object.values(m.tensioni || m.t || {}))),
      cavo: uniq(Object.keys(cavi)),
      amp: attr("amp"),
      poli: attr("poli"),
      od: attr("od"),
      lun_m: uniq(Object.values(cavi).flatMap((c) => (c.lun || []).map((l) => l.m))),
      gruppo_conn: uniq(Object.keys(DB.connettori || {})),
      connettore: ["main", "alt", "alt2", "alt3"],
      hawse: uniq(Object.keys(DB.hawse || {})),
      hawse_incluso: [true, false],
      contenitore: uniq(Object.keys(DB.cont || DB.contenitori || {})),
    };
  }

  const testoValido = (t) => typeof t === "string" || (t && typeof t === "object" && !Array.isArray(t) && Object.keys(t).every((k) => (k === "it" || k === "en") && typeof t[k] === "string") && typeof t.it === "string");

  /** Controlli su rules.json: { errori, avvisi }. `catalogo`: tutti gli articoli {cod, attivo}. */
  function valida(rules, catalogo, DB) {
    const errori = [];
    const avvisi = [];
    if (!rules || typeof rules !== "object" || Array.isArray(rules)) return { errori: ["rules.json non è un oggetto"], avvisi };
    const per = new Map((catalogo || []).map((a) => [a.cod, a]));
    const noti = DB ? valoriNoti(DB) : null;
    const controllaQuando = (q, dove) => {
      if (q === undefined) return;
      if (!q || typeof q !== "object" || Array.isArray(q)) return errori.push(`${dove}: «quando» deve essere un oggetto`);
      for (const [k, atteso] of Object.entries(q)) {
        if (!CAMPI[k]) {
          errori.push(`${dove}: campo sconosciuto «${k}»`);
          continue;
        }
        const valori = Array.isArray(atteso) ? atteso : atteso && typeof atteso === "object" ? Object.values(atteso) : [atteso];
        if (atteso && typeof atteso === "object" && !Array.isArray(atteso)) {
          const ops = Object.keys(atteso);
          if (!ops.length) errori.push(`${dove}: «${k}» senza confronto`);
          for (const op of ops) if (!OPERATORI.includes(op)) errori.push(`${dove}: «${k}» con operatore sconosciuto «${op}»`);
          for (const op of ops) if (op !== "!=" && typeof atteso[op] !== "number") errori.push(`${dove}: «${k} ${op}» vuole un numero`);
        }
        if (Array.isArray(atteso) && !atteso.length) errori.push(`${dove}: «${k}» con elenco vuoto`);
        const tipo = TIPI[k] === "numero" ? "un numero" : TIPI[k] === "sino" ? "true o false" : "un testo";
        for (const v of valori) if (!tipoGiusto(k, v)) errori.push(`${dove}: «${k}» vuole ${tipo}, non ${JSON.stringify(v)}`);
        const elenco = noti && noti[k];
        if (elenco && elenco.length && !["lun_m", "od", "amp"].includes(k) && !(atteso && typeof atteso === "object" && !Array.isArray(atteso) && Object.keys(atteso).some((o) => o !== "!="))) {
          for (const v of valori) if (!elenco.includes(v)) avvisi.push(`${dove}: «${k}» = ${JSON.stringify(v)} non corrisponde a nessun valore del catalogo`);
        }
      }
    };
    const controllaArticoli = (lista, dove, obbligatori) => {
      if (!Array.isArray(lista) || !lista.length) return errori.push(`${dove}: nessun articolo`);
      lista.forEach((a, j) => {
        const d = `${dove}, articolo ${j + 1}`;
        if (!a || typeof a !== "object") return errori.push(`${d}: non valido`);
        if (a.se !== undefined) errori.push(`${d}: «se» è del formato vecchio, usa «quando»`);
        if (!a.cod || typeof a.cod !== "string") errori.push(`${d}: manca il codice`);
        else if (!per.has(a.cod)) (obbligatori ? errori : avvisi).push(`${d}: codice ${a.cod} non presente nel catalogo`);
        else if (per.get(a.cod).attivo === false) (obbligatori ? errori : avvisi).push(`${d}: ${a.cod} è disattivato nel catalogo`);
        if (a.qty !== undefined && !(Number.isInteger(a.qty) && a.qty > 0)) errori.push(`${d}: quantità non valida`);
        for (const k of ["cat", "d"]) if (a[k] !== undefined && !testoValido(a[k])) errori.push(`${d}: «${k}» deve essere un testo o {it, en}`);
        controllaQuando(a.quando, d);
      });
    };
    for (const [chiave, nome] of [["vincoli", "Vincolo"], ["suggerimenti", "Suggerimento"]]) {
      const lista = rules[chiave];
      if (lista === undefined) continue;
      if (!Array.isArray(lista)) {
        errori.push(`«${chiave}» deve essere un elenco`);
        continue;
      }
      lista.forEach((r, i) => {
        const etichetta = r && (r.id || (r.messaggio && (r.messaggio.it ?? r.messaggio)) || r.descrizione);
        const dove = `${nome} ${i + 1}${typeof etichetta === "string" && etichetta ? ` («${etichetta}»)` : ""}`;
        if (!r || typeof r !== "object") return errori.push(`${dove}: non valido`);
        if (r.condizione !== undefined) errori.push(`${dove}: «condizione» è del formato vecchio, usa «quando»`);
        if (r.obbligatorio !== undefined) errori.push(`${dove}: «obbligatorio» è del formato vecchio, usa «articoli»`);
        if (r.messaggio !== undefined && !testoValido(r.messaggio)) errori.push(`${dove}: «messaggio» deve essere un testo o {it, en}`);
        if (r.quando === undefined) errori.push(`${dove}: manca «quando» (per «sempre» si usa {})`);
        controllaQuando(r.quando, dove);
        controllaArticoli(r.articoli, dove, chiave === "vincoli");
      });
    }
    const ids = (rules.vincoli || []).map((v) => v && v.id).filter(Boolean);
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) errori.push(`Vincolo «${id}»: id ripetuto`);
    return { errori, avvisi };
  }

  const api = { CAMPI, OPERATORI, TIPI, soddisfa, contesto, valuta, valoriNoti, valida };
  if (typeof module === "object" && module.exports) module.exports = api;
  else radice.Regole = api;
})(typeof self !== "undefined" ? self : this);
