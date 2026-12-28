import * as THREE from 'three';
import {
    INDIAN_STATES, VEHICLES, CHARACTERS, PAINTS, GLOWS, NPC_QUIPS,
    RACE_ROUTES, TRIAL_ROUTE, CHAI_STOPS, WORLD_LIMIT
} from './config.js';
import { saved, persist } from './storage.js';
import { sfx } from './audio.js';
import { setMaxAnisotropy, disposeWorldGroup } from './textures.js';
import { loadDelhiSatelliteMap } from './satellite.js';
import { buildVehicleRig } from './vehicles.js';
import { worldData, buildSkyAndRain, buildCity, applyEnvironment, applyGroundSatellite } from './world.js';
import { buildSeaKeepMap, clearSeaKeepTargets, sampleSeaKeepGroundY } from './environment/sea-keep-map.js';
import { updateGlbPickups } from './environment/glb-world-props.js';
import { lifeData, lerpAngle, spawnBubble, spawnCityLife, updateNpcSpatialGridAndAvoidance, ensurePoliceGlbLoaded } from './life.js';
import { initNpcBrain, setNpcBrainConfig, getNpcBrainStatus, triggerNpcBrainHorn } from './npc-brain.js';
import { loadValidatedGltf, getManifest } from './assets/gltf-loader.js';
import { showToast, updateSpeedometer, buildSpeedTicks, resizeRadar, drawRadar, renderVehicleUI, renderCharacterUI, renderGarage, renderStateList } from './ui.js';
import { createVisualRegression } from './dev/visual-regression.js';

import { detectQualityPreset } from './rendering/quality.js';
import { createRenderer, resizeRenderer } from './rendering/renderer.js';
import { createLighting, followPlayerLight, updateNearbyPointLights, updatePlayerHeadlightSpot, updateShadowPriorities } from './rendering/lighting.js';
import { createHdriManager } from './rendering/hdri-env.js';
import { setPbrEnabled } from './materials/pbr-loader.js';
import { setGltfEnabled } from './assets/gltf-loader.js';
import { SHADER_UNIFORMS, setShadersEnabled } from './shaders/shader-uniforms.js';
import { applyColorGrading } from './rendering/color-grading.js';
import { createPostProcessor } from './rendering/postprocessing.js';
import { createPerfPanel } from './rendering/perf-panel.js';
import { createDevTweakpane } from './rendering/dev-tweakpane.js';
import { createVFXSystem } from './vfx/index.js';

// Rendering Orchestration
const quality = detectQualityPreset();
const canvasWrap = document.getElementById('canvasWrap');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.25, 500);
const renderer = createRenderer(canvasWrap, quality);
setMaxAnisotropy(Math.min(renderer.capabilities.getMaxAnisotropy(), quality.maxAnisotropy));
const lighting = createLighting(scene, quality);
const hdriManager = createHdriManager(renderer, scene, quality);
setPbrEnabled(quality.usePBRMaps !== false);
const postProcessor = createPostProcessor(renderer, scene, camera, quality);
const perfPanel = createPerfPanel(quality);

const skyGroup = new THREE.Group(); scene.add(skyGroup);
const cityGroup = new THREE.Group(); scene.add(cityGroup);
const npcGroup = new THREE.Group(); scene.add(npcGroup);
const trafficGroup = new THREE.Group(); scene.add(trafficGroup);
const fxGroup = new THREE.Group(); scene.add(fxGroup);
const missionGroup = new THREE.Group(); scene.add(missionGroup);

// Unified VFX Orchestrator
const vfx = createVFXSystem(fxGroup, quality);

// Environment & Game State
let currentState = INDIAN_STATES.find(s => s.id === saved.stateId) || INDIAN_STATES.find(s => s.id === 'dl');
let currentMap = 'city'; // 'city' | 'sea_keep'
let currentTimeMode = saved.timeMode || 'day';
let currentWeather = saved.weather || 'clear';
let satEnabled = saved.satEnabled !== false;

const state = {
    started: false, inGarage: false, vehIndex: saved.vehIndex || 0, charId: saved.charId || 'rider',
    x: 0, z: 18, groundY: 0, heading: 0, velAngle: 0, speedKmh: 0,
    drifting: false, driftScore: 0, nitro: 100,
    cash: saved.cash ?? 650, camMode: 0,
    heat: 0, heatTimer: 0, combo: 0, comboT: 0,
    hornCD: 0, hornR: 0, shake: 0, suspY: 0, suspV: 0, wheelSpin: 0, steerVis: 0
};

function beamsOn() { return currentTimeMode !== 'day' || currentWeather === 'monsoon'; }

function getVehStats() {
    const base = VEHICLES[state.vehIndex];
    const up = saved.upgrades[base.id] || { eng: 0, tire: 0, brk: 0, nos: 0 };
    return {
        ...base,
        maxKmh: Math.round(base.maxKmh * (1 + up.eng * 0.08)),
        accel: base.accel * (1 + up.eng * 0.12),
        brake: base.brake * (1 + up.brk * 0.15),
        driftMult: 1 + up.tire * 0.25,
        nosRate: 1 + up.nos * 0.25
    };
}

function getActivePaint(id) {
    const idx = saved.paintChoice[id] || 0;
    return PAINTS[idx]?.hex ?? VEHICLES.find(v => v.id === id).defCol;
}

function getActiveGlow() {
    const g = GLOWS.find(x => x.id === saved.glowChoice);
    return g ? g.hex : 0x000000;
}

let playerRig = buildVehicleRig(VEHICLES[state.vehIndex].id, getActivePaint(VEHICLES[state.vehIndex].id), currentState.plate, getActiveGlow(), beamsOn(), saved.variantChoice?.[VEHICLES[state.vehIndex].id] || 0, state.charId);
scene.add(playerRig.root);

function rebuildPlayerRig() {
    scene.remove(playerRig.root);
    const v = VEHICLES[state.vehIndex];
    playerRig = buildVehicleRig(v.id, getActivePaint(v.id), currentState.plate, getActiveGlow(), beamsOn(), saved.variantChoice?.[v.id] || 0, state.charId);
    playerRig.root.position.set(state.x, state.suspY, state.z);
    playerRig.root.rotation.y = state.heading;
    scene.add(playerRig.root);
}

