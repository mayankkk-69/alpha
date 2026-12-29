import { BIOMES, INDIAN_STATES, VEHICLES, CHARACTERS, PAINTS, GLOWS, HORNS, ROAD_COORDS, ROAD_W, HALF_ROAD } from './config.js';
import { saved, persist } from './storage.js';
import { sfx } from './audio.js';
import { worldData } from './world.js';
import { lifeData } from './life.js';
import { getSatelliteCanvas } from './satellite.js';
import { getManifest } from './assets/gltf-loader.js';

let lastToast = 0;
export function showToast(msg, col = 'text-amber-300', isVictory = false) {
    const n = performance.now();
    if (!isVictory && n - lastToast < 240) return;
    lastToast = n;
    const el = document.createElement('div');
    el.className = `glass toast-pop px-3.5 py-1 rounded-full font-hud text-xs font-bold tracking-wider ${col} shadow-lg ${isVictory ? 'mission-win px-5 py-1.5 text-sm' : ''}`;
    el.textContent = msg;
    document.getElementById('toastWrap').appendChild(el);
    setTimeout(() => el.remove(), isVictory ? 2400 : 1450);
}

// Smooth damped speedometer needle & speed readout
let dispSpeed = 0;
let dispNitro = 100;
export function updateSpeedometer(dt, speedKmh, maxKmh, topCap, nitro, drifting, usingNitro) {
    const absTarget = Math.abs(speedKmh);
    dispSpeed += (absTarget - dispSpeed) * Math.min(1, dt * 14);
    dispNitro += (nitro - dispNitro) * Math.min(1, dt * 10);

    const ak = Math.round(dispSpeed);
    document.getElementById('hudSpeed').textContent = ak;
    document.getElementById('hudGear').textContent = speedKmh < -1 ? 'R' : ak === 0 ? 'N' : String(Math.min(6, Math.floor(ak / (maxKmh / 5)) + 1));

    const rat = Math.min(1, dispSpeed / topCap);
    document.getElementById('speedArc').setAttribute('stroke-dashoffset', String(324 - 324 * rat));

    const nitroArc = document.getElementById('nitroArc');
    nitroArc.setAttribute('stroke-dashoffset', String(382 - 382 * (dispNitro / 100)));
    nitroArc.classList.toggle('nitro-active', usingNitro || dispNitro > 98);

    document.getElementById('speedNeedle').setAttribute('transform', `rotate(${-122 + rat * 244} 100 100)`);
    document.getElementById('hudDriftBadge').classList.toggle('hidden', !drifting);
}

export function buildSpeedTicks() {
    const g = document.getElementById('speedTicks');
    g.innerHTML = '';
    for (let i = 0; i <= 10; i++) {
        const rad = (-122 + (i / 10) * 244 - 90) * Math.PI / 180;
        const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        ln.setAttribute('x1', 100 + Math.cos(rad) * 60);
        ln.setAttribute('y1', 100 + Math.sin(rad) * 60);
        ln.setAttribute('x2', 100 + Math.cos(rad) * 68);
        ln.setAttribute('y2', 100 + Math.sin(rad) * 68);
        g.appendChild(ln);
    }
}

const radarCanvas = document.getElementById('radarCanvas');
const rCtx = radarCanvas.getContext('2d');

