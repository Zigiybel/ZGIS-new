'use strict';
/* ZGIS Field: GIS tools (work offline on the phone, powered by Turf.js, MIT licence). Results become new layers. */
const T = window.turf;
const fc = f => ({ type: 'FeatureCollection', features: f });
const L_ = id => S.layers.find(l => l.id === id);
const isPoly = f => f.geometry && /Polygon/.test(f.geometry.type);
const isLine = f => f.geometry && /LineString/.test(f.geometry.type);
const isPt = f => f.geometry && /Point/.test(f.geometry.type);
const props = f => Object.assign({}, f.properties || {});
function polyFeats(l) { const o = []; l.features.forEach(f => { if (!isPoly(f)) return; if (f.geometry.type === 'MultiPolygon') f.geometry.coordinates.forEach(c => o.push(T.polygon(c, props(f)))); else o.push(f); }); return o; }
function ptFeats(l) { return l.features.filter(f => f.geometry && f.geometry.type === 'Point'); }
function keysOf(l) { const k = new Set(); l.features.slice(0, 100).forEach(f => Object.keys(f.properties || {}).forEach(x => k.add(x))); return [...k]; }
const clean = f => f.filter(x => x && x.geometry);

// ----- tool definitions: params = [{k, t: layer|field|num|text|sel, label, def, of, opts}] -----
const TOOLS = [
  { g: 'Geoprocessing', n: 'Buffer', d: 'Zone around features', p: [{ k: 'a', t: 'layer', label: 'Layer' }, { k: 'dist', t: 'num', label: 'Distance (m)', def: 100 }],
    run: a => clean(a.a.features.map(f => T.buffer(f, a.dist, { units: 'meters' }))) },
  { g: 'Geoprocessing', n: 'Dissolve', d: 'Merge polygons (optionally by a field)', p: [{ k: 'a', t: 'layer', label: 'Polygon layer' }, { k: 'f', t: 'field', of: 'a', label: 'Dissolve by field (optional)', opt: true }],
    run: a => { const pf = polyFeats(a.a); if (!pf.length) throw new Error('no polygons'); return T.dissolve(fc(pf), a.f ? { propertyName: a.f } : {}).features; } },
  { g: 'Geoprocessing', n: 'Union', d: 'Combine two polygon layers', p: [{ k: 'a', t: 'layer', label: 'Layer A' }, { k: 'b', t: 'layer', label: 'Layer B' }],
    run: a => { const all = polyFeats(a.a).concat(polyFeats(a.b)); if (all.length < 2) throw new Error('need polygons'); let u = all[0]; for (let i = 1; i < all.length; i++) u = T.union(u, all[i]) || u; u.properties = {}; return [u]; } },
  { g: 'Geoprocessing', n: 'Intersect', d: 'Parts of A that overlap B', p: [{ k: 'a', t: 'layer', label: 'Layer A (polygons)' }, { k: 'b', t: 'layer', label: 'Layer B (polygons)' }],
    run: a => { const o = []; polyFeats(a.a).forEach(x => polyFeats(a.b).forEach(y => { if (T.booleanDisjoint(x, y)) return; const i = T.intersect(x, y); if (i) { i.properties = props(x); o.push(i); } })); return o; } },
  { g: 'Geoprocessing', n: 'Difference (erase)', d: 'A minus B', p: [{ k: 'a', t: 'layer', label: 'Layer A (polygons)' }, { k: 'b', t: 'layer', label: 'Erase with B (polygons)' }],
    run: a => { const bs = polyFeats(a.b), o = []; polyFeats(a.a).forEach(x => { let cur = x; for (const y of bs) { if (!cur) break; if (T.booleanDisjoint(cur, y)) continue; cur = T.difference(cur, y); } if (cur) { cur.properties = props(x); o.push(cur); } }); return o; } },
  { g: 'Geoprocessing', n: 'Clip', d: 'Cut a layer with polygons', p: [{ k: 'a', t: 'layer', label: 'Layer to clip' }, { k: 'b', t: 'layer', label: 'Clip polygons' }],
    run: a => { const o = [], cl = polyFeats(a.b); a.a.features.forEach(f => cl.forEach(c => { if (isPt(f)) { if (T.booleanPointInPolygon(f, c)) o.push(f); } else if (isPoly(f)) { if (!T.booleanDisjoint(f, c)) { const i = T.intersect(f, c); if (i) { i.properties = props(f); o.push(i); } } } else if (isLine(f)) { T.lineSplit; const bb = T.bbox(c); const parts = T.lineSplit(f, T.polygonToLine(c)); const seg = parts.features.length ? parts.features : [f]; seg.forEach(s => { const m = T.along(s, T.length(s) / 2); if (T.booleanPointInPolygon(m, c)) { s.properties = props(f); o.push(s); } }); } })); return o; } },
  { g: 'Geoprocessing', n: 'Convex hull', d: 'Smallest convex area around features', p: [{ k: 'a', t: 'layer', label: 'Layer' }],
    run: a => [T.convex(fc(a.a.features))] },
  { g: 'Geoprocessing', n: 'Centroids', d: 'Centre point of each feature', p: [{ k: 'a', t: 'layer', label: 'Layer' }],
    run: a => a.a.features.map(f => T.centroid(f, { properties: props(f) })) },
  { g: 'Geoprocessing', n: 'Simplify', d: 'Fewer vertices', p: [{ k: 'a', t: 'layer', label: 'Layer (lines/polygons)' }, { k: 'tol', t: 'num', label: 'Tolerance (degrees, 0.0001 is about 11 m)', def: 0.0001 }],
    run: a => a.a.features.filter(f => !isPt(f)).map(f => T.simplify(f, { tolerance: a.tol, highQuality: false })) },
  { g: 'Geoprocessing', n: 'Merge layers', d: 'Put two layers together', p: [{ k: 'a', t: 'layer', label: 'Layer A' }, { k: 'b', t: 'layer', label: 'Layer B' }],
    run: a => a.a.features.concat(a.b.features) },
  { g: 'Geoprocessing', n: 'Bounding box', d: 'Rectangle around a layer', p: [{ k: 'a', t: 'layer', label: 'Layer' }],
    run: a => [T.bboxPolygon(T.bbox(fc(a.a.features)))] },
  { g: 'Analysis', n: 'Voronoi polygons', d: 'Nearest-point zones', p: [{ k: 'a', t: 'layer', label: 'Point layer' }],
    run: a => { const p = ptFeats(a.a); return clean(T.voronoi(fc(p), { bbox: expand(T.bbox(fc(p))) }).features.map((v, i) => { if (v) v.properties = props(p[i]); return v; })); } },
  { g: 'Analysis', n: 'TIN (triangles)', d: 'Triangulated network from points', p: [{ k: 'a', t: 'layer', label: 'Point layer' }, { k: 'z', t: 'field', of: 'a', label: 'Height field (optional)', opt: true }],
    run: a => T.tin(fc(ptFeats(a.a)), a.z || undefined).features },
  { g: 'Analysis', n: 'Points in polygon (count)', d: 'Count points in each polygon', p: [{ k: 'a', t: 'layer', label: 'Polygons' }, { k: 'b', t: 'layer', label: 'Points' }],
    run: a => { const pts = ptFeats(a.b); return polyFeats(a.a).map(pg => { const f = JSON.parse(JSON.stringify(pg)); f.properties = props(pg); f.properties.pt_count = pts.filter(p => T.booleanPointInPolygon(p, pg)).length; return f; }); } },
  { g: 'Analysis', n: 'Select within polygons', d: 'Points inside polygons', p: [{ k: 'a', t: 'layer', label: 'Points' }, { k: 'b', t: 'layer', label: 'Polygons' }],
    run: a => { const pg = polyFeats(a.b); return ptFeats(a.a).filter(p => pg.some(g => T.booleanPointInPolygon(p, g))); } },
  { g: 'Analysis', n: 'Nearest point', d: 'Distance from A to nearest B', p: [{ k: 'a', t: 'layer', label: 'From points (A)' }, { k: 'b', t: 'layer', label: 'To points (B)' }],
    run: a => { const bp = fc(ptFeats(a.b)); if (!bp.features.length) throw new Error('layer B has no points'); return ptFeats(a.a).map(p => { const n = T.nearestPoint(p, bp); const f = JSON.parse(JSON.stringify(p)); f.properties = props(p); f.properties.near_m = Math.round(T.distance(p, n, { units: 'meters' }) * 10) / 10; f.properties.near_id = n.properties.featureIndex; return f; }); } },
  { g: 'Analysis', n: 'Select by attribute', d: 'Keep features that match', p: [{ k: 'a', t: 'layer', label: 'Layer' }, { k: 'f', t: 'field', of: 'a', label: 'Field' }, { k: 'op', t: 'sel', label: 'Operator', opts: ['=', '≠', '>', '<', 'contains'] }, { k: 'v', t: 'text', label: 'Value' }],
    run: a => a.a.features.filter(f => { const x = (f.properties || {})[a.f], nx = parseFloat(x), nv = parseFloat(a.v); switch (a.op) { case '=': return String(x) === a.v || (nx === nv); case '≠': return String(x) !== a.v; case '>': return nx > nv; case '<': return nx < nv; default: return String(x == null ? '' : x).toLowerCase().includes(a.v.toLowerCase()); } }) },
  { g: 'Analysis', n: 'Add geometry fields', d: 'Length, area, x, y into attributes', p: [{ k: 'a', t: 'layer', label: 'Layer' }],
    run: a => a.a.features.map(f => { const g = JSON.parse(JSON.stringify(f)); g.properties = props(f); if (isPoly(f)) { g.properties.area_m2 = Math.round(T.area(f) * 100) / 100; g.properties.area_ha = Math.round(T.area(f) / 100) / 100; g.properties.perim_m = Math.round(T.length(T.polygonToLine(f), { units: 'meters' }) * 10) / 10; } else if (isLine(f)) g.properties.length_m = Math.round(T.length(f, { units: 'meters' }) * 10) / 10; else { const c = f.geometry.coordinates; g.properties.x = c[0]; g.properties.y = c[1]; } return g; }) },
  { g: 'Analysis', n: 'Points along lines', d: 'Regular points on a line', p: [{ k: 'a', t: 'layer', label: 'Line layer' }, { k: 'step', t: 'num', label: 'Interval (m)', def: 100 }],
    run: a => { const o = []; a.a.features.filter(isLine).forEach(f => { const len = T.length(f, { units: 'meters' }); for (let d = 0; d <= len + 1e-6; d += a.step) { const p = T.along(f, d, { units: 'meters' }); p.properties = Object.assign(props(f), { dist_m: Math.round(d) }); o.push(p); } }); return o; } },
  { g: 'Surfaces', n: 'IDW surface (points)', d: 'Interpolate a field to a grid of points', p: [{ k: 'a', t: 'layer', label: 'Point layer' }, { k: 'z', t: 'field', of: 'a', label: 'Numeric field' }, { k: 'cell', t: 'num', label: 'Grid cell (m)', def: 200 }],
    run: a => { const p = ptFeats(a.a).filter(f => isFinite(parseFloat(f.properties[a.z]))); p.forEach(f => f.properties[a.z] = parseFloat(f.properties[a.z])); if (p.length < 3) throw new Error('need 3+ points with numbers'); const g = T.interpolate(fc(p), a.cell, { gridType: 'point', property: a.z, units: 'meters', weight: 2 }); if (g.features.length > 8000) throw new Error('grid too big (' + g.features.length + ' cells). Use a larger cell size.'); return g.features; } },
  { g: 'Surfaces', n: 'Contours', d: 'Contour lines from a numeric field', p: [{ k: 'a', t: 'layer', label: 'Point layer' }, { k: 'z', t: 'field', of: 'a', label: 'Numeric field' }, { k: 'cell', t: 'num', label: 'Grid cell (m)', def: 200 }, { k: 'br', t: 'text', label: 'Levels, separated by commas', def: '' }],
    run: a => { const p = ptFeats(a.a).filter(f => isFinite(parseFloat(f.properties[a.z]))); p.forEach(f => f.properties[a.z] = parseFloat(f.properties[a.z])); if (p.length < 3) throw new Error('need 3+ points with numbers'); const g = T.interpolate(fc(p), a.cell, { gridType: 'point', property: a.z, units: 'meters', weight: 2 }); if (g.features.length > 8000) throw new Error('grid too big. Use a larger cell size.'); const vals = g.features.map(f => f.properties[a.z]), mn = Math.min(...vals), mx = Math.max(...vals); let br = a.br.split(',').map(parseFloat).filter(isFinite); if (!br.length) { const st = (mx - mn) / 6; for (let i = 1; i < 6; i++) br.push(mn + st * i); } return T.isolines(g, br, { zProperty: a.z }).features; } },
  { g: 'Grids', n: 'Hexagon grid', d: 'Hexagon cells over a layer', p: [{ k: 'a', t: 'layer', label: 'Layer (extent)' }, { k: 'cell', t: 'num', label: 'Cell size (m)', def: 500 }],
    run: a => { const g = T.hexGrid(expand(T.bbox(fc(a.a.features)), 0.0005), a.cell, { units: 'meters' }); if (g.features.length > 5000) throw new Error('too many cells. Use a larger size.'); return g.features; } },
  { g: 'Grids', n: 'Square grid', d: 'Square cells over a layer', p: [{ k: 'a', t: 'layer', label: 'Layer (extent)' }, { k: 'cell', t: 'num', label: 'Cell size (m)', def: 500 }],
    run: a => { const g = T.squareGrid(expand(T.bbox(fc(a.a.features)), 0.0005), a.cell, { units: 'meters' }); if (g.features.length > 5000) throw new Error('too many cells. Use a larger size.'); return g.features; } },
  { g: 'Statistics', n: 'Field statistics', d: 'Count, sum, mean, min, max of a field', p: [{ k: 'a', t: 'layer', label: 'Layer' }, { k: 'f', t: 'field', of: 'a', label: 'Numeric field' }], report: true,
    run: a => { const v = a.a.features.map(f => parseFloat((f.properties || {})[a.f])).filter(isFinite); if (!v.length) throw new Error('no numbers in that field'); const s = v.reduce((x, y) => x + y, 0); return `Count ${v.length}\nSum ${s.toFixed(3)}\nMean ${(s / v.length).toFixed(3)}\nMin ${Math.min(...v)}\nMax ${Math.max(...v)}`; } },
  { g: 'Statistics', n: 'Layer summary', d: 'Features, length, area', p: [{ k: 'a', t: 'layer', label: 'Layer' }], report: true,
    run: a => { let len = 0, area = 0, pt = 0; a.a.features.forEach(f => { if (isPoly(f)) area += T.area(f); else if (isLine(f)) len += T.length(f, { units: 'meters' }); else pt++; }); return `Features ${a.a.features.length} (points ${pt})\nTotal length ${(len / 1000).toFixed(3)} km\nTotal area ${(area / 1e4).toFixed(3)} ha`; } },
];
function expand(b, m = 0.01) { return [b[0] - m, b[1] - m, b[2] + m, b[3] + m]; }

