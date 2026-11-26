// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: chart-line;

/*
 ================================================================
  Mein Dashboard  ·  Scriptable-Widget (groß), STRIKT NUR LESEND
 ================================================================

  Dieses Skript LIEST nur. Es enthält keine Funktion zum Kaufen,
  Verkaufen, Überweisen oder Ändern von Daten bei Anbietern.

  Menü (Skript in Scriptable antippen):
    • Dashboard anzeigen
    • Hintergrund einrichten   (Bild mittig auf Dashboard-Größe zugeschnitten)
    • Transparenz einstellen   (0–100 %, 100 = Bild ohne Abdunkelung)
    • Bitpanda verbinden       (Lese-API-Schlüssel → iOS-Schlüsselbund)
    • Coinbase verbinden       (CDP Secret API Key, .json, ECDSA, nur View)
    • Parqet verbinden         (OAuth mit PKCE, nur portfolio:read)
    • Parqet: Adresse einfügen (Notlösung für den Rücksprung)
    • Parqet-Diagnose          (kopiert nur Feldnamen, keine Beträge)
    • Schlüssel entfernen
    • Update holen             (lädt die neueste Version, ersetzt erst nach Bestätigung)

  Schlüssel werden ausschließlich im iOS-Schlüsselbund (Keychain)
  gespeichert, nie in dieser Datei. Schlüssel nie in einen Chat kopieren.

  Eigener Newsflash (optional):
  Liegt im Scriptable-Ordner (iCloud Drive › Scriptable) eine Datei
  "newsflash.json", zeigt das Widget diese Schlagzeilen statt
  tagesschau/CNBC. Format:

    {
      "titel": "Newsflash",
      "eintraege": [
        { "titel": "Schlagzeile 1", "quelle": "Claude", "url": "https://…" },
        { "titel": "Schlagzeile 2" }
      ]
    }

  Eine einfache Liste geht auch: ["Schlagzeile 1", "Schlagzeile 2"]
 ================================================================
*/

// ---------------------------------------------------------------
// Version (wird von "Update holen" verglichen)
// ---------------------------------------------------------------
const VERSION = "1.3.3";
const AENDERUNGEN = "Transparenz per Auswahlliste (0–100 %); Update holen bekommt neue Versionen sofort, ohne Wartezeit.";
const UPDATE_URL = "https://raw.githubusercontent.com/tuakh02-pixel/iphone-dashboard/main/Mein-Dashboard.js";

