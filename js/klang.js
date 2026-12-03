// Klavierklang im Browser (Web Audio): echte Flügel-Samples, bei Bedarf ein einfacher Ersatzklang.
// Alles läuft über einen gemeinsamen Ausgang, den auch die Video-Aufnahme mitschneidet.
window.KH = window.KH || {};

// Winzige stille WAV-Datei: hält auf älteren iPads/iPhones die Audio-Sitzung auf "Wiedergabe",
// damit Töne auch bei eingeschaltetem Stummschalter zu hören sind.
const KH_STILLE = 'data:audio/wav;base64,UklGRvQHAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YdAHAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

KH.Klang = class Klang {
  constructor() {
    this.ctx = null;
    this.samples = new Map();
    this.sampleTasten = [];
    this.aktiv = new Set();
    this.lautstaerke = 0.8;
    this.puffer = null;
    this.gehalten = new Map();
    this.stille = null;
    this.beiStatus = null;
  }

  kontext() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { this.ctx = new AC(); }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.lautstaerke;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.25;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.aufnahme = ctx.createMediaStreamDestination ? ctx.createMediaStreamDestination() : null;
    if (this.aufnahme) comp.connect(this.aufnahme);
    ctx.onstatechange = () => { if (this.beiStatus) this.beiStatus(ctx.state); };
    return ctx;
  }

  // Muss direkt (ohne await davor) in einem Tipp-, Klick- oder Tasten-Ereignis aufgerufen werden.
  // Nur dann geben Safari auf iPad/iPhone und Chrome den Ton frei.
  entsperren() {
    if (this.haengt && this.ctx) {
      const alt = this.ctx;
      this.ctx = null; this.aktiv.clear(); this.gehalten.clear();
      alt.onstatechange = null;
      try { const p = alt.close(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* schon zu */ }
    }
    this.haengt = false;
    const ctx = this.kontext();
    if (!ctx) return;
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* älterer Browser */ }
    if (ctx.state !== 'running') { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* weiter */ } }
    try {
      const b = ctx.createBuffer(1, 1, 22050);
      const q = ctx.createBufferSource();
      q.buffer = b; q.connect(ctx.destination); q.start(0);
    } catch (e) { /* weiter */ }
    const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (apple && !navigator.audioSession && !this.stille) {
      try {
        const a = new Audio(KH_STILLE);
        a.setAttribute('playsinline', '');
        a.setAttribute('x-webkit-airplay', 'deny');
        a.loop = true;
        const p = a.play();
        if (p && p.catch) p.catch(() => {});
        this.stille = a;
      } catch (e) { /* weiter */ }
    }
    this.vorladen();
  }

  // Klänge schon beim Laden der Seite entpacken (braucht keine Freigabe).
  vorladen() {
    if (this.puffer) return this.puffer;
    this.puffer = (async () => {
      const quelle = KH.KLAVIER_SAMPLES || {};
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      let dekoder = null;
      try { dekoder = OAC ? new OAC(1, 1, 44100) : null; } catch (e) { dekoder = null; }
      const entpacke = (ziel, daten) => new Promise((ok, fehler) => {
        const r = ziel.decodeAudioData(daten, ok, fehler);
        if (r && r.then) r.then(ok, fehler);
      });
      await Promise.all(Object.entries(quelle).map(async ([taste, b64]) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        try {
          this.samples.set(Number(taste), await entpacke(dekoder || this.kontext(), bytes.buffer.slice(0)));
        } catch (e) {
          try { this.samples.set(Number(taste), await entpacke(this.kontext(), bytes.buffer.slice(0))); } catch (e2) { /* Ersatzklang */ }
        }
      }));
      this.sampleTasten = [...this.samples.keys()].sort((a, b) => a - b);
    })();
    return this.puffer;
  }

  // Nach entsperren(): Klänge fertig laden und kurz warten, bis der Ton wirklich läuft.
  async bereitMachen() {
    const ctx = this.kontext();
    await this.vorladen();
    if (!ctx) return false;
    if (ctx.state !== 'running') {
      try { await Promise.race([ctx.resume(), new Promise((ok) => setTimeout(ok, 700))]); } catch (e) { /* weiter */ }
    }
    if (ctx.state !== 'running') {
      await new Promise((ok) => {
        const fertig = () => { ctx.removeEventListener('statechange', pruefe); ok(); };
        const pruefe = () => { if (ctx.state === 'running') fertig(); };
        ctx.addEventListener('statechange', pruefe);
        setTimeout(fertig, 500);
      });
    }
    return ctx.state === 'running';
  }

  init() { this.entsperren(); return this.bereitMachen(); }

  // Wenn die Audio-Uhr stehen bleibt (iOS nach Unterbrechungen): Ton komplett neu aufbauen.
  // Die entpackten Klänge bleiben erhalten, sie gehören keinem bestimmten Kontext.
  async neuStarten() {
    const alt = this.ctx;
    this.ctx = null;
    this.aktiv.clear();
    this.gehalten.clear();
    if (alt) { alt.onstatechange = null; try { const p = alt.close(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* schon zu */ } }
    const ctx = this.kontext();
    if (!ctx) return false;
    try { await Promise.race([ctx.resume(), new Promise((ok) => setTimeout(ok, 600))]); } catch (e) { /* weiter */ }
    if (ctx.state !== 'running') return false;
    const t0 = ctx.currentTime;
    await new Promise((ok) => setTimeout(ok, 250));
    return ctx.currentTime > t0;
  }

  get laeuft() { return !!this.ctx && this.ctx.state === 'running'; }

  async resume() { if (this.ctx && this.ctx.state !== 'running') await this.ctx.resume(); }
  get zeit() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; }

  setLautstaerke(v) {
    this.lautstaerke = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  quelle(midi, wann, g) {
    const ctx = this.ctx;
    if (this.sampleTasten.length) {
      let best = this.sampleTasten[0];
      for (const k of this.sampleTasten) if (Math.abs(k - midi) < Math.abs(best - midi)) best = k;
      const src = ctx.createBufferSource();
      src.buffer = this.samples.get(best);
      src.playbackRate.value = Math.pow(2, (midi - best) / 12);
      src.connect(g);
      return src;
    }
    // Ersatzklang: Grundton plus Obertöne mit Abklingen
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const mix = ctx.createGain();
    mix.gain.setValueAtTime(1, wann);
    mix.gain.exponentialRampToValueAtTime(0.25, wann + 1.5);
    mix.connect(g);
    const oscs = [[1, 0.6, 'triangle'], [2, 0.18, 'sine'], [3, 0.06, 'sine']].map(([n, a, typ]) => {
      const o = ctx.createOscillator(); o.type = typ; o.frequency.value = f * n;
      const og = ctx.createGain(); og.gain.value = a; o.connect(og); og.connect(mix);
      return o;
    });
    return {
      start: (t) => oscs.forEach((o) => o.start(t)),
      stop: (t) => oscs.forEach((o) => o.stop(t)),
      set onended(fn) { oscs[0].onended = fn; },
    };
  }

  ton(midi, wann, dauer, staerke = 0.72, info = null) {
    const ctx = this.ctx;
    if (!ctx) return null;
    wann = Math.max(wann, ctx.currentTime);
    const g = ctx.createGain();
    const v = Math.max(0.05, Math.min(1, staerke));
    const amp = 0.15 + 0.75 * v * v;
    g.gain.setValueAtTime(0, wann);
    g.gain.linearRampToValueAtTime(amp, wann + 0.004);
    const src = this.quelle(midi, wann, g);
    g.connect(this.master);
    const ende = wann + Math.max(0.05, dauer);
    const ausklang = midi < 48 ? 0.32 : midi < 72 ? 0.22 : 0.14;
    g.gain.setTargetAtTime(0, ende, ausklang / 3);
    src.start(wann);
    src.stop(ende + ausklang * 2 + 0.05);
    const h = { src, g, wann, info };
    this.aktiv.add(h);
    src.onended = () => { this.aktiv.delete(h); try { g.disconnect(); } catch (e) { /* schon getrennt */ } };
    return h;
  }

  // Für ein angeschlossenes MIDI-Keyboard: Ton so lange halten, bis die Taste losgelassen wird.
  halte(midi, staerke) {
    if (!this.ctx) return;
    this.lasse(midi);
    const h = this.ton(midi, this.ctx.currentTime, 8, staerke);
    if (h) this.gehalten.set(midi, h);
  }

  lasse(midi) {
    const h = this.gehalten.get(midi);
    if (!h) return;
    this.gehalten.delete(midi);
    const t = this.ctx.currentTime;
    try { h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(0, t, 0.08); h.src.stop(t + 0.5); } catch (e) { /* schon beendet */ }
  }

  klick(wann, betont, info = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    wann = Math.max(wann, ctx.currentTime);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = betont ? 1760 : 1175;
    g.gain.setValueAtTime(0, wann);
    g.gain.linearRampToValueAtTime(betont ? 0.22 : 0.13, wann + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0008, wann + 0.05);
    o.connect(g); g.connect(this.master);
    o.start(wann); o.stop(wann + 0.06);
    const h = { src: o, g, wann, info };
    this.aktiv.add(h);
    o.onended = () => { this.aktiv.delete(h); try { g.disconnect(); } catch (e) { /* schon getrennt */ } };
  }

  // Alles, was erst nach "ab" beginnen würde, wieder absagen (z. B. nach Tempo-Änderung).
  // Liefert die kleinste abgesagte Noten- und Schlagnummer, damit neu geplant werden kann.
  kuenftigeAus(ab) {
    const erg = { note: Infinity, schlag: Infinity };
    if (!this.ctx) return erg;
    const gehalten = new Set(this.gehalten.values());
    for (const h of [...this.aktiv]) {
      if (!h.info || gehalten.has(h) || !(h.wann > ab)) continue;
      try { h.src.stop(); } catch (e) { /* schon gestoppt */ }
      try { h.g.disconnect(); } catch (e) { /* schon getrennt */ }
      this.aktiv.delete(h);
      if (h.info && h.info.note != null) erg.note = Math.min(erg.note, h.info.note);
      if (h.info && h.info.schlag != null) erg.schlag = Math.min(erg.schlag, h.info.schlag);
    }
    return erg;
  }

  allesAus(zeitkonstante = 0.03) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const h of this.aktiv) {
      if ([...this.gehalten.values()].includes(h)) continue;
      try { h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(0, t, zeitkonstante); h.src.stop(t + 0.25); } catch (e) { /* schon beendet */ }
    }
  }
};