export function resizeRadar() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sz = window.innerWidth < 640 ? 108 : 144;
    radarCanvas.width = sz * dpr;
    radarCanvas.height = sz * dpr;
    rCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function drawRadar(state, currentState, satEnabled, activeMission) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = radarCanvas.width / dpr;
    const H = radarCanvas.height / dpr;
    const cx = W / 2, cy = H / 2, R = W / 2 - 2, sc = 0.68;

    rCtx.save();
    rCtx.setLineDash([]);
    rCtx.clearRect(0, 0, W, H);
    rCtx.beginPath();
    rCtx.arc(cx, cy, R, 0, Math.PI * 2);
    rCtx.clip();

    const satCanvas = satEnabled && currentState.id === 'dl' ? getSatelliteCanvas() : null;
    if (satCanvas) {
        // World plane is 460x460 centered at (0,0) matching the stitched Delhi satellite mosaic
        const worldSize = 460;
        const drawW = worldSize * sc;
        const drawX = cx + (-worldSize / 2 - state.x) * sc;
        const drawY = cy + (-worldSize / 2 - state.z) * sc;
        rCtx.drawImage(satCanvas, drawX, drawY, drawW, drawW);
        rCtx.fillStyle = 'rgba(10, 18, 30, 0.25)';
        rCtx.fillRect(0, 0, W, H);
        document.getElementById('satBadge').classList.remove('hidden');
    } else {
        rCtx.fillStyle = '#0f172a';
        rCtx.fillRect(0, 0, W, H);
        document.getElementById('satBadge').classList.add('hidden');
    }

    const isSeaKeep = currentState.id === 'sea_keep';

    if (isSeaKeep) {
        rCtx.fillStyle = '#072a3d';
        rCtx.fillRect(0, 0, W, H);
        document.getElementById('satBadge').classList.add('hidden');
        // Island ring guide
        rCtx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        rCtx.lineWidth = 1.5;
        rCtx.beginPath();
        rCtx.arc(cx - state.x * sc, cy - state.z * sc, 95 * sc, 0, Math.PI * 2);
        rCtx.stroke();
    } else {
        // Roads overlay (translucent when real Delhi satellite map is active)
        rCtx.fillStyle = satCanvas ? 'rgba(51, 65, 85, 0.55)' : '#334155';
        ROAD_COORDS.forEach(rc => {
            rCtx.fillRect(cx + (rc - state.x) * sc - HALF_ROAD * sc, 0, ROAD_W * sc, H);
            rCtx.fillRect(0, cy + (rc - state.z) * sc - HALF_ROAD * sc, W, ROAD_W * sc);
        });

        rCtx.save();
        rCtx.setLineDash([4, 4]);
        rCtx.strokeStyle = 'rgba(255,255,255,0.28)';
        rCtx.lineWidth = 1;
        ROAD_COORDS.forEach(rc => {
            const rx = cx + (rc - state.x) * sc, rz = cy + (rc - state.z) * sc;
            rCtx.beginPath(); rCtx.moveTo(rx, 0); rCtx.lineTo(rx, H); rCtx.stroke();
            rCtx.beginPath(); rCtx.moveTo(0, rz); rCtx.lineTo(W, rz); rCtx.stroke();
        });
        rCtx.restore();
    }

    if (activeMission && activeMission.pts[activeMission.idx]) {
        const tgt = activeMission.pts[activeMission.idx];
        rCtx.save();
        rCtx.setLineDash([5, 4]);
        rCtx.strokeStyle = '#facc15';
        rCtx.lineWidth = 2;
        rCtx.beginPath();
        rCtx.moveTo(cx, cy);
        rCtx.lineTo(cx + (tgt.x - state.x) * sc, cy + (tgt.z - state.z) * sc);
        rCtx.stroke();
        rCtx.restore();
        rCtx.fillStyle = '#facc15';
        rCtx.beginPath();
        rCtx.arc(cx + (tgt.x - state.x) * sc, cy + (tgt.z - state.z) * sc, 4.5, 0, Math.PI * 2);
        rCtx.fill();
        // Pulsing ring around active objective
        const pulseR = 6 + ((performance.now() * 0.012) % 6);
        rCtx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
        rCtx.lineWidth = 1.5;
        rCtx.beginPath();
        rCtx.arc(cx + (tgt.x - state.x) * sc, cy + (tgt.z - state.z) * sc, pulseR, 0, Math.PI * 2);
        rCtx.stroke();
    }

    worldData.landmarks.forEach(l => {
        const lx = cx + (l.x - state.x) * sc;
        const ly = cy + (l.z - state.z) * sc;
        rCtx.fillStyle = l.color;
        rCtx.beginPath();
        rCtx.arc(lx, ly, 3.6, 0, Math.PI * 2);
        rCtx.fill();
        rCtx.strokeStyle = '#0f172a';
        rCtx.lineWidth = 1;
        rCtx.stroke();
    });

    rCtx.fillStyle = '#4ade80';
    lifeData.npcs.forEach(n => {
        rCtx.fillRect(cx + (n.g.position.x - state.x) * sc - 1, cy + (n.g.position.z - state.z) * sc - 1, 2, 2);
    });

    lifeData.aiTraffic.forEach(t => {
        rCtx.fillStyle = t.type === 'cow' ? '#f8fafc' : '#38bdf8';
        rCtx.beginPath();
        rCtx.arc(cx + (t.mesh.position.x - state.x) * sc, cy + (t.mesh.position.z - state.z) * sc, 2.2, 0, Math.PI * 2);
        rCtx.fill();
    });

    if (state.heat > 0 && lifeData.policeSUV) {
        rCtx.fillStyle = Math.floor(performance.now() / 150) % 2 === 0 ? '#ef4444' : '#3b82f6';
        rCtx.beginPath();
        rCtx.arc(cx + (lifeData.policeSUV.x - state.x) * sc, cy + (lifeData.policeSUV.z - state.z) * sc, 3.5, 0, Math.PI * 2);
        rCtx.fill();
    }

    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(-state.heading);
    rCtx.fillStyle = '#fbbf24';
    rCtx.strokeStyle = '#0f172a';
    rCtx.lineWidth = 1.2;
    rCtx.beginPath();
    rCtx.moveTo(0, -7); rCtx.lineTo(5, 5.5); rCtx.lineTo(0, 2.8); rCtx.lineTo(-5, 5.5);
    rCtx.closePath();
    rCtx.fill();
    rCtx.stroke();
    rCtx.restore();
    rCtx.restore();

    rCtx.setLineDash([]);
    rCtx.strokeStyle = 'rgba(251,191,36,0.5)';
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.arc(cx, cy, R, 0, Math.PI * 2);
    rCtx.stroke();
}

