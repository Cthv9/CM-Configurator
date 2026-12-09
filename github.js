// Pubblicazione dal pannello admin: un commit con i file su un ramo nuovo e una pull request.
// Serve un token GitHub "fine-grained" limitato al repository, con permessi
// Contents (lettura e scrittura) e Pull requests (lettura e scrittura).
// Usato dalla pagina (variabile globale GitHub).
(function (radice) {
  "use strict";
  const API = "https://api.github.com";

  class ErroreGitHub extends Error {
    constructor(stato, messaggio) {
      super(messaggio || `HTTP ${stato}`);
      this.stato = stato;
    }
  }

  /** "proprietario/nome" valido? */
  const repoValido = (r) => /^[\w.-]+\/[\w.-]+$/.test(r || "");

  function client(repo, token, chiamata) {
    if (!repoValido(repo)) throw new ErroreGitHub(0, "repository non valido (proprietario/nome)");
    if (!token) throw new ErroreGitHub(401, "manca il token");
    return async (metodo, percorso, body) => {
      const r = await chiamata(`${API}/repos/${repo}${percorso}`, {
        method: metodo,
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const dati = await r.json().catch(() => null);
      if (!r.ok) throw new ErroreGitHub(r.status, dati && dati.message);
      return dati;
    };
  }

  /** Testo di un file del repository sul ramo `base` (null se non c'è). */
  async function leggiFile({ repo, token, base = "main", percorso }, chiamata = fetch) {
    const api = client(repo, token, chiamata);
    try {
      const f = await api("GET", `/contents/${percorso.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(base)}`);
      const bin = atob(String(f.content || "").replace(/\s/g, ""));
      return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    } catch (e) {
      if (e.stato === 404) return null;
      throw e;
    }
  }

  /**
   * file: [{ percorso, contenuto }] (testo). Restituisce { url, numero, ramo } della pull request.
   * `chiamata` si può sostituire nelle prove.
   */
  async function pubblicaPR({ repo, token, base = "main", ramo, file, messaggio, titolo, corpo }, chiamata = fetch) {
    const api = client(repo, token, chiamata);
    const rif = await api("GET", `/git/ref/heads/${encodeURIComponent(base)}`);
    const padre = await api("GET", `/git/commits/${rif.object.sha}`);
    const albero = await api("POST", "/git/trees", {
      base_tree: padre.tree.sha,
      tree: file.map((f) => ({ path: f.percorso, mode: "100644", type: "blob", content: f.contenuto })),
    });
    if (albero.sha === padre.tree.sha) throw new ErroreGitHub(0, "nessuna differenza rispetto a quanto già pubblicato");
    const commit = await api("POST", "/git/commits", { message: messaggio, tree: albero.sha, parents: [padre.sha] });
    await api("POST", "/git/refs", { ref: `refs/heads/${ramo}`, sha: commit.sha });
    const pr = await api("POST", "/pulls", { title: titolo, head: ramo, base, body: corpo });
    return { url: pr.html_url, numero: pr.number, ramo };
  }

  /** Messaggio comprensibile per gli errori più comuni. */
  function spiegaErrore(e) {
    const s = e && e.stato;
    if (s === 401) return "Token non valido o scaduto: creane uno nuovo e incollalo qui.";
    if (s === 403) return "Il token non ha i permessi (servono Contents e Pull requests in scrittura).";
    if (s === 404) return "Repository o ramo non trovato, oppure il token non vi ha accesso.";
    if (s === 422) return "GitHub ha rifiutato la richiesta" + (e.message ? `: ${e.message}` : "");
    if (e instanceof TypeError) return "Connessione a GitHub non riuscita.";
    return (e && e.message) || String(e);
  }

  const api = { ErroreGitHub, repoValido, leggiFile, pubblicaPR, spiegaErrore };
  if (typeof module === "object" && module.exports) module.exports = api;
  else radice.GitHub = api;
})(typeof self !== "undefined" ? self : this);
