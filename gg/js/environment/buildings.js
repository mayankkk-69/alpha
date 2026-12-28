import * as THREE from 'three';
import { SHOP_SIGNS, BILLBOARDS } from '../config.js';
import { makeSignTex } from '../textures.js';
import { createNeonSignMaterial } from '../shaders/neon-sign-shader.js';
import { applyPolyHavenPbr } from '../materials/pbr-loader.js';
import { loadValidatedGltf } from '../assets/gltf-loader.js';
import { enhancePropGlb } from '../assets/glb-enhancer.js';
import {
    createFacadeMaterial,
    createShutterMaterial,
    sharedParapetMaterial,
    sharedIronMaterial,
    sharedAcMaterial,
    sharedPipeMaterial,
    sharedMumtyMaterial,
    sharedWindowRecessMaterial,
    sharedFrameMaterial,
    sharedTankBlackMaterial,
    sharedTankBlueMaterial
} from '../materials/buildings.js';

function sharedGeo(geo) {
    geo.userData = { isShared: true };
    return geo;
}

const GEO_WIN_RECESS = sharedGeo(new THREE.BoxGeometry(1.3, 1.6, 0.16));
const GEO_WIN_LEDGE = sharedGeo(new THREE.BoxGeometry(1.62, 0.14, 0.36));
const GEO_WIN_FRAME_H = sharedGeo(new THREE.BoxGeometry(1.5, 0.12, 0.24));
const GEO_AC_BODY = sharedGeo(new THREE.BoxGeometry(1.05, 0.68, 0.46));
const GEO_AC_FAN = sharedGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 10).rotateX(Math.PI / 2));
const GEO_TANK = sharedGeo(new THREE.CylinderGeometry(0.85, 0.85, 1.5, 12));
const GEO_TANK_CAP = sharedGeo(new THREE.CylinderGeometry(0.3, 0.32, 0.16, 8));
const GEO_TANK_PLINTH = sharedGeo(new THREE.BoxGeometry(2.0, 0.36, 2.0));
const GEO_MUMTY = sharedGeo(new THREE.BoxGeometry(2.8, 2.1, 2.8));
const GEO_MUMTY_DOOR = sharedGeo(new THREE.BoxGeometry(0.95, 1.55, 0.12));
const GEO_ANT_MAST = sharedGeo(new THREE.CylinderGeometry(0.04, 0.06, 2.8, 6));
const GEO_ANT_ARM = sharedGeo(new THREE.BoxGeometry(1.3, 0.05, 0.05));
const GEO_DISH = sharedGeo(new THREE.CylinderGeometry(0.42, 0.12, 0.22, 10).rotateX(Math.PI / 2.6));
const GEO_JUNCTION_BOX = sharedGeo(new THREE.BoxGeometry(0.5, 0.66, 0.24));
const GEO_RAIL_POST = sharedGeo(new THREE.BoxGeometry(0.09, 0.7, 0.09));
const GEO_MERLON = sharedGeo(new THREE.BoxGeometry(0.75, 0.48, 0.38));
const GEO_DOME = sharedGeo(new THREE.SphereGeometry(1.35, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
const GEO_BILLBOARD = sharedGeo(new THREE.BoxGeometry(8.2, 2.6, 0.3));
const GEO_TIN_SHED = sharedGeo(new THREE.BoxGeometry(5.6, 0.12, 2.4));
const GEO_PERGOLA_BEAM = sharedGeo(new THREE.BoxGeometry(0.16, 0.2, 4.2));
const GEO_PERGOLA_POST = sharedGeo(new THREE.BoxGeometry(0.18, 2.1, 0.18));
const GEO_SHOP_STEP = sharedGeo(new THREE.BoxGeometry(4.8, 0.18, 0.85));
const GEO_CRATE = sharedGeo(new THREE.BoxGeometry(0.72, 0.58, 0.62));
const GEO_CLAY_POT = sharedGeo(new THREE.CylinderGeometry(0.28, 0.18, 0.46, 8));
const GEO_POT_PLANT = sharedGeo(new THREE.DodecahedronGeometry(0.32, 0));
const GEO_BB_STRUT = sharedGeo(new THREE.BoxGeometry(0.2, 2.25, 0.2));
const GEO_BB_CROSS = sharedGeo(new THREE.BoxGeometry(5.6, 0.14, 0.14));
const GEO_PILASTER = sharedGeo(new THREE.BoxGeometry(0.4, 3.1, 0.38));
const GEO_BRACKET = sharedGeo(new THREE.BoxGeometry(0.12, 0.14, 0.34));
const GEO_UNIT_BOX = sharedGeo(new THREE.BoxGeometry(1, 1, 1));
const GEO_PIPE_UNIT = sharedGeo(new THREE.CylinderGeometry(0.11, 0.11, 1, 6));
const GEO_BALCONY_SLAB = sharedGeo(new THREE.BoxGeometry(1, 0.2, 1.3));
const GEO_BALCONY_TOP = sharedGeo(new THREE.BoxGeometry(1, 0.09, 0.1));
const GEO_BALCONY_MID = sharedGeo(new THREE.BoxGeometry(1, 0.07, 0.07));
const GEO_SHUTTER_UNIT = sharedGeo(new THREE.BoxGeometry(1, 2.75, 0.22));
const GEO_AWNING_UNIT = sharedGeo(new THREE.BoxGeometry(1, 0.16, 1.95));
const GEO_SIGN_UNIT = sharedGeo(new THREE.BoxGeometry(1, 1.05, 0.2));

const sharedTinMat = applyPolyHavenPbr(
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.62 }),
    'corrugated_iron',
    { repeatX: 2, repeatY: 1, tint: 0x7a8086, normalScale: 0.9 }
);
const sharedCrateMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
const sharedPotMat = new THREE.MeshStandardMaterial({ color: 0x8f4426, roughness: 0.88 });
const sharedPlantMat = new THREE.MeshStandardMaterial({ color: 0x2d5430, roughness: 0.86 });
const awnMatCache = new Map();
function getAwnMat(hex) {
    if (awnMatCache.has(hex)) return awnMatCache.get(hex);
    const m = applyPolyHavenPbr(
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.84, metalness: 0.05 }),
        'fabric_pattern_07',
        { repeatX: 3, repeatY: 2, tint: hex, normalScale: 0.75 }
    );
    awnMatCache.set(hex, m);
    return m;
}
const signMatCache = new Map();
function getCachedSignMat(title, bg, fg, sub = '') {
    const k = `${title}_${bg}_${fg}_${sub}`;
    if (signMatCache.has(k)) return signMatCache.get(k);
    const m = createNeonSignMaterial(makeSignTex(title, bg, fg, sub), signMatCache.size * 1.37);
    signMatCache.set(k, m);
    return m;
}