export function renderVehicleUI(state, onSelectVehicle) {
    const sg = document.getElementById('startVehGrid');
    const dock = document.getElementById('vehDock');
    sg.innerHTML = '';
    dock.innerHTML = '';
    VEHICLES.forEach((v, i) => {
        const sel = i === state.vehIndex;
        const c = document.createElement('div');
        c.className = `v-card ${sel ? 'selected' : ''} rounded-xl p-1.5 text-center`;
        c.innerHTML = `<div class="text-lg">${v.icon}</div><div class="font-hud text-[9px] font-bold text-white">${v.short}</div>`;
        c.onclick = () => onSelectVehicle(i);
        sg.appendChild(c);

        const d = document.createElement('button');
        d.className = `px-2.5 py-1 rounded-xl font-hud text-[11px] font-bold border transition ${sel ? 'bg-amber-500/30 border-amber-400 text-amber-200' : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/15'}`;
        d.textContent = `${v.key} ${v.icon}`;
        d.onclick = () => onSelectVehicle(i);
        dock.appendChild(d);
    });
}

export function renderCharacterUI(state, onSelectChar) {
    const cg = document.getElementById('startCharGrid');
    if (!cg) return;
    cg.innerHTML = '';
    CHARACTERS.forEach(ch => {
        const sel = ch.id === state.charId;
        const c = document.createElement('div');
        c.className = `v-card ${sel ? 'selected' : ''} rounded-xl p-1 text-center`;
        c.innerHTML = `<div class="text-base">${ch.icon}</div><div class="font-hud text-[8px] font-bold text-white truncate">${ch.short}</div>`;
        c.onclick = () => onSelectChar(ch.id);
        cg.appendChild(c);
    });
}