// ----- UI -----
function openTools() {
  const el = document.getElementById('toolList'); el.innerHTML = '<div id="toolsHelp">Tap a tool, choose the layers, and run. The result is added as a new layer. Works offline.</div>';
  let g = '';
  TOOLS.forEach((t, i) => {
    if (t.g !== g) { g = t.g; const h = document.createElement('div'); h.className = 'tg'; h.textContent = g; el.appendChild(h); }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tool'; b.innerHTML = `${esc(t.n)}<small>${esc(t.d)}</small>`; b.onclick = () => toolForm(t); el.appendChild(b);
  });
  document.getElementById('tools').classList.remove('hidden');
}
document.getElementById('btnTools').onclick = openTools;
document.getElementById('btnToolsClose').onclick = () => document.getElementById('tools').classList.add('hidden');

function toolForm(t) {
  const layerOpts = S.layers.map(l => `<option value="${esc(l.id)}">${esc(l.name)} (${l.features.length})</option>`).join('');
  const html = t.p.map(p => {
    if (p.t === 'layer') return `<label>${esc(p.label)}</label><select data-p="${p.k}" data-t="layer">${layerOpts}</select>`;
    if (p.t === 'field') return `<label>${esc(p.label)}</label><select data-p="${p.k}" data-t="field" data-of="${p.of}"></select>`;
    if (p.t === 'sel') return `<label>${esc(p.label)}</label><select data-p="${p.k}" data-t="sel">${p.opts.map(o => `<option>${esc(o)}</option>`).join('')}</select>`;
    if (p.t === 'num') return `<label>${esc(p.label)}</label><input data-p="${p.k}" data-t="num" type="number" step="any" value="${p.def}">`;
    return `<label>${esc(p.label)}</label><input data-p="${p.k}" data-t="text" type="text" value="${esc(p.def || '')}">`;
  }).join('');
  openForm(`<h3>${esc(t.n)}</h3><div class="small">${esc(t.d)}</div>${html}<div class="row" style="margin-top:14px"><button type="button" id="tCancel">Cancel</button><button type="submit" class="ok">Run</button></div>`, () => {
    const form = document.getElementById('form');
    const fill = () => form.querySelectorAll('select[data-t=field]').forEach(sel => {
      const src = form.querySelector(`select[data-p=${sel.dataset.of}]`), l = L_(src.value), prev = sel.value;
      const p = t.p.find(x => x.k === sel.dataset.p);
      sel.innerHTML = (p.opt ? '<option value="">(none)</option>' : '') + keysOf(l).map(k => `<option ${k === prev ? 'selected' : ''}>${esc(k)}</option>`).join('');
    });
    form.querySelectorAll('select[data-t=layer]').forEach(s => s.onchange = fill); fill();
    document.getElementById('tCancel').onclick = closeForm;
    form.onsubmit = ev => {
      ev.preventDefault();
      const a = {};
      form.querySelectorAll('[data-p]').forEach(e => { const k = e.dataset.p, ty = e.dataset.t; a[k] = ty === 'layer' ? L_(e.value) : ty === 'num' ? parseFloat(e.value) : e.value; });
      try {
        if (t.p.some(p => p.t === 'num') && t.p.filter(p => p.t === 'num').some(p => !isFinite(a[p.k]) || a[p.k] <= 0)) throw new Error('Enter a number above 0');
        if (a.a && !a.a.features.length) throw new Error('Layer "' + a.a.name + '" is empty');
        const out = t.run(a);
        closeForm();
        if (t.report) { document.getElementById('tools').classList.add('hidden'); openForm(`<h3>${esc(t.n)}</h3><pre style="white-space:pre-wrap;font-size:15px">${esc(out)}</pre><div class="row"><button type="button" id="rx">Close</button></div>`, () => document.getElementById('rx').onclick = closeForm); return; }
        const feats = (out || []).filter(f => f && f.geometry);
        if (!feats.length) return toast('No result: nothing matched');
        const keys = Object.keys(feats[0].properties || {});
        const l = { id: 'L' + Date.now() + Math.floor(Math.random() * 99), name: `${t.n} - ${a.a ? a.a.name : ''}`.slice(0, 40), color: COLORS[S.layers.length % COLORS.length], visible: true, label: keys.find(k => /^(name|label|id)$/i.test(k)) || '', features: feats.map(f => ({ type: 'Feature', properties: f.properties || {}, geometry: f.geometry })) };
        S.layers.push(l); save(); render(l.id); drawLayerList(); document.getElementById('tools').classList.add('hidden'); toast(`${l.features.length} features in new layer`); zoomTo(l);
      } catch (err) { toast('Tool error: ' + (err.message || err), 4500); }
    };
  });
}

// ----- attribute table -----
function showTable(l) {
  const keys = keysOf(l).slice(0, 12), rows = l.features.slice(0, 200);
  const th = keys.map(k => `<th>${esc(k)}</th>`).join(''), tr = rows.map(f => `<tr>${keys.map(k => `<td>${esc((f.properties || {})[k])}</td>`).join('')}</tr>`).join('');
  openForm(`<h3>${esc(l.name)}</h3><div class="small">${l.features.length} features${l.features.length > 200 ? ' (first 200 shown)' : ''}</div><div class="twrap"><table class="tbl"><tr>${th}</tr>${tr}</table></div><div class="row" style="margin-top:12px"><button type="button" id="tbx">Close</button></div>`, () => document.getElementById('tbx').onclick = closeForm);
  document.getElementById('panel').classList.add('hidden');
}
window.__tools = { TOOLS, S, L_ };
