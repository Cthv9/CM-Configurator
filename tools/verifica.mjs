// Controllo di catalog.json e rules.json, più alcuni casi di prova delle regole.
// Uso: node tools/verifica.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Regole = require("../regole.js");
const Modifiche = require("../modifiche.js");
const leggi = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const cat = leggi("../catalog.json");
const rules = leggi("../rules.json");
const DB = { motori: cat.motori, cavi: cat.cavi, connettori: cat.connettori, hawse: cat.hawse, cont: cat.contenitori };
let ko = 0;
let casiKo = 0;

// Lo stesso controllo della scheda «Controllo» del pannello admin (catalogo e regole).
const { errori, avvisi } = Modifiche.valida(cat, rules, Regole);
errori.forEach((e) => console.log(`✗ ${e}`));
avvisi.forEach((a) => console.log(`! ${a}`));
ko += errori.length;
console.log(`Catalogo: ${cat.catalogo.length} articoli, ${(cat.kit_preset ?? []).length} kit · Regole: ${(rules.vincoli ?? []).length} vincoli, ${(rules.suggerimenti ?? []).length} suggerimenti`);

// Casi di prova: [descrizione, scelte del wizard, obbligatori attesi, suggeriti attesi]
const casi = [
  ["CM8 24V, cavo 100A 5 poli, 15 m: kit 5 poli e low-profile", { motore: "CM8", ten: "24V", cavo: "100A_5c_W", lun: { m: 15 } }, ["04041"], ["04070", "04155"]],
  ["CM8 24V, cavo 100A 4 poli, 30 m: guida rulli grande", { motore: "CM8", ten: "24V", cavo: "100A_4c_W", lun: { m: 30 } }, [], ["4075-50-60", "04070", "04155"]],
  ["CM7 12V, cavo 50A 3 poli, 25 m: guida rulli piccola", { motore: "CM7", ten: "12V", cavo: "50A_3c_Y", lun: { m: 25 } }, [], ["4075-50-36", "04155"]],
  ["CM7 12V, cavo 50A 3 poli, 20 m: niente guida rulli", { motore: "CM7", ten: "12V", cavo: "50A_3c_Y", lun: { m: 20 } }, [], ["04155"]],
];
for (const [nome, w, obb, sug] of casi) {
  if (!cat.cavi[w.cavo]) {
    casiKo++;
    console.log(`✗ ${nome}: cavo ${w.cavo} non nel catalogo`);
    continue;
  }
  const e = Regole.valuta(rules, Regole.contesto(DB, w), cat.catalogo, []);
  const o = e.obbligatori.map((r) => r.cod), s = e.suggeriti.map((r) => r.cod);
  if (JSON.stringify(o) !== JSON.stringify(obb) || JSON.stringify(s) !== JSON.stringify(sug)) {
    casiKo++;
    console.log(`✗ ${nome}\n    obbligatori ${JSON.stringify(o)} (attesi ${JSON.stringify(obb)})\n    suggeriti ${JSON.stringify(s)} (attesi ${JSON.stringify(sug)})`);
  }
}
// Un articolo già in distinta non si suggerisce di nuovo.
{
  const e = Regole.valuta(rules, Regole.contesto(DB, { motore: "CM8", ten: "24V", cavo: "100A_5c_W", lun: { m: 15 } }), cat.catalogo, ["04070"]);
  if (e.suggeriti.some((r) => r.cod === "04070")) {
    casiKo++;
    console.log("✗ articolo già in distinta suggerito di nuovo");
  }
}
ko += casiKo;
console.log(`Casi di prova: ${casi.length + 1 - casiKo}/${casi.length + 1} corretti`);

// Robustezza: scelte casuali o assurde non devono far fallire il motore delle regole.
{
  let seme = 20261209;
  const rnd = () => (seme = (seme * 1103515245 + 12345) % 2147483648) / 2147483648;
  const uno = (xs) => xs[Math.floor(rnd() * xs.length)];
  const strani = [null, undefined, "", 0, -1, "abc", {}, [], true, "<b>x</b>"];
  let n = 0;
  for (let i = 0; i < 3000; i++) {
    const w = {
      motore: uno([...Object.keys(cat.motori), ...strani]),
      ten: uno(["12V", "24V", "24V s/HP", ...strani]),
      cavo: uno([...Object.keys(cat.cavi), ...strani]),
      lun: rnd() < 0.2 ? uno(strani) : { m: Math.round(rnd() * 150) },
      conn: uno([null, "main", "alt", ...strani]),
      hawse: uno([null, ...Object.keys(cat.hawse), ...strani]),
      cont: uno([null, ...Object.keys(cat.contenitori), ...strani]),
    };
    try {
      const e = Regole.valuta(rules, Regole.contesto(DB, w), cat.catalogo, []);
      if (![...e.obbligatori, ...e.suggeriti].every((r) => r.cod && Number.isInteger(r.qty) && r.qty > 0)) throw new Error("riga non valida");
    } catch (err) {
      n++;
      if (n <= 3) console.log(`✗ robustezza: ${err.message} con ${JSON.stringify(w)}`);
    }
  }
  ko += n;
  console.log(`Robustezza: 3000 configurazioni casuali, ${n} problemi`);
}

// Modifiche dell'admin: cambio di codice di ogni articolo, poi annullamento di tutto.
{
  const orig = { catalog: cat, rules };
  const b = { catalog: structuredClone(cat), rules: structuredClone(rules) };
  let n = 0;
  if (Modifiche.elencoModifiche(orig, b).length) n++;
  for (const a of cat.catalogo) Modifiche.cambiaCodice(b.catalog, b.rules, a.cod, `${a.cod}~`);
  const r = Modifiche.valida(b.catalog, b.rules, Regole);
  if (r.errori.length) { n++; console.log(`✗ dopo il cambio dei codici: ${r.errori[0]}`); }
  if (Modifiche.elencoModifiche(orig, b).filter((v) => v.azione === "codice").length !== cat.catalogo.length) n++;
  for (let voci, giri = 0; (voci = Modifiche.elencoModifiche(orig, b)).length && giri < 1000; giri++) Modifiche.annulla(orig, b, voci[0]);
  if (JSON.stringify(b.catalog) !== JSON.stringify(cat) || JSON.stringify(b.rules) !== JSON.stringify(rules)) { n++; console.log("✗ annullando tutto non si torna al catalogo pubblicato"); }
  ko += n;
  console.log(`Modifiche: cambio di ${cat.catalogo.length} codici e annullamento, ${n} problemi`);
}

console.log(ko ? `${ko} problemi.` : "Tutto a posto.");
process.exit(ko ? 1 : 0);