// Weathered, realistic Indian street plaster palette (no bright plastic primary hues)
const INDIAN_PLASTER_HEX = [0x9e7d63, 0x946152, 0x627a7e, 0x78697c, 0xa8926d, 0x8c735e, 0x6e7d68];
const plasterMatCache = new Map();
function getPlasterTex(hex) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#' + hex.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1100; i++) {
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.095)';
        ctx.fillRect(Math.random() * 128, Math.random() * 128, 3, 3);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < 128; y += 32) ctx.fillRect(0, y, 128, 2);
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(15,23,42,0.22)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(15,23,42,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 3);
    t.userData = { isShared: true };
    return t;
}
function getPlasterMat(hex) {
    if (plasterMatCache.has(hex)) return plasterMatCache.get(hex);
    const slug = hex === 0x946152 ? 'red_brick_03' : 'damaged_plaster';
    const m = applyPolyHavenPbr(
        new THREE.MeshStandardMaterial({ map: getPlasterTex(hex), roughness: 0.9 }),
        slug,
        { keepDiffuse: true, repeatX: 2, repeatY: 3, normalScale: 0.72, aoIntensity: 0.55 }
    );
    plasterMatCache.set(hex, m);
    return m;
}

function createRecessedWindow(x, y, z, rotY = 0) {
    const w = new THREE.Group();
    const pane = new THREE.Mesh(GEO_WIN_RECESS, sharedWindowRecessMaterial);
    const ledge = new THREE.Mesh(GEO_WIN_LEDGE, sharedParapetMaterial);
    ledge.position.set(0, -0.84, 0.13);
    const topFrame = new THREE.Mesh(GEO_WIN_FRAME_H, sharedFrameMaterial);
    topFrame.position.set(0, 0.84, 0.08);
    w.add(pane, ledge, topFrame);
    w.position.set(x, y, z);
    w.rotation.y = rotY;
    return w;
}

