# Configuratore Cablemaster™

Strumento interno per comporre distinte materiali (BOM) per sistemi Cablemaster. Funziona offline come PWA.

🔗 **[Apri online](https://cthv9.github.io/CM-Configurator/)**

---

## Come si usa

**Wizard** — guida passo-passo: scegli motore, tensione, cavo, connettori, hawse e contenitore. Alla fine ottieni una BOM editabile che puoi salvare, condividere via link o esportare in CSV o Excel (.xlsx).

**Kit preconfigurati** — configurazioni standard pronte all'uso. Puoi anche importare kit ricevuti via link.

**Catalogo** — ricerca libera su tutti gli articoli. Aggiunge direttamente alla BOM aperta.

**Lingua** — per ora l'app è solo in italiano (`LINGUA_FISSA = 'it'` in `index.html`). L'inglese è pronto: con `LINGUA_FISSA = null` compaiono i pulsanti IT/EN in alto; al primo avvio l'app segue la lingua del browser e poi ricorda la scelta. Cambiando lingua le righe già in distinta restano com'erano (possono essere state modificate a mano); i suggerimenti si aggiornano. Il pannello admin resta in italiano.

**Esportazione** — CSV con separatore `;` (si apre direttamente in Excel con impostazioni italiane) oppure file Excel `.xlsx`, con le intestazioni nella lingua scelta. L'import di kit da CSV riconosce le intestazioni in italiano o in inglese e separatore `;` o `,`.

---

## File del progetto

| File | Cosa contiene |
|---|---|
| `index.html` | Tutta l'app — UI, logica, wizard |
| `catalog.json` | **Unica fonte di verità** per gli articoli: motori, cavi, connettori, hawse, contenitori, kit preset |
| `rules.json` | Regole del wizard: vincoli (es. kit obbligatori) e suggerimenti automatici |
| `xlsx.js` | Scrittura dei file Excel (.xlsx), senza dipendenze |
| `modifiche.js` | Pannello admin: elenco delle modifiche, annullamento, cambio di codice, controllo del catalogo |
| `github.js` | Pannello admin: pubblicazione come pull request |
| `regole.js` | Motore e controlli delle regole (usati dalla pagina e da `tools/verifica.mjs`) |
| `tools/verifica.mjs` | Controllo di `catalog.json` e `rules.json` (lo stesso della scheda Controllo) con casi di prova: `node tools/verifica.mjs` |
| `tools/pacchetto.mjs` | Crea il file HTML unico: `node tools/pacchetto.mjs` (finisce in `dist/`) |
| `fonts/` | Caratteri IBM Plex (licenza OFL) incorporati nel file HTML unico |
| `.github/workflows/verifica.yml` | Action: controllo di catalogo e regole, del file HTML unico e della versione della cache a ogni pull request |
| `.github/workflows/release.yml` | Action: a ogni aggiornamento dell'app su `main` crea la release `rev-N` con il file HTML unico |
| `sw.js` | Service worker per cache offline |
| `manifest.webmanifest` | Configurazione PWA (icone, nome, tema) |

---

## Aggiornare il catalogo

Il modo normale è usare il pannello admin:

1. Apri il pannello admin: **3 clic veloci sul logo** in alto, poi il **PIN `2085`**. Resta sbloccato finché la scheda del browser resta aperta. Il PIN evita solo le aperture per sbaglio: sta nel codice della pagina (`PIN_ADMIN` in `index.html`) e il repository è pubblico, quindi non è una protezione; a proteggere il catalogo pubblicato sono il token GitHub e l'approvazione della pull request.
2. Modifica articoli inline (descrizione italiana e inglese), oppure importa un CSV (colonne: `Codice, Descrizione, Categoria`, facoltativa `Descrizione EN`; separatore `;` o `,`). Se un CSV cambia la descrizione italiana senza portare quella inglese, l'app segnala i codici la cui traduzione va rivista.
3. Controlla la scheda **Modifiche** (cosa è cambiato rispetto ai file pubblicati) e la scheda **Controllo**
4. Scheda **Pubblica**:
   - con un token GitHub: crea un ramo `admin/…` con `catalog.json`, `rules.json` (se cambiate) e `sw.js` con `CACHE_NAME` successivo, e apre una pull request con l'elenco delle modifiche. Serve un token *fine-grained* limitato al repository, con permessi *Contents* e *Pull requests* in lettura e scrittura (GitHub → Settings → Developer settings → Fine-grained tokens). Il repository viene proposto dall'indirizzo del sito; il token si ricorda sul dispositivo (togliendo la spunta resta solo finché la pagina è aperta). Quando scade, GitHub lo rifiuta e basta incollarne uno nuovo;
   - senza token: **Esporta catalog.json** (e **Esporta rules.json** dalla scheda Regole), carica i file nel repository e incrementa `CACHE_NAME` in `sw.js`.
5. La Action *Verifica* controlla la pull request (`node tools/verifica.mjs` e la versione della cache). Approvata e unita, GitHub Pages aggiorna il sito e i dispositivi scaricano i dati nuovi al prossimo avvio; la bozza sul dispositivo sparisce da sola se coincide con il pubblicato.

**Bozza sul dispositivo.** Ogni modifica fatta nel pannello admin si salva subito su questo dispositivo e l'app la usa già (le regole solo se non hanno errori); in alto compare l'avviso «Catalogo modificato su questo dispositivo e non ancora pubblicato». Quando i file pubblicati diventano uguali alla bozza, la bozza sparisce da sola.

**Modifiche.** Elenco di articoli nuovi, modificati o eliminati, cambi di codice, dati del wizard, kit preconfigurati e regole cambiati. Ogni voce ha **↶ Annulla**; **Scarta tutte le modifiche** torna ai file pubblicati.

**Cambio di codice** (pulsante ⇄ accanto al codice nell'editor). Il codice nuovo viene messo ovunque l'articolo è citato: dati del wizard (motori, cavi, connettori, hawse, contenitori), kit preconfigurati, sostituti e regole. Il codice vecchio resta in `codici_precedenti`, così la scheda **Audit kit** riconosce i kit salvati che lo usano e li aggiorna con **Auto-fix** (anche i kit preconfigurati, nella bozza).

**Controllo.** Con errori l'esportazione di `catalog.json` e `rules.json` è bloccata.
- Errori: codice vuoto o ripetuto, descrizione o categoria mancante, sostituto inesistente o uguale all'articolo, codice precedente uguale a un codice in uso, articolo disattivato usato dal wizard, da un kit preconfigurato o da un vincolo, kit senza righe o con quantità non valide, riferimenti tra motori, cavi e connettori rotti, errori delle regole.
- Avvisi: codice usato dal wizard o da un kit ma assente dal catalogo articoli, sostituto disattivato, articolo suggerito disattivato.

Per modifiche strutturali (nuovi tipi di connettore, nuove regole wizard) è più comodo editare `catalog.json` e `rules.json` direttamente.

### Testi in inglese

I testi inglesi del catalogo stanno accanto a quelli italiani, nello stesso oggetto, con il suffisso `_en` (`d_en`, `desc_en`, `note_en`, `spec_en`, …); dove manca, l'app mostra l'italiano. In `rules.json` i testi (`messaggio`, `cat`, `d`) possono essere una stringa sola o un oggetto `{ "it": "…", "en": "…" }`.

---

## Aggiungere un articolo che appare automaticamente nel wizard

I cavi, connettori e hawse vengono proposti dal wizard tramite query sugli attributi — non su liste fisse di codici. Per aggiungere un articolo:

- **Cavo nuovo** → aggiungilo in `catalog.json` nel blocco `cavi` con `attrs.od`, `attrs.amp`, `attrs.gruppo_conn` corretti. Appare nel wizard di qualsiasi motore con OD compatibile.
- **Variante connettore** → aggiungilo nel gruppo connettore corrispondente in `connettori` (es. `alt_sp2` in `CONN_63A`). Appare come opzione nello step connettori.
- **Nuovo vincolo o suggerimento** → aggiungilo in `rules.json` (o dal pannello admin, scheda **Regole**). Il wizard lo valuta senza toccare il codice.

---

## Regole (`rules.json`)

Ogni regola ha una condizione `quando` sulla configurazione e gli articoli, per codice del catalogo:

```json
{
  "vincoli": [
    { "id": "CM8_5poli_kit", "descrizione": "…", "quando": { "motore": "CM8", "poli": 5 },
      "articoli": [{ "cod": "04041", "cat": "Kit obbligatorio", "d": "…" }] }
  ],
  "suggerimenti": [
    { "messaggio": "Cavo > 20m: consigliata guida rulli.", "quando": { "lun_m": { ">": 20 } },
      "articoli": [
        { "quando": { "amp": { "<=": 50 } }, "cod": "4075-50-36" },
        { "quando": { "amp": { ">": 50 } }, "cod": "4075-50-60" }
      ] }
  ]
}
```

- **Vincoli**: gli articoli entrano in distinta. **Suggerimenti**: compaiono sotto la distinta con il messaggio e il pulsante "+ aggiungi". Un articolo già in distinta non viene suggerito di nuovo.
- `quando` vale se tutte le condizioni valgono; `{}` = sempre. Una regola senza `quando` non vale mai (e il controllo la segnala).
  - valore esatto: `"motore": "CM8"`
  - lista di valori ammessi: `"motore": ["CM7", "CM8"]`
  - confronto: `{ ">=": n }`, `{ "<=": n }`, `{ ">": n }`, `{ "<": n }`, `{ "!=": v }`
- Campi: `motore`, `tensione` (es. `24V s/HP`), `avvolgicavo` (codice), `cavo` (id), `amp`, `poli`, `od`, `lun_m`, `gruppo_conn`, `connettore` (variante scelta, assente se saltato), `hawse`, `hawse_incluso` (`true`/`false`), `contenitore`. `amp`, `poli`, `od` e `lun_m` sono numeri; gli altri testi.
- Ogni articolo: `cod` (obbligatorio), `cat` e `d` (se mancano, dal catalogo), `qty` (predefinita 1), `quando` facoltativo per l'articolo.

Nel pannello admin la scheda **Regole** ha un editor delle condizioni (campo, operatore, valore, con i valori del catalogo proposti), il controllo degli errori (che blocca l'esportazione), l'uso immediato su questo dispositivo (le regole senza errori valgono subito nel wizard) ed «Esporta rules.json».

Dopo una modifica: `node tools/verifica.mjs` (serve Node.js ≥ 18).

---

## Avvio locale

```bash
python -m http.server 8000
```

Apri `http://localhost:8000/` — serve un server HTTP perché l'app carica `catalog.json` e `rules.json` via fetch.

> **Nota:** aprire `index.html` direttamente dal filesystem (doppio click) non funziona per via delle restrizioni CORS sui file locali.

---

## Deploy

Il progetto gira su GitHub Pages dalla branch `main`. Ogni push aggiorna automaticamente l'app online.

Dopo aver aggiornato `catalog.json`, il service worker distribuisce i dati nuovi a tutti gli utenti online al successivo avvio (catalogo e regole si scaricano sempre freschi). `CACHE_NAME` in `sw.js` si incrementa comunque a ogni pubblicazione: serve alla pagina e agli altri file, ed è il numero di revisione mostrato in alto. La scheda Pubblica lo fa da sola e la Action lo controlla.

## File HTML unico (release)

Oltre al sito, l'app esiste come **un solo file HTML** con dentro tutto: pagina, catalogo, regole, caratteri e icona. Si apre con un doppio clic, anche senza rete, senza server e senza installare nulla.

- **Automatico**: a ogni aggiornamento dell'app su `main` la Action *Release* fa i controlli e crea la release `rev-N` con allegato `configuratore-cm-rev-N.html`. Si scarica da GitHub → *Releases*. N è lo stesso «Rev. N» del sito (`CACHE_NAME` in `sw.js`): se la release di quella revisione c'è già (per esempio è cambiato solo il README), non se ne crea un'altra.
- **A mano**: `node tools/pacchetto.mjs`; il file finisce in `dist/configuratore-cm-rev-N.html`.

Nel file la pagina esegue solo il proprio script (impronta SHA-256) e non carica nulla dall'esterno; l'unico sito a cui può collegarsi è l'API di GitHub, e solo quando si usa «Pubblica» nel pannello admin. Per questo nella pagina non c'è codice negli attributi (`onclick` e simili): i pulsanti indicano la funzione da chiamare con `data-click`, `data-input`, `data-change` o `data-keydown` e gli argomenti in `data-<evento>-args`, e un solo gestore le chiama (solo le funzioni elencate in `AZIONI`). Il pacchetto si rifiuta di partire se trova codice negli attributi. Kit salvati, bozza e sblocco del pannello admin restano nel browser di quel dispositivo, separati da quelli del sito. Un link condiviso creato dal file punta al file sul proprio computer: per condividere un kit da lì conviene il CSV.

---

*Sviluppato da DF.* In alto a destra l'app mostra «Made with ❤️ by DF · Rev. N · anno»: N è il numero finale di `CACHE_NAME` in `sw.js` (lo chiede al service worker che ha servito la pagina), l'anno è quello di `_meta.updated` in `catalog.json`, cioè dell'ultima pubblicazione del catalogo.
