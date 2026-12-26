// Rechenkern. Alles in Tagen: ein Tag t steht für "Ende des Tages t".
// Ein Zeitraum (a,b] ist also der Verbrauch nach Tagesende a bis Tagesende b.
const Rechnen = (() => {
  const dn = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const ds = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const mEnd = (y, m) => Date.UTC(y, m, 0) / 864e5;               // m = 1..12
  const ym = n => { const d = new Date(n * 864e5); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
  const addM = (n, k) => {
    const [y, m, d] = ym(n), i = y * 12 + m - 1 + k, Y = Math.floor(i / 12), M = i % 12 + 1;
    return mEnd(Y, M) - new Date(mEnd(Y, M) * 864e5).getUTCDate() + Math.min(d, new Date(mEnd(Y, M) * 864e5).getUTCDate());
  };
  // Tagesende ein Jahr früher; Monatsende bleibt Monatsende (29.02. -> 28.02.)
  const vorjahr = n => { const [y, m] = ym(n); return n === mEnd(y, m) ? mEnd(y - 1, m) : addM(n, -12); };
  const zaehler = art => art === 'abwasser' ? 'wasser' : art;

  function modell(S, heute) {
    const kurven = {};
    for (const art of ['strom', 'gas', 'wasser']) {
      const w = S.wechsel.filter(x => x.art === art).map(x => ({ t: dn(x.date), alt: x.alt, neu: x.neu })).sort((a, b) => a.t - b.t);
      const roh = S.ablesungen.filter(r => r[art] != null).map(r => ({ t: dn(r.date), v: r[art] })).sort((a, b) => a.t - b.t);
      const p = []; let off = 0, i = 0;
      for (const r of roh) {
        while (i < w.length && w[i].t < r.t) { p.push({ t: w[i].t, v: w[i].alt + off }); off += w[i].alt - w[i].neu; i++; }
        if (p.length && p[p.length - 1].t === r.t) p.pop();
        p.push({ t: r.t, v: r.v + off });
      }
      kurven[art] = p;
    }
    const erste = art => kurven[zaehler(art)][0]?.t ?? null;
    const letzte = art => kurven[zaehler(art)].at(-1)?.t ?? null;
    function stand(art, t) {
      const p = kurven[zaehler(art)];
      if (!p.length || t < p[0].t || t > p.at(-1).t) return null;
      let l = 0, h = p.length - 1;
      while (h - l > 1) { const m = (l + h) >> 1; p[m].t <= t ? l = m : h = m; }
      if (p[h].t === t) return p[h].v;
      if (p[l].t === t || h === l) return p[l].v;
      return p[l].v + (p[h].v - p[l].v) * (t - p[l].t) / (p[h].t - p[l].t);
    }
    const menge = (art, a, b) => { const x = stand(art, a), y = stand(art, b); return x == null || y == null ? null : y - x; };
    function schnitt(art) {
      const l = letzte(art), e = erste(art); if (l == null || l === e) return 0;
      const a = Math.max(e, l - 365); return menge(art, a, l) / (l - a);
    }
    // Nach der letzten Ablesung: so viel wie im selben Zeitraum des Vorjahres
    function mengeP(art, a, b) {
      const l = letzte(art); if (l == null) return null;
      if (b <= a) return 0;
      if (b <= l) return menge(art, a, b);
      if (a < l) { const x = menge(art, a, l); return x == null ? null : x + mengeP(art, l, b); }
      const a1 = vorjahr(a), b1 = vorjahr(b);
      if (a1 < erste(art)) return schnitt(art) * (b - a);
      return mengeP(art, a1, b1);
    }

    const faktoren = [...S.gasfaktoren].sort((a, b) => a.ab < b.ab ? -1 : 1);
    const faktor = (art, t) => {
      if (art !== 'gas' || !faktoren.length) return 1;
      let f = faktoren[0]; for (const x of faktoren) if (dn(x.ab) <= t) f = x;
      return f.z * f.b;
    };

    const vertraege = S.vertraege.map(v => ({
      ...v, t0: dn(v.ab), t1: v.bis ? dn(v.bis) : null,
      st: [...v.stufen].sort((a, b) => a.ab < b.ab ? -1 : 1).map(s => ({ ...s, t: dn(s.ab) }))
    })).sort((a, b) => a.t0 - b.t0);
    for (const v of vertraege) {
      const n = vertraege.find(x => x.art === v.art && x.t0 > v.t0);
      v.nachfolger = !!n;
      v.verlaengert = !n && v.t1 != null && v.t1 < heute;
      v.ende = n ? Math.min(v.t1 ?? Infinity, n.t0 - 1) : (v.t1 == null || v.verlaengert ? Infinity : v.t1);
      v.status = v.t0 > heute ? 'kommt' : v.ende < heute ? 'beendet' : 'läuft';
    }
    const vertragAm = (art, t) => vertraege.find(v => v.art === art && v.t0 <= t && t <= v.ende) || null;
    const stufeAm = (v, t) => { let s = v.st[0]; for (const x of v.st) if (x.t <= t) s = x; return s; };

    // Kosten in (a,b]; p = Prognose erlaubt. null, wenn Ablesung oder Vertrag fehlt.
    function kosten(art, a, b, p) {
      const c = new Set([b]);
      for (let [y, m] = ym(a + 1); ;) { const e = mEnd(y, m); if (e >= b) break; c.add(e); if (++m > 12) { m = 1; y++; } }
      const add = t => { if (t > a && t < b) c.add(t); };
      for (const v of vertraege) if (v.art === art) { add(v.t0 - 1); if (isFinite(v.ende)) add(v.ende); v.st.forEach(s => add(s.t - 1)); }
      if (art === 'gas') faktoren.forEach(f => add(dn(f.ab) - 1));
      const r = { menge: 0, kwh: 0, arbeit: 0, grund: 0, abschlag: 0, kosten: 0 };
      let x = a;
      for (const y of [...c].sort((m, n) => m - n)) {
        const v = vertragAm(art, y); if (!v) return null;
        const u = p ? mengeP(art, x, y) : menge(art, x, y); if (u == null) return null;
        const s = stufeAm(v, y), [Y, M] = ym(y), q = (y - x) / new Date(mEnd(Y, M) * 864e5).getUTCDate(), k = u * faktor(art, y);
        r.menge += u; r.kwh += k; r.arbeit += k * s.preis; r.grund += s.grund / 12 * q; r.abschlag += s.abschlag * q;
        x = y;
      }
      r.kosten = r.arbeit + r.grund;
      return r;
    }

    // Abrechnungszeiträume: ab Lieferbeginn je 12 Monate, bis der Vertrag endet
    function zeitraeume(v) {
      const out = []; let s = v.t0;
      const grenze = isFinite(v.ende) ? v.ende : Math.max(heute, v.t0);
      while (s <= grenze) { const e = Math.min(addM(s, 12) - 1, v.ende); out.push([s, e]); s = e + 1; }
      return out.map(([von, bis]) => {
        const l = letzte(v.art), stand = l == null ? null : Math.min(l, bis);
        const ist = stand != null && stand >= von ? kosten(v.art, von - 1, stand, false) : null;
        const ges = kosten(v.art, von - 1, bis, true);
        const key = v.id + '|' + ds(von), echt = S.abrechnungen[key] || null;
        const fertig = l != null && l >= bis;
        return { v, key, von, bis, stand, ist, ges, echt, fertig, vorbei: bis < heute,
          saldoIst: ist && ist.abschlag - ist.kosten, saldo: echt ? echt.betrag : ges && ges.abschlag - ges.kosten };
      });
    }
    const alleZeitraeume = () => vertraege.filter(v => !v.ohneAbrechnung).flatMap(zeitraeume).sort((a, b) => a.bis - b.bis);

    const teile = m => m === 'wasser' ? ['wasser', 'abwasser'].filter(a => vertraege.some(v => v.art === a)) : [m];
    function mediumKosten(m, a, b, p) {
      const t = teile(m); if (!t.length) return null;
      const r = { kosten: 0, abschlag: 0 };
      for (const x of t) { const k = kosten(x, a, b, p); if (!k) return null; r.kosten += k.kosten; r.abschlag += k.abschlag; }
      return r;
    }
    // Monatswerte. teil = Monat ist noch nicht bis zum Ende abgelesen
    function monat(m, y, mo) {
      const a = mEnd(mo === 1 ? y - 1 : y, mo === 1 ? 12 : mo - 1), e = mEnd(y, mo), l = letzte(m);
      if (l == null || l <= a) return null;
      const b = Math.min(e, l), u = menge(m, a, b); if (u == null) return null;
      const k = mediumKosten(m, a, b);
      return { menge: u, kosten: k?.kosten ?? null, abschlag: k?.abschlag ?? null, teil: b < e, bis: b };
    }
    function auto(y, mo) {
      const kwh = S.auto[y + '-' + String(mo).padStart(2, '0')]; if (kwh == null) return null;
      const e = mEnd(y, mo), v = vertragAm('strom', e);
      return { kwh, kosten: v ? kwh * stufeAm(v, e).preis : null };
    }
    // Vergleich bis zur letzten Ablesung mit demselben Zeitraum im Vorjahr
    function vergleich(m, y) {
      const l = letzte(m); if (l == null) return null;
      const a = mEnd(y - 1, 12), b = Math.min(l, mEnd(y, 12)); if (b <= a) return null;
      const a1 = vorjahr(a), b1 = vorjahr(b), u = menge(m, a, b), v = menge(m, a1, b1);
      return { bis: b, menge: u, vor: v, kosten: mediumKosten(m, a, b)?.kosten ?? null, vorKosten: v == null ? null : mediumKosten(m, a1, b1)?.kosten ?? null };
    }
    // Ablesetermine
    function istTermin(t) {
      const [y, m, d] = ym(t);
      if (t === mEnd(y, m)) return 'Monatsende';
      const wt = new Date(t * 864e5).getUTCDay(), n = Math.floor((d - 1) / 7) + 1;
      return wt === S.rhythmus.wochentag && S.rhythmus.wochen.includes(n) ? n + '.' : null;
    }
    function termine(n) { const o = []; for (let t = heute; o.length < n && t < heute + 200; t++) { const g = istTermin(t); if (g) o.push({ t, grund: g }); } return o; }
    function offen() {
      let t = heute; while (t > heute - 40 && !istTermin(t)) t--;
      const l = Math.max(...['strom', 'gas', 'wasser'].map(a => letzte(a) ?? -Infinity));
      return istTermin(t) && l < t - 2 ? t : null;
    }
    const jahre = () => { const s = new Set(); for (const a of ['strom', 'gas', 'wasser']) if (erste(a) != null) for (let y = ym(erste(a) + 1)[0]; y <= ym(letzte(a))[0]; y++) s.add(y); return [...s].sort((a, b) => b - a); };
    return { kurven, erste, letzte, stand, menge, mengeP, kosten, vertraege, vertragAm, stufeAm, zeitraeume, alleZeitraeume, mediumKosten, monat, auto, vergleich, termine, offen, jahre, schnitt, faktor };
  }
  return { modell, dn, ds, mEnd, ym, addM, vorjahr };
})();
if (typeof module !== 'undefined') module.exports = Rechnen;
