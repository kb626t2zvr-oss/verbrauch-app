{
const { dn, ds, mEnd, ym, addM } = Rechnen;
const $ = (s, r = document) => r.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MED = { strom: ['Strom', 'kWh', 1], gas: ['Gas', 'm³', 2], wasser: ['Wasser', 'm³', 3] };
const ART = { strom: 'Strom', gas: 'Gas', wasser: 'Wasser', abwasser: 'Abwasser' };
const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONL = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const TAG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const zahl = (n, s = 0) => n == null || !isFinite(n) ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: s, maximumFractionDigits: s });
const euro = (n, s = 0) => n == null ? '–' : zahl(Math.abs(n) < .5 * 10 ** -s ? 0 : n, s) + ' €';
const vz = (n, f) => (n > 0 ? '+' : n < 0 ? '−' : '') + f(Math.abs(n));
const datum = t => { const [y, m, d] = ym(typeof t === 'string' ? dn(t) : t); return String(d).padStart(2, '0') + '.' + String(m).padStart(2, '0') + '.' + y; };
const wtag = t => TAG[new Date(t * 864e5).getUTCDay()];
const heute = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
const neuId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const klon = x => JSON.parse(JSON.stringify(x));
// "42.083,8" und "42083,8" und "42083.8"
function lies(s) {
  s = String(s).trim().replace(/\s/g, ''); if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(s) ? Number(s) : NaN;
}
const feld = (n, s = 6) => n == null ? '' : n.toLocaleString('de-DE', { useGrouping: false, maximumFractionDigits: s });