// ---------------------------------------------------------------
// Einstellungen
// ---------------------------------------------------------------
const KONFIG = {
  waehrung: "EUR",
  transparenzStandard: 72,         // % Bild sichtbar (100 = gar nicht abgedunkelt, 0 = schwarz)
  listeKlaeren: "Mit Claude klären",
  revolutUrl: "revolut://",
  newsFeeds: [
    { name: "tagesschau", url: "https://www.tagesschau.de/infoservices/alle-meldungen-100~rss2.xml" },
    { name: "CNBC", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114" },
  ],
  newsProQuelle: 4,
  aktualisierenMinuten: 30,
  parqet: {
    authorize: "https://connect.parqet.com/oauth2/authorize",
    token: "https://connect.parqet.com/oauth2/token",
    api: "https://connect.parqet.com",
    scope: "portfolio:read",
    notloesungRedirect: "http://localhost:1337/callback",
  },
};

const FARBE = {
  text: new Color("#F2F2F7"),
  grau: new Color("#A1A1AA"),
  dunkelgrau: new Color("#71717A"),
  plus: new Color("#34D399"),
  minus: new Color("#F87171"),
  akzent: new Color("#60A5FA"),
  warn: new Color("#FBBF24"),
};

const SCHLUESSEL = {
  bitpanda: "mein_dashboard_bitpanda_key",
  coinbase: "mein_dashboard_coinbase_key",
  parqetClient: "mein_dashboard_parqet_client_id",
  parqetToken: "mein_dashboard_parqet_tokens",
  parqetPkce: "mein_dashboard_parqet_pkce",
};

const FM = FileManager.local();
const ORDNER = FM.joinPath(FM.documentsDirectory(), "mein-dashboard");
if (!FM.fileExists(ORDNER)) FM.createDirectory(ORDNER, true);
const DATEI = {
  hintergrund: FM.joinPath(ORDNER, "hintergrund.jpg"),
  verlauf: FM.joinPath(ORDNER, "verlauf.json"),
  cache: FM.joinPath(ORDNER, "cache.json"),
  ort: FM.joinPath(ORDNER, "ort.json"),
  einstellungen: FM.joinPath(ORDNER, "einstellungen.json"),
};

// ---------------------------------------------------------------
// Start
// ---------------------------------------------------------------
async function start() {
  const q = args.queryParameters || {};

  if (config.runsInWidget) {
    const daten = await alleDatenLaden();
    const w = await widgetBauen(daten);
    Script.setWidget(w);
    Script.complete();
    return;
  }

  // Rücksprung von Parqet (OAuth)
  if (q.code || q.error) {
    await parqetRuecksprung(q);
    Script.complete();
    return;
  }

  // Tipp aufs Widget
  if (q.ansicht === "dashboard") {
    await dashboardZeigen();
    Script.complete();
    return;
  }

  await menue();
  Script.complete();
}

async function menue() {
  const punkte = [
    ["Dashboard anzeigen", dashboardZeigen],
    ["Widget-Vorschau", async () => (await widgetBauen(await alleDatenLaden())).presentLarge()],
    ["Hintergrund einrichten", hintergrundEinrichten],
    ["Transparenz einstellen", transparenzEinstellen],
    ["Bitpanda verbinden", bitpandaVerbinden],
    ["Coinbase verbinden", coinbaseVerbinden],
    ["Parqet verbinden", parqetVerbinden],
    ["Parqet: Adresse einfügen", parqetAdresseEinfuegen],
    ["Parqet-Diagnose", parqetDiagnose],
    ["Schlüssel entfernen", schluesselEntfernen],
    ["Update holen", updateHolen],
  ];
  const a = new Alert();
  a.title = "Mein Dashboard " + VERSION;
  a.message = "Nur lesend. Status: " + statusZeile();
  for (const [t] of punkte) a.addAction(t);
  a.addCancelAction("Schließen");
  const i = await a.presentSheet();
  if (i < 0) return;
  try {
    await punkte[i][1]();
  } catch (e) {
    await hinweis("Fehler", String(e && e.message ? e.message : e));
  }
}

function statusZeile() {
  const s = [];
  s.push("Bitpanda " + (Keychain.contains(SCHLUESSEL.bitpanda) ? "✓" : "–"));
  s.push("Coinbase " + (Keychain.contains(SCHLUESSEL.coinbase) ? "✓" : "–"));
  s.push("Parqet " + (Keychain.contains(SCHLUESSEL.parqetToken) ? "✓" : "–"));
  s.push("Hintergrund " + (FM.fileExists(DATEI.hintergrund) ? "✓ " + transparenz() + " %" : "–"));
  return s.join(" · ");
}

// ---------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------
async function hinweis(titel, text) {
  const a = new Alert();
  a.title = titel;
  a.message = text || "";
  a.addAction("OK");
  await a.presentAlert();
}

async function auswahl(titel, text, optionen) {
  const a = new Alert();
  a.title = titel;
  a.message = text || "";
  for (const o of optionen) a.addAction(o);
  a.addCancelAction("Abbrechen");
  return await a.presentAlert();
}

async function eingabe(titel, text, platzhalter, vorgabe, sicher) {
  const a = new Alert();
  a.title = titel;
  a.message = text || "";
  if (sicher) a.addSecureTextField(platzhalter || "", vorgabe || "");
  else a.addTextField(platzhalter || "", vorgabe || "");
  a.addAction("Speichern");
  a.addCancelAction("Abbrechen");
  const i = await a.presentAlert();
  if (i < 0) return null;
  return (a.textFieldValue(0) || "").trim();
}

function jsonLesen(pfad, ersatz) {
  try {
    if (FM.fileExists(pfad)) return JSON.parse(FM.readString(pfad));
  } catch (e) {}
  return ersatz;
}

function jsonSchreiben(pfad, obj) {
  FM.writeString(pfad, JSON.stringify(obj));
}

function keychainJson(name) {
  if (!Keychain.contains(name)) return null;
  try { return JSON.parse(Keychain.get(name)); } catch (e) { return null; }
}

function euro(x, mitVorzeichen) {
  if (x == null || isNaN(x)) return "–";
  const f = new Intl.NumberFormat("de-DE", { style: "currency", currency: KONFIG.waehrung, maximumFractionDigits: Math.abs(x) >= 10000 ? 0 : 2 });
  const s = f.format(x);
  return mitVorzeichen && x > 0 ? "+" + s : s;
}

function prozent(x) {
  if (x == null || !isFinite(x)) return "";
  return (x > 0 ? "+" : "") + x.toLocaleString("de-DE", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + " %";
}

function heuteSchluessel(d) {
  d = d || new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function uhrzeit(d) {
  return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function zahl(v) {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v))) return Number(v);
  return null;
}

async function holeJson(url, headers, methode, body) {
  const r = new Request(url);
  r.method = methode || "GET";
  r.timeoutInterval = 20;
  r.headers = Object.assign({ Accept: "application/json" }, headers || {});
  if (body != null) r.body = body;
  let text;
  try {
    text = await r.loadString();
  } catch (e) {
    throw new Error("Keine Verbindung");
  }
  const status = r.response ? r.response.statusCode : 0;
  let json = null;
  try { json = JSON.parse(text); } catch (e) {}
  if (status >= 400) {
    const err = new Error("HTTP " + status);
    err.status = status;
    err.json = json;
    throw err;
  }
  return json;
}

// ---------------------------------------------------------------
// Daten laden (alle Quellen parallel, jede für sich abgesichert)
// ---------------------------------------------------------------
async function alleDatenLaden() {
  const cache = jsonLesen(DATEI.cache, {});
  const sicher = async (name, fn) => {
    try {
      const wert = await fn();
      if (wert !== undefined) cache[name] = { wert, zeit: Date.now() };
      return { ok: true, wert };
    } catch (e) {
      const alt = cache[name];
      return { ok: false, fehler: String(e && e.message ? e.message : e), wert: alt ? alt.wert : null, alt: !!alt };
    }
  };

  const [bitpanda, coinbase, parqet, aufgaben, klaeren, termine, wetter, news] = await Promise.all([
    Keychain.contains(SCHLUESSEL.bitpanda) ? sicher("bitpanda", bitpandaLaden) : null,
    Keychain.contains(SCHLUESSEL.coinbase) ? sicher("coinbase", coinbaseLaden) : null,
    Keychain.contains(SCHLUESSEL.parqetToken) ? sicher("parqet", parqetLaden) : null,
    sicher("aufgaben", aufgabenLaden),
    sicher("klaeren", klaerenLaden),
    sicher("termine", termineLaden),
    sicher("wetter", wetterLaden),
    sicher("news", newsLaden),
  ]);
  jsonSchreiben(DATEI.cache, cache);

  // Depot-Zeilen zusammenstellen
  const zeilen = [];
  if (bitpanda) zeilen.push(zeileAus("Bitpanda", bitpanda));
  if (coinbase) zeilen.push(zeileAus("Coinbase", coinbase));
  if (parqet) {
    if (parqet.wert && parqet.wert.length) {
      for (const p of parqet.wert) {
        zeilen.push({ name: p.name, wert: p.wert, ok: parqet.ok, fehler: parqet.fehler, alt: !parqet.ok, details: p.positionen, versicherung: p.versicherung });
      }
    } else {
      zeilen.push({ name: "Parqet", wert: null, ok: false, fehler: parqet.fehler || "Keine Portfolios freigegeben" });
    }
  }

  // Tagesveränderung über gespeicherten Vortageswert
  const verlauf = tagesverlauf(zeilen);
  return { zeilen, verlauf, aufgaben, klaeren, termine, wetter, news, zeit: new Date() };
}

function zeileAus(name, res) {
  const w = res.wert || {};
  return { name, wert: w.summe != null ? w.summe : null, ok: res.ok, fehler: res.fehler, alt: !res.ok && res.alt, details: w.positionen || [] };
}

function tagesverlauf(zeilen) {
  const heute = heuteSchluessel();
  const v = jsonLesen(DATEI.verlauf, { tag: null, stand: {}, vortag: {} });
  if (v.tag !== heute) {
    if (v.tag) v.vortag = Object.assign({}, v.stand);
    v.tag = heute;
  }
  for (const z of zeilen) {
    if (z.ok && z.wert != null) v.stand[z.name] = z.wert;
  }
  jsonSchreiben(DATEI.verlauf, v);

  let summe = 0, vortagSumme = 0, vergleichbar = false;
  for (const z of zeilen) {
    if (z.wert == null) continue;
    summe += z.wert;
    const alt = v.vortag[z.name];
    if (alt != null) {
      z.aenderung = z.wert - alt;
      vortagSumme += alt;
      vergleichbar = true;
    } else {
      vortagSumme += z.wert; // ohne Vortageswert: neutral
    }
  }
  const aenderung = vergleichbar ? summe - vortagSumme : null;
  return { summe, aenderung, prozent: vergleichbar && vortagSumme ? (aenderung / vortagSumme) * 100 : null };
}

// ---------------------------------------------------------------
// Bitpanda (nur lesen)
// ---------------------------------------------------------------
async function bitpandaVerbinden() {
  await hinweis("Bitpanda verbinden", "Erstelle bei Bitpanda unter Profil › Einstellungen › API-Schlüssel einen Schlüssel NUR mit Lese-Rechten (Balances/Read, ggf. Transaction). Niemals Trade oder Write.\n\nDer Schlüssel wird nur im iOS-Schlüsselbund gespeichert.");
  const k = await eingabe("Bitpanda-Schlüssel", "Schlüssel einfügen", "API-Schlüssel", Pasteboard.paste() || "", true);
  if (!k) return;
  Keychain.set(SCHLUESSEL.bitpanda, k);
  try {
    const r = await bitpandaLaden();
    await hinweis("Bitpanda verbunden", "Wert gefunden: " + euro(r.summe) + "\n\nBitte jetzt die Zwischenablage mit etwas anderem überschreiben.");
  } catch (e) {
    await hinweis("Gespeichert, aber Test fehlgeschlagen", (e.status === 401 ? "Schlüssel ungültig oder abgelaufen." : String(e.message)) + "\n\nDer Schlüssel bleibt gespeichert. Entfernen über Menü › Schlüssel entfernen.");
  }
  Pasteboard.copy(" ");
}

async function bitpandaLaden() {
  const key = Keychain.get(SCHLUESSEL.bitpanda);
  const h = { "X-API-KEY": key };
  const [wallets, fiat, ticker] = await Promise.all([
    holeJson("https://api.bitpanda.com/v1/asset-wallets", h),
    holeJson("https://api.bitpanda.com/v1/fiatwallets", h).catch(() => null),
    holeJson("https://api.bitpanda.com/v1/ticker").catch(() => ({})),
  ]);

  // Alle Wallets mit Guthaben einsammeln (Krypto, Metalle, Indizes, …)
  const gefunden = [];
  (function laufe(o) {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach(laufe); return; }
    const a = o.attributes;
    if (a && a.cryptocoin_symbol != null && a.balance != null && !a.deleted) {
      gefunden.push({ symbol: String(a.cryptocoin_symbol).toUpperCase(), menge: zahl(a.balance) || 0, name: a.name || a.cryptocoin_symbol });
      return;
    }
    for (const k in o) laufe(o[k]);
  })(wallets);

  const proSymbol = {};
  for (const w of gefunden) {
    if (!w.menge) continue;
    proSymbol[w.symbol] = proSymbol[w.symbol] || { symbol: w.symbol, menge: 0 };
    proSymbol[w.symbol].menge += w.menge;
  }

  let summe = 0, ohnePreis = 0;
  const positionen = [];
  for (const s in proSymbol) {
    const p = ticker && ticker[s] ? zahl(ticker[s][KONFIG.waehrung]) : null;
    if (p == null) { ohnePreis++; continue; }
    const wert = proSymbol[s].menge * p;
    summe += wert;
    positionen.push({ name: s, wert });
  }

  if (fiat && Array.isArray(fiat.data)) {
    for (const f of fiat.data) {
      const a = f.attributes || {};
      const b = zahl(a.balance) || 0;
      if (b && String(a.fiat_symbol).toUpperCase() === KONFIG.waehrung) {
        summe += b;
        positionen.push({ name: "Guthaben " + KONFIG.waehrung, wert: b });
      }
    }
  }
  positionen.sort((x, y) => y.wert - x.wert);
  return { summe, positionen, ohnePreis };
}

