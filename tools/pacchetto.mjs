// Crea il file HTML unico: app, catalogo, regole, caratteri e icona in un solo file.
// Si apre con un doppio clic (anche senza rete), senza server e senza installare nulla.
// La revisione è la stessa del sito: il numero finale di CACHE_NAME in sw.js.
//
// Uso:  node tools/pacchetto.mjs [--out percorso.html]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const radice = new URL("../", import.meta.url);
const leggi = (p) => readFileSync(new URL(p, radice), "utf8");
const b64 = (p) => readFileSync(new URL(p, radice)).toString("base64");
const arg = (nome) => {
  const i = process.argv.indexOf(nome);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const m = /CACHE_NAME\s*=\s*['"][^'"]*-v(\d+)['"]/.exec(leggi("sw.js"));
if (!m) throw new Error("sw.js: CACHE_NAME non trovato");
const rev = m[1];
const out = arg("--out") ?? fileURLToPath(new URL(`dist/configuratore-cm-rev-${rev}.html`, radice));

// ── Script: tutto in uno, nell'ordine in cui la pagina li carica.
const dati = { catalog: JSON.parse(leggi("catalog.json")), rules: JSON.parse(leggi("rules.json")) };
// "</" spezzato: nessun testo può chiudere il tag <script>.
const sicuro = (t) => t.replace(/<\/(script)/gi, "<\\/$1");
const json = (v) => JSON.stringify(v).replace(/<\//g, "<\\/");
// xlsx.js è un modulo: diventa un oggetto globale, e la pagina lo usa al posto di import().
let xlsx = leggi("xlsx.js");
if (!/^export function creaXlsx/m.test(xlsx)) throw new Error("xlsx.js: export di creaXlsx non trovato");
xlsx = xlsx.replace(/^export\s+(?=function)/gm, "");
if (/^\s*(import|export)\b/m.test(xlsx)) throw new Error("xlsx.js: import/export non gestito");

let html = leggi("index.html");
const esterni = ["regole.js", "modifiche.js", "github.js"];
for (const f of esterni) {
  const tag = `<script src="./${f}"></script>\n`;
  if (!html.includes(tag)) throw new Error(`index.html: ${tag.trim()} non trovato`);
  html = html.replace(tag, "");
}
const principale = /<script>\n([\s\S]*?)<\/script>/.exec(html);
if (!principale) throw new Error("index.html: script principale non trovato");
let codice = principale[1];
if (!codice.includes("await import('./xlsx.js')")) throw new Error("index.html: import di xlsx.js non trovato");
codice = codice.replace("await import('./xlsx.js')", "globalThis.CM_XLSX");
const script = [
  `globalThis.CM_REV = ${JSON.stringify(rev)};`,
  `globalThis.CM_DATI = ${json(dati)};`,
  `globalThis.CM_XLSX = (() => {\n${xlsx}\nreturn { creaXlsx };\n})();`,
  ...esterni.map((f) => leggi(f)),
  codice,
].map(sicuro).join("\n");
const contenuto = `\n${script}`;
html = html.replace(principale[0], () => `<script>${contenuto}</script>`);

// Service worker e manifest servono solo sul sito.
const sw = /<script>\s*if \('serviceWorker' in navigator\)[\s\S]*?<\/script>\n/;
if (!sw.test(html)) throw new Error("index.html: registrazione del service worker non trovata");
html = html.replace(sw, "");
html = html.replace(/^<link rel="(?:manifest|apple-touch-icon|preconnect)"[^>]*>\n/gm, "");
html = html.replace(/^<link rel="icon"[^>]*>\n/gm, "");
html = html.replace("</title>", `</title>\n<link rel="icon" type="image/png" href="data:image/png;base64,${b64("favicon-32x32.png")}">`);

// Caratteri: gli stessi IBM Plex del sito, incorporati al posto di Google Fonts.
const font = (famiglia, peso, file) =>
  `@font-face{font-family:'${famiglia}';font-style:normal;font-weight:${peso};font-display:swap;src:url(data:font/woff2;base64,${b64(`fonts/${file}`)}) format('woff2')}`;
const caratteri = [
  ...[300, 400, 500, 600].map((p) => font("IBM Plex Sans", p, `ibm-plex-sans-latin-${p}-normal.woff2`)),
  ...[400, 500].map((p) => font("IBM Plex Mono", p, `ibm-plex-mono-latin-${p}-normal.woff2`)),
].join("\n");
const google = /^<link href="https:\/\/fonts\.googleapis\.com[^>]*>\n/m;
if (!google.test(html)) throw new Error("index.html: caratteri di Google Fonts non trovati");
html = html.replace(google, () => `<style>\n${caratteri}\n</style>\n`);

if (/(src|href)="\.\/|https:\/\/fonts\.|manifest\.webmanifest/.test(html)) throw new Error("index.html: risorsa esterna non incorporata");

// Sicurezza: si esegue solo lo script di questa pagina (impronta SHA-256); i pulsanti non hanno
// codice negli attributi. Nessuna risorsa esterna; l'unica connessione ammessa è l'API di GitHub,
// usata solo da «Pubblica» nel pannello admin.
if ((html.match(/<script\b/g) || []).length !== 1) throw new Error("index.html: deve restare un solo script");
if (/\son[a-z]+\s*=\s*["']/i.test(html)) throw new Error("index.html: codice negli attributi (on…=) non ammesso");
const impronta = createHash("sha256").update(contenuto, "utf8").digest("base64");
const csp = `default-src 'none'; script-src 'sha256-${impronta}'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src https://api.github.com; base-uri 'none'; form-action 'none'`;
const testa = `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="no-referrer">\n<meta name="cm-rev" content="${rev}">\n`;
if (!html.includes('<meta charset="UTF-8">\n')) throw new Error("index.html: meta charset non trovato");
html = html.replace('<meta charset="UTF-8">\n', `<meta charset="UTF-8">\n${testa}`);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`Pacchetto: ${out} (${Math.round(html.length / 1024)} KB, rev. ${rev})`);