/* ---------- Speicher: nur IndexedDB auf diesem Gerät ---------- */
const LEER = { format: 'verbrauch-app', v: 1, ablesungen: [], auto: {}, vertraege: [], abrechnungen: {}, gasfaktoren: [], wechsel: [], rhythmus: { wochentag: 6, wochen: [1, 3] }, autoName: 'E-Auto', backup: null };
const idb = new Promise((ok, no) => { const r = indexedDB.open('verbrauch', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const holen = async () => { const db = await idb; return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get('daten'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const legen = async x => { const db = await idb; return new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(x, 'daten'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); }); };

let S = klon(LEER), M, tab = 'start', aus = { m: 'strom', y: null, was: 'menge', sel: null }, mehrListe = 12, edit = null;
const rechne = () => { M = Rechnen.modell(S, heute()); };
async function sichern(text, neu) {
  const alt = klon(S);
  try { await legen(neu); } catch (e) { toast('Nicht gespeichert: ' + (e?.message || 'Speicher nicht verfügbar')); return false; }
  S = neu; rechne(); zeige();
  if (text) toast(text, async () => { try { await legen(alt); S = alt; rechne(); zeige(); toast('Rückgängig gemacht'); } catch { toast('Rückgängig hat nicht geklappt'); } });
  navigator.storage?.persist?.().catch(() => {});
  return true;
}
let tt; function toast(t, undo) {
  const el = $('#toast'); el.innerHTML = `<span>${esc(t)}</span>${undo ? '<button>Rückgängig</button>' : ''}`; el.className = 'an';
  if (undo) $('button', el).onclick = () => { el.className = ''; undo(); };
  clearTimeout(tt); tt = setTimeout(() => el.className = '', undo ? 8000 : 4000);
}
function frage(titel, text, ja) {
  return new Promise(ok => { dlg.innerHTML = `<h2>${esc(titel)}</h2><p>${esc(text)}</p><div class="fuss"><button data-n>Abbrechen</button><button class="pri" data-j>${esc(ja)}</button></div>`;
    let r = false; $('[data-n]', dlg).onclick = () => dlg.close(); $('[data-j]', dlg).onclick = () => { r = true; dlg.close(); }; dlg.onclose = () => { dlg.onclose = null; ok(r); }; dlg.showModal(); });
}

/* ---------- Start ---------- */
const pk = f => `<i class="punkt" style="background:var(--${f})"></i>`;
const wort = n => Math.abs(n) < .5 ? 'ausgeglichen' : n > 0 ? 'Rückzahlung' : 'Nachzahlung';
const kl = n => Math.abs(n) < .5 ? '' : n > 0 ? 'plus' : 'minus';
// Wasser und Abwasser mit gleichem Zeitraum in einer Zeile
function gruppen(l) {
  const g = new Map();
  for (const z of l) { const med = z.v.art === 'abwasser' ? 'wasser' : z.v.art, k = med + z.von + '|' + z.bis, x = g.get(k); x ? x.l.push(z) : g.set(k, { med, von: z.von, bis: z.bis, l: [z] }); }
  return [...g.values()].map(x => { const s = f => x.l.some(z => f(z) == null) ? null : x.l.reduce((a, z) => a + f(z), 0);
    return { ...x, saldo: s(z => z.saldo), ist: s(z => z.saldoIst), echt: x.l.every(z => z.echt), stand: x.l[0].stand, fertig: x.l.every(z => z.fertig),
      name: [...new Set(x.l.map(z => z.v.name))].join(' / '), titel: x.l.map(z => ART[z.v.art]).join(' + ') }; });
}
function autoFehlt() {
  if (!Object.keys(S.auto).length) return []; const o = [], l = M.letzte('strom'), erster = Object.keys(S.auto).sort()[0]; if (l == null) return o;
  let [y, m] = ym(l); if (l < mEnd(y, m)) { m--; if (!m) { m = 12; y--; } }
  for (let i = 0; i < 14; i++) { const k = y + '-' + String(m).padStart(2, '0'); if (k < erster) break; if (S.auto[k] == null) o.unshift([y, m]); if (!--m) { m = 12; y--; } }
  return o;
}
function hinweise() {
  const h = [], t = heute();
  for (const v of M.vertraege) {
    if (v.verlaengert && !v.ohneAbrechnung) h.push(`<b>${ART[v.art]}:</b> Der Vertrag bei ${esc(v.name)} endete am ${datum(v.t1)}. Ich rechne mit den alten Preisen weiter, bis du die neuen einträgst. <button class="link" data-a="vneu" data-art="${v.art}">Neue Preise eintragen</button>`);
    else if (!v.nachfolger && v.t1 != null && v.t1 >= t && v.t1 - t <= 75) h.push(`<b>${ART[v.art]}:</b> ${esc(v.name)} endet am ${datum(v.t1)}, ein neuer Vertrag ist noch nicht eingetragen. Denk an die Kündigungsfrist. <button class="link" data-a="vneu" data-art="${v.art}">Neuen Vertrag anlegen</button>`);
  }
  const f = autoFehlt(); if (f.length) h.push(`<b>${esc(S.autoName)}:</b> Es fehlen ${f.map(([y, m]) => MON[m - 1] + ' ' + y).join(', ')}. <button class="link" data-a="auto" data-k="${f[0][0]}-${String(f[0][1]).padStart(2, '0')}">Nachtragen</button>`);
  if (S.ablesungen.length && (!S.backup || t - dn(S.backup) > 30)) h.push(`<b>Backup:</b> ${S.backup ? 'Das letzte ist vom ' + datum(S.backup) + '.' : 'Du hast noch keins gemacht.'} <button class="link" data-a="backup">Jetzt sichern</button>`);
  return h;
}
function balken(farbe, a, b, ja, jb, f) {
  const mx = Math.max(a || 0, b || 0) || 1, z = (j, v, c) => `<div class="balken"><span>${j}</span><i style="width:${v == null ? 0 : Math.max(1, v / mx * 100)}%;background:var(--${c})"></i><span>${v == null ? 'keine Daten' : f(v)}</span></div>`;
  return z(ja, a, farbe) + z(jb, b, 'vor');
}
function autoVgl(y) {
  let a = 0, b = 0, n = [], ka = 0, kb = 0; for (let m = 1; m <= 12; m++) { const x = M.auto(y, m), z = M.auto(y - 1, m); if (x && z) { a += x.kwh; b += z.kwh; ka += x.kosten || 0; kb += z.kosten || 0; n.push(m); } }
  return n.length ? { a, b, n, ka, kb } : null;
}
const monate = n => { const o = []; for (const m of n) { const l = o.at(-1); l && l[1] === m - 1 ? l[1] = m : o.push([m, m]); } return o.map(([a, b]) => a === b ? MON[a - 1] : MON[a - 1] + ' bis ' + MON[b - 1]).join(', '); };
function start() {
  if (!S.ablesungen.length && !S.vertraege.length) return `<h1>Verbrauch</h1><p>Hier ist noch nichts drin. Spiel deine Startdaten oder ein Backup ein, oder fang mit der ersten Ablesung an.</p>
    <p><button class="pri breit" data-a="laden">Datei einspielen</button></p><p><button class="breit" data-t="ein">Erste Ablesung eintragen</button></p><p class="mut">Alles bleibt auf diesem Gerät. Die App sendet keine Daten.</p>`;
  const o = M.offen(), h = heute(), zul = Math.max(...Object.keys(MED).map(a => M.letzte(a) ?? -Infinity)), n = M.termine(3).find(x => x.t > zul && x.t !== o), l = M.alleZeitraeume();
  const lauf = gruppen(l.filter(z => !z.vorbei && z.von <= h)), alt = gruppen(l.filter(z => z.vorbei && z.bis > h - 400)).reverse();
  const zeile = (g, f) => `<li><span class="n">${pk(g.med)}${g.titel}</span><span class="b ${g.saldo == null ? '' : kl(g.saldo)}">${g.saldo == null ? '–' : euro(Math.abs(g.saldo))}</span>
    <small>${esc(g.name)}, ${f ? datum(g.von) + ' bis ' + datum(g.bis) : 'bis ' + datum(g.bis)}${!f && g.ist != null ? `<br>Stand ${datum(g.stand)}: ${vz(g.ist, x => euro(x))}` : ''}</small><small>${g.saldo == null ? 'Daten fehlen' : wort(g.saldo)}${f ? '<br>' + (g.echt ? 'laut Rechnung' : 'berechnet') : ''}</small></li>`;
  const jahr = ym(Math.max(...['strom', 'gas', 'wasser'].map(a => M.letzte(a) ?? 0)))[0], av = autoVgl(jahr);
  const vg = Object.keys(MED).map(m => { const v = M.vergleich(m, jahr); if (!v) return ''; const d = v.vor ? (v.menge / v.vor - 1) * 100 : null, [N, E] = MED[m];
    return `<div class="vgl"><header><b>${pk(m)}${N}</b><b>${d == null ? '' : vz(Math.round(d), x => x + ' %')}</b></header>${balken(m, v.menge, v.vor, jahr, jahr - 1, x => zahl(x) + ' ' + E)}
    <p class="mut" style="margin:6px 0 0">bis ${datum(v.bis)}${v.kosten != null ? `, Kosten ${euro(v.kosten)}${v.vorKosten != null ? ` (Vorjahr ${euro(v.vorKosten)})` : ''}` : ''}</p></div>`; }).join('');
  return `<h1>Verbrauch</h1><div class="termin"><span><b>${o ? (o === h ? 'Heute ablesen' : 'Ablesung offen seit ' + datum(o).slice(0, 6)) : n ? 'Nächste Ablesung ' + datum(n.t).slice(0, 6) : 'Kein Termin'}</b><span class="mut">${o ? (n ? 'Danach wieder am ' + datum(n.t).slice(0, 6) : wtag(o)) : n ? wtag(n.t) + (n.grund === 'Monatsende' ? ', Monatsende' : '') : ''}</span></span><button class="pri" data-t="ein">Eintragen</button></div>
  <h2>Voraussichtlich am Vertragsende</h2>${lauf.length ? `<ul class="saldo">${lauf.map(g => zeile(g)).join('')}</ul><p class="mut" style="margin-top:8px">Abschläge minus Kosten je Vertrag. Der Rest der Laufzeit ist mit dem Verbrauch aus demselben Zeitraum des Vorjahres geschätzt.</p>` : '<p class="mut">Noch kein laufender Vertrag.</p>'}
  <h2>${jahr} gegen ${jahr - 1}, gleicher Zeitraum</h2>${vg}
  ${av ? `<div class="vgl"><header><b>${pk('auto')}${esc(S.autoName)}</b><b>${av.b ? vz(Math.round((av.a / av.b - 1) * 100), x => x + ' %') : ''}</b></header>${balken('auto', av.a, av.b, jahr, jahr - 1, x => zahl(x) + ' kWh')}<p class="mut" style="margin:6px 0 0">${monate(av.n)}, Kosten ${euro(av.ka)} (Vorjahr ${euro(av.kb)})</p></div>` : ''}
  ${(x => x.length ? `<h2>Zu erledigen</h2><ul class="hin">${x.map(y => `<li>${y}</li>`).join('')}</ul>` : '')(hinweise())}
  ${alt.length ? `<h2>Beendete Verträge</h2><ul class="saldo">${alt.map(g => zeile(g, 1)).join('')}</ul><p><button class="link" data-t="ver">Echte Rechnung eintragen</button></p>` : ''}`;
}

/* ---------- Auswertung ---------- */
function auswertung() {
  const js = M.jahre(); if (!js.length) return '<h1>Auswertung</h1><p class="leer">Dafür brauche ich mindestens zwei Ablesungen.</p>';
  if (!js.includes(aus.y)) aus.y = js[0];
  const { m, y } = aus, ges = m === 'gesamt', was = ges ? 'kosten' : aus.was, eh = was === 'kosten' ? '€' : m === 'auto' ? 'kWh' : MED[m][1];
  const wert = (Y, i) => {
    if (m === 'auto') { const a = M.auto(Y, i); return a && { v: was === 'kosten' ? a.kosten : a.kwh }; }
    if (ges) { const t = Object.keys(MED).filter(x => M.kurven[x].length).map(x => M.monat(x, Y, i)); if (!t.length || t.every(x => !x)) return null; const f = t.some(x => !x || x.teil), d = t.filter(Boolean); if (d.some(x => x.kosten == null)) return null; return { v: d.reduce((a, x) => a + x.kosten, 0), ab: d.reduce((a, x) => a + x.abschlag, 0), teil: f }; }
    const x = M.monat(m, Y, i); if (!x) return null; const a = m === 'strom' && !x.teil ? M.auto(Y, i) : null;
    return { v: was === 'kosten' ? x.kosten : x.menge, ab: x.abschlag, teil: x.teil, auto: a && (was === 'kosten' ? a.kosten : a.kwh) };
  };
  const d = MON.map((_, i) => ({ i, a: wert(y, i + 1), b: wert(y - 1, i + 1) })), mitAuto = m === 'strom' && d.some(x => x.a?.auto != null);
  aus.d = d; aus.eh = eh; aus.mitAuto = mitAuto; aus.farbe = ges ? 'ink' : m;
  const s = was === 'kosten' ? 0 : m === 'wasser' ? 1 : 0, f = x => zahl(x, s), teil = d.some(x => x.a?.teil);
  // Summe nur über Monate, die in beiden Jahren vollständig sind
  const paar = d.filter(x => x.a?.v != null && !x.a.teil && x.b?.v != null && !x.b.teil), su = (l, g) => l.reduce((q, x) => q + (g(x) || 0), 0);
  const zeig = was === 'kosten' && m !== 'auto';
  const kopf = zeig ? ['Monat', 'Kosten', 'Abschlag', 'Saldo', 'Vorjahr'] : mitAuto ? ['Monat', 'Haus', esc(S.autoName), 'Gesamt', 'Vorjahr'] : ['Monat', y, y - 1, 'Differenz'];
  const zz = x => { const a = x.a, v = a?.v, st = a?.teil ? '*' : ''; const vor = x.b?.v == null ? '–' : f(x.b.v);
    return zeig ? [f(v) + st, a?.v == null ? '–' : f(a.ab), a?.v == null ? '–' : vz(a.ab - v, f), vor] : mitAuto ? [a?.auto == null ? '–' : f(v - a.auto), a?.auto == null ? '–' : f(a.auto), f(v) + st, vor] : [f(v) + st, vor, v == null || x.b?.v == null || a.teil ? '–' : vz(v - x.b.v, f)]; };
  const alle = d.filter(x => x.a?.v != null);
  const fuss = zeig ? [f(su(alle, x => x.a.v)), f(su(alle, x => x.a.ab)), vz(su(alle, x => x.a.ab - x.a.v), f), f(su(d, x => x.b?.v))] : mitAuto ? [f(su(alle.filter(x => x.a.auto != null), x => x.a.v - x.a.auto)), f(su(alle, x => x.a.auto)), f(su(alle, x => x.a.v)), f(su(d, x => x.b?.v))] : [f(su(alle, x => x.a.v)), f(su(d, x => x.b?.v)), ''];
  const p1 = su(paar, x => x.a.v), p2 = su(paar, x => x.b.v), eur = was === 'kosten' ? ' €' : ' ' + eh;
  const seg = (k, l) => `<div class="seg" role="group">${l.map(([v, n]) => `<button data-a="aus" data-k="${k}" data-v="${v}" aria-pressed="${(k === 'was' ? was : aus[k]) === v}">${esc(n)}</button>`).join('')}</div>`;
  return `<h1>Auswertung</h1>${seg('m', [['strom', 'Strom'], ['gas', 'Gas'], ['wasser', 'Wasser'], ['auto', S.autoName], ['gesamt', 'Alles']])}
  <div class="reihe"><div class="voll">${ges ? '<p class="mut" style="margin:0">Kosten von Strom, Gas und Wasser zusammen</p>' : seg('was', [['menge', 'Verbrauch'], ['kosten', 'Kosten']])}</div><select id="ausjahr" aria-label="Jahr" style="width:110px;margin-bottom:10px">${js.map(j => `<option ${j === y ? 'selected' : ''}>${j}</option>`).join('')}</select></div>
  <h2 style="margin-top:12px">${paar.length ? `${zahl(p1)}${eur}, Vorjahr ${zahl(p2)}${eur}` : zahl(su(alle, x => x.a.v)) + eur}</h2><p class="mut">${paar.length ? monate(paar.map(x => x.i + 1)) + ' im Vergleich' + (p2 ? ', ' + vz(Math.round((p1 / p2 - 1) * 100), x => x + ' %') : '') : 'Für das Vorjahr fehlen ' + (was === 'kosten' ? 'Vertragsdaten' : 'Werte')}</p>
  <div class="leg">${mitAuto ? `<span>${pk('strom')}Haus ${y}</span><span>${pk('auto')}${esc(S.autoName)} ${y}</span>` : `<span>${pk(aus.farbe)}${y}</span>`}<span>${pk('vor')}${y - 1}${mitAuto ? ' gesamt' : ''}</span></div>
  <svg class="chart" id="chart" role="img" aria-label="Monatswerte ${y} und ${y - 1}, Zahlen in der Tabelle darunter"></svg><p class="tip" id="tip"></p>
  <table><thead><tr>${kopf.map(k => `<th>${k}</th>`).join('')}</tr></thead><tbody>${d.filter(x => x.a || x.b).map(x => `<tr><td>${MON[x.i]}</td>${zz(x).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><td>Summe</td>${fuss.map(c => `<td>${c}</td>`).join('')}</tr></tfoot></table>
  <p class="mut" style="margin-top:8px">Angaben in ${eh}.${teil ? ' * Monat noch nicht bis zum Ende abgelesen.' : ''}${m === 'auto' && was === 'kosten' ? ' Nur Arbeitspreis, der Grundpreis fällt ja auch ohne Auto an.' : ''}</p>
  ${m !== 'auto' && !ges ? jahresliste(m, js) : ''}`;
}
function jahresliste(m, js) {
  const [, e, ] = MED[m]; return `<h2>Ganze Jahre</h2><table><thead><tr><th>Jahr</th><th>${e}</th><th>pro Tag</th><th>Kosten €</th></tr></thead><tbody>${js.map(y => { const a = mEnd(y - 1, 12), l = M.letzte(m), b = Math.min(l, mEnd(y, 12)), u = b > a ? M.menge(m, a, b) : null; return u == null ? '' : `<tr><td>${y}${b < mEnd(y, 12) ? ' bis ' + datum(b).slice(0, 6) : ''}</td><td>${zahl(u)}</td><td>${zahl(u / (b - a), m === 'wasser' ? 2 : 1)}</td><td>${zahl(M.mediumKosten(m, a, b)?.kosten)}</td></tr>`; }).join('')}</tbody></table>`;
}
function zeichne() {
  const svg = $('#chart'); if (!svg || !aus.d) return;
  const W = svg.clientWidth; if (W < 120) return requestAnimationFrame(zeichne); const H = 240, L = 44, T = 10, B = 24, d = aus.d, mx = Math.max(1, ...d.flatMap(x => [x.a?.v || 0, x.b?.v || 0]));
  const roh = mx / 4, z = 10 ** Math.floor(Math.log10(roh)), st = [1, 2, 2.5, 5, 10].map(k => k * z).find(k => k >= roh), max = Math.ceil(mx / st) * st, Y = v => T + (H - T - B) * (1 - v / max);
  const sl = (W - L) / 12, w = Math.min(16, (sl - 6) / 2); let o = '';
  for (let v = 0; v <= max + 1e-9; v += st) o += `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${zahl(v, st < 1 ? 1 : st % 1 ? 1 : 0)}</text>`;
  const bar = (x, v0, v1, c, rund) => { const y = Y(v1), h = Y(v0) - y; if (h <= 0) return ''; const r = rund ? Math.min(4, h, w / 2) : 0; return `<path fill="var(--${c})" d="M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y + h}z"/>`; };
  for (const x of d) {
    const c = L + sl * x.i + sl / 2, a = x.a, xa = c - w - 1, xb = c + 1;
    if (a?.v) { if (a.auto) { const g = 2 * max / (H - T - B); o += bar(xa, 0, a.v - a.auto, 'strom', false) + bar(xa, a.v - a.auto + g, a.v, 'auto', true); } else o += bar(xa, 0, a.v, aus.farbe, true); }
    if (x.b?.v) o += bar(xb, 0, x.b.v, 'vor', true);
    o += `<text x="${c}" y="${H - 6}" text-anchor="middle">${sl < 30 ? MON[x.i][0] : MON[x.i]}</text><rect class="hit ${aus.sel === x.i ? 'an' : ''}" data-i="${x.i}" x="${L + sl * x.i}" y="0" width="${sl}" height="${H}"/>`;
  }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = o;
  const x = d[aus.sel], e = ' ' + aus.eh, s = aus.eh === '€' ? 0 : aus.m === 'wasser' ? 1 : 0;
  $('#tip').innerHTML = x ? `<b>${MONL[x.i]}:</b> ${x.a?.v == null ? 'noch keine Werte' : zahl(x.a.v, s) + e}${x.a?.auto != null ? ` (Haus ${zahl(x.a.v - x.a.auto, s)}, ${esc(S.autoName)} ${zahl(x.a.auto, s)})` : ''}, Vorjahr ${x.b?.v == null ? 'ohne Daten' : zahl(x.b.v, s) + e}` : '<span class="mut">Tippe auf einen Monat für die genauen Werte.</span>';
}

/* ---------- Eintragen ---------- */
function eintragen() {
  const r = edit && S.ablesungen.find(x => x.id === edit), d = r ? r.date : ds(heute());
  const l = [...S.ablesungen].sort((a, b) => a.date < b.date ? 1 : -1), t = ym(heute());
  const mo = []; { let [y, m] = t; for (let i = 0; i < 26; i++) { mo.push([y, m]); if (!--m) { m = 12; y--; } } }
  return `<h1>${r ? 'Ablesung ändern' : 'Ablesung'}</h1><form id="ablesung" autocomplete="off"><label for="fdat">Abgelesen am</label><input type="date" id="fdat" value="${d}" max="${ds(heute())}" required>
  ${Object.entries(MED).map(([m, [n, e, s]]) => `<div class="zaehler"><label for="f${m}">${pk(m)}${n}</label><div class="werk"><input id="f${m}" data-m="${m}" inputmode="decimal" placeholder="${esc(feld(S.ablesungen.length ? l.find(x => x[m] != null)?.[m] : null, s)) || '0'}" value="${r ? feld(r[m], s) : ''}"><span>${e}</span></div><p id="p${m}"></p></div>`).join('')}
  <label for="fnot">Notiz (optional)</label><input id="fnot" maxlength="200" value="${esc(r?.notiz)}"><p class="fehler" id="fe" role="alert"></p>
  <div class="fuss">${r ? '<button type="button" data-a="abbr">Abbrechen</button><button type="button" class="weg" data-a="adel">Löschen</button>' : ''}<button class="pri" id="asave">Speichern</button></div></form>
  <h2>${pk('auto')}${esc(S.autoName)} im Monat</h2><form id="autof" autocomplete="off"><div class="zwei"><div><label for="amon">Monat</label><select id="amon">${mo.map(([y, m]) => { const k = y + '-' + String(m).padStart(2, '0'); return `<option value="${k}">${MON[m - 1]} ${y}${S.auto[k] != null ? ' ✓' : ''}</option>`; }).join('')}</select></div><div><label for="akwh">Geladen (kWh)</label><input id="akwh" inputmode="decimal"></div></div><p class="mut" style="margin-top:8px">Der Wert ist im Stromzähler schon enthalten und wird nur herausgerechnet. Leer speichern löscht ihn.</p><p class="fehler" id="ae" role="alert"></p><button class="pri">${esc(S.autoName)} speichern</button></form>
  <h2>Bisherige Ablesungen</h2>${l.length ? `<ul class="liste">${l.slice(0, mehrListe).map(x => `<li><button data-a="aedit" data-id="${esc(x.id)}"><b>${datum(x.date)}</b><span>${Object.entries(MED).filter(([m]) => x[m] != null).map(([m, [, , s]]) => `<span>${pk(m)}${zahl(x[m], s)}</span>`).join('')}${x.notiz ? `<br><small class="mut">${esc(x.notiz)}</small>` : ''}</span></button></li>`).join('')}</ul>${l.length > mehrListe ? `<button class="link" data-a="mehr">Weitere anzeigen (${l.length - mehrListe})</button>` : ''}` : '<p class="mut">Noch keine.</p>'}`;
}
function autoWahl(k) { const s = $('#amon'); if (!s) return; if (k && [...s.options].some(o => o.value === k)) s.value = k; $('#akwh').value = feld(S.auto[s.value] ?? null, 1); }
function autoStart() { const f = autoFehlt()[0]; if (f) return autoWahl(f[0] + '-' + String(f[1]).padStart(2, '0')); let [y, m] = ym(heute()); if (heute() < mEnd(y, m)) { m--; if (!m) { m = 12; y--; } } autoWahl(y + '-' + String(m).padStart(2, '0')); }
// Prüft die Eingabe gegen alle anderen Ablesungen
function pruefe(m) {
  const v = lies($('#f' + m).value), el = $('#p' + m), dat = $('#fdat').value; let r = { ok: true };
  if (!dat) return r;
  const T = { ...S, ablesungen: S.ablesungen.filter(x => x.id !== edit && !(x.date === dat && x[m] != null)) }, N = Rechnen.modell(T, heute()), k = N.kurven[m], t = dn(dat);
  const vor = [...k].reverse().find(p => p.t < t);
  if (v == null) el.innerHTML = vor ? `Zuletzt am ${datum(vor.t)}` : 'Leer lassen, wenn nicht abgelesen';
  else if (isNaN(v) || v < 0) { el.innerHTML = '<span class="minus">Das ist keine gültige Zahl.</span>'; r = { ok: false }; }
  else {
    const Q = Rechnen.modell({ ...T, ablesungen: [...T.ablesungen, { id: '_', date: dat, [m]: v }] }, heute()), q = Q.kurven[m], i = q.findIndex(p => p.t === t), a = q[i - 1], b = q[i + 1], e = MED[m][1], s = m === 'wasser' ? 2 : 1;
    if (a && q[i].v < a.v - 1e-6) { el.innerHTML = `<span class="minus">Niedriger als am ${datum(a.t)}. Bei neuem Zähler bitte unter „Mehr“ einen Zählerwechsel eintragen.</span>`; r = { ok: false }; }
    else if (b && q[i].v > b.v + 1e-6) { el.innerHTML = `<span class="minus">Höher als die spätere Ablesung am ${datum(b.t)}.</span>`; r = { ok: false }; }
    else if (a) { const u = q[i].v - a.v, pt = u / (t - a.t), n = N.schnitt(m), hoch = n > 0 && pt > n * 3.5; r.hoch = hoch;
      el.innerHTML = `+${zahl(u, s)} ${e} seit ${datum(a.t)}, ${zahl(pt, s)} pro Tag${hoch ? ` <span class="minus">Das ist ungewöhnlich viel (sonst rund ${zahl(n, s)}). Stimmt die Zahl?</span>` : ''}`; }
    else el.textContent = 'Erste Ablesung';
  }
  return r;
}
let hochOk = '';
async function speichereAblesung() {
  const dat = $('#fdat').value, w = {}, fe = $('#fe'); fe.textContent = '';
  if (!dat || dn(dat) > heute()) return fe.textContent = 'Bitte ein Datum bis heute wählen.';
  let hoch = false; for (const m in MED) { const p = pruefe(m); if (!p.ok) return fe.textContent = 'Bitte prüfe den Wert bei ' + MED[m][0] + '.'; hoch ||= p.hoch; w[m] = lies($('#f' + m).value); }
  if (Object.values(w).every(x => x == null)) return fe.textContent = 'Trag mindestens einen Zählerstand ein.';
  const sig = JSON.stringify([dat, w]); if (hoch && hochOk !== sig) { hochOk = sig; return fe.textContent = 'Ein Wert ist ungewöhnlich hoch. Wenn er stimmt, tippe nochmal auf Speichern.'; }
  const N = klon(S), not = $('#fnot').value.trim(), da = N.ablesungen.find(x => x.date === dat && x.id !== edit);
  if (edit) N.ablesungen = N.ablesungen.filter(x => x.id !== edit);
  if (da) { for (const m in MED) if (w[m] != null) da[m] = w[m]; if (not) da.notiz = not; } else N.ablesungen.push({ id: edit || neuId(), date: dat, ...w, notiz: not });
  edit = null; hochOk = ''; if (await sichern('Ablesung vom ' + datum(dat) + ' gespeichert', N)) scrollTo(0, 0);
}

/* ---------- Verträge ---------- */
function vertraege() {
  const st = v => v.verlaengert ? 'Laufzeit abgelaufen' : v.status;
  return `<h1>Verträge</h1><p>Neuer Anbieter? Leg einen neuen Vertrag an. Der alte bleibt stehen und wird mit seinen Preisen bis zum Wechsel abgerechnet.</p><button class="pri breit" data-a="vneu">Neuer Vertrag</button>
  ${Object.keys(ART).map(a => { const l = M.vertraege.filter(v => v.art === a).reverse(); if (!l.length) return ''; const med = a === 'abwasser' ? 'wasser' : a;
    return `<h2>${pk(med)}${ART[a]}</h2>${l.map(v => { const s = M.stufeAm(v, Math.min(heute(), v.ende)); return `<section class="vtr"><header><h3>${esc(v.name)}</h3><span class="marke">${st(v)}</span></header>
      <p class="mut">${datum(v.t0)} bis ${v.t1 == null ? 'offen' : datum(v.t1)}<br>${strg(a) ? zahl(s.preis * 100, 2) + ' ct' : euro(s.preis, 2)} pro ${einh(a)}, Grundpreis ${euro(s.grund, 2)} im Jahr, Abschlag ${euro(s.abschlag, 0)} im Monat${v.notiz ? '<br>' + esc(v.notiz) : ''}</p>
      ${v.ohneAbrechnung ? '' : M.zeitraeume(v).reverse().filter(z => z.von <= heute()).map(z => `<ul class="saldo"><li><span class="n">${datum(z.von)} bis ${datum(z.bis)}</span><span class="b ${z.saldo == null ? '' : kl(z.saldo)}">${z.saldo == null ? '–' : euro(Math.abs(z.saldo))}</span><small>${z.ges ? `Kosten ${euro(z.ges.kosten)}, Abschläge ${euro(z.ges.abschlag)}` : 'Es fehlen Ablesungen'}${z.echt && z.ges ? `<br>berechnet waren ${vz(z.ges.abschlag - z.ges.kosten, x => euro(x))}` : ''}</small><small>${z.saldo == null ? '' : wort(z.saldo)}<br>${z.echt ? 'laut Rechnung' : z.fertig ? 'berechnet' : 'geschätzt'}</small></li></ul>${z.vorbei ? `<button class="link" data-a="rech" data-key="${esc(z.key)}">${z.echt ? 'Rechnung ändern' : 'Echte Rechnung eintragen'}</button>` : ''}`).join('')}
      <button class="link" data-a="vedit" data-id="${esc(v.id)}">${v.status === 'beendet' ? 'Bearbeiten' : 'Bearbeiten oder Preis ändern'}</button></section>`; }).join('')}`; }).join('')}`;
}
let V = null;
function vDialog(id, art) {
  const v = id && S.vertraege.find(x => x.id === id); V = v ? klon(v) : { id: neuId(), art: art || 'strom', name: '', ab: '', bis: '', notiz: '', stufen: [{ ab: '', preis: null, grund: null, abschlag: null }], neu: true };
  if (V.neu) { const l = art && M.vertraege.filter(x => x.art === art).at(-1); if (l?.t1) { V.ab = ds(l.t1 + 1); V.bis = ds(addM(l.t1 + 1, 12) - 1); } if (l) { const s = l.st.at(-1); if (l.verlaengert) V.name = l.name; V.stufen = [{ ab: V.ab, preis: s.preis, grund: s.grund, abschlag: s.abschlag }]; V.vorbelegt = true; } }
  vMal(); dlg.showModal();
}
const strg = a => a === 'gas' || a === 'strom', einh = a => strg(a) ? 'kWh' : 'm³', fak = a => strg(a) ? 100 : 1; // Strom/Gas in Cent, Wasser in Euro
function vMal() {
  dlg.innerHTML = `<h2>${V.neu ? 'Neuer Vertrag' : 'Vertrag bearbeiten'}</h2><form id="vf" autocomplete="off"><div class="zwei"><div><label for="vart">Art</label><select id="vart">${Object.entries(ART).map(([k, n]) => `<option value="${k}" ${k === V.art ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div><label for="vname">Anbieter</label><input id="vname" value="${esc(V.name)}" maxlength="80"></div><div><label for="vab">Lieferbeginn</label><input type="date" id="vab" value="${esc(V.ab)}"></div><div><label for="vbis">Ende (leer = offen)</label><input type="date" id="vbis" value="${esc(V.bis || '')}"></div></div>
  ${V.vorbelegt ? '<p class="mut" style="margin:14px 0 0">Die Preise sind vom bisherigen Vertrag vorbelegt. Bitte durch die neuen ersetzen, der alte Vertrag bleibt unverändert.</p>' : ''}${V.stufen.map((s, i) => `<div class="stufe"><div class="zwei"><div>${i ? `<label for="s${i}ab">Neue Preise ab</label><input type="date" id="s${i}ab" value="${esc(s.ab)}">` : '<label>Preise</label><p style="margin:10px 0 0">ab Lieferbeginn</p>'}</div><div><label for="s${i}p">${strg(V.art) ? 'Cent' : 'Euro'} pro ${einh(V.art)}</label><input id="s${i}p" inputmode="decimal" value="${feld(s.preis == null ? null : s.preis * fak(V.art), 4)}"></div><div><label for="s${i}g">Grundpreis € im Jahr</label><input id="s${i}g" inputmode="decimal" value="${feld(s.grund, 2)}"></div><div><label for="s${i}a">Abschlag € im Monat</label><input id="s${i}a" inputmode="decimal" value="${feld(s.abschlag, 2)}"></div></div>${i ? `<button type="button" class="link weg" data-a="sdel" data-i="${i}">Entfernen</button>` : ''}</div>`).join('')}
  <button type="button" class="link" data-a="sneu">Preis oder Abschlag ändert sich während der Laufzeit</button>
  <label for="vnot">Notiz, z. B. Kündigungsfrist</label><input id="vnot" value="${esc(V.notiz)}" maxlength="300"><label class="check" for="vohne"><input type="checkbox" id="vohne" ${V.ohneAbrechnung ? 'checked' : ''}>Nur für Kosten nutzen, nicht abrechnen</label>
  <p class="fehler" id="ve" role="alert"></p><div class="fuss"><button type="button" data-a="zu">Abbrechen</button>${V.neu ? '' : '<button type="button" class="weg" data-a="vdel">Löschen</button>'}<button class="pri">Speichern</button></div></form>`;
}
function vLies() {
  const g = k => $('#' + k, dlg).value.trim(), z = k => lies(g(k));
  const alt = V.art; V.art = g('vart'); V.name = g('vname'); V.ab = g('vab'); V.bis = g('vbis'); V.notiz = g('vnot'); V.ohneAbrechnung = $('#vohne', dlg).checked;
  V.stufen = V.stufen.map((s, i) => { const p = z(`s${i}p`); return { ab: i ? g(`s${i}ab`) : V.ab, preis: p == null ? null : +(p / fak(alt)).toFixed(8), grund: z(`s${i}g`), abschlag: z(`s${i}a`) }; });
}
async function vSpeichern() {
  vLies(); const e = t => { $('#ve').textContent = t; };
  if (!V.name) return e('Bitte den Anbieter eintragen.'); if (!V.ab) return e('Bitte den Lieferbeginn wählen.'); if (V.bis && V.bis < V.ab) return e('Das Ende liegt vor dem Lieferbeginn.');
  for (const [i, s] of V.stufen.entries()) { if (![s.preis, s.grund, s.abschlag].every(x => x != null && isFinite(x) && x >= 0)) return e('Bitte Preis, Grundpreis und Abschlag als Zahl eintragen. 0 ist erlaubt.'); if (i && (!s.ab || s.ab <= V.ab || (V.bis && s.ab > V.bis))) return e('Die Preisänderung muss innerhalb der Laufzeit liegen.'); }
  if (new Set(V.stufen.map(s => s.ab)).size < V.stufen.length) return e('Zwei Preisänderungen haben dasselbe Datum.');
  if (S.vertraege.some(x => x.id !== V.id && x.art === V.art && x.ab === V.ab)) return e('Für ' + ART[V.art] + ' beginnt an dem Tag schon ein Vertrag.');
  const N = klon(S), v = klon(V); delete v.neu; delete v.vorbelegt; const i = N.vertraege.findIndex(x => x.id === v.id); i < 0 ? N.vertraege.push(v) : N.vertraege[i] = v;
  dlg.close(); await sichern('Vertrag gespeichert', N);
}
function rechDialog(key) {
  const e = S.abrechnungen[key], z = M.alleZeitraeume().find(x => x.key === key); if (!z) return; const b = z.ges && z.ges.abschlag - z.ges.kosten;
  dlg.innerHTML = `<h2>Rechnung ${esc(z.v.name)}</h2><p>${ART[z.v.art]}, ${datum(z.von)} bis ${datum(z.bis)}. Berechnet: ${b == null ? 'nicht möglich' : euro(Math.abs(b), 2) + ' ' + wort(b)}.</p><form id="rf" data-key="${esc(key)}" autocomplete="off"><div class="zwei"><div><label for="rart">Laut Rechnung</label><select id="rart"><option value="-1">Nachzahlung</option><option value="1" ${(e ? e.betrag : b) > 0 ? 'selected' : ''}>Rückzahlung</option></select></div><div><label for="rbet">Betrag in €</label><input id="rbet" inputmode="decimal" value="${e ? feld(Math.abs(e.betrag), 2) : ''}"></div></div><p class="fehler" id="re" role="alert"></p><div class="fuss"><button type="button" data-a="zu">Abbrechen</button>${e ? `<button type="button" class="weg" data-a="rdel" data-key="${esc(key)}">Löschen</button>` : ''}<button class="pri">Speichern</button></div></form>`; dlg.showModal();
}

/* ---------- Mehr ---------- */
function mehr() {
  const R = S.rhythmus, t = M.termine(5);
  return `<h1>Mehr</h1><h2>Wann du abliest</h2><label for="rwt">Wochentag</label><select id="rwt">${[1, 2, 3, 4, 5, 6, 0].map(i => `<option value="${i}" ${i === R.wochentag ? 'selected' : ''}>${TAG[i]}</option>`).join('')}</select>
  <label>An welchen im Monat?</label><div class="seg" role="group">${[1, 2, 3, 4, 5].map(i => `<button data-a="woche" data-i="${i}" aria-pressed="${R.wochen.includes(i)}">${i}.</button>`).join('')}</div><p class="mut">Das Monatsende ist immer dabei. Alle fünf an heißt jede Woche.</p>
  <p><b>Nächste Termine:</b> ${t.map(x => wtag(x.t).slice(0, 2) + ' ' + datum(x.t).slice(0, 6)).join(', ')}</p>
  <h2>Backup</h2><p>Deine Daten liegen nur auf diesem Gerät. Sicher sie ab und zu in iCloud Drive: „Sichern“ tippen, dann „In Dateien sichern“ wählen.</p><p class="mut">${S.backup ? 'Zuletzt gesichert am ' + datum(S.backup) : 'Noch nie gesichert'}</p><div class="reihe"><button class="pri voll" data-a="backup">Sichern</button><button class="voll" data-a="laden">Einspielen</button></div><p><button class="link" data-a="csv">Ablesungen für Excel exportieren (CSV)</button></p>
  <h2>E-Auto</h2><label for="aname">Name in der App</label><input id="aname" value="${esc(S.autoName)}" maxlength="12">
  <h2>Gas-Umrechnung</h2><p class="mut">Zustandszahl und Brennwert stehen auf der Gasrechnung und ändern sich meist jährlich.</p>${[...S.gasfaktoren].sort((a, b) => a.ab < b.ab ? 1 : -1).map(g => `<div class="reihe" style="border-bottom:1px solid var(--line)"><span class="voll">ab ${datum(g.ab)}: ${feld(g.z)} × ${feld(g.b)}</span><button class="link weg" data-a="gdel" data-ab="${esc(g.ab)}">Löschen</button></div>`).join('')}<button class="link" data-a="gneu">Neue Werte eintragen</button>
  <h2>Zählerwechsel</h2>${S.wechsel.map(w => `<div class="reihe" style="border-bottom:1px solid var(--line)"><span class="voll">${datum(w.date)} ${ART[w.art]}: alt ${feld(w.alt)}, neu ${feld(w.neu)}</span><button class="link weg" data-a="wdel" data-id="${esc(w.id)}">Löschen</button></div>`).join('') || '<p class="mut">Noch keiner.</p>'}<button class="link" data-a="wneu">Zählerwechsel eintragen</button>
  <h2>Datenschutz</h2><p>Die App hat keinen Server und kein Konto. Sie ist technisch so gesperrt, dass sie nur ihre eigenen Dateien laden und nichts verschicken kann.</p><button class="link weg" data-a="alles">Alle Daten auf diesem Gerät löschen</button>`;
}
function kleinDialog(art) {
  const g = art === 'g', l = [...S.gasfaktoren].sort((a, b) => a.ab < b.ab ? 1 : -1)[0];
  dlg.innerHTML = g ? `<h2>Gas-Umrechnung</h2><form id="gf" autocomplete="off"><label for="gab">Gilt ab</label><input type="date" id="gab"><div class="zwei"><div><label for="gz">Zustandszahl</label><input id="gz" inputmode="decimal" value="${feld(l?.z)}"></div><div><label for="gb">Brennwert</label><input id="gb" inputmode="decimal" value="${feld(l?.b)}"></div></div>`
    : `<h2>Zählerwechsel</h2><form id="wf" autocomplete="off"><div class="zwei"><div><label for="wart">Zähler</label><select id="wart">${Object.entries(MED).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></div><div><label for="wdat">Gewechselt am</label><input type="date" id="wdat" max="${ds(heute())}"></div><div><label for="walt">Endstand alter Zähler</label><input id="walt" inputmode="decimal"></div><div><label for="wneu">Startstand neuer Zähler</label><input id="wneu" inputmode="decimal" value="0"></div></div>`;
  dlg.innerHTML = dlg.innerHTML.replace('</form>', '') ; $('form', dlg).insertAdjacentHTML('beforeend', '<p class="fehler" id="ke" role="alert"></p><div class="fuss"><button type="button" data-a="zu">Abbrechen</button><button class="pri">Speichern</button></div>'); dlg.showModal();
}

/* ---------- Backup ---------- */
const b64 = u => { let s = ''; for (const b of new Uint8Array(u)) s += String.fromCharCode(b); return btoa(s); }, unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const schluessel = async (pw, salt, it) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
async function packe(o, pw) {
  if (!pw) return JSON.stringify(o); const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), it = 600000;
  return JSON.stringify({ format: 'verbrauch-app-verschluesselt', v: 1, it, salt: b64(salt), iv: b64(iv), daten: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await schluessel(pw, salt, it), new TextEncoder().encode(JSON.stringify(o)))) });
}
const oeffne = async (o, pw) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, await schluessel(pw, unb64(o.salt), Math.min(2e6, o.it)), unb64(o.daten))));
async function gib(name, text, typ) {
  const f = new File([text], name, { type: typ });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return true;
}
function backupDialog() {
  dlg.innerHTML = `<h2>Backup sichern</h2><form id="bf" autocomplete="off"><label for="bpw">Passwort (empfohlen)</label><input type="password" id="bpw" autocomplete="new-password"><label for="bpw2">Passwort wiederholen</label><input type="password" id="bpw2" autocomplete="new-password"><p class="mut" style="margin-top:8px">Mit Passwort ist die Datei verschlüsselt. Vergisst du es, lässt sie sich nicht mehr öffnen. Ohne Passwort ist sie lesbar.</p><p class="fehler" id="be" role="alert"></p><div class="fuss"><button type="button" data-a="zu">Abbrechen</button><button class="pri">Datei sichern</button></div></form>`; dlg.showModal();
}
function pruefeDaten(o) {
  const D = /^\d{4}-\d\d-\d\d$/, z = x => typeof x === 'number' && isFinite(x), d = x => typeof x === 'string' && D.test(x) && ds(dn(x)) === x, f = m => { throw Error(m); };
  if (o?.format !== 'verbrauch-app' || !Array.isArray(o.ablesungen) || !Array.isArray(o.vertraege)) f('Das ist keine Datei dieser App.');
  if (o.v > 1) f('Die Datei stammt aus einer neueren Version der App.');
  o = { ...klon(LEER), ...o };
  for (const r of o.ablesungen) if (!d(r.date) || !r.id || !Object.keys(MED).every(m => r[m] == null || z(r[m]))) f('Eine Ablesung in der Datei ist beschädigt.');
  for (const v of o.vertraege) if (!ART[v.art] || !v.id || !d(v.ab) || (v.bis && !d(v.bis)) || !v.stufen?.length || !v.stufen.every(s => d(s.ab) && z(s.preis) && z(s.grund) && z(s.abschlag))) f('Ein Vertrag in der Datei ist beschädigt.');
  if (!o.gasfaktoren.every(g => d(g.ab) && z(g.z) && z(g.b)) || !o.wechsel.every(w => MED[w.art] && d(w.date) && z(w.alt) && z(w.neu)) || !Object.entries(o.auto).every(([k, v]) => /^\d{4}-\d\d$/.test(k) && z(v)) || !Object.values(o.abrechnungen).every(a => z(a.betrag)) || !Array.isArray(o.rhythmus?.wochen)) f('Die Datei ist beschädigt.');
  Rechnen.modell(o, heute()).alleZeitraeume(); return o;
}
function laden() {
  const i = document.createElement('input'); i.type = 'file'; i.id = 'datei'; i.hidden = true; document.body.append(i);
  i.onchange = async () => { const f = i.files[0]; i.remove(); if (!f) return; let o; try { o = JSON.parse(await f.text()); } catch { return toast('Die Datei lässt sich nicht lesen.'); }
    if (o?.format === 'verbrauch-app-verschluesselt') { dlg.innerHTML = '<h2>Passwort eingeben</h2><form id="pf" autocomplete="off"><label for="ppw">Passwort des Backups</label><input type="password" id="ppw"><p class="fehler" id="pe" role="alert"></p><div class="fuss"><button type="button" data-a="zu">Abbrechen</button><button class="pri">Öffnen</button></div></form>'; dlg.showModal();
      $('#pf').onsubmit = async e => { e.preventDefault(); e.stopPropagation(); let r; try { r = await oeffne(o, $('#ppw').value); } catch { return $('#pe').textContent = 'Das Passwort passt nicht.'; } dlg.close(); uebernimm(r); }; } else uebernimm(o); };
  i.click();
}
async function uebernimm(o) {
  try { o = pruefeDaten(o); } catch (e) { return toast(e.message); }
  if (S.ablesungen.length && !await frage('Daten ersetzen?', `Die Datei hat ${o.ablesungen.length} Ablesungen und ${o.vertraege.length} Verträge. Sie ersetzt alles, was jetzt in der App steht (${S.ablesungen.length} Ablesungen).`, 'Ersetzen')) return;
  tab = 'start'; await sichern(o.ablesungen.length + ' Ablesungen eingespielt', o); scrollTo(0, 0);
}