export function renderGarage(state, getVehStats, rebuildPlayerRig, onSelectChar = null) {
    const v = VEHICLES[state.vehIndex];
    document.getElementById('garVehName').textContent = `${v.icon} ${v.name} (MAX ${getVehStats().maxKmh} km/h)`;

    const cDiv = document.getElementById('garChars');
    if (cDiv) {
        cDiv.innerHTML = '';
        CHARACTERS.forEach(ch => {
            const active = ch.id === state.charId;
            const b = document.createElement('button');
            b.className = `px-1.5 py-1.5 rounded-xl border text-[10px] font-hud font-bold transition ${active ? 'border-amber-400 bg-amber-500/25 text-amber-200' : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'}`;
            b.textContent = `${ch.icon} ${ch.short}`;
            b.onclick = () => {
                if (onSelectChar) onSelectChar(ch.id);
                else {
                    state.charId = ch.id; saved.charId = ch.id; persist();
                    rebuildPlayerRig();
                }
                renderGarage(state, getVehStats, rebuildPlayerRig, onSelectChar);
            };
            cDiv.appendChild(b);
        });
    }

    const vWrap = document.getElementById('garVariantsWrap');
    const vDiv = document.getElementById('garVariants');
    if (vWrap && vDiv) {
        vWrap.classList.add('hidden');
        vDiv.innerHTML = '';
        getManifest().then(manifest => {
            const list = manifest?.vehicle_variants?.[v.id];
            if (!Array.isArray(list) || list.length <= 1) return;
            vWrap.classList.remove('hidden');
            vDiv.innerHTML = '';
            const curVar = saved.variantChoice?.[v.id] || 0;
            list.forEach((item, idx) => {
                const active = curVar === idx;
                const b = document.createElement('button');
                b.className = `px-2 py-1.5 rounded-xl border text-[10px] font-hud font-bold text-left transition ${active ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200' : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'}`;
                b.textContent = item.name;
                b.onclick = () => {
                    if (!saved.variantChoice) saved.variantChoice = {};
                    saved.variantChoice[v.id] = idx;
                    persist();
                    rebuildPlayerRig();
                    renderGarage(state, getVehStats, rebuildPlayerRig);
                    showToast(`${item.name} equipped!`, 'text-cyan-300');
                };
                vDiv.appendChild(b);
            });
        });
    }

    const pDiv = document.getElementById('garPaints');
    pDiv.innerHTML = '';
    PAINTS.forEach((p, i) => {
        const owned = (saved.ownedPaints[v.id] || [0]).includes(i);
        const eq = (saved.paintChoice[v.id] || 0) === i;
        const col = p.hex !== null ? '#' + p.hex.toString(16).padStart(6, '0') : '#' + v.defCol.toString(16).padStart(6, '0');
        const b = document.createElement('button');
        b.className = `p-1.5 rounded-xl border text-[9px] font-bold transition ${eq ? 'border-amber-400 bg-amber-500/20' : 'border-white/15 bg-white/5'}`;
        b.innerHTML = `<div class="paint-swatch w-full h-4 rounded-md mb-1 border border-white/20" style="background:${col}"></div>${owned ? (eq ? 'EQUIP' : 'USE') : '₹' + p.cost}`;
        b.onclick = () => {
            if (owned) { saved.paintChoice[v.id] = i; persist(); rebuildPlayerRig(); renderGarage(state, getVehStats, rebuildPlayerRig); }
            else if (state.cash >= p.cost) {
                state.cash -= p.cost; saved.cash = state.cash;
                saved.ownedPaints[v.id] = [...(saved.ownedPaints[v.id] || [0]), i];
                saved.paintChoice[v.id] = i; persist();
                document.getElementById('hudCash').textContent = state.cash;
                sfx.playCash(); rebuildPlayerRig(); renderGarage(state, getVehStats, rebuildPlayerRig);
            } else showToast('Not enough ₹!', 'text-rose-300');
        };
        pDiv.appendChild(b);
    });

    const uDiv = document.getElementById('garUpgrades');
    uDiv.innerHTML = '';
    [['eng', 'Engine Tune', 'Top Speed'], ['tire', 'Drift Tires', 'Grip & Cash'], ['brk', 'Brakes & Susp', 'Stop & Bump'], ['nos', 'Nitro Turbo', 'Boost Rate']].forEach(([k, n, desc]) => {
        const lv = saved.upgrades[v.id]?.[k] || 0;
        const cost = 200 + lv * 180;
        const row = document.createElement('div');
        row.className = 'glass rounded-xl p-2 flex items-center justify-between';
        row.innerHTML = `<div><div class="font-hud text-xs font-bold text-white">${n} <span class="text-amber-300">Lv${lv}/3</span></div><div class="text-[9px] text-slate-400">${desc}</div></div>`;
        const btn = document.createElement('button');
        btn.className = `px-2.5 py-1 rounded-lg font-hud text-[10px] font-bold ${lv >= 3 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-cyan-500/25 hover:bg-cyan-500/40 text-cyan-200 border border-cyan-400/40'}`;
        btn.textContent = lv >= 3 ? 'MAX' : '₹' + cost;
        if (lv < 3) btn.onclick = () => {
            if (state.cash >= cost) {
                state.cash -= cost; saved.cash = state.cash;
                saved.upgrades[v.id][k] = lv + 1; persist();
                document.getElementById('hudCash').textContent = state.cash;
                sfx.playCash(); renderGarage(state, getVehStats, rebuildPlayerRig);
            } else showToast('Not enough ₹!', 'text-rose-300');
        };
        row.appendChild(btn);
        uDiv.appendChild(row);
    });

    const hDiv = document.getElementById('garHorns');
    hDiv.innerHTML = '';
    HORNS.forEach(h => {
        const owned = (saved.ownedHorns || [0]).includes(h.id);
        const eq = saved.hornChoice === h.id;
        const b = document.createElement('button');
        b.className = `py-1.5 rounded-xl border text-[10px] font-hud font-bold ${eq ? 'border-amber-400 bg-amber-500/25 text-amber-200' : 'border-white/15 bg-white/5 text-slate-200'}`;
        b.textContent = owned ? h.name : `₹${h.cost}`;
        b.onclick = () => {
            if (owned) { saved.hornChoice = h.id; persist(); sfx.playHorn(h.id); renderGarage(state, getVehStats, rebuildPlayerRig); }
            else if (state.cash >= h.cost) {
                state.cash -= h.cost; saved.cash = state.cash; saved.ownedHorns.push(h.id); saved.hornChoice = h.id; persist();
                document.getElementById('hudCash').textContent = state.cash; sfx.playHorn(h.id); renderGarage(state, getVehStats, rebuildPlayerRig);
            } else showToast('Not enough ₹!', 'text-rose-300');
        };
        hDiv.appendChild(b);
    });

    const gDiv = document.getElementById('garGlows');
    gDiv.innerHTML = '';
    GLOWS.forEach(g => {
        const owned = (saved.ownedGlows || ['off']).includes(g.id);
        const eq = saved.glowChoice === g.id;
        const b = document.createElement('button');
        b.className = `p-1 rounded-xl border text-[9px] font-bold ${eq ? 'border-amber-400 bg-amber-500/25' : 'border-white/15 bg-white/5'}`;
        b.innerHTML = `<div class="w-full h-3.5 rounded mb-0.5" style="background:${g.css}"></div>${owned ? (eq ? 'ON' : '✓') : '₹' + g.cost}`;
        b.onclick = () => {
            if (owned) { saved.glowChoice = g.id; persist(); rebuildPlayerRig(); renderGarage(state, getVehStats, rebuildPlayerRig); }
            else if (state.cash >= g.cost) {
                state.cash -= g.cost; saved.cash = state.cash; saved.ownedGlows.push(g.id); saved.glowChoice = g.id; persist();
                document.getElementById('hudCash').textContent = state.cash; rebuildPlayerRig(); renderGarage(state, getVehStats, rebuildPlayerRig);
            } else showToast('Not enough ₹!', 'text-rose-300');
        };
        gDiv.appendChild(b);
    });

    document.getElementById('btnResprayCooldown').classList.toggle('hidden', state.heat === 0);
}

export function renderStateList(q, currentState, onSelectState) {
    const list = document.getElementById('stateList');
    list.innerHTML = '';
    const f = (q || '').trim().toLowerCase();
    INDIAN_STATES.filter(s => s.name.toLowerCase().includes(f) || s.hw.toLowerCase().includes(f) || s.plate.toLowerCase().includes(f)).forEach(st => {
        const b = BIOMES[st.biome];
        const d = document.createElement('button');
        const satNote = st.id === 'dl' ? ' • 🛰️ SAT' : ' • 🏝️ 3D GLB';
        d.className = `w-full text-left rounded-xl p-2.5 border flex items-center gap-2.5 transition ${st.id === currentState.id ? 'bg-amber-500/25 border-amber-400' : 'bg-white/5 border-white/10 hover:bg-white/10'}`;
        d.innerHTML = `<span class="text-lg">${b.icon}</span><div class="min-w-0"><div class="font-hud text-xs font-bold text-white truncate">${st.name} (${st.plate})${satNote}</div><div class="text-[10px] text-amber-300">${st.hw} • ${b.name}</div></div>`;
        d.onclick = () => onSelectState(st);
        list.appendChild(d);
    });
}
