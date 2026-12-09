// Scrittore XLSX minimo per l'esportazione Excel della distinta (testo e numeri, più un foglio
// facoltativo con un'immagine PNG, per lo schema di collegamento), senza dipendenze.
// Il file è uno ZIP "stored" (non compresso) con le parti Office Open XML essenziali.

const enc = new TextEncoder();
// I caratteri di controllo non sono ammessi in XML: si tolgono (altrimenti Excel non apre il file).
const esc = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);

function colonna(i) {
  let s = "";
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

function foglio(righe, larghezze) {
  const cols = larghezze.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const rows = righe
    .map((r, ri) => {
      const celle = r
        .map((v, ci) => {
          const ref = `${colonna(ci)}${ri + 1}`;
          const stile = ri === 0 ? ' s="1"' : "";
          return typeof v === "number"
            ? `<c r="${ref}"${stile}><v>${v}</v></c>`
            : `<c r="${ref}" t="inlineStr"${stile}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${celle}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(file) {
  const parti = [];
  const centrale = [];
  let offset = 0;
  for (const f of file) {
    const nome = enc.encode(f.nome);
    const crc = crc32(f.dati);
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true);
    loc.setUint16(4, 20, true);
    loc.setUint16(8, 0, true);
    loc.setUint32(14, crc, true);
    loc.setUint32(18, f.dati.length, true);
    loc.setUint32(22, f.dati.length, true);
    loc.setUint16(26, nome.length, true);
    parti.push(new Uint8Array(loc.buffer), nome, f.dati);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, f.dati.length, true);
    cen.setUint32(24, f.dati.length, true);
    cen.setUint16(28, nome.length, true);
    cen.setUint32(42, offset, true);
    centrale.push(new Uint8Array(cen.buffer), nome);
    offset += 30 + nome.length + f.dati.length;
  }
  const dimCentrale = centrale.reduce((s, b) => s + b.length, 0);
  const fine = new DataView(new ArrayBuffer(22));
  fine.setUint32(0, 0x06054b50, true);
  fine.setUint16(8, file.length, true);
  fine.setUint16(10, file.length, true);
  fine.setUint32(12, dimCentrale, true);
  fine.setUint32(16, offset, true);
  const tutto = [...parti, ...centrale, new Uint8Array(fine.buffer)];
  const out = new Uint8Array(tutto.reduce((s, b) => s + b.length, 0));
  let p = 0;
  for (const b of tutto) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}

/** Foglio con un titolo in A1 e un'immagine sotto (relazione rId1 verso il disegno). */
function foglioImmagine(titolo) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetData><row r="1"><c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">${esc(titolo)}</t></is></c></row></sheetData><drawing r:id="rId1"/></worksheet>`;
}
/** Disegno con una sola immagine, ancorata alla cella A3, di cx × cy EMU. */
function disegno(cx, cy) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Schema"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
}

/**
 * righe: array di righe (testo o numeri); la prima è in grassetto.
 * immagine (facoltativa): { png: Uint8Array, larghezza, altezza (px a schermo), foglio, titolo } → secondo foglio.
 */
export function creaXlsx(righe, nomeFoglio = "Distinta", larghezze = [], immagine = null) {
  const n = esc(nomeFoglio.slice(0, 31));
  const f = (nome, testo) => ({ nome, dati: enc.encode(testo) });
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const img = immagine?.png?.length ? immagine : null;
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const EMU = 9525; // per pixel
  const ct = img
    ? '<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'
    : "";
  const extra = img
    ? [
        f("xl/worksheets/sheet2.xml", foglioImmagine(img.titolo ?? "")),
        f("xl/worksheets/_rels/sheet2.xml.rels", `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`),
        f("xl/drawings/drawing1.xml", disegno(Math.round(img.larghezza * EMU), Math.round(img.altezza * EMU))),
        f("xl/drawings/_rels/drawing1.xml.rels", `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/image" Target="../media/image1.png"/></Relationships>`),
        { nome: "xl/media/image1.png", dati: img.png },
      ]
    : [];
  return zip([
    f("[Content_Types].xml", `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${ct}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    f("_rels/.rels", `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    f("xl/workbook.xml", `${x}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${n}" sheetId="1" r:id="rId1"/>${img ? `<sheet name="${esc((img.foglio ?? "Schema").slice(0, 31))}" sheetId="2" r:id="rId3"/>` : ""}</sheets></workbook>`),
    f("xl/_rels/workbook.xml.rels", `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${img ? `<Relationship Id="rId3" Type="${R}/worksheet" Target="worksheets/sheet2.xml"/>` : ""}</Relationships>`),
    f("xl/styles.xml", `${x}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    f("xl/worksheets/sheet1.xml", foglio(righe, larghezze)),
    ...extra,
  ]);
}