function createBalcony(x, y, z, width = 5.4) {
    const b = new THREE.Group();
    const slab = new THREE.Mesh(GEO_BALCONY_SLAB, sharedParapetMaterial);
    slab.scale.x = width;
    slab.castShadow = true;
    const topRail = new THREE.Mesh(GEO_BALCONY_TOP, sharedIronMaterial);
    topRail.scale.x = width;
    topRail.position.set(0, 0.68, 0.6);
    const midRail = new THREE.Mesh(GEO_BALCONY_MID, sharedIronMaterial);
    midRail.scale.x = width;
    midRail.position.set(0, 0.36, 0.6);
    b.add(slab, topRail, midRail);

    const posts = 4;
    for (let i = 0; i < posts; i++) {
        const px = -width / 2 + 0.12 + (i / (posts - 1)) * (width - 0.24);
        const post = new THREE.Mesh(GEO_RAIL_POST, sharedIronMaterial);
        post.position.set(px, 0.36, 0.6);
        b.add(post);
    }
    b.position.set(x, y, z);
    return b;
}

function createAcUnit(x, y, z, variant = 0) {
    const ac = new THREE.Group();
    const body = new THREE.Mesh(GEO_AC_BODY, sharedAcMaterial);
    const fan = new THREE.Mesh(GEO_AC_FAN, sharedIronMaterial);
    fan.position.set(-0.2, 0, 0.23);
    ac.add(body, fan);
    ac.position.set(x, y, z);
    const acKeys = ['ac_unit', 'ac_side', 'ac_stacked'];
    loadValidatedGltf(acKeys[variant % acKeys.length], 'prop').then(res => {
        if (!res || !ac.parent) return;
        const m = enhancePropGlb(res.scene, 'ac');
        const b = new THREE.Box3().setFromObject(m);
        const s = new THREE.Vector3(); b.getSize(s);
        m.scale.multiplyScalar(1.05 / Math.max(s.x, s.z, 0.01));
        m.updateMatrixWorld(true);
        const fb = new THREE.Box3().setFromObject(m);
        const c = new THREE.Vector3(); fb.getCenter(c);
        m.position.set(-c.x, -fb.min.y - 0.34, -c.z);
        ac.remove(body, fan);
        ac.add(m);
    });
    return ac;
}

function createAntennaCluster(x, y, z, alt = false) {
    const g = new THREE.Group();
    const mast = new THREE.Mesh(GEO_ANT_MAST, sharedPipeMaterial); mast.position.y = 1.4;
    const arm1 = new THREE.Mesh(GEO_ANT_ARM, sharedPipeMaterial); arm1.position.y = 2.5;
    const dish = new THREE.Mesh(GEO_DISH, sharedAcMaterial); dish.position.set(0.42, 1.3, 0.24);
    g.add(mast, arm1, dish);
    g.position.set(x, y, z);
    loadValidatedGltf(alt ? 'antenna_alt' : 'antenna', 'prop').then(res => {
        if (!res || !g.parent) return;
        const m = enhancePropGlb(res.scene, 'antenna');
        const b = new THREE.Box3().setFromObject(m);
        const s = new THREE.Vector3(); b.getSize(s);
        m.scale.multiplyScalar(2.6 / Math.max(s.y, 0.01));
        m.updateMatrixWorld(true);
        const fb = new THREE.Box3().setFromObject(m);
        const c = new THREE.Vector3(); fb.getCenter(c);
        m.position.set(-c.x, -fb.min.y, -c.z);
        g.remove(mast, arm1, dish);
        g.add(m);
    });
    return g;
}

/**
 * Builds an authentic multi-plot Indian streetfront block (2-3 attached narrow buildings
 * with varied heights, pastel/terracotta facades, crenellated parapets, shop shutters,
 * brackets, balconies, AC units, pipes, tanks & antennas).
 */
