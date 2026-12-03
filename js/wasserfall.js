// Zeichnet Klaviatur und fallende Noten mit Fingersatz auf eine Canvas-Fläche.
// Dieselbe Zeichenfunktion wird für die Seite, die Design-Vorschau und das Video benutzt.
// Aussehen: opt.design = {farbe, form, effekt} (siehe designs.js).
window.KH = window.KH || {};

KH.Wasserfall = (function () {
  const SCHWARZ = [1, 3, 6, 8, 10];
  const istSchwarz = (m) => SCHWARZ.includes(((m % 12) + 12) % 12);
  const VERSATZ = { 1: -0.08, 3: 0.08, 6: -0.1, 8: 0, 10: 0.1 };
  const NAMEN = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'B', 'H'];
  const SCHRIFT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const D = () => KH.Designs;

  // Weiche Glühpunkte für die Teilchen, je Farbe einmal vorgezeichnet
  const punkte = new Map();
  function glutpunkt(rgb) {
    let c = punkte.get(rgb);
    if (c) return c;
    const f = rgb.split(',').map(Number);
    const zu = (t) => f.map((v) => Math.round(v + (255 - v) * t)).join(',');
    c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, `rgba(${zu(0.86)},1)`);
    g.addColorStop(0.2, `rgba(${zu(0.38)},0.9)`);
    g.addColorStop(0.5, `rgba(${rgb},0.3)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    punkte.set(rgb, c);
    return c;
  }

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

  // Alte gespeicherte Einstellung "stil" weiter verstehen
  function designAus(opt) {
    if (opt.design) return D().auswahl(opt.design);
    if (opt.stil === 'farbig') return { farbe: 'haende', form: 'flach', effekt: 'aus' };
    return D().auswahl({});
  }

  class Wasserfall {
    constructor() { this.modell = null; this.lo = 48; this.hi = 84; this.cache = null; this.funken = new Map(); }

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

    geometrie(w, h, modus, flach) {
      const [lo, hi] = this.bereich(w, h, modus);
      const key = w + 'x' + h + ':' + lo + '-' + hi + ':' + flach;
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
      // Klaviatur nicht zu hoch: bei wenig Platz bleibt mehr Raum für die fallenden Noten
      const kh = Math.max(h * 0.1, Math.min(ww * (flach ? 4.4 : 5), h * (h < 340 ? 0.2 : 0.24)));
      this.cache = { key, weisse, ww, tasten, kh, oben: h - kh, sh: kh * 0.63 };
      return this.cache;
    }

    // Läuft gerade etwas, das weiter gezeichnet werden muss (Teilchen)?
    lebendig(kanal = 'bildschirm') { const f = this.funken.get(kanal); return !!(f && f.teile.length); }

    // opt: {jetzt, vorschau, haende:{R,L,X}, finger, beschriftung, gedrueckt, warten, schleife, skala, design, tastatur, kanal, merken}
    zeichne(ctx, x0, y0, w, h, opt) {
      const d = designAus(opt);
      const pal = D().FARBEN[d.farbe];
      const form = d.form;
      const flach = form === 'flach';
      const g = this.geometrie(w, h, opt.tastatur, flach);
      const s = opt.skala || 1;
      const jetzt = opt.jetzt;
      const pps = g.oben / opt.vorschau;
      ctx.save();
      ctx.translate(x0, y0);
      ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();

      // Hintergrund
      ctx.fillStyle = pal.hg;
      ctx.fillRect(0, 0, w, g.oben);
      if (flach) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        for (const [, t] of g.tasten) if (t.schwarz) ctx.fillRect(t.x, 0, t.w, g.oben);
      } else {
        const dunst = ctx.createLinearGradient(0, g.oben * 0.45, 0, g.oben);
        dunst.addColorStop(0, `rgba(${pal.licht},0)`);
        dunst.addColorStop(1, `rgba(${pal.licht},0.07)`);
        ctx.fillStyle = dunst;
        ctx.fillRect(0, g.oben * 0.45, w, g.oben * 0.55);
      }
      ctx.fillStyle = `rgba(${pal.linie},${flach ? 0.07 : 0.075})`;
      for (const [m, t] of g.tasten) if (!t.schwarz && (m % 12 === 0 || (flach && m % 12 === 5))) ctx.fillRect(Math.round(t.x), 0, 1, g.oben);

      // Takt- und Schlaglinien
      const m = this.modell;
      if (m) {
        ctx.font = `${Math.round(11 * s)}px ${SCHRIFT}`;
        ctx.textBaseline = 'bottom';
        for (const t of m.takte) {
          const y = g.oben - (t.start - jetzt) * pps;
          if (y < -20 || y > g.oben + 1) continue;
          ctx.fillStyle = `rgba(${pal.linie},${flach ? 0.16 : 0.07})`;
          ctx.fillRect(0, Math.round(y), w, Math.max(1, s));
          if (opt.taktNummern !== false) {
            ctx.fillStyle = `rgba(${pal.linie},${flach ? 0.45 : 0.32})`;
            ctx.fillText(String(t.nr), 6 * s, y - 3 * s);
          }
          if (flach) {
            const schlag = (4 / t.nenner) * 60 / t.bpm;
            ctx.fillStyle = `rgba(${pal.linie},0.05)`;
            for (let z = t.start + schlag; z < t.ende - 1e-3; z += schlag) {
              const yb = g.oben - (z - jetzt) * pps;
              if (yb > 0 && yb < g.oben) ctx.fillRect(0, Math.round(yb), w, 1);
            }
          }
        }
      }
      if (opt.schleife) {
        ctx.fillStyle = `rgba(${pal.licht},${flach ? 0.12 : 0.07})`;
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
        const breite = form === 'kapsel' || form === 'neon' || form === 'rahmen' ? 0.78 : 0.8;
        for (const n of sichtbar) {
          const t = g.tasten.get(n.midi);
          const unten = g.oben - (n.start - jetzt) * pps;
          const oben = unten - n.dur * pps + Math.min(3 * s, n.dur * pps * 0.2); // kleine Lücke zum nächsten Ton
          const yu = Math.min(unten, g.oben), yo = Math.max(oben, -10);
          if (yu <= yo) continue;
          const spielt = aktiv.get(n.midi) === n;
          const f = D().farbeFuer(pal, n);
          let nx, nw;
          if (flach) { const rand = t.schwarz ? 1 : Math.max(1.5, t.w * 0.08); nx = t.x + rand; nw = t.w - 2 * rand; }
          else { nw = t.schwarz ? t.w * 0.94 : t.w * breite; nx = t.x + (t.w - nw) / 2; }
          const hh = yu - yo;
          this.balken(ctx, form, nx, yo, nw, hh, f, spielt, s, t.schwarz);
          rechtecke.push({ n, x: nx, y: yo, w: nw, h: hh });
          if (opt.finger && n.finger && unten > 0) {
            const r = Math.max(6 * s, Math.min(nw * 0.44, 13 * s));
            let cy = yu - r - 3 * s;
            if (hh < 2 * r + 6 * s) cy = (yu + yo) / 2;
            this.fingerMarke(ctx, form, pal, f, n, nx + nw / 2, cy, r, s, false);
          }
        }
      }

      this.lichtlinie(ctx, g, w, aktiv, s, pal, flach);
      this.klaviatur(ctx, g, w, h, aktiv, opt, pal, form, s);
      if (d.effekt !== 'aus') this.teilchen(ctx, g, aktiv, jetzt, s, opt.kanal || 'bildschirm', pal, d.effekt);
      ctx.restore();
    }

    // ---------- Formen der Balken ----------
    balken(ctx, form, x, y, w, h, f, spielt, s, schwarz) {
      switch (form) {
        case 'rahmen': return this.formRahmen(ctx, x, y, w, h, f, spielt, s);
        case 'neon': return this.formNeon(ctx, x, y, w, h, f, spielt, s);
        case 'kristall': return this.formKristall(ctx, x, y, w, h, f, spielt, s);
        case 'kapsel': return this.formKapsel(ctx, x, y, w, h, f, spielt, s);
        case 'strahl': return this.formStrahl(ctx, x, y, w, h, f, spielt, s);
        case 'flach': return this.formFlach(ctx, x, y, w, h, f, spielt, s, schwarz);
        default: return this.formLeuchtend(ctx, x, y, w, h, f, spielt, s);
      }
    }

    // Glühender Balken mit hellem Glaskern (wie in den bekannten Klavier-Videos)
    formLeuchtend(ctx, x, y, w, h, f, spielt, s) {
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
      if (h > 6 * s) {
        ctx.fillStyle = spielt ? 'rgba(255,252,240,0.55)' : 'rgba(255,250,230,0.3)';
        rr(ctx, x + w * 0.36, y + 3 * s, w * 0.28, h - 6 * s, w * 0.14); ctx.fill();
      }
    }

    // Nur ein feiner Umriss mit heller Vorderkante, innen fast durchsichtig
    formRahmen(ctx, x, y, w, h, f, spielt, s) {
      const lw = Math.max(1.2, 1.6 * s);
      const r = Math.min(2.5 * s, w / 4, h / 2);
      const ix = x + lw / 2, iy = y + lw / 2, iw = w - lw, ih = Math.max(0, h - lw);
      const gr = ctx.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, `rgba(${f.glut},${spielt ? 0.2 : 0.02})`);
      gr.addColorStop(1, `rgba(${f.glut},${spielt ? 0.5 : 0.2})`);
      ctx.fillStyle = gr;
      rr(ctx, ix, iy, iw, ih, r); ctx.fill();
      if (spielt) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = 4 * s; ctx.strokeStyle = `rgba(${f.glut},0.25)`; ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.lineWidth = lw;
      ctx.strokeStyle = spielt ? f.hell : f.mitte;
      ctx.stroke();
      if (h > 5 * s) {
        ctx.fillStyle = spielt ? '#ffffff' : f.hell;
        ctx.fillRect(ix + r, y + h - lw * 1.8, Math.max(0, iw - 2 * r), lw * 1.8);
      }
    }

    // Leuchtröhre: runde Röhre mit weitem Lichthof und fast weißem Kern
    formNeon(ctx, x, y, w, h, f, spielt, s) {
      const ein = 2.5 * s;
      const ix = x + ein, iy = y + ein, iw = Math.max(1, w - 2 * ein), ih = Math.max(1, h - 2 * ein);
      const r = Math.min(iw / 2, ih / 2);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${f.glut},${spielt ? 0.14 : 0.06})`;
      rr(ctx, ix - 8 * s, iy - 8 * s, iw + 16 * s, ih + 16 * s, r + 8 * s); ctx.fill();
      rr(ctx, ix, iy, iw, ih, r);
      ctx.fillStyle = `rgba(${f.glut},${spielt ? 0.22 : 0.06})`;
      ctx.fill();
      ctx.lineWidth = 6 * s; ctx.strokeStyle = `rgba(${f.glut},${spielt ? 0.42 : 0.24})`; ctx.stroke();
      ctx.lineWidth = 2.6 * s; ctx.strokeStyle = `rgba(${f.glut},0.95)`; ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = Math.max(0.8, 1 * s); ctx.strokeStyle = spielt ? '#ffffff' : f.hell; ctx.stroke();
    }

    // Halbdurchsichtiges Glas mit Lichtkante und hellem Boden
    formKristall(ctx, x, y, w, h, f, spielt, s) {
      const r = Math.min(3 * s, w / 3, h / 2);
      const gr = ctx.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, `rgba(${f.glut},${spielt ? 0.4 : 0.16})`);
      gr.addColorStop(1, `rgba(${f.glut},${spielt ? 0.9 : 0.6})`);
      ctx.fillStyle = gr;
      rr(ctx, x, y, w, h, r); ctx.fill();
      const glanz = ctx.createLinearGradient(x, 0, x + w, 0);
      glanz.addColorStop(0, 'rgba(255,255,255,0)');
      glanz.addColorStop(0.14, 'rgba(255,255,255,0.45)');
      glanz.addColorStop(0.3, 'rgba(255,255,255,0.05)');
      glanz.addColorStop(0.78, 'rgba(255,255,255,0)');
      glanz.addColorStop(0.9, 'rgba(255,255,255,0.18)');
      glanz.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glanz; ctx.fill();
      ctx.lineWidth = Math.max(1, s);
      ctx.strokeStyle = spielt ? 'rgba(255,255,255,0.95)' : f.hell;
      ctx.globalAlpha = spielt ? 1 : 0.75;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (h > 5 * s) {
        // heller Boden und schräger Lichtschnitt oben
        ctx.fillStyle = spielt ? '#ffffff' : f.hell;
        rr(ctx, x + 1.5 * s, y + h - 3 * s, w - 3 * s, 2 * s, s); ctx.fill();
        if (h > 18 * s) {
          ctx.save();
          rr(ctx, x, y, w, h, r); ctx.clip();
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.beginPath();
          ctx.moveTo(x, y + 4 * s); ctx.lineTo(x + w, y + 4 * s + w * 0.7);
          ctx.lineTo(x + w, y + 4 * s + w * 0.7 + 3 * s); ctx.lineTo(x, y + 7 * s);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
    }

    // Runde Kapsel mit plastischer Schattierung und Glanzpunkt
    formKapsel(ctx, x, y, w, h, f, spielt, s) {
      const r = Math.min(w / 2, h / 2);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${f.glut},${spielt ? 0.18 : 0.07})`;
      rr(ctx, x - 3 * s, y - 3 * s, w + 6 * s, h + 6 * s, r + 3 * s); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      const gr = ctx.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, f.kante);
      gr.addColorStop(0.32, spielt ? '#ffffff' : f.hell);
      gr.addColorStop(0.6, spielt ? f.hell : f.mitte);
      gr.addColorStop(1, `rgb(${f.dunkelRgb})`);
      ctx.fillStyle = gr;
      rr(ctx, x, y, w, h, r); ctx.fill();
      if (h > 2.4 * r) {
        const gl = ctx.createLinearGradient(0, y, 0, y + h);
        gl.addColorStop(0, 'rgba(255,255,255,0.75)');
        gl.addColorStop(Math.min(0.5, (3 * r) / h), 'rgba(255,255,255,0.18)');
        gl.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gl;
        rr(ctx, x + w * 0.2, y + r * 0.35, w * 0.2, h - r * 0.7, w * 0.1); ctx.fill();
      }
    }

    // Lichtstrahl: heller Kopf unten, der Schweif verblasst nach oben
    formStrahl(ctx, x, y, w, h, f, spielt, s) {
      const r = Math.min(4 * s, w / 2.5, h / 2);
      const unten = y + h;
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createLinearGradient(0, unten, 0, y);
      halo.addColorStop(0, `rgba(${f.glut},${spielt ? 0.3 : 0.18})`);
      halo.addColorStop(1, `rgba(${f.glut},0)`);
      ctx.fillStyle = halo;
      rr(ctx, x - 4 * s, y, w + 8 * s, h + 4 * s, r + 4 * s); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      const gr = ctx.createLinearGradient(0, unten, 0, y);
      gr.addColorStop(0, spielt ? '#ffffff' : f.hell);
      gr.addColorStop(Math.min(0.25, (10 * s) / h), f.mitte);
      gr.addColorStop(0.55, `rgba(${f.glut},0.55)`);
      gr.addColorStop(1, `rgba(${f.glut},0.04)`);
      ctx.fillStyle = gr;
      rr(ctx, x, y, w, h, r); ctx.fill();
      const kern = ctx.createLinearGradient(0, unten, 0, y);
      kern.addColorStop(0, 'rgba(255,255,255,0.55)');
      kern.addColorStop(0.6, 'rgba(255,255,255,0)');
      ctx.fillStyle = kern;
      ctx.fillRect(x + w * 0.4, y, w * 0.2, h - 2 * s);
      // leuchtender Kopf
      ctx.globalCompositeOperation = 'lighter';
      const k = Math.max(w * 1.1, 10 * s);
      const kg = ctx.createRadialGradient(x + w / 2, unten - 2 * s, 0, x + w / 2, unten - 2 * s, k);
      kg.addColorStop(0, `rgba(${f.glut},${spielt ? 0.6 : 0.35})`);
      kg.addColorStop(1, `rgba(${f.glut},0)`);
      ctx.fillStyle = kg;
      ctx.fillRect(x + w / 2 - k, unten - 2 * s - k, 2 * k, 2 * k);
      ctx.globalCompositeOperation = 'source-over';
    }

    // Schlichte, flache Balken
    formFlach(ctx, x, y, w, h, f, spielt, s, schwarz) {
      ctx.fillStyle = spielt ? f.hell : (schwarz ? f.tief : f.mitte);
      rr(ctx, x, y, w, h, Math.min(6 * s, w / 3));
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Fingerzahl im Balken oder auf der Taste
    fingerMarke(ctx, form, pal, f, n, cx, cy, r, s, aufTaste) {
      const eckig = pal.regenbogen && n.hand === 'L';
      const pfad = () => {
        if (eckig) rr(ctx, cx - r * 0.92, cy - r * 0.92, r * 1.84, r * 1.84, r * 0.4);
        else { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); }
      };
      pfad();
      let text;
      if (form === 'flach') {
        ctx.fillStyle = aufTaste ? f.text : 'rgba(255,255,255,0.96)';
        ctx.fill();
        text = aufTaste ? '#fff' : f.text;
      } else if (form === 'rahmen' || form === 'neon') {
        ctx.fillStyle = aufTaste ? `rgba(${f.dunkelRgb},0.88)` : 'rgba(0,0,0,0.62)';
        ctx.fill();
        ctx.lineWidth = Math.max(1, 1.4 * s);
        ctx.strokeStyle = f.mitte;
        ctx.stroke();
        text = f.hell;
      } else {
        ctx.fillStyle = `rgba(${f.dunkelRgb},${aufTaste ? 0.86 : 0.8})`;
        ctx.fill();
        text = f.hell;
      }
      if (n.eigen && !aufTaste) { pfad(); ctx.lineWidth = 2.5 * s; ctx.strokeStyle = pal.eigen; ctx.stroke(); }
      ctx.fillStyle = text;
      ctx.font = `700 ${Math.round(r * (aufTaste ? 1.3 : 1.25))}px ${SCHRIFT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(n.finger), cx, cy + r * 0.06);
      ctx.textAlign = 'left';
    }

    lichtlinie(ctx, g, w, aktiv, s, pal, flach) {
      const y = g.oben;
      if (flach) {
        ctx.fillStyle = `rgba(${pal.licht},0.85)`;
        ctx.fillRect(0, y - 3 * s, w, 3 * s);
        return;
      }
      ctx.globalCompositeOperation = 'lighter';
      const band = ctx.createLinearGradient(0, y - 22 * s, 0, y);
      band.addColorStop(0, `rgba(${pal.licht},0)`);
      band.addColorStop(0.75, `rgba(${pal.licht},0.14)`);
      band.addColorStop(1, `rgba(${pal.licht},0.55)`);
      ctx.fillStyle = band;
      ctx.fillRect(0, y - 22 * s, w, 22 * s);
      // flackernde Glut entlang der Linie
      const t = performance.now() / 1000;
      ctx.fillStyle = `rgba(${pal.lichtHell},0.5)`;
      for (let x = 0; x < w; x += 5 * s) {
        const a = 0.5 + 0.5 * Math.sin(x * 0.071 + t * 5.3) * Math.sin(x * 0.023 - t * 2.1);
        const hh = (1 + 3 * a) * s;
        ctx.globalAlpha = 0.25 + 0.5 * a;
        ctx.fillRect(x, y - hh - 1 * s, 3 * s, hh);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(${pal.licht},0.95)`;
      ctx.fillRect(0, y - 2 * s, w, 2 * s);
      // Lichtkegel an den gespielten Tasten
      for (const [mm, n] of aktiv) {
        const k = g.tasten.get(mm);
        if (!k) continue;
        const f = D().farbeFuer(pal, n);
        const cx = k.x + k.w / 2;
        const rad = Math.max(34 * s, k.w * 2.4);
        const rg = ctx.createRadialGradient(cx, y, 0, cx, y, rad);
        rg.addColorStop(0, `rgba(${pal.lichtHell},0.7)`);
        rg.addColorStop(0.25, `rgba(${f.glut},0.35)`);
        rg.addColorStop(1, `rgba(${f.glut},0)`);
        ctx.fillStyle = rg;
        ctx.fillRect(cx - rad, y - rad, rad * 2, rad * 1.4);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    klaviatur(ctx, g, w, h, aktiv, opt, pal, form, s) {
      const kOben = g.oben;
      const flach = form === 'flach';
      for (const mm of g.weisse) {
        const t = g.tasten.get(mm);
        const n = aktiv.get(mm);
        const gr = ctx.createLinearGradient(0, kOben, 0, h);
        if (n) {
          const f = pal.taste || D().farbeFuer(pal, n);
          gr.addColorStop(0, f.hell);
          gr.addColorStop(flach ? 1 : 0.55, f.mitte);
          if (!flach) gr.addColorStop(1, f.kante);
        } else if (opt.gedrueckt && opt.gedrueckt.has(mm)) { gr.addColorStop(0, '#d9ccff'); gr.addColorStop(1, '#a78bfa'); }
        else if (!flach) { gr.addColorStop(0, '#d8d6d0'); gr.addColorStop(0.08, '#f4f3ef'); gr.addColorStop(0.85, '#e9e7e1'); gr.addColorStop(1, '#c9c6be'); }
        else { gr.addColorStop(0, '#fbfbf9'); gr.addColorStop(0.85, '#eeeeea'); gr.addColorStop(1, '#d9d9d3'); }
        ctx.fillStyle = gr;
        ctx.fillRect(t.x, kOben, t.w, g.kh);
        ctx.fillStyle = flach ? '#9aa0ab' : 'rgba(20,20,20,0.55)';
        ctx.fillRect(Math.round(t.x), kOben, 1, g.kh);
      }
      for (const [mm, t] of g.tasten) {
        if (!t.schwarz) continue;
        const n = aktiv.get(mm);
        const gr = ctx.createLinearGradient(0, kOben, 0, kOben + g.sh);
        if (n) { const f = pal.taste || D().farbeFuer(pal, n); gr.addColorStop(0, flach ? f.tief : `rgb(${f.dunkelRgb})`); gr.addColorStop(1, f.mitte); }
        else if (opt.gedrueckt && opt.gedrueckt.has(mm)) { gr.addColorStop(0, '#6d4fd6'); gr.addColorStop(1, '#a78bfa'); }
        else if (!flach) { gr.addColorStop(0, '#050505'); gr.addColorStop(0.8, '#1d1d1d'); gr.addColorStop(1, '#3a3a3a'); }
        else { gr.addColorStop(0, '#14171d'); gr.addColorStop(1, '#3a3f4a'); }
        ctx.fillStyle = gr;
        rr(ctx, t.x, kOben - 1, t.w, g.sh, 2 * s);
        ctx.fill();
        if (!flach && !n) {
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
          const cy = t.schwarz ? kOben + g.sh - r - 4 * s : kOben + g.kh * 0.64;
          this.fingerMarke(ctx, form, pal, D().farbeFuer(pal, n), n, t.x + t.w / 2, cy, r, s, true);
        }
      }
    }

    // ---------- Teilchen: Funken, Glitzer oder Lichtperlen ----------
    teilchen(ctx, g, aktiv, jetzt, s, kanal, pal, effekt) {
      let f = this.funken.get(kanal);
      if (!f) { f = { teile: [], zeit: null, letztesJetzt: null, aktiv: new Set(), effekt }; this.funken.set(kanal, f); }
      if (f.effekt !== effekt) { f.teile.length = 0; f.effekt = effekt; }
      const uhr = performance.now() / 1000;
      const dt = f.zeit === null ? 0 : Math.min(0.05, Math.max(0, uhr - f.zeit));
      f.zeit = uhr;
      if (f.letztesJetzt !== null && Math.abs(jetzt - f.letztesJetzt) > 0.6) { f.teile.length = 0; f.aktiv.clear(); }
      const laeuft = f.letztesJetzt !== null && jetzt > f.letztesJetzt + 1e-4;
      f.letztesJetzt = jetzt;
      const y = g.oben - 2 * s;
      const neuAktiv = new Set();
      // Stoß beim Anschlag und danach abklingender Nachschub
      const art = { funken: [14, 34], glitzer: [5, 9], perlen: [2, 4] }[effekt] || [14, 34];
      for (const [mm, n] of aktiv) {
        const k = g.tasten.get(mm);
        if (!k) continue;
        neuAktiv.add(n);
        if (!laeuft) continue;
        const anzahl = (f.aktiv.has(n) ? 0 : art[0]) + art[1] * Math.exp(-(jetzt - n.start) * 1.3) * dt;
        let ganz = Math.floor(anzahl);
        if (Math.random() < anzahl - ganz) ganz++;
        const farbe = D().farbeFuer(pal, n);
        for (let i = 0; i < ganz && f.teile.length < 800; i++) f.teile.push(this.neuesTeilchen(effekt, k, y, s, farbe));
      }
      f.aktiv = neuAktiv;
      ctx.globalCompositeOperation = 'lighter';
      const rest = [];
      for (const p of f.teile) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 1 - 1.4 * dt; p.vy *= 1 - p.bremse * dt;
        p.x += Math.sin((p.y + p.r * 50) * 0.05) * 6 * s * dt;
        p.leben -= dt / p.dauer;
        if (p.leben <= 0 || p.y < -20) continue;
        rest.push(p);
        let a = Math.pow(p.leben, 1.4) * p.hell;
        if (p.art === 'glitzer') a *= 0.55 + 0.45 * Math.sin(uhr * 9 + p.phase);
        if (p.art === 'perlen') a *= Math.min(1, (1 - p.leben) * 5);
        ctx.globalAlpha = Math.max(0, Math.min(1, a));
        const dm = p.r * (p.art === 'perlen' ? 3 : 4.5);
        ctx.drawImage(p.bild, p.x - dm / 2, p.y - dm / 2, dm, dm);
        if (p.art === 'glitzer') {
          // vierzackiger Stern
          const l = p.r * 7 * (0.6 + 0.4 * Math.sin(uhr * 9 + p.phase));
          const b = Math.max(0.6, p.r * 0.32);
          ctx.fillStyle = p.farbe;
          ctx.fillRect(p.x - l / 2, p.y - b / 2, l, b);
          ctx.fillRect(p.x - b / 2, p.y - l / 2, b, l);
        }
      }
      ctx.globalAlpha = 1;
      f.teile = rest;
      ctx.globalCompositeOperation = 'source-over';
    }

    neuesTeilchen(effekt, k, y, s, farbe) {
      const bild = glutpunkt(farbe.glut);
      if (effekt === 'glitzer') {
        return {
          art: 'glitzer', bild, farbe: farbe.hell, phase: Math.random() * 6.3,
          x: k.x + k.w * Math.random(), y: y - Math.random() * 30 * s,
          vx: (Math.random() - 0.5) * 24 * s, vy: -(15 + Math.random() * 55) * s, bremse: 0.4,
          leben: 1, dauer: 1.2 + Math.random() * 1.2, r: (0.7 + Math.random() * 1.1) * s, hell: 0.95,
        };
      }
      if (effekt === 'perlen') {
        return {
          art: 'perlen', bild,
          x: k.x + k.w * Math.random(), y: y - Math.random() * 20 * s,
          vx: (Math.random() - 0.5) * 20 * s, vy: -(14 + Math.random() * 36) * s, bremse: 0.2,
          leben: 1, dauer: 1.8 + Math.random() * 1.6, r: (3 + Math.random() * 6) * s, hell: 0.32,
        };
      }
      const gross = Math.random() < 0.18;
      return {
        art: 'funken', bild,
        x: k.x + k.w * (0.15 + Math.random() * 0.7), y: y - Math.random() * 4 * s,
        vx: (Math.random() - 0.5) * 46 * s, vy: -(40 + Math.random() * 190) * s, bremse: 0.9,
        leben: 1, dauer: 0.55 + Math.random() * 0.9,
        r: (gross ? 1.6 + Math.random() * 2.2 : 0.6 + Math.random() * 1.1) * s,
        hell: gross ? 0.4 : 0.9,
      };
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