// ---------------------------------------------------------------
// Coinbase (CDP Secret API Key, ECDSA/ES256, nur View)
// ---------------------------------------------------------------
async function coinbaseVerbinden() {
  const i = await auswahl("Coinbase verbinden", "Auf portal.cdp.coinbase.com einen Secret API Key erstellen: Signatur-Algorithmus ECDSA (nicht Ed25519), Rechte nur View. Die heruntergeladene .json-Datei hier auswählen.", ["Schlüsseldatei wählen"]);
  if (i < 0) return;
  let pfad;
  try {
    pfad = await DocumentPicker.openFile();
  } catch (e) {
    return;
  }
  if (!pfad) return;
  let roh;
  try {
    const fm = FileManager.iCloud();
    if (fm.isFileStoredIniCloud(pfad) && !fm.isFileDownloaded(pfad)) await fm.downloadFileFromiCloud(pfad);
    roh = fm.readString(pfad);
  } catch (e) {
    roh = FileManager.local().readString(pfad);
  }
  let k;
  try { k = JSON.parse(roh); } catch (e) { await hinweis("Datei nicht lesbar", "Das ist keine gültige .json-Schlüsseldatei."); return; }
  const name = k.name || k.id || k.keyName;
  const privat = String(k.privateKey || k.private_key || "").replace(/\\n/g, "\n");
  if (!name || !privat) { await hinweis("Unbekanntes Format", "In der Datei fehlen \"name\" oder \"privateKey\"."); return; }
  if (privat.indexOf("BEGIN") < 0) { await hinweis("Falscher Schlüsseltyp", "Das sieht nach einem Ed25519-Schlüssel aus. Bitte einen neuen Schlüssel mit ECDSA erstellen."); return; }
  try { ecPrivatAusPem(privat); } catch (e) { await hinweis("Schlüssel nicht lesbar", String(e.message)); return; }

  Keychain.set(SCHLUESSEL.coinbase, JSON.stringify({ name, privateKey: privat }));
  try {
    const r = await coinbaseLaden();
    await hinweis("Coinbase verbunden", "Wert gefunden: " + euro(r.summe) + "\n\nBitte die heruntergeladene .json-Datei jetzt in der Dateien-App löschen.");
  } catch (e) {
    await hinweis("Gespeichert, aber Test fehlgeschlagen", (e.status === 401 ? "Coinbase lehnt den Schlüssel ab (prüfen: ECDSA, Rechte View)." : String(e.message)) + "\n\nBitte die .json-Datei trotzdem löschen.");
  }
}

function coinbaseJwt(methode, host, pfad) {
  const k = keychainJson(SCHLUESSEL.coinbase);
  if (!k) throw new Error("Kein Coinbase-Schlüssel");
  const d = ecPrivatAusPem(k.privateKey);
  const jetzt = Math.floor(Date.now() / 1000);
  const kopf = { alg: "ES256", typ: "JWT", kid: k.name, nonce: zufallHex(16) };
  const inhalt = { sub: k.name, iss: "cdp", nbf: jetzt, exp: jetzt + 120, uri: methode + " " + host + pfad };
  const teil = b64url(utf8(JSON.stringify(kopf))) + "." + b64url(utf8(JSON.stringify(inhalt)));
  const sig = es256Signieren(utf8(teil), d);
  return teil + "." + b64url(sig);
}

async function coinbaseLaden() {
  const host = "api.coinbase.com";
  const pfad = "/api/v3/brokerage/accounts";
  const konten = [];
  let cursor = null;
  for (let seite = 0; seite < 10; seite++) {
    const jwt = coinbaseJwt("GET", host, pfad);
    const url = "https://" + host + pfad + "?limit=250" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
    const j = await holeJson(url, { Authorization: "Bearer " + jwt });
    (j.accounts || []).forEach((a) => konten.push(a));
    if (!j.has_next || !j.cursor) break;
    cursor = j.cursor;
  }
  const kurse = await holeJson("https://api.coinbase.com/v2/exchange-rates?currency=" + KONFIG.waehrung);
  const raten = (kurse && kurse.data && kurse.data.rates) || {};

  const proWaehrung = {};
  for (const a of konten) {
    const cur = String((a.available_balance && a.available_balance.currency) || a.currency || "").toUpperCase();
    const menge = (zahl(a.available_balance && a.available_balance.value) || 0) + (zahl(a.hold && a.hold.value) || 0);
    if (!cur || !menge) continue;
    proWaehrung[cur] = (proWaehrung[cur] || 0) + menge;
  }
  let summe = 0;
  const positionen = [];
  for (const cur in proWaehrung) {
    const rate = cur === KONFIG.waehrung ? 1 : zahl(raten[cur]);
    if (!rate) continue;
    const wert = proWaehrung[cur] / rate;
    summe += wert;
    positionen.push({ name: cur, wert });
  }
  positionen.sort((x, y) => y.wert - x.wert);
  return { summe, positionen };
}

// ---------------------------------------------------------------
// Parqet (OAuth 2 mit PKCE, nur portfolio:read)
// ---------------------------------------------------------------
function parqetDirektRedirect() {
  return URLScheme.forRunningScript();
}

async function parqetVerbinden() {
  const i = await auswahl("Parqet verbinden", "Einmalig: Bei developer.parqet.com eine eigene Integration anlegen, nur mit dem Recht portfolio:read.", ["1. Weiterleitungs-Adressen kopieren", "2. Client-ID eingeben"]);
  if (i === 0) {
    const text = parqetDirektRedirect() + "\n" + KONFIG.parqet.notloesungRedirect;
    Pasteboard.copy(text);
    await hinweis("Adressen kopiert", "In der Parqet-Console bei „Redirect URLs“ diese zwei Adressen eintragen:\n\n" + text + "\n\nDanach hier Schritt 2 wählen.");
    return;
  }
  if (i !== 1) return;

  const alt = Keychain.contains(SCHLUESSEL.parqetClient) ? Keychain.get(SCHLUESSEL.parqetClient) : "";
  const clientId = await eingabe("Client-ID", "Die Client-ID aus der Parqet-Console einfügen.", "Client-ID", alt || Pasteboard.paste() || "", false);
  if (!clientId) return;
  Keychain.set(SCHLUESSEL.parqetClient, clientId);

  const w = await auswahl("Rücksprung", "Wie soll Parqet nach der Freigabe zurückkommen?", ["Direkt zurück zu Scriptable", "Notlösung (Adresse einfügen)"]);
  if (w < 0) return;
  const redirect = w === 0 ? parqetDirektRedirect() : KONFIG.parqet.notloesungRedirect;

  const verifier = (zufallHex(32) + zufallHex(16)).slice(0, 96);
  const challenge = b64url(sha256(utf8(verifier)));
  const state = zufallHex(16);
  Keychain.set(SCHLUESSEL.parqetPkce, JSON.stringify({ verifier, state, redirect, zeit: Date.now() }));

  const url = KONFIG.parqet.authorize + "?" + [
    ["response_type", "code"],
    ["client_id", clientId],
    ["redirect_uri", redirect],
    ["scope", KONFIG.parqet.scope],
    ["state", state],
    ["code_challenge", challenge],
    ["code_challenge_method", "S256"],
  ].map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");

  if (w === 1) {
    await hinweis("Notlösung", "Safari öffnet jetzt Parqet. Nach dem Erlauben zeigt Safari eine Fehlerseite. Die Adresse oben komplett kopieren und dann in Scriptable: Menü › Parqet: Adresse einfügen.");
  }
  Safari.open(url);
}

async function parqetAdresseEinfuegen() {
  const text = await eingabe("Parqet: Adresse einfügen", "Die komplette Adresse aus Safari (beginnt mit http://localhost…) einfügen.", "Adresse", Pasteboard.paste() || "", false);
  if (!text) return;
  const q = abfrageLesen(text);
  if (!q.code && !q.error) { await hinweis("Kein Code gefunden", "In der Adresse fehlt „code=…“. Bitte die ganze Adresse kopieren."); return; }
  await parqetRuecksprung(q);
}

function abfrageLesen(url) {
  const out = {};
  const teil = String(url).split("#")[0].split("?")[1] || "";
  for (const p of teil.split("&")) {
    if (!p) continue;
    const [k, v] = p.split("=");
    try { out[decodeURIComponent(k)] = decodeURIComponent((v || "").replace(/\+/g, " ")); } catch (e) {}
  }
  return out;
}

async function parqetRuecksprung(q) {
  if (q.error) { await hinweis("Parqet hat abgelehnt", q.error_description || q.error); return; }
  const pkce = keychainJson(SCHLUESSEL.parqetPkce);
  if (!pkce) { await hinweis("Parqet", "Kein offener Anmeldevorgang. Bitte Menü › Parqet verbinden › 2. Client-ID eingeben."); return; }
  if (q.state !== pkce.state) { await hinweis("Parqet", "Sicherheitsprüfung fehlgeschlagen (state passt nicht). Bitte neu verbinden."); return; }
  const clientId = Keychain.get(SCHLUESSEL.parqetClient);
  try {
    const t = await parqetTokenAnfrage({
      grant_type: "authorization_code",
      code: q.code,
      redirect_uri: pkce.redirect,
      client_id: clientId,
      code_verifier: pkce.verifier,
    });
    parqetTokenSpeichern(t);
    Keychain.remove(SCHLUESSEL.parqetPkce);
    let info = "";
    try {
      const p = await parqetLaden();
      info = "\n\n" + p.length + " Portfolio(s): " + p.map((x) => x.name).join(", ");
    } catch (e) {}
    await hinweis("Parqet verbunden", "Nur Lesezugriff (portfolio:read)." + info);
  } catch (e) {
    await hinweis("Parqet-Anmeldung fehlgeschlagen", String(e.message) + (e.json && e.json.error ? " · " + e.json.error : ""));
  }
}