function setCharacter(charId) {
    state.charId = charId; saved.charId = charId; persist();
    rebuildPlayerRig();
    renderCharacterUI(state, setCharacter);
    const ch = CHARACTERS.find(c => c.id === charId);
    if (ch && state.started) showToast(`${ch.icon} ${ch.name} selected!`, 'text-amber-300');
}

function setVehicle(idx) {
    state.vehIndex = idx; saved.vehIndex = idx; persist();
    rebuildPlayerRig();
    const st = getVehStats();
    if (state.speedKmh > st.maxKmh) state.speedKmh = st.maxKmh;
    renderVehicleUI(state, setVehicle);
renderCharacterUI(state, setCharacter);
    if (state.started) showToast(`${st.icon} ${st.name} (MAX ${st.maxKmh})`, 'text-cyan-300');
}

function addCash(amt, label) {
    state.cash += Math.round(amt); saved.cash = state.cash; persist();
    document.getElementById('hudCash').textContent = state.cash;
    sfx.playCash();
    if (label) showToast(`${label} +₹${Math.round(amt)}`, 'text-emerald-300');
}

const gpsArrow = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 4), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85 }));
gpsArrow.rotation.x = Math.PI / 2; gpsArrow.visible = false; scene.add(gpsArrow);

// Missions
let activeMission = null;
function clearMission() {
    disposeWorldGroup(missionGroup);
    activeMission = null;
    gpsArrow.visible = false;
    document.getElementById('missionPill').classList.add('hidden');
}
function spawnMissionMarker(x, z, col = 0xfacc15) {
    disposeWorldGroup(missionGroup);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 10, 20, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, 5, z); missionGroup.add(m);
    if (activeMission?.rivals) activeMission.rivals.forEach(r => missionGroup.add(r.rig.root));
}
function startRace(routeIdx) {
    const rt = RACE_ROUTES[routeIdx] || RACE_ROUTES[0];
    document.getElementById('missionsModal').classList.add('hidden');
    clearMission();
    const rivals = [0, 1].map(i => {
        const rig = buildVehicleRig('car', i === 0 ? 0x2563eb : 0xeab308, currentState.plate, 0x000000, beamsOn());
        rig.root.position.set(state.x + (i === 0 ? -3 : 3), 0, state.z + 4);
        return { rig, idx: 0, spd: 18 + i * 1.5, tag: i === 0 ? 'R1' : 'R2' };
    });
    activeMission = { type: 'race', title: rt.name, pts: rt.pts.map(p => ({ x: p[0], z: p[1] })), idx: 0, timer: 0, reward: rt.reward, rivals };
    spawnMissionMarker(activeMission.pts[0].x, activeMission.pts[0].z, 0xfacc15);
    document.getElementById('missionPill').classList.remove('hidden');
    document.getElementById('mChaiBarWrap').classList.add('hidden');
    document.getElementById('mPillIcon').textContent = '🏁';
    document.getElementById('mPillTitle').textContent = rt.name;
    vfx.camera.triggerMissionStart();
    showToast('RACE STARTED! Follow the gold arrow', 'text-amber-300');
}
function startTrial() {
    document.getElementById('missionsModal').classList.add('hidden');
    clearMission();
    activeMission = { type: 'trial', title: 'Time Trial', pts: TRIAL_ROUTE.map(p => ({ x: p[0], z: p[1] })), idx: 0, timer: 0, reward: 650, rivals: [] };
    spawnMissionMarker(activeMission.pts[0].x, activeMission.pts[0].z, 0x22d3ee);
    document.getElementById('missionPill').classList.remove('hidden');
    document.getElementById('mChaiBarWrap').classList.add('hidden');
    document.getElementById('mPillIcon').textContent = '⏱️';
    document.getElementById('mPillTitle').textContent = 'TIME TRIAL';
    vfx.camera.triggerMissionStart();
    showToast('TIME TRIAL! Beat 25s for Gold!', 'text-cyan-300');
}
function startChai() {
    document.getElementById('missionsModal').classList.add('hidden');
    clearMission();
    activeMission = { type: 'chai', title: 'Chai Express', pts: CHAI_STOPS, idx: 0, timer: 0, chaiHeat: 100, reward: 700, rivals: [] };
    spawnMissionMarker(CHAI_STOPS[0].x, CHAI_STOPS[0].z, 0xf97316);
    document.getElementById('missionPill').classList.remove('hidden');
    document.getElementById('mChaiBarWrap').classList.remove('hidden');
    document.getElementById('mPillIcon').textContent = '☕';
    document.getElementById('mPillTitle').textContent = 'CHAI HOT';
    vfx.camera.triggerMissionStart();
    showToast('DELIVER HOT CHAI! Avoid crashes!', 'text-orange-300');
}

// Dedicated Garage vehicle showcase key light (active only while in Garage)
const garageLight = new THREE.PointLight(0xfff7ed, 0, 18, 1.4);
garageLight.visible = false;
scene.add(garageLight);

function toggleGarage(open) {
    state.inGarage = open;
    garageLight.visible = open;
    garageLight.intensity = open ? 26 : 0;
    document.getElementById('garageDrawer').classList.toggle('hidden', !open);
    if (open) { state.speedKmh = 0; renderGarage(state, getVehStats, rebuildPlayerRig, setCharacter); }
}

let devPane = null;

function refreshEnv() {
    applyEnvironment(scene, lighting, currentState, currentTimeMode, currentWeather, playerRig, lifeData.aiTraffic);
    applyColorGrading(renderer, currentTimeMode, currentWeather, postProcessor);
    hdriManager.applyMood(currentTimeMode, currentWeather, worldData.skyMesh);
    if (devPane) devPane.sync();
}