export function buildCityBlockBuilding(cx, cz, bi, bj, st, facadePool, sIdx, bbIdx, useLOD = true) {
    const lod = new THREE.LOD();
    const group = new THREE.Group();
    const lodProxy = new THREE.Group();
    const ft = facadePool[Math.abs(bi * 5 + bj * 3) % facadePool.length];
    const fm = createFacadeMaterial(ft);

    const bw = 20;
    const bd = 16;
    const baseH = st.biome === 'urban' ? 11.5 : 8.0;
    const seed = Math.abs(bi * 13 + bj * 7);

    // Split block into 2 attached plots rooted flush on sidewalk top y = 0.24
    const wL = 9.4, wR = 10.6;
    const xL = cx - bw / 2 + wL / 2;
    const xR = cx + bw / 2 - wR / 2;
    const hL = baseH + (seed % 3) * 2.8;
    const hR = baseH + 3.2 + ((seed + 1) % 3) * 3.4;

    const bL = new THREE.Mesh(GEO_UNIT_BOX, fm);
    bL.scale.set(wL, hL, bd);
    bL.position.set(xL, 0.24 + hL / 2, cz);
    bL.castShadow = true; bL.receiveShadow = true;

    const plasterCol = INDIAN_PLASTER_HEX[(seed + sIdx) % INDIAN_PLASTER_HEX.length];
    const plasterMat = getPlasterMat(plasterCol);
    const bR = new THREE.Mesh(GEO_UNIT_BOX, plasterMat);
    bR.scale.set(wR, hR, bd - 0.8);
    bR.position.set(xR, 0.24 + hR / 2, cz);
    bR.castShadow = true; bR.receiveShadow = true;
    group.add(bL, bR);

    // Distant LOD proxy uses only the two main plot silhouettes
    const proxyL = new THREE.Mesh(GEO_UNIT_BOX, fm);
    proxyL.scale.set(wL, hL, bd);
    proxyL.position.copy(bL.position);
    const proxyR = new THREE.Mesh(GEO_UNIT_BOX, plasterMat);
    proxyR.scale.set(wR, hR, bd - 0.8);
    proxyR.position.copy(bR.position);
    lodProxy.add(proxyL, proxyR);

    // Stepped parapets, horizontal floor cornices (stringcourses), and ground-floor stone plinths
    const parL = new THREE.Mesh(GEO_UNIT_BOX, sharedParapetMaterial);
    parL.scale.set(wL + 0.52, 0.58, bd + 0.52);
    parL.position.set(xL, 0.24 + hL + 0.28, cz);
    const parR = new THREE.Mesh(GEO_UNIT_BOX, sharedParapetMaterial);
    parR.scale.set(wR + 0.52, 0.62, bd - 0.28);
    parR.position.set(xR, 0.24 + hR + 0.3, cz);
    group.add(parL, parR);

    // Architectural concrete floor ledges & dark stone ground plinths (breaks up plain box silhouettes)
    const plinthL = new THREE.Mesh(GEO_UNIT_BOX, sharedPipeMaterial);
    plinthL.scale.set(wL + 0.28, 0.55, bd + 0.28);
    plinthL.position.set(xL, 0.24 + 0.275, cz);
    const plinthR = new THREE.Mesh(GEO_UNIT_BOX, sharedPipeMaterial);
    plinthR.scale.set(wR + 0.28, 0.55, bd - 0.52);
    plinthR.position.set(xR, 0.24 + 0.275, cz);
    group.add(plinthL, plinthR);

    for (let cy = 4.35; cy < Math.max(hL, hR) - 1.2; cy += 3.8) {
        if (cy < hL - 0.8) {
            const bandL = new THREE.Mesh(GEO_UNIT_BOX, sharedParapetMaterial);
            bandL.scale.set(wL + 0.34, 0.24, bd + 0.34);
            bandL.position.set(xL, 0.24 + cy, cz);
            group.add(bandL);
        }
        if (cy < hR - 0.8) {
            const bandR = new THREE.Mesh(GEO_UNIT_BOX, sharedParapetMaterial);
            bandR.scale.set(wR + 0.34, 0.24, bd - 0.46);
            bandR.position.set(xR, 0.24 + cy, cz);
            group.add(bandR);
        }
    }

    if (seed % 2 === 0) {
        for (let mx = -wL / 2 + 0.9; mx <= wL / 2 - 0.9; mx += 1.6) {
            const mer = new THREE.Mesh(GEO_MERLON, sharedParapetMaterial);
            mer.position.set(xL + mx, 0.24 + hL + 0.72, cz + bd / 2);
            group.add(mer);
        }
    } else if (st.biome === 'desert' || st.biome === 'heartland') {
        const dome = new THREE.Mesh(GEO_DOME, getPlasterMat(0xf59e0b));
        dome.position.set(xR + 2.2, 0.24 + hR + 0.52, cz + 2.2);
        group.add(dome);
    }

    // Muted weathered shop awnings & shutters (kills bright neon toy-plastic look)
    const shutterCols = ['#243a56', '#2a4a39', '#333b45', '#6e3927'];
    const awnCols = [0x8b3a34, 0x2f5f75, 0x355e43, 0x9c6e2e];

    [
        [xL, wL, cz + bd / 2, sIdx],
        [xR, wR, cz + (bd - 0.8) / 2, sIdx + 3]
    ].forEach(([sx, sw, frontZ, idxOffset], plotI) => {
        const sh = new THREE.Mesh(GEO_SHUTTER_UNIT, createShutterMaterial(shutterCols[idxOffset % shutterCols.length]));
        sh.scale.x = sw * 0.68;
        sh.position.set(sx, 0.24 + 1.375, frontZ + 0.06);

        const pilL = new THREE.Mesh(GEO_PILASTER, sharedParapetMaterial);
        pilL.position.set(sx - sw * 0.37, 0.24 + 1.55, frontZ + 0.12);
        const pilR = pilL.clone();
        pilR.position.x = sx + sw * 0.37;

        const awn = new THREE.Mesh(GEO_AWNING_UNIT, getAwnMat(awnCols[idxOffset % awnCols.length]));
        awn.scale.x = sw * 0.82;
        awn.position.set(sx, 3.05, frontZ + 0.92);
        awn.rotation.x = 0.22;
        awn.castShadow = true;

        const [stT, stB, stF] = SHOP_SIGNS[idxOffset % SHOP_SIGNS.length];
        const sg = new THREE.Mesh(GEO_SIGN_UNIT, getCachedSignMat(stT, stB, stF));
        sg.scale.x = sw * 0.78;
        sg.position.set(sx, 3.85, frontZ + 0.14);

        const brkL = new THREE.Mesh(GEO_BRACKET, sharedIronMaterial);
        brkL.position.set(sx - sw * 0.26, 3.85, frontZ + 0.03);
        const brkR = brkL.clone();
        brkR.position.x = sx + sw * 0.26;

        const step = new THREE.Mesh(GEO_SHOP_STEP, sharedParapetMaterial);
        step.position.set(sx, 0.24 + 0.09, frontZ + 0.42);
        step.receiveShadow = true;

        const crate = new THREE.Mesh(GEO_CRATE, sharedCrateMat);
        crate.position.set(sx - sw * 0.3, 0.24 + 0.29, frontZ + 0.68);
        crate.rotation.y = 0.14;
        crate.castShadow = true;

        const pot = new THREE.Mesh(GEO_CLAY_POT, sharedPotMat);
        pot.position.set(sx + sw * 0.34, 0.24 + 0.23, frontZ + 0.64);
        pot.castShadow = true;
        const plant = new THREE.Mesh(GEO_POT_PLANT, sharedPlantMat);
        plant.position.set(sx + sw * 0.34, 0.24 + 0.56, frontZ + 0.64);
        plant.scale.set(1.1, 0.85, 1.1);

        group.add(sh, pilL, pilR, awn, sg, brkL, brkR, step, crate, pot, plant);

        const h = plotI === 0 ? hL : hR;
        [5.9, 9.7, 13.5].forEach(fy => {
            if (fy + 1.1 < h + 0.24) {
                group.add(createRecessedWindow(sx - sw * 0.24, fy, frontZ + 0.04, 0));
                group.add(createRecessedWindow(sx + sw * 0.24, fy, frontZ + 0.04, 0));
            }
        });
        if (h >= 8.5) {
            group.add(createBalcony(sx, 5.95, frontZ + 0.62, sw * 0.64));
        }
    });

    [5.9, 9.7, 13.5].forEach(fy => {
        if (fy + 1.1 < hL + 0.24) {
            group.add(createRecessedWindow(cx - bw / 2 - 0.04, fy, cz + 2.4, -Math.PI / 2));
            group.add(createRecessedWindow(cx - bw / 2 - 0.04, fy, cz - 2.4, -Math.PI / 2));
            group.add(createRecessedWindow(xL - wL * 0.24, fy, cz - bd / 2 - 0.04, Math.PI));
            group.add(createRecessedWindow(xL + wL * 0.24, fy, cz - bd / 2 - 0.04, Math.PI));
        }
        if (fy + 1.1 < hR + 0.24) {
            group.add(createRecessedWindow(cx + bw / 2 + 0.04, fy, cz + 2.0, Math.PI / 2));
            group.add(createRecessedWindow(cx + bw / 2 + 0.04, fy, cz - 2.2, Math.PI / 2));
            group.add(createRecessedWindow(xR - wR * 0.24, fy, cz - (bd - 0.8) / 2 - 0.04, Math.PI));
            group.add(createRecessedWindow(xR + wR * 0.24, fy, cz - (bd - 0.8) / 2 - 0.04, Math.PI));
        }
    });

    group.add(createAcUnit(xR + 2.8, 5.0, cz + (bd - 0.8) / 2 + 0.26, seed));
    if (hR >= 12) group.add(createAcUnit(xR - 2.8, 9.0, cz + (bd - 0.8) / 2 + 0.26, seed + 1));

    const pipe = new THREE.Mesh(GEO_PIPE_UNIT, sharedPipeMaterial);
    pipe.scale.y = hL;
    pipe.position.set(cx - bw / 2 + 0.35, 0.24 + hL / 2, cz + bd / 2 + 0.14);
    const jBox = new THREE.Mesh(GEO_JUNCTION_BOX, sharedPipeMaterial);
    jBox.position.set(cx + bw / 2 - 0.9, 2.7, cz + (bd - 0.8) / 2 + 0.14);
    group.add(pipe, jBox);

    const roofY_L = 0.24 + hL;
    const roofY_R = 0.24 + hR;
    const plinth = new THREE.Mesh(GEO_TANK_PLINTH, sharedMumtyMaterial);
    plinth.position.set(xR + 2.2, roofY_R + 0.18, cz - 2.8);
    const tank = new THREE.Mesh(GEO_TANK, sIdx % 2 === 0 ? sharedTankBlackMaterial : sharedTankBlueMaterial);
    tank.position.set(xR + 2.2, roofY_R + 1.1, cz - 2.8); tank.castShadow = true;
    const cap = new THREE.Mesh(GEO_TANK_CAP, sharedIronMaterial);
    cap.position.set(xR + 2.2, roofY_R + 1.9, cz - 2.8);
    const mumty = new THREE.Mesh(GEO_MUMTY, sharedMumtyMaterial);
    mumty.position.set(xL - 1.2, roofY_L + 1.05, cz - 2.5); mumty.castShadow = true;
    const door = new THREE.Mesh(GEO_MUMTY_DOOR, sharedIronMaterial);
    door.position.set(xL - 1.2, roofY_L + 0.78, cz - 1.05);
    group.add(plinth, tank, cap, mumty, door, createAntennaCluster(xR - 2.4, roofY_R, cz + 2.4, seed % 2 === 1));

    loadValidatedGltf('water_tank', 'prop').then(res => {
        if (!res || !group.parent) return;
        const m = enhancePropGlb(res.scene, 'tank');
        const b = new THREE.Box3().setFromObject(m);
        const s = new THREE.Vector3(); b.getSize(s);
        m.scale.multiplyScalar(1.6 / Math.max(s.y, 0.01));
        m.updateMatrixWorld(true);
        const fb = new THREE.Box3().setFromObject(m);
        const c = new THREE.Vector3(); fb.getCenter(c);
        m.position.set(xR + 2.2 - c.x, roofY_R + 0.36 - fb.min.y, cz - 2.8 - c.z);
        group.remove(tank, cap);
        group.add(m);
    });

    if (seed % 2 === 1) {
        const shed = new THREE.Mesh(GEO_TIN_SHED, sharedTinMat);
        shed.position.set(xL + 0.5, roofY_L + 1.92, cz + 1.2);
        shed.rotation.x = 0.2;
        shed.castShadow = true;
        const p1 = new THREE.Mesh(GEO_PERGOLA_POST, sharedIronMaterial);
        p1.position.set(xL - 2.0, roofY_L + 1.05, cz + 2.2);
        const p2 = p1.clone(); p2.position.x = xL + 3.0;
        group.add(shed, p1, p2);
    } else {
        for (let px = -1.6; px <= 1.6; px += 0.8) {
            const beam = new THREE.Mesh(GEO_PERGOLA_BEAM, sharedCrateMat);
            beam.position.set(xR + px, roofY_R + 2.1, cz + 0.2);
            beam.castShadow = true;
            group.add(beam);
        }
        [-1.7, 1.7].forEach(ox => {
            [-1.7, 1.7].forEach(oz => {
                const post = new THREE.Mesh(GEO_PERGOLA_POST, sharedParapetMaterial);
                post.position.set(xR + ox, roofY_R + 1.05, cz + 0.2 + oz);
                group.add(post);
            });
        });
    }

    let usedBillboard = false;
    if ((bi + bj) % 2 === 0) {
        const [at, as, ab, af] = BILLBOARDS[bbIdx % BILLBOARDS.length];
        const bbZ = cz + (bd - 0.8) / 2 - 0.65;
        const bb = new THREE.Mesh(GEO_BILLBOARD, getCachedSignMat(at, ab, af, as));
        bb.position.set(xR, roofY_R + 2.45, bbZ);
        bb.castShadow = true;

        // Grounded steel support stanchions + crossbar anchoring billboard cleanly to roof deck
        const strutL = new THREE.Mesh(GEO_BB_STRUT, sharedIronMaterial);
        strutL.position.set(xR - 2.7, roofY_R + 1.12, bbZ - 0.14);
        strutL.castShadow = true;
        const strutR = strutL.clone();
        strutR.position.x = xR + 2.7;
        const cross = new THREE.Mesh(GEO_BB_CROSS, sharedIronMaterial);
        cross.position.set(xR, roofY_R + 0.72, bbZ - 0.14);

        group.add(strutL, strutR, cross, bb);
        usedBillboard = true;
    }

    lod.addLevel(group, 0);
    if (useLOD) lod.addLevel(lodProxy, 120);

    const bKey = (st.biome === 'urban' && (Math.abs(bi) + Math.abs(bj)) >= 2) ? 'skyscraper' : 'shop_block';
    const fallbackKey = bKey === 'skyscraper' ? 'shop_block' : null;

    const attachBuildingGlb = res => {
        if (!res || !lod.parent) return;
        const model = res.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        // Scale uniformly to fit within the 20m x 16m city block lot without spilling onto roads
        const sx = size.x > 0.01 ? (bw - 0.6) / size.x : 1;
        const sz = size.z > 0.01 ? (bd - 0.6) / size.z : 1;
        const fitScale = Math.min(sx, sz);
        model.scale.multiplyScalar(fitScale);
        model.updateMatrixWorld(true);

        const fittedBox = new THREE.Box3().setFromObject(model);
        fittedBox.getCenter(center);
        model.position.set(cx - center.x, 0.24 - fittedBox.min.y, cz - center.z);
        model.traverse(o => {
            if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
        });

        while (group.children.length > 0) group.remove(group.children[0]);
        group.add(model);
    };

    loadValidatedGltf(bKey, 'building').then(res => {
        if (res) attachBuildingGlb(res);
        else if (fallbackKey) loadValidatedGltf(fallbackKey, 'building').then(attachBuildingGlb);
    });

    return { group: lod, facadeMat: fm, collider: { cx, cz, w: bw, d: bd }, usedBillboard };
}