/* ---------- Steuerung ---------- */
const TABS = [['start', 'Start', 'M3 11l9-8 9 8v10h-6v-6H9v6H3z'], ['aus', 'Auswertung', 'M4 21V11M10 21V4M16 21v-7M21 21H3'], ['ein', 'Eintragen', 'M12 5v14M5 12h14'], ['ver', 'Verträge', 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7'], ['mehr', 'Mehr', 'M4 7h16M4 12h16M4 17h16']];
const SEITEN = { start, aus: auswertung, ein: eintragen, ver: vertraege, mehr };
let ladeTag = heute();
function zeige() {
  main.innerHTML = SEITEN[tab]();
  $('#nav').innerHTML = TABS.map(([k, n, p]) => `<button data-t="${k}" ${k === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>${n}</button>`).join('');
  if (tab === 'aus') zeichne(); if (tab === 'ein') { Object.keys(MED).forEach(pruefe); autoStart(); }
}
const gehe = t => { tab = t; edit = null; mehrListe = 12; zeige(); scrollTo(0, 0); };
const A = {
  aus: e => { aus[e.k] = e.v; aus.sel = null; zeige(); }, aedit: e => { edit = e.id; zeige(); scrollTo(0, 0); }, abbr: () => { edit = null; zeige(); }, mehr: () => { mehrListe += 40; const y = scrollY; zeige(); scrollTo(0, y); },
  adel: async () => { const N = klon(S); N.ablesungen = N.ablesungen.filter(x => x.id !== edit); edit = null; await sichern('Ablesung gelöscht', N); },
  auto: e => { gehe('ein'); autoWahl(e.k); $('#autof').scrollIntoView({ block: 'center' }); $('#akwh').focus(); },
  vneu: e => vDialog(null, e.art), vedit: e => vDialog(e.id), sneu: () => { vLies(); const l = V.stufen.at(-1); V.stufen.push({ ...l, ab: '' }); vMal(); $(`#s${V.stufen.length - 1}ab`).focus(); }, sdel: e => { vLies(); V.stufen.splice(+e.i, 1); vMal(); },
  vdel: async () => { const N = klon(S); N.vertraege = N.vertraege.filter(x => x.id !== V.id); for (const k in N.abrechnungen) if (k.startsWith(V.id + '|')) delete N.abrechnungen[k]; dlg.close(); await sichern('Vertrag gelöscht', N); },
  zu: () => dlg.close(), rech: e => rechDialog(e.key), rdel: async e => { const N = klon(S); delete N.abrechnungen[e.key]; dlg.close(); await sichern('Rechnung gelöscht', N); },
  woche: async e => { const N = klon(S), i = +e.i, w = N.rhythmus.wochen; N.rhythmus.wochen = w.includes(i) ? w.filter(x => x !== i) : [...w, i].sort(); const y = scrollY; await sichern('', N); scrollTo(0, y); },
  backup: backupDialog, laden, gneu: () => kleinDialog('g'), wneu: () => kleinDialog('w'),
  gdel: async e => { const N = klon(S); N.gasfaktoren = N.gasfaktoren.filter(g => g.ab !== e.ab); await sichern('Gelöscht', N); }, wdel: async e => { const N = klon(S); N.wechsel = N.wechsel.filter(w => w.id !== e.id); await sichern('Gelöscht', N); },
  csv: () => { const q = x => x == null ? '' : typeof x === 'number' ? feld(x) : '"' + String(x).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"'; gib('Ablesungen.csv', '\ufeff' + [['Datum', 'Strom kWh', 'Gas m³', 'Wasser m³', 'Notiz'].join(';'), ...[...S.ablesungen].sort((a, b) => a.date < b.date ? -1 : 1).map(r => [datum(r.date), q(r.strom), q(r.gas), q(r.wasser), q(r.notiz)].join(';')), '', 'Monat;' + q(S.autoName + ' kWh'), ...Object.entries(S.auto).sort().map(([k, v]) => k + ';' + q(v))].join('\r\n'), 'text/csv'); },
  alles: async () => { if (await frage('Wirklich alles löschen?', 'Ablesungen, Verträge und Einstellungen werden von diesem Gerät entfernt. Dein Backup in iCloud bleibt.', 'Alles löschen')) { tab = 'start'; await sichern('Alles gelöscht', klon(LEER)); } }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a],[data-t],.hit'); if (!b) return; if (b.classList.contains('hit')) { aus.sel = aus.sel === +b.dataset.i ? null : +b.dataset.i; return zeichne(); } b.dataset.t ? gehe(b.dataset.t) : A[b.dataset.a](b.dataset); });
document.addEventListener('input', e => { const t = e.target; if (t.dataset.m) pruefe(t.dataset.m); if (t.id === 'fdat') Object.keys(MED).forEach(pruefe); });
document.addEventListener('change', async e => { const t = e.target, altArt = V?.art;
  if (t.id === 'ausjahr') { aus.y = +t.value; aus.sel = null; zeige(); } if (t.id === 'amon') autoWahl(); if (t.id === 'vart') { vLies(); if (strg(V.art) !== strg(altArt)) V.stufen.forEach(x => x.preis = null); vMal(); }
  if (t.id === 'rwt') { const N = klon(S); N.rhythmus.wochentag = +t.value; await sichern('', N); } if (t.id === 'aname') { const N = klon(S); N.autoName = t.value.trim() || 'E-Auto'; await sichern('Name geändert', N); } });
document.addEventListener('submit', async e => { e.preventDefault(); const N = klon(S), g = k => $('#' + k).value.trim();
  switch (e.target.id) {
    case 'ablesung': return speichereAblesung();
    case 'autof': { const v = lies(g('akwh')), k = g('amon'); if (Number.isNaN(v) || v < 0) return $('#ae').textContent = 'Das ist keine gültige Zahl.'; const [y, m] = k.split('-').map(Number), x = M.monat('strom', y, m); if (v != null && x && !x.teil && v > x.menge) return $('#ae').textContent = `Mehr als der ganze Stromverbrauch im Monat (${zahl(x.menge)} kWh).`; if (v == null) delete N.auto[k]; else N.auto[k] = v; const sy = scrollY; await sichern(S.autoName + ' ' + MON[m - 1] + ' ' + y + (v == null ? ' gelöscht' : ' gespeichert'), N); return scrollTo(0, sy); }
    case 'vf': return vSpeichern();
    case 'rf': { const v = lies(g('rbet')); if (v == null || !(v >= 0)) return $('#re').textContent = 'Bitte den Betrag eintragen.'; N.abrechnungen[e.target.dataset.key] = { betrag: v * +g('rart') }; dlg.close(); return sichern('Rechnung gespeichert', N); }
    case 'gf': { const z = lies(g('gz')), b = lies(g('gb')); if (!g('gab') || !(z > 0) || !(b > 0)) return $('#ke').textContent = 'Bitte alle drei Felder ausfüllen.'; N.gasfaktoren = N.gasfaktoren.filter(x => x.ab !== g('gab')); N.gasfaktoren.push({ ab: g('gab'), z, b }); dlg.close(); return sichern('Umrechnung gespeichert', N); }
    case 'wf': { const a = lies(g('walt')), n = lies(g('wneu')); if (!g('wdat') || !(a >= 0) || a == null || n == null || !(n >= 0)) return $('#ke').textContent = 'Bitte alle Felder ausfüllen.'; N.wechsel.push({ id: neuId(), art: g('wart'), date: g('wdat'), alt: a, neu: n }); const k = Rechnen.modell(N, heute()).kurven[g('wart')]; if (k.some((p, i) => i && p.v < k[i - 1].v - 1e-6)) return $('#ke').textContent = 'Das passt nicht zu den Ablesungen davor oder danach.'; dlg.close(); return sichern('Zählerwechsel gespeichert', N); }
    case 'bf': { const p = $('#bpw').value; if (p !== $('#bpw2').value) return $('#be').textContent = 'Die Passwörter sind nicht gleich.'; N.backup = ds(heute()); const name = `Verbrauch-Backup-${N.backup}.json`; let ok; try { ok = await gib(name, await packe(N, p), 'application/json'); } catch { return $('#be').textContent = 'Das Sichern hat nicht geklappt.'; } if (!ok) return; dlg.close(); await sichern('', N); return toast('Backup erstellt'); }
  } });
new ResizeObserver(() => tab === 'aus' && zeichne()).observe(main);
// Bleibt die App über Nacht offen, Datum und Termine auffrischen, aber keine Eingaben verwerfen
document.addEventListener('visibilitychange', () => { if (document.hidden || heute() === ladeTag) return; ladeTag = heute(); rechne(); if (tab !== 'ein' || !edit && ![...document.querySelectorAll('main .werk input')].some(i => i.value)) { if (!dlg.open) zeige(); } });
(async () => {
  try { const d = await holen(); if (d) S = { ...klon(LEER), ...d }; rechne(); zeige(); } catch (e) { main.innerHTML = '<h1>Verbrauch</h1><p class="leer">Der Speicher auf diesem Gerät ist nicht erreichbar. Falls du im privaten Modus bist, öffne die App normal.</p>'; }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