async function switchMap(mapId) {
    currentMap = mapId;
    clearMission();
    const btnMap = document.getElementById('btnMap');
    if (mapId === 'sea_keep') {
        if (btnMap) {
            btnMap.classList.add('active');
            btnMap.innerHTML = '🏙️ <span class="hidden sm:inline">MAP 1</span>';
        }
        npcGroup.visible = false;
        trafficGroup.visible = false;
        showToast('Loading Sea Keep Island (Map 2)...', 'text-cyan-300');
        const res = await buildSeaKeepMap(cityGroup);
        state.x = 0; state.z = 96; state.heading = 0; state.velAngle = 0; state.speedKmh = 0;
        state.groundY = sampleSeaKeepGroundY(state.x, state.z, 0);
        document.getElementById('hudStateLabel').textContent = 'MAP 2 • SEA KEEP';
        refreshEnv();
        showToast(res.ok ? '🏝️ Map 2: Sea Keep Island Loaded!' : '⚠️ Could not load Sea Keep GLB', res.ok ? 'text-emerald-300' : 'text-rose-300');
    } else {
        if (btnMap) {
            btnMap.classList.remove('active');
            btnMap.innerHTML = '🏝️ <span class="hidden sm:inline">MAP 2</span>';
        }
        clearSeaKeepTargets();
        npcGroup.visible = true;
        trafficGroup.visible = true;
        state.x = 0; state.z = 18; state.groundY = 0; state.heading = 0; state.velAngle = 0; state.speedKmh = 0;
        buildCity(cityGroup, currentState, satEnabled, { enableLOD: quality.enableLOD });
        spawnCityLife(npcGroup, trafficGroup, currentState.plate, beamsOn());
        refreshEnv();
        showToast(`🏙️ Map 1: ${currentState.name}`, 'text-amber-200');
    }
}

function rebuildWorldForState(st) {
    currentState = st; saved.stateId = st.id; persist();
    if (st.id === 'sea_keep') {
        switchMap('sea_keep');
        return;
    }
    if (currentMap !== 'city') {
        switchMap('city');
        return;
    }
    buildCity(cityGroup, st, satEnabled, { enableLOD: quality.enableLOD });
    spawnCityLife(npcGroup, trafficGroup, st.plate, beamsOn());
    rebuildPlayerRig();
    refreshEnv();
}

function triggerHorn() {
    if (state.hornCD > 0) return;
    state.hornCD = 0.8;
    sfx.playHorn(saved.hornChoice || 0);
    if (worldData.hornRing) {
        worldData.hornRing.visible = true;
        worldData.hornRing.position.set(state.x, 0.35, state.z);
        worldData.hornRing.scale.set(1, 1, 1);
        worldData.hornRing.material.opacity = 0.88;
        state.hornR = 1;
    }
    lifeData.aiTraffic.forEach(t => {
        if (t.type === 'cow' && Math.hypot(t.mesh.position.x - state.x, t.mesh.position.z - state.z) < 18) {
            sfx.playMoo(); t.hopV = 4.5;
            spawnBubble(t.mesh.position.clone().add(new THREE.Vector3(0, 2.2, 0)), 'Mooo! 🐄', 1.7);
        }
    });
    triggerNpcBrainHorn(lifeData.npcs, state, spawnBubble);
}

// Inputs
const keys = { w: false, s: false, a: false, d: false, space: false, shift: false };

document.getElementById('btnPlay').onclick = () => { sfx.init(); sfx.resume(); state.started = true; document.getElementById('startScreen').classList.add('hidden'); document.getElementById('hud').classList.remove('hidden'); };
document.getElementById('btnMap').onclick = () => switchMap(currentMap === 'city' ? 'sea_keep' : 'city');
document.getElementById('btnSat').onclick = () => {
    satEnabled = !satEnabled; saved.satEnabled = satEnabled; persist();
    document.getElementById('btnSat').classList.toggle('active', satEnabled);
    applyGroundSatellite(currentState, satEnabled);
    buildCity(cityGroup, currentState, satEnabled, { enableLOD: quality.enableLOD });
    refreshEnv();
    showToast(satEnabled ? '🛰️ Delhi Satellite Map ON' : 'Satellite Map OFF', 'text-emerald-300');
};
document.getElementById('btnOpenStates').onclick = () => {
    renderStateList('', currentState, st => { rebuildWorldForState(st); document.getElementById('stateModal').classList.add('hidden'); showToast(`Welcome to ${st.name} (${st.plate})`, 'text-amber-200'); });
    document.getElementById('stateModal').classList.remove('hidden');
};
document.getElementById('hudStateBtn').onclick = () => document.getElementById('btnOpenStates').click();
document.getElementById('btnCloseStates').onclick = () => document.getElementById('stateModal').classList.add('hidden');
document.getElementById('stateSearch').oninput = e => renderStateList(e.target.value, currentState, st => { rebuildWorldForState(st); document.getElementById('stateModal').classList.add('hidden'); showToast(`Welcome to ${st.name} (${st.plate})`, 'text-amber-200'); });
document.getElementById('btnGarage').onclick = () => toggleGarage(!state.inGarage);
document.getElementById('btnCloseGarage').onclick = () => toggleGarage(false);
document.getElementById('btnResprayCooldown').onclick = () => { state.heat = 0; document.getElementById('hudHeatWrap').classList.add('hidden'); showToast('Police Heat Cleared!', 'text-emerald-300'); renderGarage(state, getVehStats, rebuildPlayerRig); };
document.getElementById('btnMissions').onclick = () => document.getElementById('missionsModal').classList.remove('hidden');
document.getElementById('btnCloseMissions').onclick = () => document.getElementById('missionsModal').classList.add('hidden');
document.getElementById('btnAbortMission').onclick = () => { clearMission(); showToast('Mission Cancelled', 'text-slate-300'); };
document.querySelectorAll('.btnStartRace').forEach(b => b.onclick = () => startRace(+b.dataset.race));
document.getElementById('btnStartTrial').onclick = startTrial;
document.getElementById('btnStartChai').onclick = startChai;
document.getElementById('btnTime').onclick = () => { const o = ['day', 'sunset', 'night']; currentTimeMode = o[(o.indexOf(currentTimeMode) + 1) % 3]; saved.timeMode = currentTimeMode; persist(); refreshEnv(); if (state.started) showToast(`${currentTimeMode.toUpperCase()} MODE`, 'text-amber-200'); };
document.getElementById('btnWeather').onclick = () => { currentWeather = currentWeather === 'clear' ? 'monsoon' : 'clear'; saved.weather = currentWeather; persist(); refreshEnv(); if (state.started) showToast(currentWeather === 'monsoon' ? '🌧️ MONSOON' : '🌤️ CLEAR', 'text-sky-200'); };
document.getElementById('btnCam').onclick = () => { state.camMode = (state.camMode + 1) % 3; document.getElementById('camLabel').textContent = ['C', 'CL', 'OV'][state.camMode]; };
document.getElementById('btnRadio').onclick = () => { sfx.init(); sfx.radioMode = (sfx.radioMode + 1) % 3; document.getElementById('radioIcon').textContent = ['🔇', '☕', '🎧'][sfx.radioMode]; showToast(['Radio Off', 'Lofi Chai Groove', 'NH Synthwave'][sfx.radioMode], 'text-emerald-300'); };
initNpcBrain();
function refreshBrainUI() {
    const st = getNpcBrainStatus();
    const badge = document.getElementById('npcBrainStatus');
    const prov = document.getElementById('npcBrainProvider');
    const inp = document.getElementById('npcBrainKey');
    if (badge) badge.textContent = st.status;
    if (prov) prov.value = st.provider;
    if (inp && saved.npcBrain?.apiKey) inp.value = saved.npcBrain.apiKey;
}
document.getElementById('btnHelp').onclick = () => { refreshBrainUI(); document.getElementById('helpModal').classList.remove('hidden'); };
document.getElementById('btnCloseHelp').onclick = () => document.getElementById('helpModal').classList.add('hidden');
document.getElementById('btnSaveNpcBrain')?.addEventListener('click', () => {
    const prov = document.getElementById('npcBrainProvider')?.value || 'gemini';
    const key = document.getElementById('npcBrainKey')?.value || '';
    const st = setNpcBrainConfig({ enabled: true, provider: prov, apiKey: key });
    refreshBrainUI();
    showToast(st.hasKey ? `AI NPC Brain: ${prov.toUpperCase()} Active!` : 'Local Street AI Active', 'text-cyan-300');
});
document.getElementById('btnClearNpcBrain')?.addEventListener('click', () => {
    const inp = document.getElementById('npcBrainKey');
    if (inp) inp.value = '';
    setNpcBrainConfig({ enabled: true, apiKey: '' });
    refreshBrainUI();
    showToast('API Key Cleared — Local AI Active', 'text-slate-300');
});
document.getElementById('btnResetPos').onclick = () => { state.x = 0; state.z = 18; state.heading = 0; state.velAngle = 0; state.speedKmh = 0; document.getElementById('helpModal').classList.add('hidden'); };
document.getElementById('btnBackMenu').onclick = () => { document.getElementById('helpModal').classList.add('hidden'); state.started = false; toggleGarage(false); document.getElementById('hud').classList.add('hidden'); document.getElementById('startScreen').classList.remove('hidden'); };