async function parqetTokenAnfrage(felder) {
  const body = Object.keys(felder).map((k) => k + "=" + encodeURIComponent(felder[k])).join("&");
  return await holeJson(KONFIG.parqet.token, { "Content-Type": "application/x-www-form-urlencoded" }, "POST", body);
}

function parqetTokenSpeichern(t) {
  const alt = keychainJson(SCHLUESSEL.parqetToken) || {};
  Keychain.set(SCHLUESSEL.parqetToken, JSON.stringify({
    access_token: t.access_token,
    refresh_token: t.refresh_token || alt.refresh_token,
    ablauf: Date.now() + ((zahl(t.expires_in) || 3600) - 60) * 1000,
  }));
}

async function parqetZugang(erzwingen) {
  const t = keychainJson(SCHLUESSEL.parqetToken);
  if (!t) throw new Error("Parqet nicht verbunden");
  if (!erzwingen && t.access_token && Date.now() < t.ablauf) return t.access_token;
  if (!t.refresh_token) throw new Error("Parqet neu verbinden");
  try {
    const neu = await parqetTokenAnfrage({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: Keychain.get(SCHLUESSEL.parqetClient) });
    parqetTokenSpeichern(neu);
    return neu.access_token;
  } catch (e) {
    throw new Error("Parqet neu verbinden");
  }
}

async function parqetGet(pfad) {
  let token = await parqetZugang(false);
  try {
    return await holeJson(KONFIG.parqet.api + pfad, { Authorization: "Bearer " + token });
  } catch (e) {
    if (e.status !== 401) throw e;
    token = await parqetZugang(true);
    return await holeJson(KONFIG.parqet.api + pfad, { Authorization: "Bearer " + token });
  }
}

// Sucht die erste Liste in einer Antwort (data / items / portfolios / holdings …)
function listeAus(j) {
  if (Array.isArray(j)) return j;
  if (!j || typeof j !== "object") return [];
  for (const k of ["portfolios", "holdings", "items", "data", "results", "positions"]) {
    if (Array.isArray(j[k])) return j[k];
    if (j[k] && typeof j[k] === "object") { const l = listeAus(j[k]); if (l.length) return l; }
  }
  for (const k in j) if (Array.isArray(j[k])) return j[k];
  return [];
}

// Betrag aus Feld lesen: Zahl, "123.4" oder { amount|value: … }
function betrag(v) {
  const z = zahl(v);
  if (z != null) return z;
  if (v && typeof v === "object") {
    for (const k of ["amount", "value", "inPortfolioCurrency", "eur", "EUR"]) {
      const b = zahl(v[k]);
      if (b != null) return b;
    }
  }
  return null;
}

const WERT_FELDER = ["currentValue", "marketValue", "currentMarketValue", "value", "valuation", "totalValue", "currentAmount", "worth"];

function wertSuchen(o, tiefe) {
  if (!o || typeof o !== "object" || tiefe > 3) return null;
  for (const f of WERT_FELDER) {
    if (f in o) { const b = betrag(o[f]); if (b != null) return b; }
  }
  for (const k of ["position", "valuation", "performance", "current", "summary", "values"]) {
    if (o[k] && typeof o[k] === "object") { const b = wertSuchen(o[k], tiefe + 1); if (b != null) return b; }
  }
  return null;
}

function istVerkauft(h) {
  const p = h.position || h;
  if (p.isSold === true || h.isSold === true) return true;
  const st = zahl(p.shares != null ? p.shares : h.shares);
  return st === 0;
}

function assetTyp(h) {
  return String(h.assetType || h.holdingAssetType || (h.asset && (h.asset.type || h.asset.assetType || h.asset.assetIdentifierType)) || h.type || "").toLowerCase();
}

function holdingName(h) {
  const a = h.asset || {};
  return h.name || h.title || a.name || a.title || h.nickname || (a.identifier) || "Position";
}

async function parqetLaden() {
  const pj = await parqetGet("/portfolios");
  const portfolios = listeAus(pj);
  const out = [];
  for (const p of portfolios) {
    const id = p.id || p._id || p.portfolioId || p.uuid;
    const name = p.name || p.title || p.portfolioName || "Parqet";
    let summe = 0, versicherung = 0, positionen = [];
    if (id != null) {
      try {
        const hj = await parqetGet("/portfolios/" + encodeURIComponent(id) + "/holdings");
        for (const h of listeAus(hj)) {
          if (istVerkauft(h)) continue;
          const w = wertSuchen(h, 0);
          if (w == null) continue;
          summe += w;
          const typ = assetTyp(h);
          if (typ.indexOf("insurance") >= 0) versicherung += w;
          positionen.push({ name: holdingName(h), wert: w, typ });
        }
      } catch (e) {
        if (e.status === 401 || e.status === 403) throw e;
      }
    }
    if (!summe) { const pw = wertSuchen(p, 0); if (pw != null) summe = pw; }
    positionen.sort((x, y) => y.wert - x.wert);
    out.push({ name, wert: summe, versicherung, positionen });
  }
  return out;
}

// Kopiert nur Feldnamen und Typen, niemals Beträge oder Texte
async function parqetDiagnose() {
  if (!Keychain.contains(SCHLUESSEL.parqetToken)) { await hinweis("Parqet-Diagnose", "Parqet ist noch nicht verbunden."); return; }
  const zeilen = ["Parqet-Diagnose (nur Feldnamen, keine Beträge)", "Stand: " + new Date().toISOString().slice(0, 16)];
  const struktur = (o, praefix, set, tiefe) => {
    if (tiefe > 6) return;
    if (Array.isArray(o)) {
      set.add(praefix + "[] (" + o.length + " Einträge)");
      if (o.length) struktur(o[0], praefix + "[]", set, tiefe + 1);
      return;
    }
    if (o && typeof o === "object") {
      for (const k in o) {
        const v = o[k];
        const typ = v === null ? "null" : Array.isArray(v) ? "Liste" : typeof v === "number" ? "Zahl" : typeof v === "string" ? "Text" : typeof v === "boolean" ? "Ja/Nein" : "Objekt";
        set.add(praefix + "." + k + " : " + typ);
        if (v && typeof v === "object") struktur(v, praefix + "." + k, set, tiefe + 1);
      }
    }
  };
  try {
    const pj = await parqetGet("/portfolios");
    const s1 = new Set(); struktur(pj, "portfolios", s1, 0);
    zeilen.push("", "GET /portfolios:", ...s1);
    const liste = listeAus(pj);
    zeilen.push("Erkannte Portfolios: " + liste.length);
    if (liste.length) {
      const id = liste[0].id || liste[0]._id || liste[0].portfolioId || liste[0].uuid;
      zeilen.push("ID-Feld gefunden: " + (id != null ? "ja" : "nein"));
      if (id != null) {
        const hj = await parqetGet("/portfolios/" + encodeURIComponent(id) + "/holdings");
        const s2 = new Set(); struktur(hj, "holdings", s2, 0);
        zeilen.push("", "GET /portfolios/{id}/holdings:", ...s2);
        const hl = listeAus(hj);
        zeilen.push("Erkannte Positionen: " + hl.length + ", davon mit Wert: " + hl.filter((h) => wertSuchen(h, 0) != null).length);
      }
    }
  } catch (e) {
    zeilen.push("", "Fehler: " + e.message);
  }
  Pasteboard.copy(zeilen.join("\n"));
  await hinweis("Parqet-Diagnose kopiert", "Der Text enthält nur Feldnamen und Typen, keine Beträge. Du kannst ihn Claude schicken.");
}

// ---------------------------------------------------------------
// Update holen (lädt nur Programmcode, niemals Schlüssel)
// ---------------------------------------------------------------
function versionVergleich(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

async function updateHolen() {
  let neu;
  try {
    // Neuesten Stand direkt über die Commit-Kennung holen, damit kein Zwischenspeicher eine alte Version liefert
    let url = UPDATE_URL + "?t=" + Date.now();
    try {
      const c = new Request("https://api.github.com/repos/tuakh02-pixel/iphone-dashboard/commits/main");
      c.headers = { Accept: "application/vnd.github.sha" };
      c.timeoutInterval = 15;
      const sha = (await c.loadString()).trim();
      if (/^[0-9a-f]{40}$/.test(sha)) url = UPDATE_URL.replace("/main/", "/" + sha + "/");
    } catch (e) {}
    const r = new Request(url);
    r.timeoutInterval = 20;
    neu = await r.loadString();
    if (r.response && r.response.statusCode !== 200) throw new Error("HTTP " + r.response.statusCode);
  } catch (e) {
    await hinweis("Update nicht erreichbar", String(e.message || e));
    return;
  }
  const mv = neu.match(/const VERSION = "([^"]+)"/);
  const ma = neu.match(/const AENDERUNGEN = "([^"]*)"/);
  if (!mv || neu.indexOf("Mein Dashboard") < 0 || neu.indexOf("await start();") < 0) {
    await hinweis("Update abgebrochen", "Die geladene Datei sieht nicht wie das Dashboard-Skript aus. Nichts wurde geändert.");
    return;
  }
  const vergleich = versionVergleich(mv[1], VERSION);
  if (vergleich <= 0) {
    await hinweis("Alles aktuell", "Du hast Version " + VERSION + ". Neueste: " + mv[1] + ".");
    return;
  }
  const i = await auswahl("Update auf " + mv[1], "Installiert: " + VERSION + "\n\nNeu: " + (ma ? ma[1] : "") + "\n\nDeine Schlüssel und Einstellungen bleiben erhalten.", ["Jetzt installieren"]);
  if (i !== 0) return;
  const pfad = module.filename;
  try {
    let fm = FileManager.iCloud();
    try { fm.writeString(pfad, neu); } catch (e) { fm = FileManager.local(); fm.writeString(pfad, neu); }
  } catch (e) {
    await hinweis("Speichern fehlgeschlagen", String(e.message || e));
    return;
  }
  await hinweis("Update installiert", "Version " + mv[1] + " ist drauf. Skript schließen und neu öffnen, das Widget aktualisiert sich von selbst.");
}

