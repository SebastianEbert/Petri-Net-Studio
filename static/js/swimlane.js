        // Swimlane Petri net editor (python app.py --swimlane).
        // Format and rules: docs/swimlane/spec.md. Based on editor.js.
        const canvas = document.getElementById('editor');
        const ctx = canvas.getContext('2d');
        const helpTextUI = document.getElementById('help-text');
        const zoomLabel = document.getElementById('zoom-label');
        const modelNameDisplay = document.getElementById('model-name-display');
        const toastUI = document.getElementById('toast');
        const themeToggle = document.getElementById('theme-toggle');
        const validationUI = document.getElementById('validation');
        let width, height;

        const SL_TOOL = 'de.tudresden.inf.st.pnml.swimlane', SL_VERSION = '0.1';
        const HEADER = 40;            // width of the lane title bar on the left
        const LANE_X0 = 0, LANE_Y0 = 0;
        const MIN_LANE_H = 120, DEFAULT_LANE_H = 200, R = 20;

        // Viewport & State
        let scale = 1, offsetX = 80, offsetY = 100;
        let isPanning = false, panStartX = 0, panStartY = 0;
        let currentTool = 'Select';
        // elements holds lanes, pages and nodes. Lane: { type:'Lane', order, x, y, w, h }.
        // Handover place: Place with handover:true. Handover input: Place with isRef, handoverIn, targetId.
        let elements = {}, arcs = [], counter = 1, laneWidth = 1200;
        let selectedElement = null, draggingElement = null, resizingPage = null;
        let draggingLane = null, resizingLane = null, resizingWidth = false, dragStart = null;
        let dragOffsetX = 0, dragOffsetY = 0, selectedForArc = null, handoverStart = null;
        let linkingReference = null, mouseWorldX = 0, mouseWorldY = 0;
        let problems = [], problemIds = new Set(), problemArcs = new Set(), lastValidationHtml = '';

        let modelName = "Untitled_Swimlane_Net", isDirty = false;

        // --- Dark Mode Logic ---
        themeToggle.addEventListener('click', () => {
            document.body.classList.toggle('dark-mode');
            themeToggle.innerText = document.body.classList.contains('dark-mode') ? '☀️' : '🌙';
            redraw();
        });

        function getColors() {
            const isDark = document.body.classList.contains('dark-mode');
            return {
                grid: isDark ? '#334155' : '#cbd5e1',
                line: isDark ? '#94a3b8' : '#334155',
                refLine: isDark ? '#64748b' : '#94a3b8',
                nodeBg: isDark ? '#1e293b' : '#ffffff',
                nodeBorder: isDark ? '#00ff41' : '#1e293b',
                textMain: isDark ? '#ffffff' : '#0f172a',
                textMuted: isDark ? '#cbd5e1' : '#475569',
                pageGrad1: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
                pageGrad2: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(248, 250, 252, 0.95)',
                pageTitleBg: isDark ? 'rgba(51, 65, 85, 0.7)' : 'rgba(241, 245, 249, 0.7)',
                pageBorder: isDark ? '#00ff41' : 'rgba(226, 232, 240, 0.8)',
                laneBg: [isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(255, 255, 255, 0.75)', isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(241, 245, 249, 0.75)'],
                laneHeader: isDark ? 'rgba(51, 65, 85, 0.9)' : 'rgba(226, 232, 240, 0.95)',
                laneBorder: isDark ? '#475569' : '#94a3b8',
                pipe: isDark ? '#94a3b8' : '#475569',
                selected: isDark ? '#00bfff' : '#4f46e5',
                target: '#10b981',
                error: '#ef4444'
            };
        }

        // --- UI & State Helpers ---
        function showToast(msg, isError = false) {
            toastUI.innerText = msg; toastUI.style.background = isError ? '#ef4444' : '#10b981';
            toastUI.classList.add('show'); setTimeout(() => toastUI.classList.remove('show'), 3000);
        }

        function markDirty() { if (!isDirty) { isDirty = true; renderModelNameUI(); } }
        function markClean() { isDirty = false; renderModelNameUI(); }
        function renderModelNameUI() {
            modelNameDisplay.innerText = modelName + (isDirty ? ' *' : '');
            if (isDirty) modelNameDisplay.classList.add('dirty'); else modelNameDisplay.classList.remove('dirty');
        }

        function updateModelName(newName) {
            if (newName && newName.trim() !== "") { modelName = newName.trim().replace(/\s+/g, '_'); markDirty(); }
        }
        modelNameDisplay.addEventListener('click', () => { updateModelName(prompt("Enter new model name:", modelName)); });

        function resizeCanvas() { width = canvas.parentElement.clientWidth; height = canvas.parentElement.clientHeight; canvas.width = width; canvas.height = height; redraw(); }

        function getMousePos(e) {
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left, screenY = e.clientY - rect.top;
            return { screenX, screenY, worldX: (screenX - offsetX) / scale, worldY: (screenY - offsetY) / scale };
        }

        function setZoom(newScale, screenX = width / 2, screenY = height / 2) {
            newScale = Math.max(0.2, Math.min(newScale, 3));
            const worldXBefore = (screenX - offsetX) / scale;
            const worldYBefore = (screenY - offsetY) / scale;
            scale = newScale; offsetX = screenX - worldXBefore * scale; offsetY = screenY - worldYBefore * scale;
            zoomLabel.innerText = Math.round(scale * 100) + '%'; redraw();
        }

        function clearActiveInput() {
            const activeInput = document.getElementById('inline-editor');
            if (activeInput) activeInput.blur(); // Blur forces save and close
        }

        canvas.addEventListener('wheel', (e) => {
            e.preventDefault(); clearActiveInput();
            const { screenX, screenY } = getMousePos(e);
            setZoom(scale * (e.deltaY > 0 ? 0.9 : 1.1), screenX, screenY);
        }, { passive: false });

        document.getElementById('zoom-in').addEventListener('click', () => { clearActiveInput(); setZoom(scale * 1.2); });
        document.getElementById('zoom-out').addEventListener('click', () => { clearActiveInput(); setZoom(scale * 0.8); });
        document.getElementById('zoom-label').addEventListener('click', () => { clearActiveInput(); resetView(); });

        function resetView() { scale = 1; offsetX = 80; offsetY = 100; setZoom(1); }

        // -------------------------------------------------------------
        // Lanes
        // -------------------------------------------------------------

        function lanesSorted() { return Object.values(elements).filter(e => e.type === 'Lane').sort((a, b) => a.order - b.order); }
        function isHandoverNode(n) { return !!(n && (n.handover || n.handoverIn)); }

        // The lane an element belongs to: the lane at the top of its parent chain.
        function laneOf(el) {
            let c = el, guard = 0;
            while (c && guard++ < 1000) { if (c.type === 'Lane') return c; c = elements[c.parentId]; }
            return null;
        }
        function laneOfId(id) { return laneOf(elements[id]); }

        function laneAtY(wy) { return lanesSorted().find(l => wy >= l.y && wy < l.y + l.h) || null; }
        function laneAt(wx, wy) { return (wx >= LANE_X0 && wx <= LANE_X0 + laneWidth) ? laneAtY(wy) : null; }
        function laneHeaderAt(wx, wy) { return (wx >= LANE_X0 && wx <= LANE_X0 + HEADER) ? laneAtY(wy) : null; }
        function laneBorderAt(wx, wy) {
            if (wx < LANE_X0 || wx > LANE_X0 + laneWidth) return null;
            return lanesSorted().find(l => Math.abs(wy - (l.y + l.h)) < 6 / scale) || null;
        }
        function lanesBottom() { const ls = lanesSorted(); return ls.length ? ls[ls.length - 1].y + ls[ls.length - 1].h : LANE_Y0; }

        function handoverInputOf(h) { return Object.values(elements).find(e => e.handoverIn && e.targetId === h.id) || null; }
        function handoverPartner(n) { return n.handover ? handoverInputOf(n) : (n.handoverIn ? elements[n.targetId] : null); }

        // Content of a lane that is not pinned to its border: its places, transitions and pages, at any depth.
        function laneContent(lane) { return Object.values(elements).filter(e => e.type !== 'Lane' && !isHandoverNode(e) && laneOf(e) === lane); }

        function minLaneHeight(lane) {
            let bottom = lane.y + MIN_LANE_H;
            laneContent(lane).forEach(e => { bottom = Math.max(bottom, e.type === 'Page' ? e.y + e.h + 10 : e.y + (e.subType === 'timed' ? 50 : 30)); });
            return bottom - lane.y;
        }
        function minLaneWidth() {
            let right = LANE_X0 + 400;
            Object.values(elements).forEach(e => {
                if (e.type === 'Lane') return;
                right = Math.max(right, e.type === 'Page' ? e.x + e.w + 10 : e.x + 40);
            });
            return right - LANE_X0;
        }

        // Stack the lanes in order without gaps; content moves with its lane. Then pin the handovers.
        function layoutLanes() {
            let y = LANE_Y0;
            lanesSorted().forEach((l, i) => {
                l.order = i;
                if (typeof l.y === 'number' && l.y !== y) { const dy = y - l.y; laneContent(l).forEach(e => { e.y += dy; }); }
                l.x = LANE_X0; l.y = y; l.w = laneWidth; y += l.h;
            });
            positionHandovers();
        }

        function clampHandoverX(x) { return Math.max(LANE_X0 + HEADER + 30, Math.min(x, LANE_X0 + laneWidth - 30)); }

        // Spec 6.2: each half sits on its own lane's border facing the other lane, both at the same x.
        function positionHandovers() {
            Object.values(elements).forEach(h => {
                if (!h.handover) return;
                const S = laneOf(h), inp = handoverInputOf(h), Rl = inp ? laneOf(inp) : null;
                if (!S) return;
                const down = !Rl || Rl.order > S.order;
                h.x = clampHandoverX(h.x); h.y = down ? S.y + S.h : S.y;
                if (inp && Rl) { inp.x = h.x; inp.y = down ? Rl.y : Rl.y + Rl.h; }
            });
            Object.values(elements).forEach(n => {  // inputs without a handover place still stay on a border
                if (n.handoverIn && !(elements[n.targetId] && elements[n.targetId].handover)) {
                    const L = laneOf(n); if (L) { n.x = clampHandoverX(n.x); n.y = L.y; }
                }
            });
        }

        function newLane(name) {
            const id = makeUniqueId(sanitizeId(name || 'Lane' + (lanesSorted().length + 1)));
            const ls = lanesSorted();
            const lane = { id, name: name || id, type: 'Lane', order: ls.length, x: LANE_X0, y: lanesBottom(), w: laneWidth, h: DEFAULT_LANE_H };
            elements[id] = lane; layoutLanes(); return lane;
        }

        function deleteLane(lane) {
            if (lanesSorted().length <= 1) { showToast('A swimlane net needs at least one lane.', true); return; }
            deleteElementTree(lane.id); if (selectedElement === lane) selectedElement = null;
            layoutLanes(); markDirty(); redraw();
        }

        function fitIntoLane(el, lane) {
            const isP = el.type === 'Page', top = lane.y + (isP ? 10 : 35);
            const needed = (isP ? el.h + 20 : 70);
            if (lane.h < needed) { lane.h = needed; layoutLanes(); }
            const bottom = lane.y + lane.h - (isP ? el.h + 10 : 30);
            const ny = Math.max(top, Math.min(el.y, bottom));
            if (ny !== el.y) moveElementTree(el, 0, ny - el.y);
        }

        function freshNet() {
            elements = {}; arcs = []; counter = 1; laneWidth = 1200;
            selectedElement = null; linkingReference = null; handoverStart = null; selectedForArc = null;
            newLane('Lane1'); newLane('Lane2');
        }

        // -------------------------------------------------------------
        // Validation (spec.md, section 5)
        // -------------------------------------------------------------

        function validate() {
            const out = [], add = (rule, id, msg, arcIdx) => out.push({ rule, id, msg, arcIdx });
            const all = Object.values(elements);
            all.forEach(el => {
                if (el.type === 'Lane') return;
                const lane = laneOf(el);
                if (!lane) add('R2', el.id, `${el.name} is outside every lane`);
                if (isHandoverNode(el) && !(elements[el.parentId] && elements[el.parentId].type === 'Lane'))
                    add('R10', el.id, `handover ${el.name} must sit directly in a lane, not in a page`);
                if (el.isRef && !el.handoverIn) {
                    const t = elements[el.targetId];
                    if (!t) add('PNML', el.id, `reference ${el.name} has no target`);
                    else if (isHandoverNode(t)) add('R6', el.id, `reference ${el.name} points to handover ${t.name}`);
                    else if (laneOf(t) !== lane) add('R6', el.id, `reference ${el.name} points into another lane`);
                }
                if (el.handoverIn) {
                    const t = elements[el.targetId];
                    if (!t || !t.handover) add('R7', el.id, `handover input ${el.name} has no handover place`);
                }
                if (el.handover) {
                    const ins = all.filter(e => e.handoverIn && e.targetId === el.id);
                    if (ins.length !== 1) add('R7', el.id, `handover ${el.name} needs exactly one input, has ${ins.length}`);
                    ins.forEach(i => { if (laneOf(i) === lane) add('R7', i.id, `handover ${el.name} hands over to its own lane`); });
                    if (el.tokens) add('R9', el.id, `handover ${el.name} must start with 0 tokens`);
                }
            });
            arcs.forEach((a, i) => {
                const s = elements[a.src], d = elements[a.dst];
                if (!s || !d) { add('PNML', null, `arc ${a.src} → ${a.dst} has a missing end`, i); return; }
                if (s.type === d.type) add('PNML', null, `arc ${s.name} → ${d.name} connects two ${s.type.toLowerCase()}s`, i);
                if (a.type === 'inhibitor' && s.type !== 'Place') add('PNML', null, `inhibitor arc ${s.name} → ${d.name} must start at a place`, i);
                if (laneOf(s) !== laneOf(d)) add('R5', null, `arc ${s.name} → ${d.name} crosses lanes; use a handover`, i);
                if (s.handover) add('R8', null, `arc leaves handover ${s.name}; consume from its input in the receiving lane`, i);
                if (d.handoverIn) add('R8', null, `arc into handover input ${d.name}; produce into the handover place in the sending lane`, i);
            });
            return out;
        }

        function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

        function updateValidation() {
            problems = validate();
            problemIds = new Set(problems.filter(p => p.id).map(p => p.id));
            problemArcs = new Set(problems.filter(p => p.arcIdx !== undefined).map(p => p.arcIdx));
            const html = problems.length === 0
                ? '<div class="val-ok">✓ Valid swimlane net</div>'
                : `<div class="val-bad">⚠ ${problems.length} problem${problems.length > 1 ? 's' : ''}</div>` +
                  problems.map((p, i) => `<div class="val-item" data-idx="${i}"><b>${p.rule}</b> ${escapeHtml(p.msg)}</div>`).join('');
            if (html !== lastValidationHtml) { validationUI.innerHTML = html; lastValidationHtml = html; }
        }

        validationUI.addEventListener('click', (e) => {
            const item = e.target.closest('.val-item'); if (!item) return;
            const p = problems[parseInt(item.getAttribute('data-idx'))]; if (!p) return;
            const el = p.id ? elements[p.id] : (p.arcIdx !== undefined ? elements[arcs[p.arcIdx].src] : null);
            if (!el) return;
            setTool('Select'); selectedElement = el;
            offsetX = width / 2 - el.x * scale; offsetY = height / 2 - el.y * scale; redraw();
        });

        // -------------------------------------------------------------
        // Auto layout: one row per lane, in the current left-to-right order
        // -------------------------------------------------------------
        function runPageLayout(parentId, startX, startY) {
            const children = Object.values(elements).filter(e => e.parentId === parentId);
            if (children.length === 0) return { w: 240, h: 180 };
            const cols = Math.ceil(Math.sqrt(children.length));
            let paddingX = 100, paddingY = 100, titleBar = 60;
            let cx = startX + paddingX, cy = startY + titleBar;
            let rowMaxH = 0, maxW = 0;
            children.forEach((child, i) => {
                if (i > 0 && i % cols === 0) { cx = startX + paddingX; cy += rowMaxH + paddingY; rowMaxH = 0; }
                if (child.type === 'Page') {
                    const size = runPageLayout(child.id, cx, cy);
                    child.x = cx; child.y = cy; child.w = size.w; child.h = size.h;
                    cx += size.w + paddingX; rowMaxH = Math.max(rowMaxH, size.h);
                } else { child.x = cx; child.y = cy; cx += 60 + paddingX; rowMaxH = Math.max(rowMaxH, 60); }
                maxW = Math.max(maxW, cx - startX);
            });
            return { w: Math.max(240, maxW), h: Math.max(180, cy + rowMaxH + paddingY - startY) };
        }

        function runAutoLayout() {
            let right = 0;
            lanesSorted().forEach(lane => {
                const children = Object.values(elements).filter(e => e.parentId === lane.id && !isHandoverNode(e)).sort((a, b) => a.x - b.x);
                let cx = LANE_X0 + HEADER + 80, top = lane.y + 50, bottom = top + 60;
                children.forEach(c => {
                    if (c.type === 'Page') {
                        c.x = cx; c.y = top;
                        const size = runPageLayout(c.id, cx, top);  // places all descendants absolutely
                        c.w = size.w; c.h = size.h;
                        cx += c.w + 80; bottom = Math.max(bottom, top + c.h);
                    } else { c.x = cx; c.y = top + 30; cx += 120; }
                });
                lane.h = Math.max(MIN_LANE_H, bottom - lane.y + 50);
                right = Math.max(right, cx);
            });
            laneWidth = Math.max(laneWidth, right - LANE_X0 + 40);
            spreadHandovers();
            layoutLanes();
        }

        // Keep handover glyphs from sitting on top of each other on the same border.
        function spreadHandovers() {
            const hs = Object.values(elements).filter(e => e.handover).sort((a, b) => a.x - b.x);
            let last = -Infinity;
            hs.forEach(h => { if (h.x < last + 60) h.x = last + 60; last = h.x; });
            const right = hs.length ? hs[hs.length - 1].x + 40 : 0;
            laneWidth = Math.max(laneWidth, right - LANE_X0);
        }

        document.getElementById('btn-autolayout').addEventListener('click', () => {
            runAutoLayout(); resetView(); markDirty(); redraw(); showToast("Lanes organized!");
        });

        // -------------------------------------------------------------
        // PNML Save / Load
        // -------------------------------------------------------------
        function xmlEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

        function generatePNMLString() {
            const TS = `tool="${SL_TOOL}" version="${SL_VERSION}"`;
            const usedIds = new Set(Object.keys(elements));
            const uniqueId = (base) => { let id = base, n = 2; while (usedIds.has(id)) id = base + '_' + n++; usedIds.add(id); return id; };
            const rootId = uniqueId('root');
            let arcNo = 1;
            const arcIds = arcs.map(() => { let id; do { id = 'a' + arcNo++; } while (usedIds.has(id)); usedIds.add(id); return id; });

            let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<pnml xmlns="http://www.pnml.org/version-2009/grammar/pnml">\n';
            xml += `  <net id="${xmlEsc(sanitizeId(modelName) || 'net')}" type="http://www.pnml.org/version-2009/grammar/ptnet">\n`;
            xml += `    <name><text>${xmlEsc(modelName)}</text></name>\n`;
            xml += `    <toolspecific ${TS}><swimlaneNet orientation="horizontal"/></toolspecific>\n`;
            xml += `    <page id="${rootId}">\n`;

            function serializeArc(i, ind) {
                const arc = arcs[i];
                let out = `${ind}<arc id="${arcIds[i]}" source="${xmlEsc(arc.src)}" target="${xmlEsc(arc.dst)}">\n`;
                if (arc.type === 'inhibitor') out += `${ind}  <toolspecific tool="ModernPetriEditor" version="1.0" type="inhibitor"/>\n`;
                return out + `${ind}</arc>\n`;
            }

            function serializeNode(el, ind) {
                const name = `${ind}  <name><text>${xmlEsc(el.name)}</text></name>\n`;
                const pos = `${ind}  <graphics><position x="${Math.round(el.x)}" y="${Math.round(el.y)}"/></graphics>\n`;
                if (el.type === 'Page') {
                    let out = `${ind}<page id="${xmlEsc(el.id)}">\n${name}`;
                    out += `${ind}  <graphics><position x="${Math.round(el.x)}" y="${Math.round(el.y)}"/><dimension x="${Math.round(el.w)}" y="${Math.round(el.h)}"/></graphics>\n`;
                    Object.values(elements).forEach(c => { if (c.parentId === el.id) out += serializeNode(c, ind + '  '); });
                    return out + `${ind}</page>\n`;
                }
                if (el.type === 'Place') {
                    if (el.isRef) {
                        let out = `${ind}<referencePlace id="${xmlEsc(el.id)}" ref="${xmlEsc(el.targetId || '')}">\n${name}`;
                        if (el.handoverIn) out += `${ind}  <toolspecific ${TS}><handoverIn/></toolspecific>\n`;
                        return out + pos + `${ind}</referencePlace>\n`;
                    }
                    let out = `${ind}<place id="${xmlEsc(el.id)}">\n${name}`;
                    if (el.handover) out += `${ind}  <toolspecific ${TS}><handover/></toolspecific>\n`;
                    else out += `${ind}  <initialMarking><text>${el.tokens}</text></initialMarking>\n`;
                    return out + pos + `${ind}</place>\n`;
                }
                if (el.isRef) return `${ind}<referenceTransition id="${xmlEsc(el.id)}" ref="${xmlEsc(el.targetId || '')}">\n${name}${pos}${ind}</referenceTransition>\n`;
                let out = `${ind}<transition id="${xmlEsc(el.id)}">\n${name}`;
                out += `${ind}  <toolspecific tool="de.tudresden.inf.st.pnml.distributedPN" version="0.2">\n`;
                if (el.subType === 'timed') out += `${ind}    <type>timeTransitionType</type>\n${ind}    <time start="${el.timeStart}" end="${el.timeEnd}"/>\n`;
                else out += `${ind}    <type>discreteTransitionType</type>\n`;
                out += `${ind}  </toolspecific>\n`;
                return out + pos + `${ind}</transition>\n`;
            }

            const written = new Set();
            lanesSorted().forEach(lane => {
                const ind = '      ';
                xml += `${ind}<page id="${xmlEsc(lane.id)}">\n`;
                xml += `${ind}  <name><text>${xmlEsc(lane.name)}</text></name>\n`;
                xml += `${ind}  <toolspecific ${TS}><lane order="${lane.order}"${lane.color ? ` color="${lane.color}"` : ''}/></toolspecific>\n`;
                xml += `${ind}  <graphics><position x="${lane.x}" y="${Math.round(lane.y)}"/><dimension x="${Math.round(lane.w)}" y="${Math.round(lane.h)}"/></graphics>\n`;
                Object.values(elements).forEach(c => { if (c.parentId === lane.id) xml += serializeNode(c, ind + '  '); });
                arcs.forEach((a, i) => { if (laneOfId(a.src) === lane) { xml += serializeArc(i, ind + '  '); written.add(i); } });
                xml += `${ind}</page>\n`;
            });
            arcs.forEach((a, i) => { if (!written.has(i)) xml += serializeArc(i, '      '); });  // invalid (R2), kept so nothing is lost
            xml += '    </page>\n  </net>\n</pnml>\n';
            return xml;
        }

        async function handleSave() {
            try {
                const msg = await PnmlStore.save(generatePNMLString(), modelName);
                if (msg) {
                    markClean();
                    if (problems.length) showToast(`${msg} (${problems.length} rule violation${problems.length > 1 ? 's' : ''})`, true);
                    else showToast(msg);
                }
            } catch (err) { console.error(err); showToast(`Save failed: ${err.message}`, true); }
        }

        function handleOpen() { PnmlStore.open(document.getElementById('file-input'), importPNML); }

        // Namespace-agnostic DOM helpers
        function kids(node, tag) { return Array.from(node.children).filter(c => c.localName === tag); }
        function kid(node, tag) { return kids(node, tag)[0] || null; }
        function labelText(node, tag) { const n = kid(node, tag); const t = n && kid(n, 'text'); return t ? t.textContent : null; }
        function slAnnotations(node) { return kids(node, 'toolspecific').filter(t => t.getAttribute('tool') === SL_TOOL).flatMap(t => Array.from(t.children)); }
        function slAnnotation(node, name) { return slAnnotations(node).find(a => a.localName === name) || null; }
        function graphicsOf(node) {
            const g = kid(node, 'graphics'); if (!g) return null;
            const p = kid(g, 'position'), d = kid(g, 'dimension');
            return { x: p ? parseFloat(p.getAttribute('x')) : null, y: p ? parseFloat(p.getAttribute('y')) : null,
                     w: d ? parseFloat(d.getAttribute('x')) : null, h: d ? parseFloat(d.getAttribute('y')) : null };
        }

        function parseChild(child, parentId) {
            const tag = child.localName, id = child.getAttribute('id');
            if (tag === 'arc') {
                const inhibitor = kids(child, 'toolspecific').some(t => t.getAttribute('type') === 'inhibitor');
                arcs.push({ src: child.getAttribute('source'), dst: child.getAttribute('target'), type: inhibitor ? 'inhibitor' : 'normal' });
                return;
            }
            if (!id || !['place', 'transition', 'page', 'referencePlace', 'referenceTransition'].includes(tag)) return;
            const name = labelText(child, 'name') || id, g = graphicsOf(child) || {};
            const x = g.x ?? 100, y = g.y ?? 100;
            if (tag === 'page') {
                elements[id] = { id, name, type: 'Page', x, y, w: g.w ?? 240, h: g.h ?? 180, isRef: false, parentId, tokens: 0 };
                Array.from(child.children).forEach(c => parseChild(c, id));
            } else if (tag === 'place') {
                const handover = !!slAnnotation(child, 'handover');
                const tokens = parseInt(labelText(child, 'initialMarking')) || 0;
                elements[id] = { id, name, type: 'Place', x, y, isRef: false, parentId, tokens, handover };
            } else if (tag === 'transition') {
                let subType = 'discrete', timeStart = 0, timeEnd = 0;
                kids(child, 'toolspecific').forEach(ts => {
                    const t = kid(ts, 'type');
                    if (t && t.textContent.trim() === 'timeTransitionType') {
                        subType = 'timed'; const time = kid(ts, 'time');
                        if (time) { timeStart = parseInt(time.getAttribute('start')) || 0; timeEnd = parseInt(time.getAttribute('end')) || 0; }
                    }
                });
                elements[id] = { id, name, type: 'Transition', subType, timeStart, timeEnd, x, y, isRef: false, parentId, tokens: 0 };
            } else if (tag === 'referencePlace') {
                const handoverIn = !!slAnnotation(child, 'handoverIn');
                elements[id] = { id, name, type: 'Place', x, y, isRef: true, handoverIn, parentId, targetId: child.getAttribute('ref'), tokens: 0 };
            } else {
                elements[id] = { id, name, type: 'Transition', x, y, isRef: true, parentId, targetId: child.getAttribute('ref'), tokens: 0 };
            }
        }

        function importPNML(file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                const doc = new DOMParser().parseFromString(e.target.result, "application/xml");
                const net = doc.getElementsByTagNameNS('*', 'net')[0];
                if (!net) { showToast('No <net> found in this file.', true); return; }
                elements = {}; arcs = []; counter = 1; selectedElement = null; linkingReference = null; handoverStart = null;
                modelName = labelText(net, 'name') || net.getAttribute('id') || 'Imported_Net';

                const isSwimlane = !!slAnnotation(net, 'swimlaneNet');
                const diagram = kid(net, 'page');
                const loose = [];
                let importedWidth = 0;
                if (diagram) {
                    Array.from(diagram.children).forEach(c => {
                        const laneAnn = isSwimlane && c.localName === 'page' ? slAnnotation(c, 'lane') : null;
                        if (laneAnn) {
                            const id = c.getAttribute('id'), g = graphicsOf(c) || {};
                            const color = laneAnn.getAttribute('color');
                            elements[id] = { id, name: labelText(c, 'name') || id, type: 'Lane', order: parseInt(laneAnn.getAttribute('order')) || 0,
                                             x: LANE_X0, y: g.y, h: g.h || DEFAULT_LANE_H, w: g.w,
                                             color: /^#[0-9a-fA-F]{6}$/.test(color || '') ? color.toLowerCase() : null };
                            importedWidth = Math.max(importedWidth, g.w || 0);
                            Array.from(c.children).forEach(cc => parseChild(cc, id));
                        } else loose.push(c);
                    });
                }
                // Sort lanes by their order, then renumber 0..n-1
                const lanes = Object.values(elements).filter(el => el.type === 'Lane').sort((a, b) => a.order - b.order);
                lanes.forEach((l, i) => { l.order = i; });
                let target = lanes[0];
                if (!target) {
                    target = { id: makeUniqueId('Lane1'), name: 'Lane1', type: 'Lane', order: 0, x: LANE_X0, y: undefined, h: DEFAULT_LANE_H };
                    elements[target.id] = target;
                }
                const looseCount = loose.filter(c => c.localName !== 'name' && c.localName !== 'toolspecific' && c.localName !== 'graphics').length;
                loose.forEach(c => parseChild(c, target.id));

                // Lanes without stored geometry (plain PNML) wrap around their content.
                lanesSorted().forEach(l => {
                    if (typeof l.y === 'number' && !isNaN(l.y)) return;
                    const content = laneContent(l);
                    if (!content.length) { l.y = LANE_Y0; return; }
                    const top = Math.min(...content.map(c => c.type === 'Page' ? c.y : c.y - 30));
                    l.y = top - 40; l.h = Math.max(MIN_LANE_H, minLaneHeight(l));
                });
                // Keep content right of the lane headers
                const nonLane = Object.values(elements).filter(el => el.type !== 'Lane');
                if (nonLane.length) {
                    const minX = Math.min(...nonLane.map(el => el.type === 'Page' ? el.x - 10 : el.x - 35));
                    const dx = LANE_X0 + HEADER - minX;
                    if (dx > 0) nonLane.forEach(el => { el.x += dx; });
                }
                laneWidth = Math.max(importedWidth || 1000, minLaneWidth());
                lanesSorted().forEach(l => { l.h = Math.max(l.h, minLaneHeight(l)); });
                layoutLanes();

                let maxNum = 0; for (let id in elements) { let num = parseInt(id.replace(/\D/g, '')); if (!isNaN(num) && num > maxNum) maxNum = num; }
                counter = maxNum + 1; resetView(); markClean(); redraw();
                if (!isSwimlane) showToast(`Plain PNML: everything was put into lane ${target.name}.`);
                else if (looseCount) showToast(`${looseCount} element(s) outside the lanes were put into lane ${target.name}.`, true);
            }; reader.readAsText(file);
        }

        document.getElementById('btn-save').addEventListener('click', handleSave);
        document.getElementById('btn-open').addEventListener('click', handleOpen);
        document.getElementById('file-input').addEventListener('change', (e) => { if (e.target.files.length > 0) { PnmlStore.openedFromInput(e.target.files[0]); importPNML(e.target.files[0]); e.target.value = ''; } });

        window.addEventListener('keydown', function(e) {
            if (document.getElementById('inline-editor')) return;
            if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
                e.preventDefault(); e.stopPropagation(); handleSave(); return false;
            }
            if (e.key === 'Escape') { setTool('Select'); return; }
            if ((e.key === 'Backspace' || e.key === 'Delete') && currentTool === 'Select' && selectedElement) {
                e.preventDefault();
                if (selectedElement.type === 'Lane') deleteLane(selectedElement);
                else { deleteElementTree(selectedElement.id); selectedElement = null; markDirty(); redraw(); }
                return false;
            }
        }, { capture: true });

        // -------------------------------------------------------------
        // Interaction Logic
        // -------------------------------------------------------------
        const HELP = {
            'Select': 'Drag a lane title to reorder, its bottom edge to resize. Right-click a lane to color, rename or delete it.',
            'Handover': 'Click in the sending lane where the handover should be.',
            'Arc': 'Click source, then target (same lane).',
            'Inhibitor': 'Click a place, then a transition (same lane).',
            'Ref Place': 'Click to place the reference, then click its target in the same lane.',
            'Ref Transition': 'Click to place the reference, then click its target in the same lane.',
            'Delete': 'Click a node, arc, page or lane title to delete it.'
        };
        function updateHelp() { helpTextUI.innerText = HELP[currentTool] || 'Click inside a lane to place the element.'; }

        function setTool(toolName) {
            currentTool = toolName; selectedForArc = null; handoverStart = null; if (toolName !== 'Select') selectedElement = null;
            if (linkingReference && toolName !== 'Ref Place' && toolName !== 'Ref Transition') { delete elements[linkingReference.id]; linkingReference = null; markDirty(); }
            document.querySelectorAll('.tool-btn').forEach(b => { if (b.parentElement.id === 'toolbar') { b.classList.remove('active'); if (b.getAttribute('data-tool') === toolName) b.classList.add('active'); }});
            canvas.style.cursor = toolName === 'Select' ? 'default' : 'crosshair'; updateHelp(); redraw();
        }

        document.querySelectorAll('#toolbar .tool-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const currentBtn = e.target.closest('.tool-btn'); if (!currentBtn) return;
                const tool = currentBtn.getAttribute('data-tool');
                if (tool === 'Clear') { freshNet(); PnmlStore.forget(); modelName = "Untitled_Swimlane_Net"; resetView(); setTool('Select'); markDirty(); return; }
                if (tool === 'Add Lane') { const l = newLane(); setTool('Select'); selectedElement = l; markDirty(); redraw(); showToast(`Added ${l.name}.`); return; }
                setTool(tool);
            });
        });

        function deleteElementTree(id) {
            const el = elements[id]; if (!el) return;
            delete elements[id];
            for (let cid in elements) { if (elements[cid] && elements[cid].parentId === id) deleteElementTree(cid); }
            for (let rid in elements) { if (elements[rid] && elements[rid].isRef && elements[rid].targetId === id) deleteElementTree(rid); }
            if (el.handoverIn && el.targetId) deleteElementTree(el.targetId);  // a handover is one element: both halves go
            arcs = arcs.filter(a => a.src !== id && a.dst !== id);
        }

        // Derive a valid PNML id (xs:ID) from a display name, kept unique across elements.
        function sanitizeId(name) {
            let id = String(name).trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_.-]/g, '_');
            if (id && !/^[A-Za-z_]/.test(id)) id = '_' + id;
            return id;
        }
        function makeUniqueId(base, ignoreId) {
            if (!base) return ignoreId;
            let id = base, n = 2;
            while (elements[id] && id !== ignoreId) { id = base + '_' + n++; }
            return id;
        }

        function changeId(node, newId) {
            const oldId = node.id; if (newId === oldId) return;
            delete elements[oldId]; node.id = newId; elements[newId] = node;
            for (let cid in elements) {
                if (elements[cid].parentId === oldId) elements[cid].parentId = newId;
                if (elements[cid].targetId === oldId) elements[cid].targetId = newId;
            }
            arcs.forEach(a => { if (a.src === oldId) a.src = newId; if (a.dst === oldId) a.dst = newId; });
        }

        // Rename an element and sync its id. A handover is renamed as a whole: the input gets <id>_in.
        function renameElement(node, newName) {
            if (node.handoverIn && elements[node.targetId]) node = elements[node.targetId];
            node.name = newName;
            changeId(node, makeUniqueId(sanitizeId(newName), node.id));
            if (node.handover) {
                const inp = handoverInputOf(node);
                if (inp) { inp.name = newName; changeId(inp, makeUniqueId(node.id + '_in', inp.id)); }
            }
        }

        function getDepth(el) { let d = 0; let c = el; while (c.parentId && elements[c.parentId] && d < 1000) { d++; c = elements[c.parentId]; } return d; }

        function getDeepestPageAt(wx, wy) {
            let found = null, maxD = -1;
            for (let id in elements) {
                const el = elements[id];
                if (el.type === 'Page' && wx >= el.x && wx <= el.x + el.w && wy >= el.y && wy <= el.y + el.h) { let d = getDepth(el); if (d > maxD) { maxD = d; found = el; } }
            } return found;
        }

        // A handover half is only hit on its own side of the border.
        function hitsNode(n, wx, wy) {
            if (n.type === 'Page' || n.type === 'Lane') return false;
            if (isHandoverNode(n)) return Math.hypot(n.x - wx, n.y - wy) < R + 2 && laneAtY(wy) === laneOf(n);
            return Math.abs(n.x - wx) < 22 && Math.abs(n.y - wy) < 22;
        }

        function getNodeAt(wx, wy) {
            for (let id in elements) { if (hitsNode(elements[id], wx, wy)) return elements[id]; }
            return getDeepestPageAt(wx, wy);
        }

        function getEditableTarget(wx, wy) {
            const sortedIds = Object.keys(elements).sort((a, b) => getDepth(elements[b]) - getDepth(elements[a]));
            for (let id of sortedIds) {
                const n = elements[id];
                if (n.type === 'Lane' || n.type === 'Page') continue;
                if (hitsNode(n, wx, wy)) return { node: n, type: 'name' };
                if (!isHandoverNode(n) && Math.abs(n.x - wx) < 50 && wy >= n.y - 40 && wy <= n.y - 10) return { node: n, type: 'name' };
                if (n.subType === 'timed' && Math.abs(n.x - wx) < 50 && wy >= n.y + 20 && wy <= n.y + 45) return { node: n, type: 'timing' };
            }
            for (let id of sortedIds) {
                const n = elements[id];
                if (n.type === 'Page' && wx >= n.x && wx <= n.x + n.w && wy >= n.y && wy <= n.y + 36) return { node: n, type: 'name' };
            }
            const lane = laneHeaderAt(wx, wy);
            return lane ? { node: lane, type: 'name' } : null;
        }

        function getCenter(node) { return node.type === 'Page' ? { x: node.x + node.w/2, y: node.y + node.h/2 } : { x: node.x, y: node.y }; }
        function getPerimeterPoint(node, tx, ty) {
            const c = getCenter(node); const a = Math.atan2(ty - c.y, tx - c.x);
            if (node.type === 'Place') return { x: c.x + R * Math.cos(a), y: c.y + R * Math.sin(a) };
            const hw = node.type === 'Page' ? node.w/2 : 15, hh = node.type === 'Page' ? node.h/2 : 20;
            const acos = Math.abs(Math.cos(a)), asin = Math.abs(Math.sin(a));
            const d = (hw * asin < hh * acos) ? (hw / acos) : (hh / asin);
            return { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
        }

        function distToSegment(px, py, a, b) {
            const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
            const t = len2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0;
            return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
        }

        function getArcIndexAt(wx, wy) {
            let best = -1, bestD = 6 / scale;
            arcs.forEach((arc, i) => {
                const s = elements[arc.src], d = elements[arc.dst];
                if (!s || !d) return;
                const st = getPerimeterPoint(s, getCenter(d).x, getCenter(d).y), en = getPerimeterPoint(d, getCenter(s).x, getCenter(s).y);
                const dist = distToSegment(wx, wy, st, en);
                if (dist <= bestD) { bestD = dist; best = i; }
            });
            return best;
        }

        function moveElementTree(el, dx, dy) {
            el.x += dx; el.y += dy;
            for (let id in elements) { if (elements[id].parentId === el.id) moveElementTree(elements[id], dx, dy); }
        }

        // --- Rules checked while editing (spec.md, section 5) ---
        function arcRefusal(src, dst, type) {
            if (src.type === dst.type) return `Cannot connect ${src.type} to ${dst.type}!`;
            if (type === 'inhibitor' && src.type !== 'Place') return 'An inhibitor arc must start at a place.';
            if (laneOf(src) !== laneOf(dst)) return 'Arcs cannot cross lanes. Use a Handover instead.';
            if (src.handover) return `Tokens leave handover "${src.name}" only in the receiving lane, through its input.`;
            if (dst.handoverIn) return `Only the sending lane puts tokens into handover "${dst.name}".`;
            return null;
        }
        function referenceRefusal(ref, target) {
            if (!target || target.type !== ref.type || target.isRef) return `Pick a ${ref.type.toLowerCase()} as the target.`;
            if (isHandoverNode(target)) return 'A handover can only be referenced by its own input.';
            if (laneOf(target) !== laneOf(ref)) return 'References must stay in their lane. Use a Handover to cross lanes.';
            return null;
        }

        canvas.addEventListener('dblclick', (e) => {
            if (linkingReference || currentTool === 'Delete') return;
            const { worldX, worldY } = getMousePos(e);
            const target = getEditableTarget(worldX, worldY);
            if (target) openInlineEditor(target.node, target.type);
        });

        function openInlineEditor(node, editType) {
            clearActiveInput();

            let targetWorldY = node.y - 26, textAlign = 'center', inputScreenX = offsetX + node.x * scale, transform = 'translate(-50%, -50%)';
            if (node.type === 'Page') { targetWorldY = node.y + 18; inputScreenX = offsetX + (node.x + 16) * scale; textAlign = 'left'; transform = 'translate(0, -50%)'; }
            else if (node.type === 'Lane') { targetWorldY = node.y + 20; inputScreenX = offsetX + (node.x + 6) * scale; textAlign = 'left'; transform = 'translate(0, -50%)'; }
            else if (editType === 'timing') { targetWorldY = node.y + 24; }
            else if (isHandoverNode(node)) { targetWorldY = node.y; }

            const input = document.createElement('input');
            input.id = 'inline-editor';
            input.className = editType === 'timing' ? 'inline-input timing' : 'inline-input';
            input.type = 'text';
            input.style.left = `${inputScreenX}px`;
            input.style.top = `${offsetY + targetWorldY * scale}px`;
            input.style.textAlign = textAlign;
            input.style.transform = transform;
            input.style.fontSize = `${(editType === 'timing' ? 14 : 12) * scale}px`;
            input.style.width = `${Math.max(80, node.name.length * 8) * scale}px`;
            input.value = editType === 'timing' ? `${node.timeStart}, ${node.timeEnd}` : node.name;
            document.getElementById('canvas-container').appendChild(input);
            input.focus(); input.select();

            function saveAndClose() {
                if (!document.getElementById('inline-editor')) return;
                const val = input.value.trim();
                if (val !== "") {
                    if (editType === 'timing') {
                        const parts = val.split(',').map(s => parseInt(s.trim()));
                        node.timeStart = isNaN(parts[0]) ? 0 : parts[0];
                        node.timeEnd = isNaN(parts[1]) ? node.timeStart : parts[1];
                    } else renameElement(node, val);
                    markDirty(); redraw();
                }
                input.remove();
            }
            input.addEventListener('blur', saveAndClose);
            input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') saveAndClose(); else if (ev.key === 'Escape') input.remove(); });
        }

        // -------------------------------------------------------------
        // Right-click menu on lanes: color, rename, delete
        // -------------------------------------------------------------
        const LANE_COLORS = ['#fde68a', '#fed7aa', '#fecaca', '#fbcfe8', '#e9d5ff', '#bfdbfe', '#a5f3fc', '#bbf7d0', '#e5e7eb'];
        const contextMenu = document.getElementById('context-menu');

        function hideContextMenu() { contextMenu.hidden = true; }

        function setLaneColor(lane, color) { lane.color = color; markDirty(); redraw(); }

        function showLaneMenu(lane, clientX, clientY) {
            const swatches = LANE_COLORS.map(c =>
                `<button class="swatch${lane.color === c ? ' active' : ''}" data-color="${c}" style="background:${c}" title="${c}"></button>`).join('');
            contextMenu.innerHTML = `
                <div class="cm-title">${escapeHtml(lane.name)}</div>
                <div class="cm-swatches">${swatches}
                    <label class="swatch custom" title="Custom color"><input type="color" value="${lane.color || '#bfdbfe'}"></label>
                </div>
                <button class="cm-item" data-action="no-color">No color</button>
                <div class="cm-sep"></div>
                <button class="cm-item" data-action="rename">Rename…</button>
                <button class="cm-item" data-action="add-below">Add lane below</button>
                <div class="cm-sep"></div>
                <button class="cm-item danger" data-action="delete">Delete lane</button>`;
            contextMenu.onclick = (ev) => {
                const sw = ev.target.closest('[data-color]'), item = ev.target.closest('[data-action]');
                if (sw) { setLaneColor(lane, sw.getAttribute('data-color')); hideContextMenu(); return; }
                if (!item) return;
                const action = item.getAttribute('data-action');
                hideContextMenu();
                if (action === 'no-color') setLaneColor(lane, null);
                else if (action === 'rename') openInlineEditor(lane, 'name');
                else if (action === 'add-below') {
                    const l = newLane();
                    lanesSorted().filter(o => o !== l && o.order > lane.order).forEach(o => { o.order++; });
                    l.order = lane.order + 1; layoutLanes(); selectedElement = l; markDirty(); redraw();
                }
                else if (action === 'delete') deleteLane(lane);
            };
            contextMenu.querySelector('input[type=color]').addEventListener('input', (ev) => setLaneColor(lane, ev.target.value));
            const rect = canvas.getBoundingClientRect();
            contextMenu.hidden = false;
            const x = Math.min(clientX - rect.left, rect.width - contextMenu.offsetWidth - 8);
            const y = Math.min(clientY - rect.top, rect.height - contextMenu.offsetHeight - 8);
            contextMenu.style.left = `${x}px`; contextMenu.style.top = `${y}px`;
        }

        canvas.addEventListener('contextmenu', (e) => {
            e.preventDefault(); clearActiveInput();
            const { worldX, worldY } = getMousePos(e);
            const lane = laneAt(worldX, worldY);
            if (!lane) { hideContextMenu(); return; }
            setTool('Select'); selectedElement = lane; redraw();
            showLaneMenu(lane, e.clientX, e.clientY);
        });
        document.addEventListener('mousedown', (e) => { if (!contextMenu.hidden && !contextMenu.contains(e.target)) hideContextMenu(); });
        window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideContextMenu(); });
        canvas.addEventListener('wheel', hideContextMenu);

        function startPan(screenX, screenY) { isPanning = true; panStartX = screenX - offsetX; panStartY = screenY - offsetY; canvas.style.cursor = 'grabbing'; }

        canvas.addEventListener('mousedown', (e) => {
            clearActiveInput();
            const { screenX, screenY, worldX, worldY } = getMousePos(e);

            if (e.button === 2) return;  // right button: context menu
            if (e.button === 1) { startPan(screenX, screenY); return; }

            if (linkingReference) {
                const node = getNodeAt(worldX, worldY);
                const why = referenceRefusal(linkingReference, node && node.type !== 'Page' ? node : null);
                if (!why) { linkingReference.targetId = node.id; markDirty(); }
                else { showToast(why, true); delete elements[linkingReference.id]; }
                linkingReference = null; setTool('Select'); redraw(); return;
            }

            if (currentTool === 'Delete') {
                const node = getNodeAt(worldX, worldY);
                const arcIdx = (node && node.type !== 'Page') ? -1 : getArcIndexAt(worldX, worldY);
                if (arcIdx >= 0) { arcs.splice(arcIdx, 1); markDirty(); redraw(); }
                else if (node) { deleteElementTree(node.id); markDirty(); redraw(); }
                else { const lane = laneHeaderAt(worldX, worldY); if (lane) deleteLane(lane); }
                return;
            }

            if (currentTool === 'Select') {
                if (selectedElement && selectedElement.type === 'Page') {
                    const hX = selectedElement.x + selectedElement.w, hY = selectedElement.y + selectedElement.h;
                    if (Math.abs(worldX - hX) < 15 && Math.abs(worldY - hY) < 15) { resizingPage = selectedElement; return; }
                }
                const node = getNodeAt(worldX, worldY);
                if (node) {
                    selectedElement = node; draggingElement = node; dragOffsetX = worldX - node.x; dragOffsetY = worldY - node.y;
                    dragStart = { x: node.x, y: node.y, parentId: node.parentId, moved: false }; redraw(); return;
                }
                const header = laneHeaderAt(worldX, worldY);
                if (header) { selectedElement = header; draggingLane = header; dragStart = { y: worldY, moved: false }; redraw(); return; }
                const border = laneBorderAt(worldX, worldY);
                if (border) { resizingLane = border; return; }
                if (lanesSorted().length && Math.abs(worldX - (LANE_X0 + laneWidth)) < 6 / scale && worldY >= LANE_Y0 && worldY <= lanesBottom()) { resizingWidth = true; return; }
                selectedElement = null; startPan(screenX, screenY); redraw(); return;
            }

            if (['Place', 'Ref Place', 'Transition', 'Timed Trans', 'Ref Transition', 'Page'].includes(currentTool)) {
                const lane = laneAt(worldX, worldY);
                if (!lane || worldX < LANE_X0 + HEADER + 20) { showToast('Place elements inside a lane.', true); return; }
                const isRef = currentTool.startsWith('Ref');
                let baseType = currentTool, subType = 'discrete';
                if (currentTool === 'Timed Trans') { baseType = 'Transition'; subType = 'timed'; }
                else if (currentTool === 'Ref Transition') baseType = 'Transition';
                else if (currentTool === 'Ref Place') baseType = 'Place';

                const parent = getDeepestPageAt(worldX, worldY) || lane;
                const id = makeUniqueId((isRef ? 'R' : '') + baseType[0] + counter++);
                const el = {
                    id, name: id, type: baseType, subType, x: worldX, y: worldY, isRef, tokens: 0,
                    parentId: parent.id, targetId: null,
                    w: baseType === 'Page' ? 240 : null, h: baseType === 'Page' ? 180 : null,
                    timeStart: subType === 'timed' ? 1 : 0, timeEnd: subType === 'timed' ? 1 : 0
                };
                elements[id] = el;
                if (parent === lane) { fitIntoLane(el, lane); if (el.type === 'Page') laneWidth = Math.max(laneWidth, minLaneWidth()); layoutLanes(); }
                markDirty();
                if (isRef) { linkingReference = el; helpTextUI.innerText = 'Now click the target in the same lane.'; } else setTool('Select');
                redraw(); return;
            }

            if (currentTool === 'Handover') {
                const lane = laneAt(worldX, worldY);
                if (!lane) { showToast('Click inside a lane.', true); return; }
                if (!handoverStart) {
                    handoverStart = { lane, x: clampHandoverX(worldX) };
                    helpTextUI.innerText = `Sending lane: ${lane.name}. Now click the receiving lane.`; redraw(); return;
                }
                if (lane === handoverStart.lane) { showToast('Pick a different lane as the receiver.', true); return; }
                const id = makeUniqueId('H' + counter++);
                elements[id] = { id, name: id, type: 'Place', handover: true, isRef: false, tokens: 0, parentId: handoverStart.lane.id, x: handoverStart.x, y: 0 };
                const inId = makeUniqueId(id + '_in');
                elements[inId] = { id: inId, name: id, type: 'Place', handoverIn: true, isRef: true, targetId: id, tokens: 0, parentId: lane.id, x: handoverStart.x, y: 0 };
                positionHandovers(); markDirty(); setTool('Select'); selectedElement = elements[id]; redraw(); return;
            }

            if (currentTool === 'Token') {
                const n = getNodeAt(worldX, worldY);
                if (n && n.type === 'Place') {
                    if (n.handover || n.handoverIn) showToast('A handover always starts empty.', true);
                    else if (n.isRef) showToast('Put tokens on the referenced place itself.', true);
                    else { n.tokens++; markDirty(); setTool('Select'); }
                }
                redraw(); return;
            }

            if (currentTool === 'Arc' || currentTool === 'Inhibitor') {
                const n = getNodeAt(worldX, worldY);
                if (n && n.type !== 'Page') {
                    if (!selectedForArc) selectedForArc = n;
                    else if (selectedForArc.id !== n.id) {
                        const type = currentTool === 'Inhibitor' ? 'inhibitor' : 'normal';
                        const why = arcRefusal(selectedForArc, n, type);
                        if (why) showToast(why, true);
                        else { arcs.push({ src: selectedForArc.id, dst: n.id, type }); markDirty(); }
                        setTool('Select');
                    }
                } else selectedForArc = null;
                redraw();
            }
        });

        canvas.addEventListener('mousemove', (e) => {
            const { screenX, screenY, worldX, worldY } = getMousePos(e); mouseWorldX = worldX; mouseWorldY = worldY;
            if (isPanning) { offsetX = screenX - panStartX; offsetY = screenY - panStartY; redraw(); return; }
            if (linkingReference || handoverStart) { redraw(); return; }
            if (resizingPage) {
                resizingPage.w = Math.max(150, worldX - resizingPage.x); resizingPage.h = Math.max(100, worldY - resizingPage.y);
                const lane = laneOf(resizingPage);
                if (lane) { lane.h = Math.max(lane.h, minLaneHeight(lane)); laneWidth = Math.max(laneWidth, minLaneWidth()); layoutLanes(); }
                markDirty(); redraw(); return;
            }
            if (resizingLane) { resizingLane.h = Math.max(minLaneHeight(resizingLane), worldY - resizingLane.y); layoutLanes(); markDirty(); redraw(); return; }
            if (resizingWidth) { laneWidth = Math.max(minLaneWidth(), worldX - LANE_X0); layoutLanes(); markDirty(); redraw(); return; }
            if (draggingLane) { if (Math.abs(worldY - dragStart.y) > 5) dragStart.moved = true; redraw(); return; }
            if (!draggingElement && currentTool === 'Select') {
                const overNode = getNodeAt(worldX, worldY);
                const onBorder = !overNode && !laneHeaderAt(worldX, worldY) && laneBorderAt(worldX, worldY);
                const onRight = !overNode && Math.abs(worldX - (LANE_X0 + laneWidth)) < 6 / scale && worldY >= LANE_Y0 && worldY <= lanesBottom();
                canvas.style.cursor = onBorder ? 'ns-resize' : (onRight ? 'ew-resize' : (laneHeaderAt(worldX, worldY) ? 'grab' : 'default'));
            }
            if (draggingElement) {
                const el = draggingElement;
                let nX = worldX - dragOffsetX, nY = worldY - dragOffsetY;
                if (isHandoverNode(el)) {
                    // Both halves slide together along the lane borders
                    const x = clampHandoverX(nX), partner = handoverPartner(el);
                    el.x = x; if (partner) partner.x = x;
                    dragStart.moved = true; markDirty(); redraw(); return;
                }
                const parent = elements[el.parentId], isP = el.type === 'Page', ew = isP ? el.w : 0, eh = isP ? el.h : 0, pad = isP ? 10 : 25;
                if (parent && parent.type === 'Page') {
                    nX = Math.max(parent.x + pad, Math.min(nX, parent.x + parent.w - ew - pad));
                    nY = Math.max(parent.y + 40 + pad, Math.min(nY, parent.y + parent.h - eh - pad));
                } else if (parent && parent.type === 'Lane') {
                    // Direct lane children may move into other lanes; checked on drop
                    nX = Math.max(LANE_X0 + HEADER + pad, Math.min(nX, LANE_X0 + laneWidth - ew - pad));
                    nY = Math.max(LANE_Y0 + pad + (isP ? 0 : 10), Math.min(nY, lanesBottom() - eh - pad));
                }
                moveElementTree(el, nX - el.x, nY - el.y); dragStart.moved = true; markDirty(); redraw();
            }
        });

        function finishLaneDrag() {
            const lane = draggingLane; draggingLane = null;
            if (!dragStart.moved) return;
            const others = lanesSorted().filter(l => l !== lane);
            const index = others.filter(l => l.y + l.h / 2 < mouseWorldY).length;
            others.splice(index, 0, lane);
            // Lanes keep their content; layoutLanes moves it with the new positions
            others.forEach((l, i) => { l.order = i; });
            layoutLanes(); markDirty();
        }

        function finishElementDrag() {
            const el = draggingElement; draggingElement = null;
            if (!dragStart.moved || isHandoverNode(el)) return;
            const parent = elements[el.parentId];
            if (!parent || parent.type !== 'Lane') return;
            const probeY = el.type === 'Page' ? el.y + Math.min(el.h / 2, 30) : el.y;
            const lane = laneAtY(probeY) || parent;
            if (lane !== parent) {
                const before = validate().length;
                el.parentId = lane.id;
                if (validate().length > before) {
                    el.parentId = parent.id;
                    moveElementTree(el, dragStart.x - el.x, dragStart.y - el.y);
                    showToast(`${el.name} is connected inside ${parent.name}; it can't move to ${lane.name}.`, true);
                    return;
                }
            }
            fitIntoLane(el, lane); layoutLanes();
        }

        canvas.addEventListener('mouseup', () => {
            if (draggingLane) finishLaneDrag();
            if (draggingElement) finishElementDrag();
            resizingPage = null; resizingLane = null; resizingWidth = false;
            if (isPanning) { isPanning = false; canvas.style.cursor = currentTool === 'Select' ? 'default' : 'crosshair'; }
            redraw();
        });

        // -------------------------------------------------------------
        // Rendering
        // -------------------------------------------------------------
        function drawGrid(cols) {
            ctx.fillStyle = cols.grid; const sX = -offsetX / scale, sY = -offsetY / scale, eX = (width - offsetX) / scale, eY = (height - offsetY) / scale;
            const fX = Math.floor(sX / 24) * 24, fY = Math.floor(sY / 24) * 24;
            for (let x = fX; x < eX; x += 24) for (let y = fY; y < eY; y += 24) { ctx.beginPath(); ctx.arc(x, y, 1.5 / scale, 0, Math.PI * 2); ctx.fill(); }
        }

        function drawArc(src, dst, type, cols, isErr) {
            const st = getPerimeterPoint(src, getCenter(dst).x, getCenter(dst).y), en = getPerimeterPoint(dst, getCenter(src).x, getCenter(src).y), a = Math.atan2(en.y - st.y, en.x - st.x);
            const color = isErr ? cols.error : cols.line;
            ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.strokeStyle = color; ctx.lineWidth = isErr ? 2.5 : 1.5;
            if (type === 'inhibitor') {
                ctx.lineTo(en.x - 10 * Math.cos(a), en.y - 10 * Math.sin(a)); ctx.stroke();
                ctx.beginPath(); ctx.arc(en.x - 5 * Math.cos(a), en.y - 5 * Math.sin(a), 5, 0, Math.PI * 2); ctx.fillStyle = cols.nodeBg; ctx.fill(); ctx.stroke();
            } else {
                ctx.lineTo(en.x, en.y); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(en.x, en.y); ctx.lineTo(en.x - 12 * Math.cos(a - Math.PI / 8), en.y - 12 * Math.sin(a - Math.PI / 8)); ctx.lineTo(en.x - 12 * Math.cos(a + Math.PI / 8), en.y - 12 * Math.sin(a + Math.PI / 8)); ctx.fillStyle = color; ctx.fill();
            }
        }

        function hexToRgba(hex, alpha) {
            const n = parseInt(hex.slice(1), 16);
            return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
        }

        function luminance(hex) {
            const n = parseInt(hex.slice(1), 16);
            return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
        }

        function drawLane(l, cols) {
            const isSel = selectedElement === l, isErr = problemIds.has(l.id);
            ctx.save();
            const dark = document.body.classList.contains('dark-mode');
            ctx.fillStyle = l.color ? hexToRgba(l.color, dark ? 0.16 : 0.32) : cols.laneBg[l.order % 2]; ctx.fillRect(l.x, l.y, l.w, l.h);
            ctx.fillStyle = l.color ? hexToRgba(l.color, dark ? 0.5 : 0.9) : cols.laneHeader; ctx.fillRect(l.x, l.y, HEADER, l.h);
            ctx.strokeStyle = isErr ? cols.error : cols.laneBorder; ctx.lineWidth = 1;
            ctx.strokeRect(l.x, l.y, l.w, l.h);
            ctx.beginPath(); ctx.moveTo(l.x + HEADER, l.y); ctx.lineTo(l.x + HEADER, l.y + l.h); ctx.stroke();
            if (isSel) { ctx.strokeStyle = cols.selected; ctx.lineWidth = 2.5; ctx.strokeRect(l.x + 1, l.y + 1, HEADER - 2, l.h - 2); }
            // Name, vertical, reading bottom to top
            ctx.translate(l.x + HEADER / 2, l.y + l.h / 2); ctx.rotate(-Math.PI / 2);
            // Light text on dark custom colors (light mode; dark mode already uses light text)
            const darkHeader = l.color && !dark && luminance(l.color) < 140;
            ctx.fillStyle = isSel ? cols.selected : (darkHeader ? '#ffffff' : cols.textMain); ctx.font = '700 13px system-ui';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(l.name, 0, 0);
            ctx.restore();
        }

        // Spec 6.2: sender half is solid and shows tokens and name; receiver half is dashed. Each bulges into its own lane.
        function drawHandoverHalf(n, cols) {
            const L = laneOf(n), up = !(L && Math.abs(n.y - L.y) < 1);
            const isSel = selectedElement && (selectedElement === n || handoverPartner(selectedElement) === n);
            const isErr = problemIds.has(n.id), isTgt = n === selectedForArc;
            ctx.save();
            ctx.beginPath();
            if (up) ctx.arc(n.x, n.y, R, Math.PI, 2 * Math.PI); else ctx.arc(n.x, n.y, R, 0, Math.PI);
            ctx.closePath(); ctx.fillStyle = cols.nodeBg; ctx.fill();
            ctx.strokeStyle = isErr ? cols.error : (isSel ? cols.selected : (isTgt ? cols.target : cols.nodeBorder));
            ctx.lineWidth = isSel || isErr || isTgt ? 2.5 : 1.5;
            if (n.handoverIn) ctx.setLineDash([5, 4]);
            ctx.stroke(); ctx.setLineDash([]);
            const sign = up ? -1 : 1;
            if (n.handover) {
                if (n.tokens === 1) { ctx.beginPath(); ctx.arc(n.x, n.y + sign * 9, 5, 0, Math.PI * 2); ctx.fillStyle = cols.textMain; ctx.fill(); }
                else if (n.tokens > 1) { ctx.fillStyle = cols.textMain; ctx.font = '800 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n.tokens, n.x, n.y + sign * 9); }
                ctx.fillStyle = isSel ? cols.selected : cols.textMuted; ctx.font = '600 12px system-ui'; ctx.textAlign = 'center';
                ctx.textBaseline = up ? 'bottom' : 'top'; ctx.fillText(n.name, n.x, n.y + sign * (R + 6));
            } else {
                // small arrow into the receiving lane
                ctx.beginPath(); ctx.moveTo(n.x - 5, n.y + sign * 6); ctx.lineTo(n.x, n.y + sign * 12); ctx.lineTo(n.x + 5, n.y + sign * 6);
                ctx.strokeStyle = cols.textMuted; ctx.lineWidth = 1.5; ctx.stroke();
            }
            ctx.restore();
        }

        function drawPipes(cols) {
            Object.values(elements).forEach(h => {
                if (!h.handover) return;
                const inp = handoverInputOf(h); if (!inp || Math.abs(inp.y - h.y) < 1) return;
                ctx.save();
                ctx.fillStyle = cols.nodeBg; ctx.fillRect(h.x - 4, Math.min(h.y, inp.y), 8, Math.abs(inp.y - h.y));
                ctx.strokeStyle = cols.pipe; ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.moveTo(h.x - 4, h.y); ctx.lineTo(h.x - 4, inp.y); ctx.moveTo(h.x + 4, h.y); ctx.lineTo(h.x + 4, inp.y); ctx.stroke();
                ctx.restore();
            });
        }

        function renderElement(n, cols) {
            if (isHandoverNode(n)) { drawHandoverHalf(n, cols); return; }
            ctx.save();
            const isSel = n.id === (selectedElement?.id), isTgt = n.id === (selectedForArc?.id), isErr = problemIds.has(n.id);
            ctx.strokeStyle = isErr ? cols.error : (isSel ? cols.selected : (isTgt ? cols.target : cols.nodeBorder));
            ctx.lineWidth = isSel || isTgt || isErr ? 2.5 : 1.5; if (n.isRef) ctx.setLineDash([6, 6]);

            if (n.type === 'Page') {
                ctx.shadowColor = document.body.classList.contains('dark-mode') ? 'rgba(0,0,0,0.5)' : 'rgba(15, 23, 42, 0.08)';
                ctx.shadowBlur = 24; ctx.shadowOffsetY = 12;
                const gr = ctx.createLinearGradient(n.x, n.y, n.x, n.y + n.h); gr.addColorStop(0, cols.pageGrad1); gr.addColorStop(1, cols.pageGrad2);
                ctx.fillStyle = gr; ctx.beginPath(); ctx.roundRect(n.x, n.y, n.w, n.h, 16); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.strokeStyle = isErr ? cols.error : (isSel ? cols.selected : cols.pageBorder); ctx.stroke();
                ctx.fillStyle = cols.pageTitleBg; ctx.beginPath(); ctx.roundRect(n.x, n.y, n.w, 36, [16, 16, 0, 0]); ctx.fill();
                ctx.beginPath(); ctx.moveTo(n.x, n.y + 36); ctx.lineTo(n.x + n.w, n.y + 36); ctx.strokeStyle = cols.pageBorder; ctx.lineWidth = 1; ctx.stroke();
                ctx.fillStyle = isSel ? cols.selected : cols.textMain; ctx.font = '600 13px system-ui'; ctx.fillText(n.name, n.x + 16, n.y + 23);
                if (isSel) { ctx.fillStyle = cols.selected; ctx.beginPath(); ctx.arc(n.x + n.w - 2, n.y + n.h - 2, 5 / scale, 0, Math.PI*2); ctx.fill(); }
            } else {
                ctx.fillStyle = cols.nodeBg;
                if (n.type === 'Place') {
                    ctx.beginPath(); ctx.arc(n.x, n.y, R, 0, Math.PI*2); ctx.fill(); ctx.stroke();
                    if (n.tokens === 1) { ctx.beginPath(); ctx.arc(n.x, n.y, 6, 0, Math.PI*2); ctx.fillStyle = cols.textMain; ctx.fill(); }
                    else if (n.tokens > 1) { ctx.fillStyle = cols.textMain; ctx.font = '800 16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n.tokens, n.x, n.y); }
                } else if (n.type === 'Transition') {
                    ctx.beginPath(); ctx.roundRect(n.x - 15, n.y - 20, 30, 40, 4); ctx.fill(); ctx.stroke();
                    if (n.subType === 'timed') {
                        ctx.beginPath(); ctx.arc(n.x, n.y, 6, 0, Math.PI * 2);
                        ctx.strokeStyle = isSel ? cols.selected : cols.nodeBorder; ctx.lineWidth = 1; ctx.stroke();
                        ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(n.x, n.y - 3);
                        ctx.moveTo(n.x, n.y); ctx.lineTo(n.x + 2, n.y + 2); ctx.stroke();
                    }
                }
                ctx.restore(); ctx.save();
                ctx.fillStyle = isSel ? cols.selected : cols.textMuted;
                ctx.font = '600 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
                ctx.fillText(n.name, n.x, n.y - 26);
                if (n.subType === 'timed') { ctx.font = '600 14px monospace'; ctx.textBaseline = 'top'; ctx.fillText(`[${n.timeStart}, ${n.timeEnd}]`, n.x, n.y + 24); }
            }
            ctx.restore();
        }

        function redraw() {
            if (!width) return;
            updateValidation();
            const cols = getColors();
            ctx.clearRect(0, 0, width, height); ctx.save(); ctx.translate(offsetX, offsetY); ctx.scale(scale, scale); drawGrid(cols);
            const lanes = lanesSorted();
            lanes.forEach(l => drawLane(l, cols));
            // Lane being dragged: show where it will be inserted
            if (draggingLane && dragStart.moved) {
                const others = lanes.filter(l => l !== draggingLane);
                const index = others.filter(l => l.y + l.h / 2 < mouseWorldY).length;
                const y = index < others.length ? others[index].y : lanesBottom();
                ctx.save(); ctx.strokeStyle = cols.selected; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(LANE_X0, y); ctx.lineTo(LANE_X0 + laneWidth, y); ctx.stroke(); ctx.restore();
            }
            const sIds = Object.keys(elements).filter(id => elements[id].type !== 'Lane').sort((a, b) => getDepth(elements[a]) - getDepth(elements[b]));
            sIds.forEach(id => { if (elements[id].type === 'Page') renderElement(elements[id], cols); });
            drawPipes(cols);
            for (let id in elements) { const e = elements[id]; if (e.isRef && !e.handoverIn && e.targetId && elements[e.targetId]) {
                const tg = elements[e.targetId], c = getCenter(tg), a = Math.atan2(c.y - e.y, c.x - e.x);
                ctx.save(); ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(c.x, c.y); ctx.strokeStyle = cols.refLine; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(c.x - 10 * Math.cos(a - Math.PI / 6), c.y - 10 * Math.sin(a - Math.PI / 6)); ctx.lineTo(c.x, c.y); ctx.lineTo(c.x - 10 * Math.cos(a + Math.PI / 6), c.y - 10 * Math.sin(a + Math.PI / 6)); ctx.stroke(); ctx.restore();
            }}
            if (linkingReference) { ctx.save(); ctx.beginPath(); ctx.moveTo(linkingReference.x, linkingReference.y); ctx.lineTo(mouseWorldX, mouseWorldY); ctx.strokeStyle = cols.refLine; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); ctx.stroke(); ctx.restore(); }
            if (handoverStart) {
                const L = handoverStart.lane;
                ctx.save(); ctx.strokeStyle = cols.selected; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
                ctx.strokeRect(L.x + 1, L.y + 1, L.w - 2, L.h - 2);
                ctx.beginPath(); ctx.moveTo(handoverStart.x, L.y + L.h / 2); ctx.lineTo(handoverStart.x, mouseWorldY); ctx.stroke(); ctx.restore();
            }
            arcs.forEach((arc, i) => { if (elements[arc.src] && elements[arc.dst]) drawArc(elements[arc.src], elements[arc.dst], arc.type, cols, problemArcs.has(i)); });
            sIds.forEach(id => { if (elements[id].type !== 'Page') renderElement(elements[id], cols); });
            ctx.restore();
        }

        // --- Start ---
        window.addEventListener('resize', resizeCanvas);
        freshNet(); updateHelp(); resizeCanvas(); markClean();

        // Open the net given as ?model=<url>, e.g. /models/OrderProcess.pnml (served from --models)
        const modelParam = new URLSearchParams(window.location.search).get('model');
        if (modelParam) {
            fetch(modelParam)
                .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
                .then(blob => { PnmlStore.openedFromUrl(modelParam); importPNML(blob); })
                .catch(err => showToast(`Could not load ${modelParam}: ${err.message}`, true));
        }
