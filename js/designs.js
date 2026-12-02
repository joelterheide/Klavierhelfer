// Designs für die fallenden Noten: Farbe, Form und Effekt lassen sich frei kombinieren.
window.KH = window.KH || {};

KH.Designs = (function () {
  const hex = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const css = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  const WEISS = [255, 255, 255], SCHWARZ = [0, 0, 0];

  function hsl(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
    return css([f(0), f(8), f(4)]);
  }

  // Aus einer Grundfarbe alle Töne ableiten, die zum Zeichnen gebraucht werden
  function hand(basis, extra) {
    const b = hex(basis);
    return Object.assign({
      mitte: css(b),
      kante: css(mix(b, SCHWARZ, 0.38)),
      tief: css(mix(b, SCHWARZ, 0.18)),
      hell: css(mix(b, WEISS, 0.62)),
      dunkel: css(mix(b, SCHWARZ, 0.8)),
      text: css(mix(b, SCHWARZ, 0.6)),
      glut: b.join(','),
      dunkelRgb: mix(b, SCHWARZ, 0.8).join(','),
    }, extra || {});
  }

  const NEUTRAL = hand('#9aa3b5');

  // hg: Hintergrund, licht: Farbe der Lichtlinie (RGB), linie: Takt-/Oktavlinien (RGB),
  // eigen: Ring um selbst geänderte Finger, papier: Hintergrund der Notenzeile im Video
  const FARBEN = {
    gold: {
      name: 'Gold', hg: '#050403', licht: '255,170,60', lichtHell: '255,220,150', linie: '255,200,130', eigen: '#7fe3ff', papier: '#f6f1e6',
      R: hand('#ffd96e', { kante: '#cf7d12', hell: '#fff5cf', glut: '255,175,45', dunkelRgb: '42,18,0', text: '#6b3a00' }),
      L: hand('#ffb84a', { kante: '#b25a0c', hell: '#ffe6b8', glut: '255,140,30', dunkelRgb: '42,18,0', text: '#6b3000' }),
      X: hand('#c2a676', { kante: '#6b5838', hell: '#efe0c0', glut: '200,160,90' }),
    },
    haende: {
      name: 'Blau & Orange', hg: '#0b1020', licht: '170,200,255', lichtHell: '225,235,255', linie: '200,215,255', eigen: '#ffd84d', papier: '#fbfaf6',
      R: hand('#4f8ef7', { hell: '#9cc0ff', text: '#1f4fb0' }),
      L: hand('#f39c38', { hell: '#ffc98c', text: '#9a4f00' }),
    },
    neon: {
      name: 'Neon', hg: '#07030f', licht: '190,110,255', lichtHell: '235,200,255', linie: '200,140,255', eigen: '#fff36b', papier: '#f7f4fb',
      R: hand('#22e6ff'),
      L: hand('#ff3bd4'),
    },
    eis: {
      name: 'Eis', hg: '#020910', licht: '120,210,255', lichtHell: '215,245,255', linie: '150,210,255', eigen: '#ffd84d', papier: '#f3f8fb',
      R: hand('#8fe4ff', { kante: '#2f8fc4' }),
      L: hand('#b9a8ff', { kante: '#5b47c2' }),
    },
    smaragd: {
      name: 'Smaragd', hg: '#020a06', licht: '70,240,160', lichtHell: '200,255,225', linie: '120,240,180', eigen: '#ffd84d', papier: '#f3f8f4',
      R: hand('#3ff2a0', { kante: '#0f9a5c' }),
      L: hand('#c4f24a', { kante: '#6f9a12' }),
    },
    feuer: {
      name: 'Feuer', hg: '#0a0302', licht: '255,80,25', lichtHell: '255,190,120', linie: '255,120,80', eigen: '#7fe3ff', papier: '#f8f1ec',
      R: hand('#ff6a2a', { kante: '#b0240a', hell: '#ffc29a' }),
      L: hand('#ffc02e', { kante: '#b86a00', hell: '#ffe7a6' }),
    },
    rose: {
      name: 'Rosé', hg: '#0c0408', licht: '255,120,175', lichtHell: '255,215,232', linie: '255,160,200', eigen: '#7fe3ff', papier: '#faf3f5',
      R: hand('#ff8fbd', { kante: '#c23a76' }),
      L: hand('#ffc59e', { kante: '#c4703a' }),
    },
    silber: {
      name: 'Silber', hg: '#050506', licht: '205,220,255', lichtHell: '245,248,255', linie: '220,225,240', eigen: '#7fe3ff', papier: '#f6f7f9',
      R: hand('#f1f4fa', { kante: '#8d97a8', hell: '#ffffff', text: '#3d4555' }),
      L: hand('#b7c1d1', { kante: '#5d677a', hell: '#e8edf5', text: '#2f3644' }),
      taste: hand('#a9c1ee', { hell: '#e3ecff', kante: '#6f86b8' }),
    },
    regenbogen: {
      name: 'Regenbogen', hg: '#050507', licht: '235,235,255', lichtHell: '255,255,255', linie: '220,220,255', eigen: '#ffffff', papier: '#f7f7fa',
      regenbogen: true,
      R: hand('#ff5f6d'), L: hand('#4fa8ff'),
    },
  };
  for (const f of Object.values(FARBEN)) { if (!f.X) f.X = NEUTRAL; }

  // Regenbogen: jede der zwölf Tonstufen hat ihre eigene Farbe
  const TONFARBEN = Array.from({ length: 12 }, (_, i) => hand(hsl((i * 30 + 350) % 360, 92, 62)));

  const FORMEN = {
    leuchtend: { name: 'Leuchtend' },
    rahmen: { name: 'Nur Rahmen' },
    neon: { name: 'Neonröhre' },
    kristall: { name: 'Kristall' },
    kapsel: { name: '3D-Kapsel' },
    strahl: { name: 'Lichtstrahl' },
    flach: { name: 'Klassisch flach' },
  };

  const EFFEKTE = {
    funken: { name: 'Funken' },
    glitzer: { name: 'Glitzer' },
    perlen: { name: 'Lichtperlen' },
    aus: { name: 'Keine' },
  };

  function auswahl(d) {
    d = d || {};
    return {
      farbe: FARBEN[d.farbe] ? d.farbe : 'gold',
      form: FORMEN[d.form] ? d.form : 'leuchtend',
      effekt: EFFEKTE[d.effekt] ? d.effekt : 'funken',
    };
  }

  function farbeFuer(pal, n) {
    if (pal.regenbogen && n.hand !== 'X') return TONFARBEN[((n.midi % 12) + 12) % 12];
    return pal[n.hand] || pal.X;
  }

  // Für Legenden und Farbtupfer
  function tupfer(id) {
    const p = FARBEN[id];
    if (p.regenbogen) return 'conic-gradient(' + TONFARBEN.map((f) => f.mitte).join(',') + ',' + TONFARBEN[0].mitte + ')';
    return `linear-gradient(135deg, ${p.R.mitte} 0 50%, ${p.L.mitte} 50% 100%)`;
  }

  // Kleines Übungsstück für die Vorschau: Begleitung links, gebrochene Akkorde rechts
  function demo() {
    const takt = 2.4;
    const akkorde = [[48, [72, 76, 79, 84]], [45, [69, 72, 76, 81]], [41, [69, 72, 77, 81]], [43, [71, 74, 79, 83]]];
    const finger = [1, 2, 3, 5];
    const folge = [0, 1, 2, 3, 2, 1, 2, 1];
    const noten = [], takte = [];
    for (let b = 0; b < 16; b++) {
      const [bass, ton] = akkorde[b % 4];
      const t0 = b * takt;
      takte.push({ nr: b + 1, start: t0, ende: t0 + takt, nenner: 4, bpm: 100 });
      noten.push({ midi: bass, start: t0, dur: takt * 0.47, hand: 'L', finger: 5 });
      noten.push({ midi: bass + 7, start: t0 + takt * 0.5, dur: takt * 0.45, hand: 'L', finger: 1 });
      folge.forEach((i, k) => noten.push({ midi: ton[i], start: t0 + k * takt / 8, dur: takt / 8 * 0.92, hand: 'R', finger: finger[i] }));
    }
    noten.sort((a, b) => a.start - b.start || a.midi - b.midi);
    return { titel: 'Vorschau', noten, takte, dauer: 16 * takt, typ: 'demo' };
  }

  // Mini-Szene für die Form-Kacheln: ein gespielter Ton, drei fallende
  function muster() {
    return {
      titel: 'Muster', typ: 'demo', dauer: 4,
      takte: [],
      noten: [
        { midi: 64, start: 0.85, dur: 1.1, hand: 'R', finger: 3 },
        { midi: 67, start: 1.3, dur: 0.55, hand: 'R', finger: 5 },
        { midi: 60, start: 1.55, dur: 1.4, hand: 'L', finger: 1 },
        { midi: 66, start: 2.15, dur: 0.6, hand: 'R', finger: 4 },
      ],
    };
  }

  return { FARBEN, FORMEN, EFFEKTE, TONFARBEN, auswahl, farbeFuer, tupfer, demo, muster };
})();