// ---------------------------------------------------------------
// Schlüssel entfernen
// ---------------------------------------------------------------
async function schluesselEntfernen() {
  const i = await auswahl("Schlüssel entfernen", "Entfernt den Schlüssel vom iPhone. Zusätzlich beim Anbieter löschen!", ["Bitpanda", "Coinbase", "Parqet", "Alle"]);
  if (i < 0) return;
  const weg = (k) => { if (Keychain.contains(k)) Keychain.remove(k); };
  if (i === 0 || i === 3) weg(SCHLUESSEL.bitpanda);
  if (i === 1 || i === 3) weg(SCHLUESSEL.coinbase);
  if (i === 2 || i === 3) { weg(SCHLUESSEL.parqetToken); weg(SCHLUESSEL.parqetClient); weg(SCHLUESSEL.parqetPkce); }
  await hinweis("Entfernt", "Bitte den Schlüssel auch beim Anbieter löschen.");
}

// ---------------------------------------------------------------
// Erinnerungen, Kalender, Wetter, News
// ---------------------------------------------------------------
async function aufgabenLaden() {
  const ende = new Date(); ende.setHours(23, 59, 59, 999);
  const alle = await Reminder.allIncomplete();
  return alle
    .filter((r) => r.dueDate && r.dueDate <= ende)
    .sort((a, b) => a.dueDate - b.dueDate)
    .map((r) => ({ titel: r.title, faellig: r.dueDate.getTime(), ueberfaellig: r.dueDate < startTag(), liste: r.calendar ? r.calendar.title : "" }));
}

function startTag() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }

async function klaerenLaden() {
  let kal;
  try { kal = await Calendar.forRemindersByTitle(KONFIG.listeKlaeren); } catch (e) { return { fehlt: true, eintraege: [] }; }
  if (!kal) return { fehlt: true, eintraege: [] };
  const r = await Reminder.allIncomplete([kal]);
  return { fehlt: false, eintraege: r.map((x) => ({ titel: x.title })) };
}

async function termineLaden() {
  const jetzt = new Date();
  const [heute, morgen] = await Promise.all([CalendarEvent.today([]), CalendarEvent.tomorrow([])]);
  const f = (e, tag) => ({ titel: e.title, start: e.startDate.getTime(), ende: e.endDate.getTime(), ganztags: e.isAllDay, tag, farbe: e.calendar && e.calendar.color ? e.calendar.color.hex : "60A5FA" });
  return [
    ...heute.filter((e) => e.endDate > jetzt).map((e) => f(e, "heute")),
    ...morgen.map((e) => f(e, "morgen")),
  ].sort((a, b) => (a.tag === b.tag ? (a.ganztags === b.ganztags ? a.start - b.start : a.ganztags ? -1 : 1) : a.tag === "heute" ? -1 : 1));
}

async function ortHolen() {
  try {
    Location.setAccuracyToThreeKilometers();
    const l = await Location.current();
    const ort = { lat: l.latitude, lon: l.longitude, name: "" };
    try {
      const g = await Location.reverseGeocode(l.latitude, l.longitude, "de_DE");
      if (g && g[0]) ort.name = g[0].locality || g[0].subLocality || "";
    } catch (e) {}
    jsonSchreiben(DATEI.ort, ort);
    return ort;
  } catch (e) {
    const alt = jsonLesen(DATEI.ort, null);
    if (alt) return alt;
    throw new Error("Kein Standort");
  }
}

async function wetterLaden() {
  const o = await ortHolen();
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + o.lat.toFixed(3) + "&longitude=" + o.lon.toFixed(3) +
    "&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1";
  const j = await holeJson(url);
  const c = j.current || {};
  const d = j.daily || {};
  return {
    ort: o.name,
    temp: c.temperature_2m,
    code: c.weather_code,
    tag: c.is_day !== 0,
    max: d.temperature_2m_max ? d.temperature_2m_max[0] : null,
    min: d.temperature_2m_min ? d.temperature_2m_min[0] : null,
    regen: d.precipitation_probability_max ? d.precipitation_probability_max[0] : null,
  };
}

function wetterText(code) {
  const t = {
    0: "klar", 1: "überwiegend klar", 2: "teils bewölkt", 3: "bedeckt", 45: "Nebel", 48: "Raureifnebel",
    51: "leichter Niesel", 53: "Niesel", 55: "starker Niesel", 56: "gefrierender Niesel", 57: "gefrierender Niesel",
    61: "leichter Regen", 63: "Regen", 65: "starker Regen", 66: "gefrierender Regen", 67: "gefrierender Regen",
    71: "leichter Schnee", 73: "Schnee", 75: "starker Schnee", 77: "Schneegriesel",
    80: "Schauer", 81: "Schauer", 82: "heftige Schauer", 85: "Schneeschauer", 86: "Schneeschauer",
    95: "Gewitter", 96: "Gewitter, Hagel", 99: "Gewitter, Hagel",
  };
  return t[code] || "";
}

function wetterSymbol(code, tag) {
  if (code === 0) return tag ? "sun.max.fill" : "moon.stars.fill";
  if (code <= 2) return tag ? "cloud.sun.fill" : "cloud.moon.fill";
  if (code === 3) return "cloud.fill";
  if (code <= 48) return "cloud.fog.fill";
  if (code <= 57) return "cloud.drizzle.fill";
  if (code <= 67) return "cloud.rain.fill";
  if (code <= 77) return "cloud.snow.fill";
  if (code <= 82) return "cloud.heavyrain.fill";
  if (code <= 86) return "cloud.snow.fill";
  return "cloud.bolt.rain.fill";
}

async function newsLaden() {
  // 1. Eigener Newsflash aus iCloud Drive › Scriptable › newsflash.json
  try {
    const fm = FileManager.iCloud();
    const pfad = fm.joinPath(fm.documentsDirectory(), "newsflash.json");
    if (fm.fileExists(pfad)) {
      if (!fm.isFileDownloaded(pfad)) await fm.downloadFileFromiCloud(pfad);
      const j = JSON.parse(fm.readString(pfad));
      const liste = Array.isArray(j) ? j : j.eintraege || j.items || [];
      const eintraege = liste.map((e) => (typeof e === "string" ? { titel: e } : { titel: e.titel || e.title, quelle: e.quelle || e.source || "", url: e.url || e.link || "" })).filter((e) => e.titel);
      if (eintraege.length) return { titel: (!Array.isArray(j) && j.titel) || "Newsflash", eigen: true, eintraege };
    }
  } catch (e) {}

  // 2. Standard: tagesschau + CNBC
  const feeds = await Promise.all(KONFIG.newsFeeds.map(async (f) => {
    try {
      const r = new Request(f.url);
      r.timeoutInterval = 15;
      const xml = await r.loadString();
      return rssLesen(xml).slice(0, KONFIG.newsProQuelle).map((x) => Object.assign(x, { quelle: f.name }));
    } catch (e) { return []; }
  }));
  const eintraege = [];
  for (let i = 0; i < KONFIG.newsProQuelle; i++) for (const f of feeds) if (f[i]) eintraege.push(f[i]);
  if (!eintraege.length) throw new Error("Keine Nachrichten");
  return { titel: "Newsflash", eigen: false, eintraege };
}

