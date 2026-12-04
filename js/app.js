// Klavierhelfer: verbindet Notenbild, Fingersatz, Wasserfall, Klang und Video mit der Oberfläche.
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const klang = new KH.Klang();
  const spieler = new KH.Spieler(klang);
  const wf = new KH.Wasserfall();
  const video = new KH.Video({ spieler, klang, wasserfall: wf });

  const zustand = {
    modell: null, osmd: null, quelle: null, schritt: 0, schluessel: '', neuZeichnen: true,
    gedrueckt: new Set(), ladeNr: 0, notenBreite: 0, notenVeraltet: false, ziehen: false, letzteZeit: '',
  };
  const einst = {
    ansicht: 'beides', farbe: 'gold', form: 'leuchtend', effekt: 'funken', tastatur: 'auto', haende: 'beide', vorschau: 3, beschriftung: 'c', fsNoten: true, fsWasserfall: true,
    notenZoom: 1, notenAnteil: null, kinoAnsicht: 'wasserfall', handgroesse: 'mittel', hoerR: true, hoerL: true, hoerX: true, metronom: false, einzaehler: false, lautstaerke: 0.8,
  };
  const SPEICHER = 'kh-einstellungen';
  let geladen = {};
  try { geladen = JSON.parse(localStorage.getItem(SPEICHER)) || {}; } catch (e) { /* ohne Speicher */ }
  Object.assign(einst, geladen);
  // frühere Einstellung "Stil" übernehmen
  if ('stil' in einst) {
    if (einst.stil === 'farbig' && !geladen.farbe) Object.assign(einst, { farbe: 'haende', form: 'flach', effekt: 'aus' });
    delete einst.stil;
  }
  Object.assign(einst, KH.Designs.auswahl(einst));
  if ('kinoNoten' in einst) { if (einst.kinoNoten && !geladen.kinoAnsicht) einst.kinoAnsicht = 'beides'; delete einst.kinoNoten; }
  if (!['wasserfall', 'beides', 'noten'].includes(einst.kinoAnsicht)) einst.kinoAnsicht = 'wasserfall';
  const einstSpeichern = () => { try { localStorage.setItem(SPEICHER, JSON.stringify(einst)); } catch (e) { /* ohne Speicher */ } };

  // ---------- Hilfen ----------
  let toastTimer = null;
  function toast(text, dauer = 3200) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('sichtbar');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('sichtbar'), dauer);
  }
  const zeitText = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const handName = (h) => (h === 'R' ? 'Rechte Hand' : 'Linke Hand');
  const haendeSichtbar = () => ({ R: einst.haende !== 'L', L: einst.haende !== 'R', X: einst.haende === 'beide' });

  // ---------- Laden ----------
  function holeOsmd() {
    if (zustand.osmd) return zustand.osmd;
    zustand.osmd = new opensheetmusicdisplay.OpenSheetMusicDisplay($('#noten'), {
      autoResize: false, backend: 'svg',
      drawTitle: false, drawSubtitle: false, drawComposer: false, drawLyricist: false, drawCredits: false, drawPartNames: false,
      drawFingerings: einst.fsNoten, drawMeasureNumbersOnlyAtSystemStart: true, followCursor: false,
      cursorsOptions: [{ type: 0, color: '#2f6ee0', alpha: 0.28, follow: false }],
    });
    // Zeilen etwas enger setzen, damit die nächste Zeile eher mit ins Bild passt
    const regeln = zustand.osmd.EngravingRules || zustand.osmd.rules;
    if (regeln) {
      if ('MinSkyBottomDistBetweenSystems' in regeln) regeln.MinSkyBottomDistBetweenSystems = 2;
      if ('MinimumDistanceBetweenSystems' in regeln) regeln.MinimumDistanceBetweenSystems = 3;
    }
    return zustand.osmd;
  }

  async function ladeStueck({ art, daten, name }) {
    const nr = ++zustand.ladeNr;
    spieler.stop();
    spielKnopf();
    $('#titel').textContent = 'Wird geladen …';
    $('#untertitel').textContent = '';
    try {
      let modell;
      if (art === 'midi') {
        modell = KH.Midi.modell(daten, name);
        modell.noten.forEach((n, i) => { n.i = i; });
        zustand.quelle = null;
        if (zustand.osmd) zustand.osmd.clear();
      } else {
        const osmd = holeOsmd();
        await osmd.load(daten);
        if (nr !== zustand.ladeNr) return;
        modell = KH.Partitur.modell(osmd, name);
        zustand.quelle = daten;
      }
      if (!modell.noten.length) throw new Error('In der Datei wurden keine Töne gefunden.');
      for (const n of modell.noten) n.dateiFinger = n.ausDatei ? n.fest : null;
      zustand.modell = modell;
      zustand.schritt = 0;
      zustand.schluessel = 'kh-fs:' + modell.typ + ':' + modell.titel + ':' + modell.noten.length + ':' + modell.noten.reduce((a, n) => a + n.midi, 0);
      eigeneLaden();
      fingersatzBerechnen(modell);
      wf.setModell(modell);
      spieler.setModell(modell);
      haendeAnwenden();
      $('#noten-hinweis').hidden = modell.typ === 'xml';
      $('#noten').hidden = modell.typ !== 'xml';
      document.body.classList.toggle('ist-midi', modell.typ !== 'xml');
      if (modell.typ === 'xml') { $('#noten').scrollTop = 0; notenZeichnen(); }
      const teile = [];
      if (modell.komponist) teile.push(modell.komponist);
      teile.push(modell.takte.length + ' Takte', 'Tempo ' + modell.bpm, zeitText(modell.dauer) + ' min');
      if (modell.typ === 'midi') teile.push('MIDI-Datei');
      $('#titel').textContent = modell.titel;
      $('#untertitel').textContent = teile.join(' · ');
      document.title = modell.titel + ' – Klavierhelfer';
      $('#hoer-x-zeile').hidden = !modell.noten.some((n) => n.hand === 'X');
      const maxTakt = Math.max(...modell.takte.map((t) => t.nr), 1);
      $('#von').max = maxTakt; $('#bis').max = maxTakt;
      if (+$('#bis').value > maxTakt) $('#bis').value = Math.min(4, maxTakt);
      if (+$('#von').value > maxTakt) $('#von').value = 1;
      schleifeAnwenden();
      layout();
      zustand.neuZeichnen = true;
    } catch (e) {
      console.error(e);
      $('#titel').textContent = 'Datei konnte nicht geöffnet werden';
      toast('Die Datei konnte nicht gelesen werden: ' + (e && e.message ? e.message : e), 6000);
    }
  }

  // Art einer Datei am Inhalt erkennen, falls die Endung fehlt oder unbekannt ist
  // (iPad/iPhone hängen beim Laden manchmal .zip an oder lassen die Endung weg).
  async function artErkennen(datei) {
    try {
      const kopf = new Uint8Array(await datei.slice(0, 4).arrayBuffer());
      const text = String.fromCharCode(...kopf);
      if (text === 'PK\u0003\u0004') return 'mxl';
      if (text === 'MThd') return 'mid';
      const anfang = await datei.slice(0, 4000).text();
      if (/<score-(partwise|timewise)/.test(anfang)) return 'musicxml';
    } catch (e) { /* unbekannt */ }
    return '';
  }

  async function dateiOeffnen(datei) {
    if (!datei) return;
    let endung = (datei.name.includes('.') ? datei.name.split('.').pop() : '').toLowerCase();
    const bekannt = ['mid', 'midi', 'mxl', 'musicxml', 'xml', 'pdf', 'png', 'jpg', 'jpeg', 'heic', 'mscz'];
    if (!bekannt.includes(endung)) endung = (await artErkennen(datei)) || endung;
    if (['mid', 'midi'].includes(endung)) return ladeStueck({ art: 'midi', daten: await datei.arrayBuffer(), name: datei.name });
    if (endung === 'mxl') return ladeStueck({ art: 'xml', daten: datei, name: datei.name });
    if (['musicxml', 'xml'].includes(endung)) return ladeStueck({ art: 'xml', daten: await datei.text(), name: datei.name });
    if (['pdf', 'png', 'jpg', 'jpeg', 'heic'].includes(endung)) {
      toast('PDFs und Fotos kann der Klavierhelfer nicht direkt lesen. In MuseScore über „Datei → PDF importieren“ umwandeln und als MusicXML speichern.', 8000);
      return;
    }
    if (endung === 'mscz') { toast('MuseScore-Dateien bitte in MuseScore über „Datei → Exportieren → MusicXML“ speichern.', 7000); return; }
    toast('Dieses Format wird nicht unterstützt. Bitte MusicXML (.musicxml, .xml, .mxl) oder MIDI (.mid) öffnen.', 6000);
  }

  // ---------- Fingersatz ----------
  function eigeneLaden() {
    let gespeichert = {};
    try { gespeichert = JSON.parse(localStorage.getItem(zustand.schluessel)) || {}; } catch (e) { /* nichts */ }
    for (const n of zustand.modell.noten) {
      const f = gespeichert[n.i];
      if (f >= 1 && f <= 5) { n.fest = f; n.eigen = true; }
    }
  }
  function eigeneSpeichern() {
    const daten = {};
    for (const n of zustand.modell.noten) if (n.eigen) daten[n.i] = n.fest;
    try {
      if (Object.keys(daten).length) localStorage.setItem(zustand.schluessel, JSON.stringify(daten));
      else localStorage.removeItem(zustand.schluessel);
    } catch (e) { /* nichts */ }
  }
  function fingersatzBerechnen(m) {
    KH.Fingersatz.berechne(m.noten, einst.handgroesse);
    for (const n of m.noten) if (n.erste && n.erste !== n) n.finger = n.erste.finger;
  }
  function fingersatzNeu() {
    fingersatzBerechnen(zustand.modell);
    zustand.neuZeichnen = true;
    if (zustand.modell.typ === 'xml') notenZeichnen();
  }

  // ---------- Notenbild ----------
  function notenZeichnen() {
    const osmd = zustand.osmd, m = zustand.modell;
    if (!osmd || !m || m.typ !== 'xml') return;
    const box = $('#noten');
    if (einst.ansicht === 'wasserfall' || box.clientWidth < 50) { zustand.notenVeraltet = true; return; }
    osmd.setOptions({ drawFingerings: einst.fsNoten });
    KH.Partitur.fingersatzEintragen(m.noten);
    const breite = box.clientWidth;
    osmd.Zoom = (breite < 560 ? 0.6 : breite < 900 ? 0.8 : 1) * (Number(einst.notenZoom) || 1);
    zustand.zeileOben = null;
    const oben = box.scrollTop;
    osmd.render();
    zustand.systeme = undefined;
    box.scrollTop = oben;
    zustand.notenBreite = breite;
    zustand.notenVeraltet = false;
    osmd.cursor.show();
    cursorZu(schrittBei(spieler.jetzt()), true);
  }

  function schrittBei(t) {
    const s = zustand.modell ? zustand.modell.schritte : [];
    let lo = 0, hi = s.length - 1, best = 0;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (s[mid].t <= t + 0.005) { best = mid; lo = mid + 1; } else hi = mid - 1; }
    return best;
  }

  function cursorZu(ziel, sofort) {
    const osmd = zustand.osmd, m = zustand.modell;
    if (!osmd || !m || m.typ !== 'xml' || !m.schritte.length || zustand.notenVeraltet) return;
    const c = osmd.cursor;
    if (!c) return;
    if (!sofort && ziel === zustand.schritt) return;
    if (!sofort && ziel > zustand.schritt && ziel - zustand.schritt <= 12) {
      while (zustand.schritt < ziel) { c.next(); zustand.schritt++; }
    } else {
      c.hide(); c.reset();
      for (let i = 0; i < ziel; i++) c.next();
      c.show();
      zustand.schritt = ziel;
    }
    notenScrollen();
  }

  // Lage der Notenzeilen im Notenbild (oben/unten jeweils mit Fingerzahlen), in Pixeln
  function systemeHolen() {
    if (zustand.systeme !== undefined) return zustand.systeme;
    zustand.systeme = null;
    const osmd = zustand.osmd;
    const seiten = osmd && osmd.GraphicSheet && osmd.GraphicSheet.MusicPages;
    if (!seiten || seiten.length !== 1) return null;
    const f = 10 * (osmd.Zoom || 1);
    const liste = [];
    for (const sys of (seiten[0].MusicSystems || [])) {
      const ps = sys.PositionAndShape;
      if (!ps || !ps.AbsolutePosition) continue;
      const y = ps.AbsolutePosition.y;
      liste.push({ y: y * f, oben: (y + Math.min(0, ps.BorderMarginTop || 0)) * f, unten: (y + (ps.BorderMarginBottom || 0)) * f });
    }
    if (liste.length) zustand.systeme = liste;
    return zustand.systeme;
  }

  function notenScrollen() {
    const box = $('#noten');
    const cur = zustand.osmd && zustand.osmd.cursor && zustand.osmd.cursor.cursorElement;
    if (!cur || cur.style.display === 'none') return;
    const b = box.getBoundingClientRect(), r = cur.getBoundingClientRect();
    if (!r.height) return;
    // Die aktuelle Zeile (mit ihren Fingerzahlen) oben halten: darunter steht schon die nächste.
    const curOben = r.top - b.top + box.scrollTop;
    let oben, unten, zeile;
    const sys = systemeHolen(), svg = box.querySelector('svg');
    if (sys && svg) {
      const svgOben = svg.getBoundingClientRect().top - b.top + box.scrollTop;
      let i = 0;
      for (let k = 1; k < sys.length; k++) if (Math.abs(svgOben + sys[k].y - curOben) < Math.abs(svgOben + sys[i].y - curOben)) i = k;
      oben = svgOben + sys[i].oben - 4; unten = svgOben + sys[i].unten; zeile = 's' + i;
    } else {
      const rand = Math.max(24, r.height * 0.3);
      oben = curOben - rand; unten = curOben + r.height + rand * 0.6; zeile = 'c' + Math.round(curOben / 6);
    }
    const sichtbar = oben >= box.scrollTop - 2 && unten <= box.scrollTop + box.clientHeight + 2;
    const neueZeile = zustand.zeileOben !== zeile;
    const ziel = Math.max(0, Math.round(oben));
    if (!neueZeile && sichtbar) return;
    // läuft das sanfte Scrollen zu genau dieser Zeile schon, nicht neu anstoßen
    if (!neueZeile && zustand.scrollZiel != null && Math.abs(zustand.scrollZiel - ziel) <= 3 && performance.now() - zustand.scrollZeit < 1500) return;
    zustand.zeileOben = zeile;
    zustand.scrollZiel = ziel;
    zustand.scrollZeit = performance.now();
    if (Math.abs(box.scrollTop - ziel) > 2) sanftScrollen(box, ziel, spieler.spielt);
  }

  // Eigenes sanftes Scrollen: gleich schnell in jedem Browser und sauber abbrechbar
  let scrollAnim = 0;
  function sanftScrollen(box, ziel, sanft) {
    cancelAnimationFrame(scrollAnim);
    if (!sanft) { box.scrollTop = ziel; return; }
    const start = box.scrollTop, weg = ziel - start, t0 = performance.now();
    const dauer = Math.min(360, 160 + Math.abs(weg) * 0.3);
    const schritt = (t) => {
      const k = Math.min(1, (t - t0) / dauer);
      box.scrollTop = start + weg * (1 - Math.pow(1 - k, 3));
      if (k < 1) scrollAnim = requestAnimationFrame(schritt);
    };
    scrollAnim = requestAnimationFrame(schritt);
  }

  // ---------- Notengröße und Notenbereich ----------
  const ZOOMS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.4];
  let zoomTimer = null;
  function zoomAnzeigen() { $('#zoom-wert').textContent = Math.round((Number(einst.notenZoom) || 1) * 100) + ' %'; }
  function zoomSetzen(z) {
    z = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], z));
    if (Math.abs(z - einst.notenZoom) < 0.005) return;
    einst.notenZoom = Math.round(z * 100) / 100;
    einstSpeichern();
    zoomAnzeigen();
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(notenZeichnen, 120);
  }
  function zoomSchritt(richtung) {
    const z = Number(einst.notenZoom) || 1;
    const ziel = richtung > 0 ? ZOOMS.find((x) => x > z + 0.01) : [...ZOOMS].reverse().find((x) => x < z - 0.01);
    if (ziel) zoomSetzen(ziel);
  }
  function anteilAnwenden() {
    const st = document.documentElement.style;
    if (einst.notenAnteil) st.setProperty('--anteil-noten', String(einst.notenAnteil));
    else st.removeProperty('--anteil-noten');
    zustand.neuZeichnen = true;
  }
  function platzGesamt() {
    const griff = $('#noten-griff').offsetHeight || 40;
    if (istKino()) return Math.max(300, window.innerHeight - griff);
    const frei = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--frei')) || 640;
    return Math.max(300, frei - 12 - griff);
  }
  function anteilJetzt() {
    return Number(einst.notenAnteil) || parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--anteil-noten')) || 0.42;
  }
  const WF_MIN = 160; // so viel Höhe behält der Wasserfall mindestens
  function anteilSetzen(a, speichern) {
    // Der Wasserfall behält seine Mindesthöhe, damit die Klaviatur nicht unter die Leiste rutscht.
    const gesamt = platzGesamt();
    const oben = Math.max(0.3, Math.min(0.88, (gesamt - WF_MIN) / gesamt));
    einst.notenAnteil = Math.round(Math.max(0.15, Math.min(oben, a)) * 1000) / 1000;
    anteilAnwenden();
    if (speichern) { einstSpeichern(); zustand.zeileOben = null; notenScrollen(); }
  }

  // Wie viel Höhe brauchen zwei ganze Zeilen (mit Fingerzahlen) bei der jetzigen Notengröße?
  function zeilenMasse() {
    const sys = systemeHolen();
    if (!sys || !sys.length) return null;
    if (sys.length === 1) return { zwei: Math.ceil(sys[0].unten - sys[0].oben + 12) };
    const paare = [];
    for (let k = 0; k + 1 < sys.length; k++) paare.push(sys[k + 1].unten - sys[k].oben);
    paare.sort((p, q) => p - q);
    // etwas über dem Median, damit auch dichtere Zeilenpaare meist passen
    const wert = paare[Math.min(paare.length - 1, Math.floor(paare.length * 0.7))];
    return { zwei: Math.ceil(wert + 12) };
  }

  // Fläche und Notengröße so wählen, dass zwei ganze Zeilen zu sehen sind.
  // flaecheAnpassen: Notenbereich bis zur nötigen Höhe vergrößern; sonst nur die Notengröße anpassen.
  function zweiZeilenEinpassen(flaecheAnpassen) {
    const z = zeilenMasse();
    if (!z) return false;
    const gesamt = platzGesamt();
    const maxNoten = Math.max(150, gesamt - WF_MIN);
    const zoom = Number(einst.notenZoom) || 1;
    const flaeche = flaecheAnpassen ? maxNoten : $('#noten').clientHeight;
    let neuZoom = zoom;
    const passt = Math.floor((zoom * flaeche / z.zwei) * 20) / 20;
    if (z.zwei > flaeche) neuZoom = Math.max(0.6, passt); // kleiner als 60 % wird schwer lesbar
    if (flaecheAnpassen) anteilSetzen(Math.min(maxNoten, z.zwei * (neuZoom / zoom) + 8) / gesamt, true);
    if (neuZoom < zoom - 0.004) zoomSetzen(neuZoom);
    if (passt < 0.6) toast('Dieses Stück hat sehr hohe Zeilen. Für zwei ganze Zeilen oben „Noten“ wählen oder das Vollbild mit Noten nutzen.', 6000);
    else if (neuZoom < zoom - 0.004) toast(`Notengröße ${Math.round(neuZoom * 100)} %, damit zwei ganze Zeilen zu sehen sind.`);
    return neuZoom < zoom - 0.004;
  }
  function zweiKnopf(an) { $('#zwei-zeilen').setAttribute('aria-pressed', String(!!an)); }
  function zweiZeilenUmschalten() {
    if (zustand.zweiVorher) {
      const v = zustand.zweiVorher;
      zustand.zweiVorher = null;
      einst.notenAnteil = v.anteil; einstSpeichern(); anteilAnwenden();
      if (Math.abs(v.zoom - einst.notenZoom) > 0.004) zoomSetzen(v.zoom);
      zweiKnopf(false);
      zustand.zeileOben = null; notenScrollen();
      return;
    }
    zustand.zweiVorher = { anteil: einst.notenAnteil, zoom: Number(einst.notenZoom) || 1 };
    zweiKnopf(true);
    zweiZeilenEinpassen(true);
  }

  function notenbereichVerbinden() {
    $('#zoom-kleiner').addEventListener('click', () => zoomSchritt(-1));
    $('#zoom-groesser').addEventListener('click', () => zoomSchritt(1));
    $('#zoom-wert').addEventListener('click', () => zoomSetzen(1));
    $('#zwei-zeilen').addEventListener('click', (e) => { e.stopPropagation(); zweiZeilenUmschalten(); });
    zoomAnzeigen();

    // Zwei-Finger-Zoom nur auf dem Notenbild (die Seite selbst wird dabei nicht vergrößert).
    // Safari meldet Gesten als gesture*-Ereignisse, andere Browser über zwei Zeiger.
    const box = $('#noten');
    const svgs = () => box.querySelectorAll('svg');
    const vorschau = (f) => { for (const sv of svgs()) { sv.style.transformOrigin = '0 0'; sv.style.transform = `scale(${Math.max(0.4, Math.min(3, f))})`; } };
    const vorschauEnde = () => { for (const sv of svgs()) sv.style.transform = ''; };
    let geste = null;
    box.addEventListener('gesturestart', (e) => { e.preventDefault(); geste = { z0: Number(einst.notenZoom) || 1, f: 1 }; });
    box.addEventListener('gesturechange', (e) => { e.preventDefault(); if (!geste) return; geste.f = e.scale; vorschau(e.scale); });
    box.addEventListener('gestureend', (e) => {
      e.preventDefault();
      if (!geste) return;
      const g = geste; geste = null;
      vorschauEnde();
      zoomSetzen(g.z0 * (e.scale || g.f));
    });
    const finger = new Map();
    let zange = null;
    const abstand = () => { const [p, q] = [...finger.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
    box.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (finger.size === 2 && !geste) zange = { d0: Math.max(10, abstand()), z0: Number(einst.notenZoom) || 1, f: 1 };
    });
    box.addEventListener('pointermove', (e) => {
      if (!finger.has(e.pointerId)) return;
      finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (zange && finger.size >= 2 && !geste) { zange.f = abstand() / zange.d0; vorschau(zange.f); }
    });
    const fingerWeg = (e) => {
      finger.delete(e.pointerId);
      if (zange && finger.size < 2) {
        const z = zange; zange = null;
        vorschauEnde();
        if (Math.abs(z.f - 1) > 0.06) zoomSetzen(z.z0 * z.f);
      }
    };
    box.addEventListener('pointerup', fingerWeg);
    box.addEventListener('pointercancel', fingerWeg);

    // Leiste unter den Noten: ziehen = Größe ändern, antippen = zwei Zeilen
    const griff = $('#noten-griff');
    let zieht = null;
    const ziehbar = () => !(einst.ansicht === 'noten' && !istKino()) && !(istKino() && einst.kinoAnsicht === 'noten');
    griff.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.noten-zoom') || e.target.closest('.zeilen-knopf') || !ziehbar()) return;
      e.preventDefault();
      try { griff.setPointerCapture(e.pointerId); } catch (err) { /* ohne Capture */ }
      zieht = { y0: e.clientY, oben: box.getBoundingClientRect().top, gesamt: platzGesamt(), hoehe0: box.clientHeight, bewegt: false };
    });
    griff.addEventListener('pointermove', (e) => {
      if (!zieht) return;
      if (!zieht.bewegt && Math.abs(e.clientY - zieht.y0) < 6) return;
      if (!zieht.bewegt) { zieht.bewegt = true; griff.classList.add('zieht'); }
      anteilSetzen((e.clientY - zieht.oben) / zieht.gesamt, false);
    });
    const loslassen = () => {
      if (!zieht) return;
      const z = zieht; zieht = null;
      griff.classList.remove('zieht');
      if (!z.bewegt) { zweiZeilenUmschalten(); return; }
      zustand.zweiVorher = null; zweiKnopf(false);
      anteilSetzen(anteilJetzt(), true);
      // Notenbereich größer gezogen: Notengröße so anpassen, dass zwei ganze Zeilen passen
      if (box.clientHeight > z.hoehe0 + 20) requestAnimationFrame(() => zweiZeilenEinpassen(false));
    };
    griff.addEventListener('pointerup', loslassen);
    griff.addEventListener('pointercancel', () => { zieht = null; griff.classList.remove('zieht'); });
    griff.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === griff) { e.preventDefault(); zweiZeilenUmschalten(); return; }
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault(); e.stopPropagation();
      anteilSetzen(anteilJetzt() + (e.key === 'ArrowDown' ? 0.05 : -0.05), true);
    });
  }

  // ---------- Wasserfall ----------
  function ansicht(merken) {
    const w = spieler.wartetAuf();
    return {
      vorschau: Number(einst.vorschau) || 3,
      haende: haendeSichtbar(),
      finger: einst.fsWasserfall,
      beschriftung: einst.beschriftung,
      gedrueckt: merken ? zustand.gedrueckt : null,
      warten: merken && w ? w.tasten : null,
      schleife: merken ? spieler.schleife : null,
      design: { farbe: einst.farbe, form: einst.form, effekt: einst.effekt },
      tastatur: einst.tastatur,
      kanal: merken ? 'bildschirm' : 'video',
      merken,
    };
  }

  function zeichneWasserfall(jetzt) {
    const cv = $('#wasserfall');
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    wf.zeichne(ctx, 0, 0, w, h, { ...ansicht(true), jetzt, skala: w < 600 ? 0.85 : 1 });
  }

  function schleifeAnwenden() {
    const m = zustand.modell;
    const aktiv = $('#schleife-knopf').getAttribute('aria-pressed') === 'true';
    $('#schleife-felder').hidden = !aktiv;
    if (!m || !aktiv) { spieler.schleife = null; zustand.neuZeichnen = true; return; }
    let von = parseInt($('#von').value, 10) || 1, bis = parseInt($('#bis').value, 10) || von;
    if (bis < von) { bis = von; $('#bis').value = bis; }
    let a = m.takte.findIndex((t) => t.nr === von);
    if (a < 0) a = Math.max(0, Math.min(m.takte.length - 1, von - 1));
    let b = m.takte.findIndex((t, i) => i >= a && t.nr === bis);
    if (b < 0) b = Math.max(a, Math.min(m.takte.length - 1, a + (bis - von)));
    spieler.schleife = { start: m.takte[a].start, ende: m.takte[b].ende };
    const t = spieler.jetzt();
    if (t < spieler.schleife.start - 0.01 || t >= spieler.schleife.ende) springe(spieler.schleife.start);
    zustand.neuZeichnen = true;
  }

  function springe(t) {
    spieler.springe(t);
    zustand.neuZeichnen = true;
    cursorZu(schrittBei(Math.max(0, t)), false);
  }

  // Noten und Wasserfall sollen zusammen genau über die Wiedergabe-Leiste passen.
  function layout() {
    const transport = document.querySelector('.transport').offsetHeight;
    const karte = $('#noten-karte');
    const oben = (einst.ansicht === 'wasserfall' ? $('#wasserfall-karte') : karte).getBoundingClientRect().top + window.scrollY;
    const frei = Math.max(380, window.innerHeight - transport - oben - 12);
    document.documentElement.style.setProperty('--frei', frei + 'px');
    if (!$('#noten-hinweis').hidden) document.documentElement.style.setProperty('--hinweis-hoehe', $('#noten-karte').offsetHeight + 'px');
    zustand.neuZeichnen = true;
  }

  // ---------- Bildschirm-Schleife ----------
  function bild() {
    requestAnimationFrame(bild);
    const m = zustand.modell;
    if (!m) return;
    const jetzt = spieler.jetzt();
    const wartet = spieler.wartetAuf();
    if (spieler.spielt || zustand.neuZeichnen || wartet || wf.lebendig()) {
      if (einst.ansicht !== 'noten') zeichneWasserfall(jetzt);
      zustand.neuZeichnen = false;
    }
    if (m.typ === 'xml' && einst.ansicht !== 'wasserfall') {
      const z = schrittBei(Math.max(0, jetzt));
      if (z !== zustand.schritt) cursorZu(z, false);
    }
    if (!zustand.ziehen) $('#position').value = String(Math.round((Math.max(0, jetzt) / Math.max(0.1, m.dauer)) * 1000));
    const text = zeitText(jetzt) + ' / ' + zeitText(m.dauer);
    if (text !== zustand.letzteZeit) { $('#zeit').textContent = text; zustand.letzteZeit = text; }
    const takt = m.takte.length ? m.takte[spieler.taktBei(Math.max(0, jetzt))].nr : 1;
    const taktText = 'Takt ' + takt + (spieler.schleife ? ' · Wiederholung' : '');
    if ($('#takt-anzeige').textContent !== taktText) $('#takt-anzeige').textContent = taktText;
    if (document.body.classList.contains('kino')) {
      const kt = zeitText(jetzt) + ' / ' + zeitText(m.dauer);
      if ($('#kino-zeit').textContent !== kt) $('#kino-zeit').textContent = kt;
    }
    const hinweis = $('#warte-hinweis');
    if (wartet) {
      const namen = [...wartet.tasten].sort((a, b) => a - b).map((k) => KH.Wasserfall.tonName(k)).join(' + ');
      hinweis.textContent = 'Spiele: ' + namen;
      hinweis.hidden = false;
    } else if (!hinweis.hidden) hinweis.hidden = true;
  }

  function spielKnopf() {
    for (const k of [$('#spielen'), $('#kino-spielen')]) {
      k.classList.toggle('spielt', spieler.spielt);
      k.setAttribute('aria-label', spieler.spielt ? 'Pause' : 'Abspielen');
    }
    kinoLeisteZeigen();
  }

  // ---------- Vollbild ----------
  let kinoTimer = null;
  const istKino = () => document.body.classList.contains('kino');
  function kinoLeisteZeigen() {
    if (!istKino()) return;
    const l = $('#kino-leiste');
    l.classList.remove('weg');
    clearTimeout(kinoTimer);
    if (spieler.spielt) kinoTimer = setTimeout(() => l.classList.add('weg'), 2800);
  }
  // Nach dem Umschalten passt die Breite des Notenbilds oft nicht mehr
  function notenBreitePruefen() {
    requestAnimationFrame(() => {
      const m = zustand.modell;
      if (!m || m.typ !== 'xml') return;
      const box = $('#noten');
      if (box.clientWidth < 50) return;
      if (zustand.notenVeraltet || Math.abs(box.clientWidth - zustand.notenBreite) > 20) notenZeichnen();
      else { zustand.zeileOben = null; notenScrollen(); }
    });
  }
  const KINO_NAMEN = { wasserfall: 'Wasserfall', beides: 'Noten und Wasserfall', noten: 'Nur Noten' };
  function kinoNotenAnwenden() {
    const a = istMidi() ? 'wasserfall' : einst.kinoAnsicht;
    document.body.classList.toggle('kino-noten', a === 'beides');
    document.body.classList.toggle('kino-nur-noten', a === 'noten');
    const k = $('#kino-noten');
    k.setAttribute('aria-pressed', String(a !== 'wasserfall'));
    k.title = 'Ansicht: ' + KINO_NAMEN[a] + ' (tippen zum Wechseln)';
    if (istKino()) notenBreitePruefen();
    zustand.neuZeichnen = true;
  }
  const istMidi = () => !!zustand.modell && zustand.modell.typ !== 'xml';
  function kinoAn() {
    document.body.classList.add('kino');
    kinoNotenAnwenden();
    $('#kino-leiste').hidden = false;
    const el = document.documentElement;
    const anfrage = el.requestFullscreen || el.webkitRequestFullscreen;
    if (anfrage) { try { const p = anfrage.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ohne echtes Vollbild */ } }
    zustand.neuZeichnen = true;
    kinoLeisteZeigen();
  }
  function kinoAus() {
    document.body.classList.remove('kino');
    $('#kino-leiste').hidden = true;
    clearTimeout(kinoTimer);
    const voll = document.fullscreenElement || document.webkitFullscreenElement;
    const ende = document.exitFullscreen || document.webkitExitFullscreen;
    if (voll && ende) { try { const p = ende.call(document); if (p && p.catch) p.catch(() => {}); } catch (e) { /* schon beendet */ } }
    zustand.neuZeichnen = true;
    layout();
    notenBreitePruefen();
  }
  // ---------- Design ----------
  function designAnwenden() {
    const D = KH.Designs, pal = D.FARBEN[einst.farbe];
    const st = document.body.style;
    st.setProperty('--wf-hg', pal.hg);
    st.setProperty('--wf-licht', pal.licht);
    st.setProperty('--wf-hell', pal.lichtHell);
    const r = pal.regenbogen ? D.tupfer(einst.farbe) : pal.R.mitte;
    const l = pal.regenbogen ? D.tupfer(einst.farbe) : pal.L.mitte;
    st.setProperty('--rechts', r);
    st.setProperty('--links', l);
    document.body.classList.toggle('regenbogen', !!pal.regenbogen);
    $('#design-name').textContent = pal.name + ' · ' + D.FORMEN[einst.form].name;
    $('#design-tupfer').style.background = D.tupfer(einst.farbe);
    zustand.neuZeichnen = true;
  }

  const vorschauWf = new KH.Wasserfall();
  const musterWf = new KH.Wasserfall();
  let vorschauLauf = 0, vorschauStart = 0;
  const designJetzt = () => ({ farbe: einst.farbe, form: einst.form, effekt: einst.effekt });

  function designKnoepfeBauen() {
    const D = KH.Designs;
    if ($('#design-farben').childElementCount) return;
    vorschauWf.setModell(D.demo());
    musterWf.setModell(D.muster());
    musterWf.lo = 60; musterWf.hi = 67; // C bis G: wenige breite Tasten
    const knopf = (eltern, klasse, wert, teil, inhalt) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = klasse; b.dataset.wert = wert;
      b.setAttribute('role', 'radio');
      b.innerHTML = inhalt;
      b.addEventListener('click', () => designSetzen({ [teil]: wert }));
      $(eltern).append(b);
      return b;
    };
    for (const [id, p] of Object.entries(D.FARBEN)) {
      const b = knopf('#design-farben', 'farb-wahl', id, 'farbe', '<i class="tupfer"></i><span></span>');
      b.querySelector('i').style.background = D.tupfer(id);
      b.querySelector('span').textContent = p.name;
    }
    for (const [id, f] of Object.entries(D.FORMEN)) {
      const b = knopf('#design-formen', 'form-kachel', id, 'form', '<canvas aria-hidden="true"></canvas><span></span>');
      b.querySelector('span').textContent = f.name;
    }
    const zeichen = { funken: '✺', glitzer: '✦', perlen: '●', aus: '○' };
    for (const [id, e] of Object.entries(D.EFFEKTE)) {
      const b = knopf('#design-effekte', 'effekt-wahl', id, 'effekt', '<span aria-hidden="true"></span> ');
      b.firstChild.textContent = zeichen[id] || '';
      b.append(e.name);
    }
  }

  function designAuswahlZeigen() {
    designKnoepfeBauen();
    for (const [sel, key] of [['#design-farben', 'farbe'], ['#design-formen', 'form'], ['#design-effekte', 'effekt']]) {
      for (const b of document.querySelectorAll(sel + ' button')) b.setAttribute('aria-checked', String(b.dataset.wert === einst[key]));
    }
  }

  function designSetzen(teil) {
    Object.assign(einst, teil);
    einstSpeichern();
    designAnwenden();
    designAuswahlZeigen();
    if ('farbe' in teil) musterZeichnen();
  }

  const leinwand = (cv) => {
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  };
  const ALLE = { R: true, L: true, X: true };

  function musterZeichnen() {
    for (const k of document.querySelectorAll('.form-kachel')) {
      const l = leinwand(k.querySelector('canvas'));
      if (!l) continue;
      musterWf.zeichne(l.ctx, 0, 0, l.w, l.h, {
        jetzt: 1, vorschau: 2, haende: ALLE, finger: true, beschriftung: 'keine', tastatur: 'stueck',
        design: { farbe: einst.farbe, form: k.dataset.wert, effekt: 'aus' }, skala: 0.75, taktNummern: false,
      });
    }
  }

  function vorschauBild() {
    if (!$('#design-dialog').open) return;
    vorschauLauf = requestAnimationFrame(vorschauBild);
    const l = leinwand($('#design-vorschau'));
    if (!l) return;
    const t = (performance.now() - vorschauStart) / 1000;
    vorschauWf.zeichne(l.ctx, 0, 0, l.w, l.h, {
      jetzt: 1 + (t % 34), vorschau: 2.2, haende: ALLE, finger: true, beschriftung: 'keine', tastatur: 'stueck',
      design: designJetzt(), kanal: 'vorschau', skala: Math.max(0.7, Math.min(1, l.w / 560)), taktNummern: false,
    });
  }

  function designOeffnen() {
    const dlg = $('#design-dialog');
    if ($('#einstellungen').open) $('#einstellungen').close();
    designAuswahlZeigen();
    if (!dlg.open) dlg.showModal();
    musterZeichnen();
    vorschauStart = performance.now();
    cancelAnimationFrame(vorschauLauf);
    vorschauLauf = requestAnimationFrame(vorschauBild);
  }

  function designZufall() {
    const D = KH.Designs;
    const zufall = (liste, ohne) => { const l = liste.filter((x) => x !== ohne); return l[Math.floor(Math.random() * l.length)]; };
    designSetzen({
      farbe: zufall(Object.keys(D.FARBEN), einst.farbe),
      form: zufall(Object.keys(D.FORMEN), einst.form),
      effekt: zufall(['funken', 'glitzer', 'perlen'], einst.effekt),
    });
  }

  async function umschalten() {
    if (!zustand.modell) return;
    if (spieler.spielt) spieler.pause();
    else await spieler.play();
    spielKnopf();
    wachHalten(spieler.spielt);
    zustand.neuZeichnen = true;
  }
  spieler.beiEnde = () => { spielKnopf(); zustand.neuZeichnen = true; wachHalten(false); };
  spieler.beiUnterbrechung = () => { spielKnopf(); wachHalten(false); zustand.neuZeichnen = true; toast('Wiedergabe unterbrochen. Tippe auf ▶, um weiterzuspielen.'); };
  spieler.beiHaenger = (ok) => {
    spielKnopf(); wachHalten(spieler.spielt); zustand.neuZeichnen = true;
    if (!ok) toast('Der Ton ist hängen geblieben. Tippe noch einmal auf ▶, dann geht es an derselben Stelle weiter.', 6000);
  };
  spieler.beiKeinTon = () => toast('Der Ton ist gesperrt. Am iPad/iPhone Lautstärke und Stummschalter prüfen, dann noch einmal auf ▶ tippen.', 7000);

  // Bildschirm beim Abspielen anlassen (iPad dimmt sonst nach kurzer Zeit ab)
  let wachSperre = null;
  async function wachHalten(an) {
    try {
      if (an && !wachSperre && navigator.wakeLock && document.visibilityState === 'visible') {
        wachSperre = await navigator.wakeLock.request('screen');
        wachSperre.addEventListener('release', () => { wachSperre = null; });
      } else if (!an && wachSperre) { await wachSperre.release(); wachSperre = null; }
    } catch (e) { wachSperre = null; }
  }

  function haendeAnwenden() {
    spieler.hoeren = { R: einst.hoerR, L: einst.hoerL, X: einst.hoerX };
    spieler.metronom = einst.metronom;
    spieler.einzaehler = einst.einzaehler;
    spieler.neuPlanen();
    klang.setLautstaerke(Number(einst.lautstaerke));
    if ($('#warte').checked) spieler.setWarteModus(new Set(einst.haende === 'beide' ? ['R', 'L'] : [einst.haende]));
    else spieler.setWarteModus(null);
    zustand.neuZeichnen = true;
  }

  function ansichtAnwenden() {
    for (const b of document.querySelectorAll('.ansicht-wahl button')) b.setAttribute('aria-checked', String(b.dataset.ansicht === einst.ansicht));
    document.body.classList.toggle('nur-wasserfall', einst.ansicht === 'wasserfall');
    document.body.classList.toggle('nur-noten', einst.ansicht === 'noten');
    layout();
    zustand.neuZeichnen = true;
    if (einst.ansicht !== 'wasserfall' && zustand.modell && zustand.modell.typ === 'xml') {
      requestAnimationFrame(() => {
        if (zustand.notenVeraltet || Math.abs($('#noten').clientWidth - zustand.notenBreite) > 20) notenZeichnen();
      });
    }
  }

  // ---------- Bedienelemente ----------
  function verbinden() {
    const sel = $('#beispiel');
    for (const b of KH.BEISPIELE) {
      const o = document.createElement('option');
      o.value = b.id; o.textContent = b.titel + (b.komponist && b.komponist !== 'Übung' ? ' – ' + b.komponist : '');
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      const b = KH.BEISPIELE.find((x) => x.id === sel.value);
      if (b) ladeStueck({ art: 'xml', daten: b.xml, name: b.titel });
      sel.value = '';
    });
    // iPad/iPhone: Ist im Dateidialog eine Auswahl an Endungen vorgegeben, graut Safari
    // Dateien aus, deren Endung iOS nicht kennt (z. B. .mxl). Dort alle Dateien zulassen;
    // die Seite prüft die Datei danach selbst.
    const appleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
    if (appleTouch) $('#datei').removeAttribute('accept');
    $('#datei').addEventListener('change', (e) => { dateiOeffnen(e.target.files[0]); e.target.value = ''; });

    $('#spielen').addEventListener('click', umschalten);
    $('#kino-spielen').addEventListener('click', (e) => { e.stopPropagation(); umschalten(); });
    $('#vollbild-knopf').addEventListener('click', kinoAn);
    $('#design-knopf').addEventListener('click', designOeffnen);
    $('#design-oeffnen').addEventListener('click', designOeffnen);
    $('#kino-design').addEventListener('click', (e) => { e.stopPropagation(); designOeffnen(); });
    $('#kino-noten').addEventListener('click', (e) => {
      e.stopPropagation();
      const folge = ['wasserfall', 'beides', 'noten'];
      einst.kinoAnsicht = folge[(folge.indexOf(einst.kinoAnsicht) + 1) % folge.length];
      einstSpeichern(); kinoNotenAnwenden(); kinoLeisteZeigen();
      toast('Vollbild: ' + KINO_NAMEN[einst.kinoAnsicht], 1800);
    });
    // Im Vollbild auch über den Noten die Steuerung zeigen
    $('#noten-karte').addEventListener('pointermove', () => { if (istKino()) kinoLeisteZeigen(); });
    $('#noten').addEventListener('click', () => {
      if (!istKino()) return;
      const l = $('#kino-leiste');
      if (l.classList.contains('weg')) kinoLeisteZeigen(); else if (spieler.spielt) l.classList.add('weg');
    });
    // Ansicht direkt auf der Seite wählen
    for (const b of document.querySelectorAll('.ansicht-wahl button')) {
      b.addEventListener('click', () => {
        einst.ansicht = b.dataset.ansicht;
        $('#ansicht').value = einst.ansicht;
        einstSpeichern();
        ansichtAnwenden();
      });
    }
    $('#design-zufall').addEventListener('click', designZufall);
    $('#design-fertig').addEventListener('click', () => $('#design-dialog').close());
    $('#design-dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
    $('#design-dialog').addEventListener('close', () => { cancelAnimationFrame(vorschauLauf); kinoLeisteZeigen(); });
    window.addEventListener('resize', () => { if ($('#design-dialog').open) musterZeichnen(); });
    $('#kino-aus').addEventListener('click', (e) => { e.stopPropagation(); kinoAus(); });
    $('#kino-anfang').addEventListener('click', (e) => { e.stopPropagation(); springe(spieler.schleife ? spieler.schleife.start : 0); kinoLeisteZeigen(); });
    $('#kino-langsamer').addEventListener('click', (e) => { e.stopPropagation(); tempoSetzen(+$('#tempo').value - 10); kinoLeisteZeigen(); });
    $('#kino-schneller').addEventListener('click', (e) => { e.stopPropagation(); tempoSetzen(+$('#tempo').value + 10); kinoLeisteZeigen(); });
    const vollbildEnde = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && istKino()) kinoAus(); };
    document.addEventListener('fullscreenchange', vollbildEnde);
    document.addEventListener('webkitfullscreenchange', vollbildEnde);
    $('#wasserfall-karte').addEventListener('pointermove', () => { if (istKino()) kinoLeisteZeigen(); });
    $('#anfang').addEventListener('click', () => springe(spieler.schleife ? spieler.schleife.start : 0));
    const pos = $('#position');
    pos.addEventListener('pointerdown', () => { zustand.ziehen = true; });
    window.addEventListener('pointerup', () => { zustand.ziehen = false; });
    pos.addEventListener('input', () => { if (zustand.modell) springe((pos.value / 1000) * zustand.modell.dauer); });
    pos.addEventListener('change', () => { zustand.ziehen = false; });

    const tempo = $('#tempo');
    tempoSetzen = (v) => {
      v = Math.max(25, Math.min(150, Math.round(v / 5) * 5));
      tempo.value = v;
      $('#tempo-wert').textContent = v + ' %';
      $('#kino-tempo').textContent = v + ' %';
      spieler.setTempo(v / 100);
    };
    tempo.addEventListener('input', () => tempoSetzen(+tempo.value));

    $('#schleife-knopf').addEventListener('click', (e) => {
      const k = e.currentTarget;
      const an = k.getAttribute('aria-pressed') !== 'true';
      k.setAttribute('aria-pressed', String(an));
      if (an && zustand.modell) {
        const t = zustand.modell.takte[spieler.taktBei(Math.max(0, spieler.jetzt()))];
        if (t) { $('#von').value = t.nr; $('#bis').value = Math.min(t.nr + 3, Math.max(...zustand.modell.takte.map((x) => x.nr))); }
      }
      schleifeAnwenden();
    });
    $('#von').addEventListener('change', schleifeAnwenden);
    $('#bis').addEventListener('change', schleifeAnwenden);

    // Fingersatz durch Antippen ändern
    $('#wasserfall').addEventListener('click', (e) => {
      if (!zustand.modell) return;
      if (istKino()) {
        const l = $('#kino-leiste');
        if (l.classList.contains('weg')) kinoLeisteZeigen(); else if (spieler.spielt) l.classList.add('weg');
        return;
      }
      const r = e.currentTarget.getBoundingClientRect();
      const n = wf.treffer(e.clientX - r.left, e.clientY - r.top);
      if (!n) return;
      if (n.hand !== 'R' && n.hand !== 'L') return;
      if (spieler.spielt) { toast('Zum Ändern des Fingersatzes zuerst auf Pause drücken.'); return; }
      const neu = n.finger ? (n.finger % 5) + 1 : 1;
      for (const x of zustand.modell.noten) {
        if (x === n || (n.erste && x.erste === n.erste)) { x.fest = neu; x.eigen = true; }
      }
      eigeneSpeichern();
      fingersatzNeu();
      toast(`${handName(n.hand)}, ${KH.Wasserfall.tonName(n.midi)}: jetzt Finger ${neu}. Nochmals antippen für den nächsten Finger.`);
    });

    // Tastatur
    document.addEventListener('keydown', (e) => {
      if (!zustand.modell || e.ctrlKey || e.metaKey || e.altKey) return;
      const ziel = e.target;
      if (ziel.closest && ziel.closest('dialog[open]')) return;
      const feld = ziel.tagName === 'INPUT' && ziel.type !== 'range' && ziel.type !== 'checkbox';
      if (feld || ziel.tagName === 'SELECT' || ziel.tagName === 'TEXTAREA') return;
      const m = zustand.modell;
      if (e.key === 'Escape' && istKino()) { kinoAus(); return; }
      if (e.code === 'Space') { e.preventDefault(); umschalten(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const jetzt = Math.max(0, spieler.jetzt());
        let i = spieler.taktBei(jetzt);
        if (e.key === 'ArrowLeft') { if (jetzt - m.takte[i].start < 0.4) i = Math.max(0, i - 1); }
        else i = Math.min(m.takte.length - 1, i + 1);
        springe(m.takte[i].start);
      } else if (e.key === 'Home') { e.preventDefault(); springe(spieler.schleife ? spieler.schleife.start : 0); }
      else if (e.key === '+' || e.key === '=') tempoSetzen(+tempo.value + 5);
      else if (e.key === '-') tempoSetzen(+tempo.value - 5);
    });

    // Einstellungen
    const dlg = $('#einstellungen');
    $('#einstellungen-knopf').addEventListener('click', () => dlg.showModal());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    const binden = (id, schluessel, art, danach) => {
      const feld = $('#' + id);
      if (art === 'haken') feld.checked = !!einst[schluessel]; else feld.value = String(einst[schluessel]);
      feld.addEventListener(art === 'regler' ? 'input' : 'change', () => {
        einst[schluessel] = art === 'haken' ? feld.checked : art === 'regler' ? Number(feld.value) : feld.value;
        einstSpeichern();
        if (danach) danach();
        zustand.neuZeichnen = true;
      });
    };
    binden('ansicht', 'ansicht', 'wahl', ansichtAnwenden);
    binden('tastatur', 'tastatur', 'wahl');
    binden('haende', 'haende', 'wahl', haendeAnwenden);
    binden('vorschau', 'vorschau', 'wahl');
    binden('beschriftung', 'beschriftung', 'wahl');
    binden('hoer-r', 'hoerR', 'haken', haendeAnwenden);
    binden('hoer-l', 'hoerL', 'haken', haendeAnwenden);
    binden('hoer-x', 'hoerX', 'haken', haendeAnwenden);
    binden('metronom', 'metronom', 'haken', haendeAnwenden);
    binden('einzaehler', 'einzaehler', 'haken', haendeAnwenden);
    binden('lautstaerke', 'lautstaerke', 'regler', haendeAnwenden);
    binden('fs-noten', 'fsNoten', 'haken', notenZeichnen);
    binden('fs-wasserfall', 'fsWasserfall', 'haken');
    binden('handgroesse', 'handgroesse', 'wahl', () => { if (zustand.modell) fingersatzNeu(); });
    $('#fs-reset').addEventListener('click', () => {
      if (!zustand.modell) return;
      for (const n of zustand.modell.noten) { if (n.eigen) { n.eigen = false; n.fest = n.dateiFinger; } }
      eigeneSpeichern();
      fingersatzNeu();
      toast('Deine Fingersatz-Änderungen wurden gelöscht.');
    });

    // MIDI-Keyboard
    $('#midi-verbinden').addEventListener('click', midiVerbinden);
    $('#warte').addEventListener('change', haendeAnwenden);

    // Video
    videoVerbinden();

    // Datei ablegen
    let tiefe = 0;
    window.addEventListener('dragenter', (e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) { tiefe++; $('#ablage').hidden = false; } });
    window.addEventListener('dragleave', () => { tiefe = Math.max(0, tiefe - 1); if (!tiefe) $('#ablage').hidden = true; });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault(); tiefe = 0; $('#ablage').hidden = true;
      if (e.dataTransfer.files && e.dataTransfer.files[0]) dateiOeffnen(e.dataTransfer.files[0]);
    });

    // Größe
    let groessenTimer = null;
    window.addEventListener('resize', layout);
    new ResizeObserver(() => {
      zustand.neuZeichnen = true;
      clearTimeout(groessenTimer);
      groessenTimer = setTimeout(() => {
        if (zustand.modell && zustand.modell.typ === 'xml' && Math.abs($('#noten').clientWidth - zustand.notenBreite) > 20) notenZeichnen();
      }, 250);
    }).observe(document.querySelector('main'));
  }

  // ---------- MIDI-Eingabe ----------
  async function midiVerbinden() {
    const status = $('#midi-status');
    if (!navigator.requestMIDIAccess) { status.textContent = 'Dieser Browser unterstützt keine MIDI-Keyboards (Chrome oder Edge benutzen).'; return; }
    try {
      const zugang = await navigator.requestMIDIAccess();
      const anbinden = () => {
        const namen = [];
        zugang.inputs.forEach((eingang) => { eingang.onmidimessage = midiNachricht; namen.push(eingang.name); });
        status.textContent = namen.length ? 'Verbunden: ' + namen.join(', ') : 'Kein Keyboard gefunden. Per USB anschließen und einschalten.';
        $('#warte').disabled = !namen.length;
      };
      zugang.onstatechange = anbinden;
      anbinden();
    } catch (e) {
      status.textContent = 'Zugriff auf MIDI nicht erlaubt.';
    }
  }
  function midiNachricht(ev) {
    const [st, taste, staerke] = ev.data;
    const art = st & 0xf0;
    if (art === 0x90 && staerke > 0) {
      zustand.gedrueckt.add(taste);
      spieler.tasteGedrueckt(taste);
      if ($('#midi-hoeren').checked) { klang.entsperren(); klang.bereitMachen().then((ok) => { if (ok) klang.halte(taste, staerke / 127); }); }
    } else if (art === 0x80 || (art === 0x90 && staerke === 0)) {
      zustand.gedrueckt.delete(taste);
      klang.lasse(taste);
    }
    zustand.neuZeichnen = true;
  }

  // ---------- Video ----------
  function videoVerbinden() {
    const dlg = $('#video-dialog');
    const fmt = $('#v-format');
    for (const [id, f] of Object.entries(KH.Video.FORMATE)) {
      const o = document.createElement('option'); o.value = id; o.textContent = f.name; fmt.appendChild(o);
    }
    let laeuft = false, url = null;
    const info = () => {
      const m = zustand.modell;
      if (!m) return;
      const schleife = document.querySelector('input[name="v-bereich"]:checked').value === 'schleife' && spieler.schleife;
      const laenge = (schleife ? spieler.schleife.ende - spieler.schleife.start : m.dauer) / spieler.tempo;
      const typ = KH.Video.dateityp();
      $('#v-info').textContent = `Länge etwa ${zeitText(laenge + 2)} min bei ${Math.round(spieler.tempo * 100)} % Tempo` +
        (typ ? ` · Datei: ${typ.endung.toUpperCase()}` : '') + '. Die Aufnahme dauert so lange wie das Video.';
      $('#v-noten').disabled = m.typ !== 'xml';
      if (m.typ !== 'xml') $('#v-noten').checked = false;
    };
    $('#video-knopf').addEventListener('click', () => {
      if (!zustand.modell) return;
      if (spieler.spielt) { spieler.pause(); spielKnopf(); }
      const s = $('#v-bereich-schleife');
      s.disabled = !spieler.schleife;
      if (!spieler.schleife) document.querySelector('input[name="v-bereich"][value="ganz"]').checked = true;
      if (!KH.Video.dateityp()) $('#v-status').textContent = 'Dieser Browser kann keine Videos aufnehmen. Bitte Chrome, Edge oder Firefox am Computer benutzen.';
      info();
      dlg.showModal();
    });
    document.querySelectorAll('input[name="v-bereich"]').forEach((r) => r.addEventListener('change', info));
    dlg.addEventListener('close', () => { if (laeuft) video.abbrechen(); });
    $('#v-abbrechen').addEventListener('click', () => video.abbrechen());
    $('#v-start').addEventListener('click', async () => {
      const m = zustand.modell;
      if (!m || laeuft) return;
      klang.entsperren();
      laeuft = true;
      const status = $('#v-status'), fort = $('#v-fortschritt'), dl = $('#v-download');
      dl.hidden = true;
      if (url) { URL.revokeObjectURL(url); url = null; }
      $('#v-start').hidden = true; $('#v-abbrechen').hidden = false;
      fort.hidden = false; fort.value = 0;
      try {
        const mitNoten = $('#v-noten').checked && m.typ === 'xml';
        if (mitNoten) {
          status.textContent = 'Notenzeile wird vorbereitet …';
          await video.notenzeileVorbereiten(zustand.quelle, m, einst.fsNoten, $('#unsichtbar'));
        }
        const schleife = document.querySelector('input[name="v-bereich"]:checked').value === 'schleife' && spieler.schleife;
        status.textContent = 'Aufnahme läuft … Bitte diesen Tab geöffnet lassen.';
        const ergebnis = await video.aufnehmen({
          format: fmt.value, mitNoten, einzaehler: $('#v-einzaehler').checked,
          start: schleife ? spieler.schleife.start : 0, ende: schleife ? spieler.schleife.ende : m.dauer,
          buehne: $('#v-buehne'), modell: m, ansicht: () => ansicht(false),
          beiFortschritt: (a) => { fort.value = a; },
        });
        if (ergebnis) {
          url = URL.createObjectURL(ergebnis.blob);
          dl.href = url;
          const name = (m.titel || 'klavierhelfer').replace(/[^\wäöüÄÖÜß\- ]+/g, '').trim().replace(/\s+/g, '-');
          dl.download = name + '-klavierhelfer.' + ergebnis.endung;
          dl.hidden = false;
          status.textContent = `Fertig: ${(ergebnis.blob.size / 1048576).toFixed(1).replace('.', ',')} MB (${ergebnis.endung.toUpperCase()}).`;
        } else status.textContent = 'Aufnahme abgebrochen.';
      } catch (e) {
        console.error(e);
        status.textContent = 'Das Video konnte nicht erstellt werden: ' + (e.message || e);
      } finally {
        laeuft = false;
        $('#v-start').hidden = false; $('#v-abbrechen').hidden = true;
        fort.hidden = true;
        spielKnopf();
        zustand.neuZeichnen = true;
      }
    });
  }

  // ---------- Start ----------
  // Klänge sofort entpacken; den Ton bei der ersten Berührung freigeben (Safari verlangt eine Geste).
  klang.vorladen();
  const freigeben = () => {
    klang.entsperren();
    if (klang.laeuft) ['touchend', 'click', 'keydown'].forEach((t) => document.removeEventListener(t, freigeben, true));
  };
  ['touchend', 'click', 'keydown'].forEach((t) => document.addEventListener(t, freigeben, true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && spieler.spielt) wachHalten(true);
  });
  $('#ansicht').value = einst.ansicht;
  let tempoSetzen = () => {};
  document.body.append($('#kino-leiste')); // liegt über Noten und Wasserfall
  designAnwenden();
  anteilAnwenden();
  verbinden();
  notenbereichVerbinden();
  ansichtAnwenden();
  haendeAnwenden();
  requestAnimationFrame(bild);
  const start = KH.BEISPIELE.find((b) => b.id === 'ode-an-die-freude') || KH.BEISPIELE[0];
  ladeStueck({ art: 'xml', daten: start.xml, name: start.titel });
  window.KH.app = { zustand, spieler, klang, wf, video, ladeStueck, dateiOeffnen, einst, designSetzen, designOeffnen };
})();
