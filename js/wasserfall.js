// Zeichnet Klaviatur und fallende Noten mit Fingersatz auf eine Canvas-Fläche.
// Dieselbe Zeichenfunktion wird für die Seite und für das Video benutzt.
// Zwei Stile: "gold" (glühende goldene Balken mit Funken) und "farbig" (Hände blau/orange).
window.KH = window.KH || {};

KH.Wasserfall = (function () {
  const SCHWARZ = [1, 3, 6, 8, 10];
  const istSchwarz = (m) => SCHWARZ.includes(((m % 12) + 12) % 12);
  const VERSATZ = { 1: -0.08, 3: 0.08, 6: -0.1, 8: 0, 10: 0.1 };
  const NAMEN = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'B', 'H'];
  const FARBEN = {
    R: { weiss: '#4f8ef7', schwarz: '#2f6ee0', hell: '#9cc0ff', text: '#1f4fb0' },
    L: { weiss: '#f39c38', schwarz: '#d97a12', hell: '#ffc98c', text: '#9a4f00' },
    X: { weiss: '#8b93a7', schwarz: '#6c7489', hell: '#c3c8d4', text: '#454c5e' },
  };
  const GOLD = {
    R: { kante: '#cf7d12', mitte: '#ffd96e', hell: '#fff5cf', glut: '255,175,45', legende: '#ffd25e' },
    L: { kante: '#b25a0c', mitte: '#ffb84a', hell: '#ffe6b8', glut: '255,140,30', legende: '#f5a53a' },
    X: { kante: '#6b5838', mitte: '#c2a676', hell: '#efe0c0', glut: '200,160,90', legende: '#c2a676' },
  };
  // Weicher Glühpunkt für die Funken (einmal vorgezeichnet)
  let funkenBild = null;
  function glutpunkt() {
    if (funkenBild) return funkenBild;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,248,220,1)');
    g.addColorStop(0.2, 'rgba(255,205,110,0.9)');
    g.addColorStop(0.5, 'rgba(255,150,40,0.3)');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    funkenBild = c;
    return c;
  }
  const SCHRIFT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  class Wasserfall {
    constructor() { this.modell = null; this.lo = 48; this.hi = 84; this.cache = null; this.funken = new Map(); }

    static get FARBEN() { return FARBEN; }
    static get GOLD() { return GOLD; }
    static tonName(m) { return NAMEN[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }

    setModell(m) {
      this.modell = m;
      const midis = m.noten.map((n) => n.midi);
      let lo = midis.length ? Math.min(...midis) : 60, hi = midis.length ? Math.max(...midis) : 72;
      lo -= 2; hi += 2;
      while (hi - lo < 24) { lo--; hi++; }
      lo = Math.max(21, lo); hi = Math.min(108, hi);
      while (istSchwarz(lo) && lo > 21) lo--;
      while (istSchwarz(hi) && hi < 108) hi++;
      this.lo = lo; this.hi = hi;
      this.cache = null;
      this.funken.clear();
    }

    // Ganzes Klavier (88 Tasten) auf breiten Flächen, sonst nur der Bereich des Stücks.
    bereich(w, h, modus) {
      const voll = modus === 'voll' || (modus !== 'stueck' && w >= 700 && w / h >= 1.15);
      return voll ? [21, 108] : [this.lo, this.hi];
    }

    geometrie(w, h, modus, stil) {
      const [lo, hi] = this.bereich(w, h, modus);
      const key = w + 'x' + h + ':' + lo + '-' + hi + ':' + stil;
      if (this.cache && this.cache.key === key) return this.cache;
      const weisse = [];
      for (let m = lo; m <= hi; m++) if (!istSchwarz(m)) weisse.push(m);
      const ww = w / weisse.length;
      const tasten = new Map();
      weisse.forEach((m, i) => tasten.set(m, { x: i * ww, w: ww, schwarz: false }));
      const bw = ww * 0.6;
      for (let m = lo; m <= hi; m++) {
        if (!istSchwarz(m)) continue;
        const links = tasten.get(m - 1);
        if (!links) continue;
        const mitte = links.x + ww + VERSATZ[m % 12] * ww;
        tasten.set(m, { x: mitte - bw / 2, w: bw, schwarz: true });
      }
      const verhaeltnis = stil === 'gold' ? 5.4 : 4.6;
      const kh = Math.max(h * 0.12, Math.min(ww * verhaeltnis, h * 0.26));
      this.cache = { key, weisse, ww, tasten, kh, oben: h - kh, sh: kh * 0.63 };
      return this.cache;
    }

    // Läuft gerade etwas, das weiter gezeichnet werden muss (Funken)?
    lebendig() { for (const f of this.funken.values()) if (f.teile.length) return true; return false; }

    // opt: {jetzt, vorschau, haende:{R,L,X}, finger, beschriftung, gedrueckt, warten, schleife, skala, stil, tastatur, kanal, merken}
    zeichne(ctx, x0, y0, w, h, opt) {
      const stil = opt.stil === 'farbig' ? 'farbig' : 'gold';
      const gold = stil === 'gold';
      const g = this.geometrie(w, h, opt.tastatur, stil);
      const s = opt.skala || 1;
      const jetzt = opt.jetzt;
      const pps = g.oben / opt.vorschau;
      ctx.save();
      ctx.translate(x0, y0);
      ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();

      // Hintergrund
      ctx.fillStyle = gold ? '#050403' : '#0f1420';
      ctx.fillRect(0, 0, w, g.oben);
      if (!gold) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        for (const [, t] of g.tasten) if (t.schwarz) ctx.fillRect(t.x, 0, t.w, g.oben);
      }
      ctx.fillStyle = gold ? 'rgba(255,255,255,0.075)' : 'rgba(255,255,255,0.06)';
      for (const [m, t] of g.tasten) if (!t.schwarz && (m % 12 === 0 || (!gold && m % 12 === 5))) ctx.fillRect(Math.round(t.x), 0, 1, g.oben);

      // Takt- und Schlaglinien
      const m = this.modell;
      if (m) {
        ctx.font = `${Math.round(11 * s)}px ${SCHRIFT}`;
        ctx.textBaseline = 'bottom';
        for (const t of m.takte) {
          const y = g.oben - (t.start - jetzt) * pps;
          if (y < -20 || y > g.oben + 1) continue;
          ctx.fillStyle = gold ? 'rgba(255,200,130,0.07)' : 'rgba(255,255,255,0.16)';
          ctx.fillRect(0, Math.round(y), w, Math.max(1, s));
          ctx.fillStyle = gold ? 'rgba(255,205,150,0.32)' : 'rgba(255,255,255,0.45)';
          ctx.fillText(String(t.nr), 6 * s, y - 3 * s);
          if (!gold) {
            const schlag = (4 / t.nenner) * 60 / t.bpm;
            ctx.fillStyle = 'rgba(255,255,255,0.05)';
            for (let z = t.start + schlag; z < t.ende - 1e-3; z += schlag) {
              const yb = g.oben - (z - jetzt) * pps;
              if (yb > 0 && yb < g.oben) ctx.fillRect(0, Math.round(yb), w, 1);
            }
          }
        }
      }
      if (opt.schleife) {
        ctx.fillStyle = gold ? 'rgba(255,190,90,0.07)' : 'rgba(255,216,77,0.12)';
        const ya = g.oben - (opt.schleife.start - jetzt) * pps, yb = g.oben - (opt.schleife.ende - jetzt) * pps;
        ctx.fillRect(0, Math.max(0, yb), w, Math.min(g.oben, ya) - Math.max(0, yb));
      }

      // Fallende Noten
      const aktiv = new Map();
      const rechtecke = [];
      if (opt.merken) this.letzteRechtecke = rechtecke;
      if (m) {
        const sichtbar = [];
        for (const n of m.noten) {
          if (!opt.haende[n.hand]) continue;
          if (n.start > jetzt + opt.vorschau + 0.1) break;
          if (n.start + n.dur < jetzt - 0.05) continue;
          const t = g.tasten.get(n.midi);
          if (!t) continue;
          if (n.start <= jetzt + 0.005 && n.start + n.dur > jetzt) aktiv.set(n.midi, n);
          sichtbar.push(n);
        }
        sichtbar.sort((a, b) => (istSchwarz(a.midi) ? 1 : 0) - (istSchwarz(b.midi) ? 1 : 0));
        for (const n of sichtbar) {
          const t = g.tasten.get(n.midi);
          const unten = g.oben - (n.start - jetzt) * pps;
          const oben = unten - n.dur * pps + Math.min(3 * s, n.dur * pps * 0.2); // kleine Lücke zum nächsten Ton
          const yu = Math.min(unten, g.oben), yo = Math.max(oben, -10);
          if (yu <= yo) continue;
          const spielt = aktiv.get(n.midi) === n;
          let nx, nw;
          if (gold) { nw = t.schwarz ? t.w * 0.94 : t.w * 0.8; nx = t.x + (t.w - nw) / 2; }
          else { const rand = t.schwarz ? 1 : Math.max(1.5, t.w * 0.08); nx = t.x + rand; nw = t.w - 2 * rand; }
          const hh = yu - yo;
          if (gold) this.goldBalken(ctx, nx, yo, nw, hh, GOLD[n.hand] || GOLD.X, spielt, s);
          else {
            const farbe = FARBEN[n.hand] || FARBEN.X;
            ctx.fillStyle = spielt ? farbe.hell : (t.schwarz ? farbe.schwarz : farbe.weiss);
            rr(ctx, nx, yo, nw, hh, Math.min(6 * s, nw / 3));
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.35)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          rechtecke.push({ n, x: nx, y: yo, w: nw, h: hh });
          if (opt.finger && n.finger && unten > 0) {
            const r = Math.max(6 * s, Math.min(nw * 0.44, 13 * s));
            const cx = nx + nw / 2;
            let cy = yu - r - 3 * s;
            if (hh < 2 * r + 6 * s) cy = (yu + yo) / 2;
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = gold ? 'rgba(38,16,0,0.8)' : 'rgba(255,255,255,0.96)';
            ctx.fill();
            if (n.eigen) { ctx.lineWidth = 2.5 * s; ctx.strokeStyle = gold ? '#7fe3ff' : '#ffd84d'; ctx.stroke(); }
            ctx.fillStyle = gold ? '#ffe7ad' : (FARBEN[n.hand] || FARBEN.X).text;
            ctx.font = `700 ${Math.round(r * 1.25)}px ${SCHRIFT}`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(String(n.finger), cx, cy + r * 0.06);
            ctx.textAlign = 'left';
          }
        }
      }

      if (gold) this.lichtlinie(ctx, g, w, aktiv, s);
      this.klaviatur(ctx, g, w, h, aktiv, opt, gold, s);
      if (gold) this.funkenZeichnen(ctx, g, aktiv, jetzt, s, opt.kanal || 'bildschirm');
      ctx.restore();
    }

    goldBalken(ctx, x, y, w, h, f, spielt, s) {
      const r = Math.min(5 * s, w / 2.4, h / 2);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${f.glut},${spielt ? 0.16 : 0.08})`;
      rr(ctx, x - 6 * s, y - 6 * s, w + 12 * s, h + 12 * s, r + 6 * s); ctx.fill();
      ctx.fillStyle = `rgba(${f.glut},${spielt ? 0.22 : 0.12})`;
      rr(ctx, x - 2.5 * s, y - 2.5 * s, w + 5 * s, h + 5 * s, r + 2.5 * s); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      const gr = ctx.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, f.kante);
      gr.addColorStop(0.5, spielt ? f.hell : f.mitte);
      gr.addColorStop(1, f.kante);
      ctx.fillStyle = gr;
      rr(ctx, x, y, w, h, r); ctx.fill();
      // heller Kern wie bei Glas
      if (h > 6 * s) {
        ctx.fillStyle = spielt ? 'rgba(255,252,235,0.55)' : 'rgba(255,245,210,0.32)';
        rr(ctx, x + w * 0.36, y + 3 * s, w * 0.28, h - 6 * s, w * 0.14); ctx.fill();
      }
    }

    lichtlinie(ctx, g, w, aktiv, s) {
      const y = g.oben;
      ctx.globalCompositeOperation = 'lighter';
      const band = ctx.createLinearGradient(0, y - 22 * s, 0, y);
      band.addColorStop(0, 'rgba(255,130,30,0)');
      band.addColorStop(0.75, 'rgba(255,140,35,0.14)');
      band.addColorStop(1, 'rgba(255,170,70,0.55)');
      ctx.fillStyle = band;
      ctx.fillRect(0, y - 22 * s, w, 22 * s);
      // flackernde Glut entlang der Linie
      const t = performance.now() / 1000;
      ctx.fillStyle = 'rgba(255,190,90,0.5)';
      for (let x = 0; x < w; x += 5 * s) {
        const a = 0.5 + 0.5 * Math.sin(x * 0.071 + t * 5.3) * Math.sin(x * 0.023 - t * 2.1);
        const hh = (1 + 3 * a) * s;
        ctx.globalAlpha = 0.25 + 0.5 * a;
        ctx.fillRect(x, y - hh - 1 * s, 3 * s, hh);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,175,70,0.95)';
      ctx.fillRect(0, y - 2 * s, w, 2 * s);
      // Lichtkegel an den gespielten Tasten
      for (const [mm] of aktiv) {
        const k = g.tasten.get(mm);
        if (!k) continue;
        const cx = k.x + k.w / 2;
        const rad = Math.max(34 * s, k.w * 2.4);
        const rg = ctx.createRadialGradient(cx, y, 0, cx, y, rad);
        rg.addColorStop(0, 'rgba(255,215,140,0.75)');
        rg.addColorStop(0.25, 'rgba(255,160,50,0.35)');
        rg.addColorStop(1, 'rgba(255,120,20,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(cx - rad, y - rad, rad * 2, rad * 1.4);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    klaviatur(ctx, g, w, h, aktiv, opt, gold, s) {
      const kOben = g.oben;
      if (!gold) { ctx.fillStyle = '#7a1b26'; ctx.fillRect(0, kOben - 3 * s, w, 3 * s); }
      for (const mm of g.weisse) {
        const t = g.tasten.get(mm);
        const n = aktiv.get(mm);
        const gr = ctx.createLinearGradient(0, kOben, 0, h);
        if (n && gold) { gr.addColorStop(0, '#ffe2a2'); gr.addColorStop(0.5, '#ffc062'); gr.addColorStop(1, '#f39a34'); }
        else if (n) { const f = FARBEN[n.hand] || FARBEN.X; gr.addColorStop(0, f.hell); gr.addColorStop(1, f.weiss); }
        else if (opt.gedrueckt && opt.gedrueckt.has(mm)) { gr.addColorStop(0, '#d9ccff'); gr.addColorStop(1, '#a78bfa'); }
        else if (gold) { gr.addColorStop(0, '#d8d6d0'); gr.addColorStop(0.08, '#f4f3ef'); gr.addColorStop(0.85, '#e9e7e1'); gr.addColorStop(1, '#c9c6be'); }
        else { gr.addColorStop(0, '#fbfbf9'); gr.addColorStop(0.85, '#eeeeea'); gr.addColorStop(1, '#d9d9d3'); }
        ctx.fillStyle = gr;
        ctx.fillRect(t.x, kOben, t.w, g.kh);
        ctx.fillStyle = gold ? 'rgba(20,20,20,0.55)' : '#9aa0ab';
        ctx.fillRect(Math.round(t.x), kOben, 1, g.kh);
      }
      for (const [mm, t] of g.tasten) {
        if (!t.schwarz) continue;
        const n = aktiv.get(mm);
        const gr = ctx.createLinearGradient(0, kOben, 0, kOben + g.sh);
        if (n && gold) { gr.addColorStop(0, '#7a3c08'); gr.addColorStop(1, '#ffb04a'); }
        else if (n) { const f = FARBEN[n.hand] || FARBEN.X; gr.addColorStop(0, f.schwarz); gr.addColorStop(1, f.weiss); }
        else if (opt.gedrueckt && opt.gedrueckt.has(mm)) { gr.addColorStop(0, '#6d4fd6'); gr.addColorStop(1, '#a78bfa'); }
        else if (gold) { gr.addColorStop(0, '#050505'); gr.addColorStop(0.8, '#1d1d1d'); gr.addColorStop(1, '#3a3a3a'); }
        else { gr.addColorStop(0, '#14171d'); gr.addColorStop(1, '#3a3f4a'); }
        ctx.fillStyle = gr;
        rr(ctx, t.x, kOben - 1, t.w, g.sh, 2 * s);
        ctx.fill();
        if (gold && !n) {
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(t.x + t.w * 0.18, kOben + 2 * s, Math.max(1, t.w * 0.12), g.sh * 0.78);
        }
      }
      if (opt.warten) {
        const puls = 0.55 + 0.45 * Math.sin(performance.now() / 160);
        ctx.lineWidth = 3 * s;
        ctx.strokeStyle = `rgba(52,211,153,${puls})`;
        for (const mm of opt.warten) {
          const t = g.tasten.get(mm);
          if (!t) continue;
          ctx.strokeRect(t.x + 2, kOben + 2, t.w - 4, (t.schwarz ? g.sh : g.kh) - 4);
        }
      }
      if (opt.beschriftung && opt.beschriftung !== 'keine') {
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        const fs = Math.max(8, Math.min(g.ww * 0.38, 13 * s));
        ctx.font = `600 ${Math.round(fs)}px ${SCHRIFT}`;
        for (const mm of g.weisse) {
          if (opt.beschriftung === 'c' && mm % 12 !== 0) continue;
          const t = g.tasten.get(mm);
          ctx.fillStyle = mm === 60 ? '#c0392b' : '#6b7280';
          const name = mm % 12 === 0 ? Wasserfall.tonName(mm) : NAMEN[mm % 12];
          ctx.fillText(name, t.x + t.w / 2, h - 4 * s);
        }
        ctx.textAlign = 'left';
      }
      if (opt.finger) {
        for (const [mm, n] of aktiv) {
          if (!n.finger) continue;
          const t = g.tasten.get(mm);
          const r = Math.max(6 * s, Math.min(t.w * 0.44, 15 * s));
          const cx = t.x + t.w / 2;
          const cy = t.schwarz ? kOben + g.sh - r - 4 * s : kOben + g.kh * 0.64;
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = gold ? 'rgba(60,24,0,0.85)' : (FARBEN[n.hand] || FARBEN.X).text;
          ctx.fill();
          ctx.fillStyle = gold ? '#ffe7ad' : '#fff';
          ctx.font = `700 ${Math.round(r * 1.3)}px ${SCHRIFT}`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(n.finger), cx, cy + r * 0.06);
          ctx.textAlign = 'left';
        }
      }
    }

    // Funken, die beim Anschlag aus der Lichtlinie aufsteigen
    funkenZeichnen(ctx, g, aktiv, jetzt, s, kanal) {
      let f = this.funken.get(kanal);
      if (!f) { f = { teile: [], zeit: null, letztesJetzt: null, aktiv: new Set() }; this.funken.set(kanal, f); }
      const uhr = performance.now() / 1000;
      const dt = f.zeit === null ? 0 : Math.min(0.05, Math.max(0, uhr - f.zeit));
      f.zeit = uhr;
      if (f.letztesJetzt !== null && Math.abs(jetzt - f.letztesJetzt) > 0.6) { f.teile.length = 0; f.aktiv.clear(); }
      const laeuft = f.letztesJetzt !== null && jetzt > f.letztesJetzt + 1e-4;
      f.letztesJetzt = jetzt;
      const y = g.oben - 2 * s;
      const neuAktiv = new Set();
      for (const [mm, n] of aktiv) {
        const k = g.tasten.get(mm);
        if (!k) continue;
        neuAktiv.add(n);
        if (!laeuft) continue;
        const anzahl = (f.aktiv.has(n) ? 0 : 14) + 34 * Math.exp(-(jetzt - n.start) * 1.3) * dt;
        let ganz = Math.floor(anzahl);
        if (Math.random() < anzahl - ganz) ganz++;
        for (let i = 0; i < ganz && f.teile.length < 800; i++) {
          const gross = Math.random() < 0.18;
          f.teile.push({
            x: k.x + k.w * (0.15 + Math.random() * 0.7),
            y: y - Math.random() * 4 * s,
            vx: (Math.random() - 0.5) * 46 * s,
            vy: -(40 + Math.random() * 190) * s,
            leben: 1,
            dauer: 0.55 + Math.random() * 0.9,
            r: (gross ? 1.6 + Math.random() * 2.2 : 0.6 + Math.random() * 1.1) * s,
            gruen: 150 + Math.floor(Math.random() * 80),
            hell: gross ? 0.4 : 0.9,
          });
        }
      }
      f.aktiv = neuAktiv;
      ctx.globalCompositeOperation = 'lighter';
      const bild = glutpunkt();
      const rest = [];
      for (const p of f.teile) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 1 - 1.4 * dt; p.vy *= 1 - 0.9 * dt;
        p.x += Math.sin((p.y + p.r * 50) * 0.05) * 6 * s * dt;
        p.leben -= dt / p.dauer;
        if (p.leben <= 0 || p.y < -10) continue;
        rest.push(p);
        ctx.globalAlpha = Math.max(0, Math.min(1, Math.pow(p.leben, 1.4) * p.hell));
        const d = p.r * 4.5;
        ctx.drawImage(bild, p.x - d / 2, p.y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
      f.teile = rest;
      ctx.globalCompositeOperation = 'source-over';
    }

    // Welche Note liegt unter dem Punkt (in Zeichenkoordinaten)?
    treffer(px, py) {
      const r = this.letzteRechtecke || [];
      for (let i = r.length - 1; i >= 0; i--) {
        const q = r[i];
        if (px >= q.x - 3 && px <= q.x + q.w + 3 && py >= q.y - 3 && py <= q.y + q.h + 3) return q.n;
      }
      return null;
    }
  }
  return Wasserfall;
})();