function rssLesen(xml) {
  const out = [];
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  const feld = (s, tag) => {
    const m = s.match(new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)</" + tag + ">"));
    if (!m) return "";
    return entitaeten(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").trim());
  };
  for (const it of items) {
    const titel = feld(it, "title");
    if (titel) out.push({ titel, url: feld(it, "link") });
  }
  return out;
}

function entitaeten(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

// ---------------------------------------------------------------
// Widget (groß, dunkel, Fake-Transparenz)
// ---------------------------------------------------------------
function txt(stack, text, groesse, farbe, fett, zeilen) {
  const t = stack.addText(String(text));
  t.font = fett ? Font.semiboldSystemFont(groesse) : Font.systemFont(groesse);
  t.textColor = farbe || FARBE.text;
  t.lineLimit = zeilen || 1;
  return t;
}

function ueberschrift(stack, text) {
  const t = txt(stack, text.toUpperCase(), 9, FARBE.dunkelgrau, true);
  stack.addSpacer(2);
  return t;
}

async function widgetBauen(d) {
  const w = new ListWidget();
  w.setPadding(14, 14, 12, 14);
  w.url = URLScheme.forRunningScript() + "?ansicht=dashboard";
  w.refreshAfterDate = new Date(Date.now() + KONFIG.aktualisierenMinuten * 60000);

  if (FM.fileExists(DATEI.hintergrund)) {
    w.backgroundImage = hintergrundBild();
  } else {
    const g = new LinearGradient();
    g.colors = [new Color("#18181B"), new Color("#09090B")];
    g.locations = [0, 1];
    w.backgroundGradient = g;
  }

  // Kopfzeile: Gesamtwert | Wetter
  const kopf = w.addStack();
  kopf.centerAlignContent();
  const links = kopf.addStack();
  links.layoutVertically();
  ueberschrift(links, "Vermögen");
  const hatDepot = d.zeilen.some((z) => z.wert != null);
  txt(links, hatDepot ? euro(d.verlauf.summe) : "Noch nichts verbunden", hatDepot ? 22 : 13, FARBE.text, true);
  if (d.verlauf.aenderung != null) {
    const a = d.verlauf.aenderung;
    txt(links, euro(a, true) + "  " + prozent(d.verlauf.prozent) + " heute", 10, a >= 0 ? FARBE.plus : FARBE.minus, true);
  } else if (hatDepot) {
    txt(links, "Tagesveränderung ab morgen", 10, FARBE.dunkelgrau);
  }
  kopf.addSpacer();

  const we = d.wetter && d.wetter.wert;
  const rechts = kopf.addStack();
  rechts.layoutVertically();
  if (we) {
    const z = rechts.addStack();
    z.centerAlignContent();
    const sym = SFSymbol.named(wetterSymbol(we.code, we.tag));
    if (sym) {
      const img = z.addImage(sym.image);
      img.imageSize = new Size(18, 18);
      img.tintColor = FARBE.text;
      z.addSpacer(4);
    }
    txt(z, Math.round(we.temp) + "°", 18, FARBE.text, true);
    const z2 = rechts.addStack(); z2.addSpacer();
    txt(z2, (we.max != null ? Math.round(we.max) + "° / " + Math.round(we.min) + "°" : "") + (we.regen ? "  ☂︎" + we.regen + "%" : ""), 9, FARBE.grau);
  }
  const z3 = rechts.addStack(); z3.addSpacer();
  txt(z3, d.zeit.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" }) + " · " + uhrzeit(d.zeit), 9, FARBE.dunkelgrau);

  w.addSpacer(8);

  // Mitte: Depots | Termine & Aufgaben
  const mitte = w.addStack();
  mitte.topAlignContent();
  const sp1 = mitte.addStack();
  sp1.layoutVertically();
  sp1.size = new Size(150, 0);
  ueberschrift(sp1, "Depots");
  for (const z of d.zeilen.slice(0, 7)) {
    const r = sp1.addStack();
    r.centerAlignContent();
    txt(r, z.name, 11, FARBE.grau);
    r.addSpacer();
    if (z.wert != null) {
      txt(r, euro(z.wert) + (z.alt ? "*" : ""), 11, FARBE.text, true);
    } else {
      txt(r, "Fehler", 11, FARBE.warn, true);
    }
    if (z.aenderung != null && Math.abs(z.aenderung) >= 0.01) {
      r.addSpacer(3);
      txt(r, z.aenderung >= 0 ? "▲" : "▼", 8, z.aenderung >= 0 ? FARBE.plus : FARBE.minus);
    }
    sp1.addSpacer(2);
  }
  const rev = sp1.addStack();
  rev.url = KONFIG.revolutUrl;
  rev.centerAlignContent();
  txt(rev, "Revolut", 11, FARBE.grau);
  rev.addSpacer();
  txt(rev, "App öffnen ›", 11, FARBE.akzent, true);
  if (!d.zeilen.length) {
    sp1.addSpacer(2);
    txt(sp1, "Menü › verbinden", 10, FARBE.dunkelgrau);
  }

  mitte.addSpacer(14);
  const sp2 = mitte.addStack();
  sp2.layoutVertically();

  ueberschrift(sp2, "Termine");
  const termine = (d.termine && d.termine.wert) || [];
  if (!termine.length) txt(sp2, "Keine Termine", 11, FARBE.dunkelgrau);
  for (const t of termine.slice(0, 3)) {
    const r = sp2.addStack();
    r.centerAlignContent();
    const zeit = t.ganztags ? "ganzt." : uhrzeit(new Date(t.start));
    txt(r, (t.tag === "morgen" ? "Mo. " : "") + zeit, 10, t.tag === "morgen" ? FARBE.dunkelgrau : FARBE.akzent, true);
    r.addSpacer(4);
    txt(r, t.titel, 11, FARBE.text);
  }
  sp2.addSpacer(6);

  const auf = (d.aufgaben && d.aufgaben.wert) || [];
  ueberschrift(sp2, "Heute" + (auf.length ? " (" + auf.length + ")" : ""));
  if (!auf.length) txt(sp2, "Alles erledigt ✓", 11, FARBE.dunkelgrau);
  for (const a of auf.slice(0, 3)) txt(sp2, (a.ueberfaellig ? "! " : "○ ") + a.titel, 11, a.ueberfaellig ? FARBE.warn : FARBE.text);
  sp2.addSpacer(6);

  const kl = (d.klaeren && d.klaeren.wert) || { eintraege: [] };
  ueberschrift(sp2, KONFIG.listeKlaeren + (kl.eintraege.length ? " (" + kl.eintraege.length + ")" : ""));
  if (kl.fehlt) txt(sp2, "Liste anlegen", 11, FARBE.dunkelgrau);
  else if (!kl.eintraege.length) txt(sp2, "Nichts offen", 11, FARBE.dunkelgrau);
  for (const k of kl.eintraege.slice(0, 2)) txt(sp2, "? " + k.titel, 11, FARBE.text);

  w.addSpacer();

  // Unten: Newsflash
  const n = d.news && d.news.wert;
  if (n && n.eintraege.length) {
    ueberschrift(w, n.titel);
    for (const e of n.eintraege.slice(0, 3)) {
      const r = w.addStack();
      r.centerAlignContent();
      if (e.quelle) { txt(r, e.quelle, 9, FARBE.akzent, true); r.addSpacer(5); }
      txt(r, e.titel, 10.5, FARBE.text);
      w.addSpacer(1);
    }
  }
  return w;
}

// ---------------------------------------------------------------
// Dashboard-Seite (Tipp aufs Widget)
// ---------------------------------------------------------------
async function dashboardZeigen() {
  const d = await alleDatenLaden();
  const wv = new WebView();
  wv.shouldAllowRequest = (req) => {
    const u = req.url || "";
    if (u.startsWith("about:") || u.startsWith("data:") || u === "") return true;
    Safari.open(u);
    return false;
  };
  await wv.loadHTML(dashboardHtml(d), "about:blank");
  await wv.present(true);
}

function dashboardHtml(d) {
  const farbeWert = (x) => (x == null ? "" : x >= 0 ? "plus" : "minus");
  const depot = d.zeilen.map((z) => {
    const det = (z.details || []).slice(0, 25).map((p) => `<div class="sub"><span>${esc(p.name)}${p.typ && p.typ.indexOf("insurance") >= 0 ? " <em>Versicherung</em>" : ""}</span><span>${euro(p.wert)}</span></div>`).join("");
    const fehler = !z.ok ? `<div class="hinweis">${z.alt ? "Letzter bekannter Wert. " : ""}${esc(z.fehler || "")}</div>` : "";
    return `<details><summary><span>${esc(z.name)}</span><span class="r">${z.wert != null ? euro(z.wert) : "–"}${z.aenderung != null ? `<small class="${farbeWert(z.aenderung)}">${euro(z.aenderung, true)}</small>` : ""}</span></summary>${fehler}${z.versicherung ? `<div class="sub"><span>davon Versicherung</span><span>${euro(z.versicherung)}</span></div>` : ""}${det || ""}</details>`;
  }).join("") + `<a class="zeile" href="${KONFIG.revolutUrl}"><span>Revolut</span><span class="link">App öffnen ›</span></a>`;

  const termine = ((d.termine && d.termine.wert) || []).map((t) => `<div class="zeile"><span><b class="${t.tag === "heute" ? "akz" : "grau"}">${t.tag === "morgen" ? "Morgen " : ""}${t.ganztags ? "ganztägig" : uhrzeit(new Date(t.start))}</b> ${esc(t.titel)}</span></div>`).join("") || `<div class="leer">Keine Termine</div>`;
  const aufgaben = ((d.aufgaben && d.aufgaben.wert) || []).map((a) => `<div class="zeile"><span class="${a.ueberfaellig ? "warn" : ""}">${a.ueberfaellig ? "Überfällig · " : ""}${esc(a.titel)}</span><span class="grau">${esc(a.liste)}</span></div>`).join("") || `<div class="leer">Alles erledigt</div>`;
  const kl = (d.klaeren && d.klaeren.wert) || { eintraege: [] };
  const klaeren = kl.fehlt ? `<div class="leer">In der Erinnerungen-App eine Liste „${esc(KONFIG.listeKlaeren)}“ anlegen.</div>` : (kl.eintraege.map((k) => `<div class="zeile"><span>${esc(k.titel)}</span></div>`).join("") || `<div class="leer">Nichts offen</div>`);
  const we = d.wetter && d.wetter.wert;
  const wetter = we ? `<div class="wetter"><div class="temp">${Math.round(we.temp)}°</div><div>${esc(wetterText(we.code))}${we.ort ? " · " + esc(we.ort) : ""}<br><span class="grau">${we.max != null ? Math.round(we.max) + "° / " + Math.round(we.min) + "°" : ""}${we.regen != null ? " · Regen " + we.regen + " %" : ""}</span></div></div>` : `<div class="leer">Wetter nicht verfügbar</div>`;
  const n = d.news && d.news.wert;
  const news = n ? n.eintraege.map((e) => `<a class="news" href="${esc(e.url || "#")}"><span class="akz">${esc(e.quelle || "")}</span> ${esc(e.titel)}</a>`).join("") : `<div class="leer">Keine Nachrichten</div>`;
  const v = d.verlauf;

  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:dark}
body{margin:0;padding:20px 16px 40px;background:#0B0B0F;color:#F2F2F7;font:15px -apple-system,system-ui,sans-serif}
h1{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#71717A;margin:24px 0 8px}
.gesamt{font-size:36px;font-weight:700;margin:4px 0}
.plus{color:#34D399}.minus{color:#F87171}.warn{color:#FBBF24}.akz{color:#60A5FA}.grau{color:#A1A1AA}
body::before{content:"";position:fixed;inset:0;z-index:-1;background:${hintergrundCss() || "#0B0B0F"}}
.karte{background:rgba(24,24,27,.82);-webkit-backdrop-filter:blur(12px);border-radius:14px;padding:4px 14px}
.zeile,summary{display:flex;justify-content:space-between;gap:10px;padding:11px 0;border-bottom:1px solid #27272A;color:inherit;text-decoration:none}
.karte>*:last-child,.karte>details:last-of-type summary{border-bottom:none}
summary{list-style:none;cursor:pointer}summary::-webkit-details-marker{display:none}
.r{text-align:right;font-weight:600}.r small{display:block;font-weight:500;font-size:12px}
.sub{display:flex;justify-content:space-between;font-size:13px;color:#A1A1AA;padding:4px 0 4px 10px}
.sub em{font-style:normal;color:#FBBF24;font-size:11px}
.hinweis{font-size:12px;color:#FBBF24;padding:4px 0}
.link{color:#60A5FA;font-weight:600}
.leer{color:#71717A;padding:11px 0}
.news{display:block;padding:10px 0;border-bottom:1px solid #27272A;color:#F2F2F7;text-decoration:none;line-height:1.35}
.news:last-child{border-bottom:none}
.wetter{display:flex;gap:16px;align-items:center;padding:12px 0}.temp{font-size:40px;font-weight:300}
.fuss{color:#52525B;font-size:12px;margin-top:28px;text-align:center}
</style></head><body>
<h1 style="margin-top:4px">Vermögen</h1>
<div class="gesamt">${euro(v.summe)}</div>
<div class="${farbeWert(v.aenderung)}">${v.aenderung != null ? euro(v.aenderung, true) + " · " + prozent(v.prozent) + " seit gestern" : '<span class="grau">Tagesveränderung ab dem zweiten Tag</span>'}</div>
<h1>Depots</h1><div class="karte">${depot}</div>
<h1>Wetter</h1><div class="karte">${wetter}</div>
<h1>Termine</h1><div class="karte">${termine}</div>
<h1>Heute fällig</h1><div class="karte">${aufgaben}</div>
<h1>${esc(KONFIG.listeKlaeren)}</h1><div class="karte">${klaeren}</div>
<h1>${esc(n ? n.titel : "Newsflash")}</h1><div class="karte">${news}</div>
<div class="fuss">Stand ${uhrzeit(d.zeit)} · nur lesend · * = letzter bekannter Wert</div>
</body></html>`;
}

// ---------------------------------------------------------------
// Hintergrund einrichten (Fake-Transparenz)
// ---------------------------------------------------------------
// Seitenverhältnis des großen Widgets (Breite / Höhe), je nach iPhone fast gleich
const WIDGET_VERHAELTNIS = 0.955;

function einstellungen() {
  return jsonLesen(DATEI.einstellungen, {});
}

function transparenz() {
  const t = zahl(einstellungen().transparenz);
  return t == null ? KONFIG.transparenzStandard : Math.max(0, Math.min(100, Math.round(t)));
}

// Gespeichertes Bild + Abdunkelung je nach Transparenz (wird bei jedem Laden neu berechnet)
function hintergrundBild() {
  const bild = FM.readImage(DATEI.hintergrund);
  const ctx = new DrawContext();
  ctx.size = bild.size;
  ctx.opaque = true;
  ctx.respectScreenScale = false;
  ctx.drawImageAtPoint(bild, new Point(0, 0));
  ctx.setFillColor(new Color("#000000", 1 - transparenz() / 100));
  ctx.fillRect(new Rect(0, 0, bild.size.width, bild.size.height));
  return ctx.getImage();
}

function hintergrundCss() {
  if (!FM.fileExists(DATEI.hintergrund)) return "";
  try {
    const b64 = Data.fromJPEG(FM.readImage(DATEI.hintergrund)).toBase64String();
    const dunkel = (1 - transparenz() / 100).toFixed(2);
    return `linear-gradient(rgba(0,0,0,${dunkel}),rgba(0,0,0,${dunkel})),url(data:image/jpeg;base64,${b64}) center/cover no-repeat`;
  } catch (e) { return ""; }
}

// Bild wählen, mittig auf das Seitenverhältnis des Widgets zuschneiden (wie "füllen")
async function hintergrundEinrichten() {
  const s = await auswahl("Hintergrund einrichten", "Wähle ein Bild (z. B. deinen Screenshot oder dein Hintergrundbild). Es wird immer mittig auf die Größe des Dashboards zugeschnitten.", ["Bild wählen"]);
  if (s < 0) return;
  const bild = await Photos.fromLibrary();
  const bw = bild.size.width, bh = bild.size.height;

  let cw, ch;
  if (bw / bh > WIDGET_VERHAELTNIS) { ch = bh; cw = bh * WIDGET_VERHAELTNIS; }
  else { cw = bw; ch = bw / WIDGET_VERHAELTNIS; }

  const faktor = Math.min(1, 1200 / cw);            // Datei klein halten
  const zw = Math.round(cw * faktor), zh = Math.round(ch * faktor);
  const ctx = new DrawContext();
  ctx.size = new Size(zw, zh);
  ctx.opaque = true;
  ctx.respectScreenScale = false;
  ctx.drawImageInRect(bild, new Rect(-((bw - cw) / 2) * faktor, -((bh - ch) / 2) * faktor, bw * faktor, bh * faktor));
  FM.writeImage(DATEI.hintergrund, ctx.getImage());

  await transparenzEinstellen();
}

function transparenzLesen(text) {
  // Ziffern aus jeder Schreibweise holen (auch arabisch-indische/Vollbreite), Rest ignorieren
  const norm = String(text == null ? "" : text)
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/[\uFF10-\uFF19]/g, (c) => String(c.charCodeAt(0) - 0xFF10));
  const m = norm.match(/[0-9]+(?:[.,][0-9]+)?/);
  const t = m ? Number(m[0].replace(",", ".")) : NaN;
  return isFinite(t) && t >= 0 && t <= 100 ? Math.round(t) : null;
}

async function transparenzEinstellen() {
  const aktuell = transparenz();
  const stufen = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0];
  const al = new Alert();
  al.title = "Transparenz";
  al.message = "100 % = Bild voll sichtbar, 0 % = ganz dunkel.\nAktuell: " + aktuell + " %";
  for (const st of stufen) al.addAction(st + " %" + (st === aktuell ? "  ✓" : ""));
  al.addAction("Eigene Zahl …");
  al.addCancelAction("Abbrechen");
  const wahl = await al.presentSheet();
  if (wahl < 0) return;
  let t;
  if (wahl < stufen.length) {
    t = stufen[wahl];
  } else {
    const ein = new Alert();
    ein.title = "Transparenz in %";
    ein.message = "Zahl von 0 bis 100";
    ein.addTextField(String(aktuell), "");
    ein.addAction("Speichern");
    ein.addCancelAction("Abbrechen");
    if ((await ein.presentAlert()) < 0) return;
    const roh = ein.textFieldValue(0);
    t = transparenzLesen(roh);
    if (t == null) { await hinweis("Ungültig", "Erkannt wurde: „" + String(roh == null ? "" : roh) + "“\nBitte eine Zahl von 0 bis 100 oder die Auswahlliste nutzen."); return; }
  }
  const e = einstellungen();
  e.transparenz = t;
  jsonSchreiben(DATEI.einstellungen, e);
  if (FM.fileExists(DATEI.hintergrund)) {
    const v = await auswahl("Gespeichert: " + e.transparenz + " %", "Willst du eine Vorschau sehen?", ["Widget-Vorschau"]);
    if (v === 0) await (await widgetBauen(await alleDatenLaden())).presentLarge();
  } else {
    await hinweis("Gespeichert: " + e.transparenz + " %", "Noch kein Bild gewählt: Menü › Hintergrund einrichten.");
  }
}

// ===============================================================
// KRYPTO START  ·  SHA-256, HMAC, ES256 (P-256) in reinem JavaScript
// Wird nur zum SIGNIEREN von Lese-Anfragen an Coinbase und für PKCE
// bei Parqet genutzt.
// ===============================================================
function utf8(s) {
  const b = unescape(encodeURIComponent(s));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return s;
}
function b64url(bytes) { return b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64dekodieren(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "");
  const out = [];
  let puffer = 0, bits = 0;
  for (const c of s) {
    puffer = (puffer << 6) | B64.indexOf(c);
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((puffer >> bits) & 255); }
  }
  return new Uint8Array(out);
}

function zufallHex(nBytes) {
  let s = "";
  while (s.length < nBytes * 2) {
    s += (typeof UUID !== "undefined" ? UUID.string() : "").replace(/-/g, "").toLowerCase();
    s += Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
  }
  return s.slice(0, nBytes * 2);
}

const SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256(msg) {
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const l = msg.length;
  const gesamt = (((l + 9) + 63) >> 6) << 6;
  const m = new Uint8Array(gesamt);
  m.set(msg);
  m[l] = 0x80;
  const bitsHoch = Math.floor((l * 8) / 0x100000000), bitsTief = (l * 8) >>> 0;
  m[gesamt - 8] = bitsHoch >>> 24; m[gesamt - 7] = (bitsHoch >>> 16) & 255; m[gesamt - 6] = (bitsHoch >>> 8) & 255; m[gesamt - 5] = bitsHoch & 255;
  m[gesamt - 4] = bitsTief >>> 24; m[gesamt - 3] = (bitsTief >>> 16) & 255; m[gesamt - 2] = (bitsTief >>> 8) & 255; m[gesamt - 1] = bitsTief & 255;
  const W = new Uint32Array(64);
  const ror = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < gesamt; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = (m[o + 4 * i] << 24) | (m[o + 4 * i + 1] << 16) | (m[o + 4 * i + 2] << 8) | m[o + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = ror(W[i - 15], 7) ^ ror(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = ror(W[i - 2], 17) ^ ror(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA_K[i] + W[i]) >>> 0;
      const S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { out[4 * i] = H[i] >>> 24; out[4 * i + 1] = (H[i] >>> 16) & 255; out[4 * i + 2] = (H[i] >>> 8) & 255; out[4 * i + 3] = H[i] & 255; }
  return out;
}

function verbinden(...teile) {
  const n = teile.reduce((s, t) => s + t.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const t of teile) { out.set(t, o); o += t.length; }
  return out;
}

function hmacSha256(key, msg) {
  if (key.length > 64) key = sha256(key);
  const k = new Uint8Array(64); k.set(key);
  const ip = k.map((x) => x ^ 0x36), op = k.map((x) => x ^ 0x5c);
  return sha256(verbinden(op, sha256(verbinden(ip, msg))));
}

const P256 = {
  p: BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff"),
  n: BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551"),
  a: BigInt("0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc"),
  gx: BigInt("0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296"),
  gy: BigInt("0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5"),
};

function mod(a, m) { const r = a % m; return r >= 0n ? r : r + m; }
function modInv(a, m) {
  let [r0, r1] = [mod(a, m), m], [s0, s1] = [1n, 0n];
  while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  return mod(s0, m);
}

// Jacobi-Koordinaten [X, Y, Z]; Z = 0 ist der Punkt im Unendlichen
function pDoppel(P) {
  const p = P256.p;
  const [X, Y, Z] = P;
  if (Z === 0n || Y === 0n) return [0n, 1n, 0n];
  const YY = mod(Y * Y, p);
  const S = mod(4n * X * YY, p);
  const ZZ = mod(Z * Z, p);
  const M = mod(3n * (X - ZZ) * (X + ZZ), p); // a = -3
  const X3 = mod(M * M - 2n * S, p);
  const Y3 = mod(M * (S - X3) - 8n * YY * YY, p);
  const Z3 = mod(2n * Y * Z, p);
  return [X3, Y3, Z3];
}
function pAdd(P, Q) {
  const p = P256.p;
  if (P[2] === 0n) return Q;
  if (Q[2] === 0n) return P;
  const Z1Z1 = mod(P[2] * P[2], p), Z2Z2 = mod(Q[2] * Q[2], p);
  const U1 = mod(P[0] * Z2Z2, p), U2 = mod(Q[0] * Z1Z1, p);
  const S1 = mod(P[1] * Q[2] * Z2Z2, p), S2 = mod(Q[1] * P[2] * Z1Z1, p);
  if (U1 === U2) return S1 === S2 ? pDoppel(P) : [0n, 1n, 0n];
  const H = mod(U2 - U1, p), R = mod(S2 - S1, p);
  const HH = mod(H * H, p), HHH = mod(H * HH, p);
  const X3 = mod(R * R - HHH - 2n * U1 * HH, p);
  const Y3 = mod(R * (U1 * HH - X3) - S1 * HHH, p);
  const Z3 = mod(H * P[2] * Q[2], p);
  return [X3, Y3, Z3];
}
function pMal(k, P) {
  let R = [0n, 1n, 0n], A = P;
  while (k > 0n) { if (k & 1n) R = pAdd(R, A); A = pDoppel(A); k >>= 1n; }
  return R;
}
function pAffin(P) {
  const zi = modInv(P[2], P256.p), zi2 = mod(zi * zi, P256.p);
  return [mod(P[0] * zi2, P256.p), mod(P[1] * zi2 * zi, P256.p)];
}

function bytesZuZahl(b) { let x = 0n; for (const v of b) x = (x << 8n) | BigInt(v); return x; }
function zahlZuBytes(x, len) { const out = new Uint8Array(len); for (let i = len - 1; i >= 0; i--) { out[i] = Number(x & 255n); x >>= 8n; } return out; }

// Privaten Schlüssel aus PEM lesen (SEC1 "EC PRIVATE KEY" oder PKCS#8 "PRIVATE KEY")
function ecPrivatAusPem(pem) {
  const der = b64dekodieren(String(pem).replace(/-----[^-]+-----/g, ""));
  for (let i = 0; i + 37 <= der.length; i++) {
    if (der[i] === 0x02 && der[i + 1] === 0x01 && der[i + 2] === 0x01 && der[i + 3] === 0x04 && der[i + 4] === 0x20) {
      const d = bytesZuZahl(der.slice(i + 5, i + 37));
      if (d > 0n && d < P256.n) return d;
    }
  }
  throw new Error("Privater ECDSA-Schlüssel (P-256) nicht gefunden");
}

// ES256-Signatur (deterministisch nach RFC 6979), Ausgabe r||s (64 Bytes)
function es256Signieren(nachricht, d) {
  const n = P256.n;
  const h1 = sha256(nachricht);
  const z = mod(bytesZuZahl(h1), n);
  const x = zahlZuBytes(d, 32), h1o = zahlZuBytes(z, 32);
  let V = new Uint8Array(32).fill(1), K = new Uint8Array(32);
  K = hmacSha256(K, verbinden(V, [0], x, h1o)); V = hmacSha256(K, V);
  K = hmacSha256(K, verbinden(V, [1], x, h1o)); V = hmacSha256(K, V);
  const G = [P256.gx, P256.gy, 1n];
  for (;;) {
    V = hmacSha256(K, V);
    const k = bytesZuZahl(V);
    if (k > 0n && k < n) {
      const r = mod(pAffin(pMal(k, G))[0], n);
      if (r !== 0n) {
        const s = mod(modInv(k, n) * (z + r * d), n);
        if (s !== 0n) return verbinden(zahlZuBytes(r, 32), zahlZuBytes(s, 32));
      }
    }
    K = hmacSha256(K, verbinden(V, [0])); V = hmacSha256(K, V);
  }
}
// KRYPTO ENDE

// Start erst ganz am Ende, damit alle Konstanten oben initialisiert sind
await start();