window.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.w = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.s = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.a = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.d = true;
    if (e.code === 'Space') keys.space = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = true;
    if (e.code === 'F3' || (e.code === 'KeyP' && !e.shiftKey)) { e.preventDefault(); perfPanel.toggle(); }
    if (e.code === 'F4' || (e.code === 'KeyP' && e.shiftKey)) { e.preventDefault(); devPane.toggle(); }
    if (e.code === 'F8') { e.preventDefault(); vrSuite.toggle(); }
    if (state.started) {
        if (e.code === 'KeyH') triggerHorn();
        if (e.code === 'KeyL') document.getElementById('btnTime').click();
        if (e.code === 'KeyM') document.getElementById('btnWeather').click();
        if (e.code === 'KeyC') document.getElementById('btnCam').click();
        if (e.code === 'KeyR') document.getElementById('btnRadio').click();
        if (e.code === 'KeyG') toggleGarage(!state.inGarage);
        if (e.code === 'KeyE') document.getElementById('missionsModal').classList.toggle('hidden');
        if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) setVehicle(+e.code.replace('Digit', '') - 1);
    }
});
window.addEventListener('keyup', e => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.w = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.s = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.a = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.d = false;
    if (e.code === 'Space') keys.space = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = false;
});

function bindTouch(id, dn, up) {
    const el = document.getElementById(id);
    const s = e => { e.preventDefault(); el.classList.add('active'); dn(); };
    const en = e => { e.preventDefault(); el.classList.remove('active'); if (up) up(); };
    el.addEventListener('touchstart', s, { passive: false }); el.addEventListener('touchend', en, { passive: false });
    el.addEventListener('mousedown', s); el.addEventListener('mouseup', en);
}
bindTouch('tLeft', () => keys.a = true, () => keys.a = false);
bindTouch('tRight', () => keys.d = true, () => keys.d = false);
bindTouch('tGas', () => keys.w = true, () => keys.w = false);
bindTouch('tBrake', () => keys.space = true, () => keys.space = false);
bindTouch('tNitro', () => keys.shift = true, () => keys.shift = false);
bindTouch('tHorn', () => triggerHorn());

window.addEventListener('resize', () => {
    resizeRenderer(renderer, camera);
    postProcessor.resize();
    resizeRadar();
});

function addHeat() {
    state.heat = Math.min(3, state.heat + 1);
    state.heatTimer = 12;
    const hw = document.getElementById('hudHeatWrap');
    hw.classList.remove('hidden');
    hw.classList.add('heat-active');
    document.getElementById('hudHeatStars').textContent = '★'.repeat(state.heat);
    if (lifeData.policeSUV && !lifeData.policeSUV.rig.root.visible) {
        lifeData.policeSUV.x = state.x + 36; lifeData.policeSUV.z = state.z + 36;
        lifeData.policeSUV.rig.root.visible = true;
    }
}

// Init
buildSpeedTicks();
resizeRadar();
buildSkyAndRain(scene, skyGroup, currentWeather, quality.rainCount);
if (currentState.id === 'sea_keep') {
    switchMap('sea_keep');
} else {
    buildCity(cityGroup, currentState, satEnabled, { enableLOD: quality.enableLOD });
    spawnCityLife(npcGroup, trafficGroup, currentState.plate, beamsOn());
    refreshEnv();
}
renderVehicleUI(state, setVehicle);
renderCharacterUI(state, setCharacter);
document.getElementById('hudCash').textContent = state.cash;
document.getElementById('btnSat').classList.toggle('active', satEnabled);

const vrSuite = createVisualRegression({
    renderer,
    scene,
    camera,
    cityGroup,
    state,
    quality,
    vfx,
    renderNow: () => postProcessor.render(0.016),
    getEnvState: () => ({ timeMode: currentTimeMode, weather: currentWeather, satEnabled, stateId: currentState.id }),
    setEnvMode(tm, w) {
        currentTimeMode = tm;
        currentWeather = w;
        refreshEnv();
    },
    toggleGarage,
    rebuildCity: () => {
        buildCity(cityGroup, currentState, satEnabled, { enableLOD: quality.enableLOD });
        refreshEnv();
    },
    setPostFxEnabled(on) {
        quality.enableBloom = on;
        if (postProcessor.setEnabled) postProcessor.setEnabled(on);
    },
    setHdriEnabled(on) {
        quality.useHDRI = on;
        hdriManager.setEnabled(on, currentTimeMode, currentWeather, worldData.skyMesh);
    },
    setPbrMapsEnabled(on) {
        quality.usePBRMaps = on;
        setPbrEnabled(on);
        buildCity(cityGroup, currentState, satEnabled, { enableLOD: quality.enableLOD });
        refreshEnv();
    },
    setGltfEnabled(on) {
        setGltfEnabled(on);
        rebuildPlayerRig();
        buildCity(cityGroup, currentState, satEnabled, { enableLOD: quality.enableLOD });
        refreshEnv();
    },
    setShadersEnabled(on) {
        setShadersEnabled(on);
    },
    setQuarksEnabled(on) {
        vfx.quarks.setEnabled(on);
    }
});

devPane = createDevTweakpane({
    renderer,
    scene,
    lighting,
    postProcessor,
    quality,
    vfx,
    setHdriEnabled: on => {
        quality.useHDRI = on;
        hdriManager.setEnabled(on, currentTimeMode, currentWeather, worldData.skyMesh);
    },
    setShadersEnabled: on => setShadersEnabled(on),
    setQuarksEnabled: on => vfx.quarks.setEnabled(on)
});

// Silently preload core active GLB models & Delhi satellite map in the background
(async function preloadInitialAssets() {
    try {
        const manifest = await getManifest();
        const activeVeh = VEHICLES[state.vehIndex];
        const vVariants = manifest?.vehicle_variants?.[activeVeh.id];
        const vVar = Array.isArray(vVariants) ? (vVariants[saved.variantChoice?.[activeVeh.id] || 0] || vVariants[0]) : null;
        const activeChar = CHARACTERS.find(c => c.id === state.charId);

        const jobs = [
            loadDelhiSatelliteMap().catch(() => null),
            loadValidatedGltf(activeVeh.id, 'vehicle', vVar?.path || null).catch(() => null),
            Promise.all([
                loadValidatedGltf('streetlight', 'prop'),
                loadValidatedGltf('ac_unit', 'prop'),
                loadValidatedGltf('water_tank', 'prop')
            ]).catch(() => null),
            Promise.all([
                loadValidatedGltf('civilian_a', 'pedestrian'),
                loadValidatedGltf('bot_legs', 'pedestrian'),
                loadValidatedGltf('bot_large', 'pedestrian'),
                loadValidatedGltf('bot_flying', 'pedestrian')
            ]).catch(() => null)
        ];
        if (activeChar && activeChar.kind !== 'procedural' && activeChar.glbKey) {
            jobs.push(loadValidatedGltf(activeChar.glbKey, activeChar.kind).catch(() => null));
        }

        const results = await Promise.all(jobs);
        const satRes = results[0];
        if (satRes?.ok && currentState.id === 'dl' && satEnabled) {
            buildCity(cityGroup, currentState, satEnabled, { enableLOD: quality.enableLOD });
            refreshEnv();
            showToast(`🛰️ Delhi Satellite Loaded (${satRes.loaded}/${satRes.total} tiles)`, 'text-emerald-300');
        }
        rebuildPlayerRig();
    } catch {
        // Silent background fallback
    }
})();

let lastTime = performance.now(), orbitA = 0, frameCount = 0;
const _projVec = new THREE.Vector3();
const _garageLook = new THREE.Vector3();

function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    frameCount++;
    SHADER_UNIFORMS.uTime.value = now * 0.001;

    // Orchestrate Environment, Weather & Particle VFX
    vfx.environment.update(dt, now, worldData);
    vfx.weather.update(dt, worldData.rainLines, worldData.ripples, worldData.puddles, vfx.particles, state, currentWeather, vfx.drift, vfx.quarks);
    vfx.particles.update(dt);
    vfx.quarks.update(dt);

    // NPCs (only active on City Map 1)
    if (currentMap === 'city') {
        const npcDetailDistSq = quality.npcDetailDist * quality.npcDetailDist;
        updateNpcSpatialGridAndAvoidance(lifeData.npcs, dt, state, worldData.colliders, npcDetailDistSq, frameCount);
        for (let i = 0; i < lifeData.npcs.length; i++) {
            const n = lifeData.npcs[i];
            if (state.started && !state.inGarage && Math.abs(state.speedKmh) > 6) {
                const d = Math.hypot(n.g.position.x - state.x, n.g.position.z - state.z);
                if (d < 1.75 && n.react <= 0) {
                    n.react = 2.0; n.vx = (n.g.position.x - state.x) / (d || 1) * 6.5; n.vz = (n.g.position.z - state.z) / (d || 1) * 6.5;
                    sfx.playBoing(); state.shake = Math.max(state.shake, 0.35);
                    _projVec.copy(n.g.position); _projVec.y += 2.2;
                    spawnBubble(_projVec, NPC_QUIPS[Math.floor(Math.random() * NPC_QUIPS.length)]);
                    addHeat();
                    if (activeMission?.type === 'chai') activeMission.chaiHeat = Math.max(0, activeMission.chaiHeat - 18);
                }
            }
        }
    }

    // Spinning 3D GLB Street Pickups & AI Traffic (only active on City Map 1)
    if (currentMap === 'city' && worldData.pickups?.length) {
        updateGlbPickups(worldData.pickups, dt, state, p => {
            if (p.type === 'nitro') {
                state.nitro = Math.min(100, state.nitro + 45);
                sfx.playCash();
                showToast(`⚡ ${p.label} +45% NITRO!`, 'text-cyan-300');
            } else {
                addCash(150, `🎁 ${p.label}`);
            }
        });
    }
    if (currentMap === 'city') lifeData.aiTraffic.forEach(t => {
        t.phase += dt * 7; t.braking = false;
        const fX = t.axis === 'x' ? t.dir : 0, fZ = t.axis === 'z' ? t.dir : 0;
        let blockedByCow = false, blocked = false;
        if (t.type !== 'cow') {
            const pDot = (state.x - t.mesh.position.x) * fX + (state.z - t.mesh.position.z) * fZ;
            const pLat = Math.abs((state.x - t.mesh.position.x) * fZ - (state.z - t.mesh.position.z) * fX);
            if (pDot > 1.5 && pDot < 8.5 && pLat < 2.2) blocked = true;
            for (let j = 0; j < lifeData.aiTraffic.length; j++) {
                const o = lifeData.aiTraffic[j]; if (o === t) continue;
                const dF = (o.mesh.position.x - t.mesh.position.x) * fX + (o.mesh.position.z - t.mesh.position.z) * fZ;
                const dL = Math.abs((o.mesh.position.x - t.mesh.position.x) * fZ - (o.mesh.position.z - t.mesh.position.z) * fX);
                if (dF > 1.6 && dF < 8.2 && dL < 2.2) { blocked = true; if (o.type === 'cow') blockedByCow = true; break; }
            }
        }
        if (blocked) {
            t.speed = Math.max(0, t.speed - 26 * dt); t.braking = true; t.stuckT += dt;
            if (blockedByCow) {
                t.cowWaitT += dt;
                if (t.cowWaitT > 1.6) {
                    t.cowWaitT = 0;
                    if (worldData.hornRing && !worldData.hornRing.visible) {
                        worldData.hornRing.visible = true; worldData.hornRing.position.set(t.mesh.position.x, 0.35, t.mesh.position.z);
                        worldData.hornRing.scale.set(1, 1, 1); worldData.hornRing.material.opacity = 0.6; state.hornR = 1;
                    }
                }
            }
            if (t.stuckT > 6) { t.stuckT = 0; t.dir *= -1; t.mesh.rotation.y += Math.PI; }
        } else {
            t.stuckT = 0; t.cowWaitT = 0; t.speed = Math.min(t.baseSpeed, t.speed + 11 * dt);
        }

        const mv = t.speed * dt * t.dir;
        if (t.axis === 'x') t.mesh.position.x += mv; else t.mesh.position.z += mv;
        if (Math.abs(t.mesh.position.x) > WORLD_LIMIT) { t.dir *= -1; t.mesh.rotation.y += Math.PI; }
        if (Math.abs(t.mesh.position.z) > WORLD_LIMIT) { t.dir *= -1; t.mesh.rotation.y += Math.PI; }

        const aiDistSq = (t.mesh.position.x - state.x) ** 2 + (t.mesh.position.z - state.z) ** 2;
        const nearAI = aiDistSq < quality.trafficDetailDist * quality.trafficDetailDist;

        if (t.rig) {
            if (nearAI) t.rig.wheels.forEach(w => w.rotation.x -= (t.speed * dt) / t.rig.wRad);
            t.rig.brakeMat.emissiveIntensity = t.braking ? 2.6 : 0.3;
            t.rig.bodyTilt.rotation.x = t.braking ? 0.05 : 0;
            if (t.turnSig > 0) { t.turnSig -= dt; t.rig.blinkLMat.emissiveIntensity = (Math.floor(now / 220) % 2 === 0) ? 2.4 : 0; }
            else t.rig.blinkLMat.emissiveIntensity = 0;
        }
        if (t.cow && (nearAI || frameCount % 2 === 0)) {
            t.cow.head.rotation.x = Math.sin(t.phase * 0.5) * 0.15;
            if (t.cow.tail) t.cow.tail.rotation.z = Math.sin(t.phase) * 0.25;
            t.cow.legs.forEach((l, i) => l.rotation.x = Math.sin(t.phase + (i % 2) * Math.PI) * 0.34);
            if (t.hopY > 0 || t.hopV > 0) { t.hopY += t.hopV * dt; t.hopV -= 18 * dt; if (t.hopY < 0) { t.hopY = 0; t.hopV = 0; } t.mesh.position.y = t.hopY; }
        }
        if (state.started && !state.inGarage) {
            const d = Math.hypot(state.x - t.mesh.position.x, state.z - t.mesh.position.z);
            const minD = getVehStats().radius + t.radius;
            if (d < minD && d > 0.01) {
                const nx = (state.x - t.mesh.position.x) / d, nz = (state.z - t.mesh.position.z) / d;
                state.x += nx * (minD - d); state.z += nz * (minD - d);
                state.speedKmh *= 0.45; state.shake = Math.max(state.shake, 0.5);
                vfx.collision.emitSparks(vfx.particles, (state.x + t.mesh.position.x) / 2, (state.z + t.mesh.position.z) / 2, 10, 0xfacc15, nx, nz, vfx.quarks);
                if (t.type === 'cow') { sfx.playMoo(); t.hopV = 4.8; spawnBubble(t.mesh.position.clone().add(new THREE.Vector3(0, 2.2, 0)), 'Mooo! 🐄'); addHeat(); }
                else { sfx.playBump(1.1); if (activeMission?.type === 'chai') activeMission.chaiHeat = Math.max(0, activeMission.chaiHeat - 15); }
            } else if (d < minD + 2.0 && state.speedKmh > 55 && state.comboT <= 0 && t.type !== 'cow') {
                state.combo = Math.min(5, state.combo + 1); state.comboT = 1.4;
                addCash(40 * state.combo, `CLOSE CALL x${state.combo}`);
            }
        }
    });
    if (state.comboT > 0) state.comboT -= dt; else state.combo = 0;

    if (state.hornCD > 0) state.hornCD -= dt;
    if (worldData.hornRing && worldData.hornRing.visible) {
        state.hornR += 30 * dt; worldData.hornRing.scale.set(state.hornR, state.hornR, 1);
        worldData.hornRing.material.opacity = Math.max(0, 0.85 - state.hornR / 18);
        if (worldData.hornRing.material.opacity <= 0.02) worldData.hornRing.visible = false;
    }

    for (let i = lifeData.activeBubbles.length - 1; i >= 0; i--) {
        const b = lifeData.activeBubbles[i]; b.life -= dt; b.pos.y += dt * 0.4;
        if (b.life <= 0) { b.el.remove(); lifeData.activeBubbles.splice(i, 1); continue; }
        _projVec.copy(b.pos).project(camera);
        if (_projVec.z > 1) { b.el.style.opacity = '0'; continue; }
        b.el.style.left = `${(_projVec.x * 0.5 + 0.5) * window.innerWidth}px`;
        b.el.style.top = `${(-_projVec.y * 0.5 + 0.5) * window.innerHeight}px`;
    }

    if (vrSuite.isLocked()) {
        postProcessor.render(dt);
        vrSuite.updateStats(dt);
        perfPanel.update(dt, renderer, vfx.particles.getActiveCount(), postProcessor);
        return;
    }

    if (!state.started) {
        orbitA += dt * 0.14;
        camera.position.set(Math.sin(orbitA) * 54, 22, Math.cos(orbitA) * 54);
        camera.lookAt(0, 3, 0);
        postProcessor.render(dt);
        return;
    }
    if (state.inGarage) {
        orbitA += dt * 0.55;
        garageLight.position.set(state.x + Math.sin(orbitA + 0.8) * 5.0, 3.8, state.z + Math.cos(orbitA + 0.8) * 5.0);
        _garageLook.set(state.x + Math.sin(orbitA) * 6.2, 2.3, state.z + Math.cos(orbitA) * 6.2);
        camera.position.lerp(_garageLook, 6 * dt);
        camera.lookAt(state.x, 0.9, state.z);
        postProcessor.render(dt);
        return;
    }

    // Player physics
    const v = getVehStats();
    const steer = (keys.a ? 1 : 0) - (keys.d ? 1 : 0);
    const braking = keys.space || (keys.s && state.speedKmh > 0.5);
    const wantDrift = (keys.space || keys.shift) && Math.abs(steer) > 0 && state.speedKmh > 20;
    const usingNitro = keys.shift && keys.w && state.nitro > 1;

    if (usingNitro) state.nitro = Math.max(0, state.nitro - 28 * dt);
    else state.nitro = Math.min(100, state.nitro + (state.drifting ? 18 : 6) * v.nosRate * dt);

    const topCap = usingNitro ? Math.round(v.maxKmh * 1.25) : v.maxKmh;
    if (keys.space) {
        const dec = wantDrift ? v.brake * 0.5 : v.brake * 1.5;
        if (state.speedKmh > 0) state.speedKmh = Math.max(0, state.speedKmh - dec * dt);
        else state.speedKmh = Math.min(0, state.speedKmh + dec * dt);
    } else if (keys.w) {
        state.speedKmh = Math.min(topCap, state.speedKmh + (usingNitro ? v.accel * 1.55 : v.accel) * dt);
    } else if (keys.s) {
        if (state.speedKmh > 0) state.speedKmh = Math.max(0, state.speedKmh - v.brake * dt);
        else state.speedKmh = Math.max(-24, state.speedKmh - 24 * dt);
    } else {
        if (state.speedKmh > 0) state.speedKmh = Math.max(0, state.speedKmh - 20 * dt);
        else if (state.speedKmh < 0) state.speedKmh = Math.min(0, state.speedKmh + 20 * dt);
    }

    const sf = Math.min(1, Math.abs(state.speedKmh) / 14);
    const rev = state.speedKmh >= -0.1 ? 1 : -1;
    state.heading += steer * v.turnRate * sf * rev * (wantDrift ? 1.42 : 1.0) * dt;

    if (wantDrift) {
        state.drifting = true;
        state.velAngle += (state.heading - state.velAngle) * Math.min(1, dt * 2.8);
        state.driftScore += Math.round(state.speedKmh * dt * 2.0 * v.driftMult);
    } else {
        if (state.drifting && state.driftScore >= 25) {
            addCash(state.driftScore, 'DRIFT BONUS');
            vfx.drift.emitCompleteBurst(vfx.particles, state.x, state.z);
        }
        state.drifting = false; state.driftScore = 0;
        state.velAngle += (state.heading - state.velAngle) * Math.min(1, dt * 8.5);
    }

    const wspd = state.speedKmh * 0.28;
    const px = state.x, pz = state.z;
    state.x -= Math.sin(state.velAngle) * wspd * dt;
    state.z -= Math.cos(state.velAngle) * wspd * dt;
    state.x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, state.x));
    state.z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, state.z));

    if (currentMap === 'sea_keep') {
        const targetGY = sampleSeaKeepGroundY(state.x, state.z, state.groundY);
        state.groundY += (targetGY - state.groundY) * Math.min(1, dt * 12);
    } else {
        state.groundY = 0;
    }

    worldData.colliders.forEach(c => {
        const r = v.radius;
        if (state.x + r > c.minX && state.x - r < c.maxX && state.z + r > c.minZ && state.z - r < c.maxZ) {
            if (!(px + r > c.minX && px - r < c.maxX)) state.x = px; else state.z = pz;
            state.speedKmh *= 0.4; state.shake = Math.max(state.shake, 0.35);
            vfx.collision.emitSparks(vfx.particles, state.x, state.z, 3, 0xfacc15, 0, 0, vfx.quarks);
            sfx.playBump(0.8);
        }
    });

    worldData.missionPads.forEach(pad => {
        if (pad.cd > 0) pad.cd -= dt;
        else if (!activeMission && Math.hypot(state.x - pad.x, state.z - pad.z) < 2.8 && Math.abs(state.speedKmh) < 18) {
            pad.cd = 4.0;
            if (pad.type === 'garage') toggleGarage(true);
            else if (pad.type === 'missions') document.getElementById('missionsModal').classList.remove('hidden');
            else if (pad.type === 'chai') startChai();
        }
    });

    worldData.speedBreakers.forEach(sb => {
        if (Math.abs(state.x - sb.x) < sb.hw + 0.4 && Math.abs(state.z - sb.z) < sb.hd + 0.4 && Math.abs(state.speedKmh) > 12 && state.suspY < 0.06) {
            state.suspV = 2.6; sfx.playBump(0.45);
        }
    });

    worldData.speedCams.forEach(sc => {
        if (sc.cd > 0) sc.cd -= dt;
        else if (Math.hypot(state.x - sc.x, state.z - sc.z) < 8.5 && state.speedKmh > sc.thresh) {
            sc.cd = 8; sfx.playShutter();
            const fl = document.getElementById('flashOverlay'); fl.style.opacity = '0.55'; setTimeout(() => fl.style.opacity = '0', 100);
            addCash(Math.min(200, Math.round(state.speedKmh * 1.3)), `📸 Speed Cam ${Math.round(state.speedKmh)} km/h`);
        }
    });

    // Orchestrate Vehicle, Drift, Nitro, Light & Camera VFX
    vfx.vehicle.update(dt, playerRig, state, wspd, steer, sf, braking, keys.w, vfx.particles);
    const screech = state.drifting ? 1.0 : (keys.space && state.speedKmh > 22 ? 0.7 : 0);
    vfx.drift.update(vfx.particles, state.x, state.z, state.heading, screech, state.speedKmh, vfx.quarks);
    vfx.nitro.update(vfx.particles, usingNitro, state.x, state.suspY, state.z, state.heading, playerRig, state.nitro, vfx.quarks);
    followPlayerLight(lighting, state.x, state.z, currentTimeMode);
    updateNearbyPointLights(lighting, state.x, state.z, worldData.lampPositions);
    updatePlayerHeadlightSpot(lighting, state.x, state.suspY, state.z, state.heading);
    if (frameCount % 6 === 0) updateShadowPriorities(state, lifeData.aiTraffic, lifeData.npcs, quality);

    if (state.heat > 0 && lifeData.policeSUV) {
        ensurePoliceGlbLoaded(beamsOn());
        const pol = lifeData.policeSUV;
        const dx = state.x - pol.x, dz = state.z - pol.z, dist = Math.hypot(dx, dz);
        const ta = Math.atan2(-dx, -dz);
        pol.heading = lerpAngle(pol.heading, ta, dt * 2.8);
        pol.speed = Math.min(18 + state.heat * 4, pol.speed + 14 * dt);
        pol.x -= Math.sin(pol.heading) * pol.speed * dt;
        pol.z -= Math.cos(pol.heading) * pol.speed * dt;
        pol.rig.root.position.set(pol.x, 0, pol.z);
        pol.rig.root.rotation.y = pol.heading;
        const fl = Math.floor(now / 120) % 2 === 0;
        pol.barR.material.color.setHex(fl ? 0xff0000 : 0x450a0a);
        pol.barB.material.color.setHex(fl ? 0x172554 : 0x3b82f6);
        if (dist > 62) {
            state.heatTimer -= dt;
            if (state.heatTimer <= 0) {
                state.heat = 0; pol.rig.root.visible = false;
                document.getElementById('hudHeatWrap').classList.add('hidden');
                addCash(250, 'CHALLAN EVADED!');
            }
        } else state.heatTimer = 12;
    }

    if (activeMission) {
        activeMission.timer += dt;
        const tgt = activeMission.pts[activeMission.idx];
        gpsArrow.visible = true;
        gpsArrow.position.set(state.x, 2.65 + Math.sin(now * 0.008) * 0.12, state.z);
        gpsArrow.rotation.y = Math.atan2(tgt.x - state.x, tgt.z - state.z);
        document.getElementById('mPillTimer').textContent = activeMission.timer.toFixed(1) + 's';
        document.getElementById('mPillStat').textContent = `${activeMission.idx + 1}/${activeMission.pts.length}`;
        if (activeMission.type === 'chai') {
            activeMission.chaiHeat = Math.max(0, activeMission.chaiHeat - dt * 2.4);
            document.getElementById('mChaiBar').style.width = `${activeMission.chaiHeat}%`;
            if (activeMission.chaiHeat <= 0) { showToast('Chai got cold! Try again!', 'text-rose-300'); clearMission(); }
        }
        if (activeMission.rivals) {
            activeMission.rivals.forEach(r => {
                const rt = activeMission.pts[r.idx];
                const dx = rt.x - r.rig.root.position.x, dz = rt.z - r.rig.root.position.z, d = Math.hypot(dx, dz);
                r.rig.root.rotation.y = lerpAngle(r.rig.root.rotation.y, Math.atan2(-dx, -dz), dt * 4);
                r.rig.root.position.x += dx / (d || 1) * r.spd * dt;
                r.rig.root.position.z += dz / (d || 1) * r.spd * dt;
                r.rig.wheels.forEach(w => w.rotation.x -= r.spd * dt * 2);
                if (d < 6 && r.idx < activeMission.pts.length - 1) r.idx++;
            });
        }
        if (Math.hypot(state.x - tgt.x, state.z - tgt.z) < 8.5) {
            sfx.playCash();
            activeMission.idx++;
            if (activeMission.idx >= activeMission.pts.length) {
                const bonus = activeMission.type === 'chai' ? Math.round(activeMission.chaiHeat * 5) : 0;
                addCash(activeMission.reward + bonus, '');
                showToast(`🏆 ${activeMission.title.toUpperCase()} +₹${Math.round(activeMission.reward + bonus)}`, 'text-amber-200', true);
                vfx.camera.triggerVictory();
                clearMission();
            } else spawnMissionMarker(activeMission.pts[activeMission.idx].x, activeMission.pts[activeMission.idx].z, activeMission.type === 'chai' ? 0xf97316 : 0xfacc15);
        }
    }

    vfx.camera.update(dt, camera, state, usingNitro, steer, worldData.colliders);

    updateSpeedometer(dt, state.speedKmh, v.maxKmh, topCap, state.nitro, state.drifting, usingNitro);

    sfx.update(dt, state.speedKmh, v, true, screech, currentWeather === 'monsoon', state.heat);
    drawRadar(state, currentState, satEnabled, activeMission);
    postProcessor.render();
    perfPanel.update(dt, renderer, vfx.particles.getActiveCount(), postProcessor);
}

window.onload = () => {
    lastTime = performance.now();
    requestAnimationFrame(animate);
};
