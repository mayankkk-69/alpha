import * as THREE from 'three';
import { HALF_ROAD } from '../config.js';
import { getStripedTex, makeSignTex } from '../textures.js';
import { createLocalizedShading } from '../rendering/shadows.js';
import { loadValidatedGltf } from '../assets/gltf-loader.js';

function sharedGeo(geo) {
    geo.userData = { isShared: true };
    return geo;
}

const GEO_PLINTH_SQ = sharedGeo(new THREE.BoxGeometry(0.42, 0.14, 0.42));
const GEO_PLINTH_ROUND = sharedGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 8));
const GEO_CHAI_COUNTER = sharedGeo(new THREE.BoxGeometry(2.8, 1.0, 1.3));
const GEO_CHAI_KETTLE = sharedGeo(new THREE.CylinderGeometry(0.16, 0.22, 0.34, 10));
const GEO_CHAI_POLE = sharedGeo(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 8));
const GEO_CHAI_UMBRELLA = sharedGeo(new THREE.ConeGeometry(2.1, 0.85, 8));
const GEO_CHAI_STOOL = sharedGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.5, 8));
const GEO_CAM_POLE = sharedGeo(new THREE.CylinderGeometry(0.14, 0.18, 5.6, 8));
const GEO_CAM_BOX = sharedGeo(new THREE.BoxGeometry(0.9, 0.5, 0.6));
const GEO_SIG_POLE = sharedGeo(new THREE.CylinderGeometry(0.09, 0.12, 4.4, 8));
const GEO_SIG_BOX = sharedGeo(new THREE.BoxGeometry(0.42, 1.15, 0.34));
const GEO_SIG_BULB = sharedGeo(new THREE.SphereGeometry(0.11, 8, 8));
const GEO_SIGN_POLE = sharedGeo(new THREE.CylinderGeometry(0.06, 0.07, 2.8, 6));
const GEO_SIGN_BOARD = sharedGeo(new THREE.BoxGeometry(1.5, 0.65, 0.08));
const GEO_BUS_ROOF = sharedGeo(new THREE.BoxGeometry(4.4, 0.16, 1.8));
const GEO_BUS_BACK = sharedGeo(new THREE.BoxGeometry(4.2, 2.1, 0.12));
const GEO_BUS_BENCH = sharedGeo(new THREE.BoxGeometry(3.4, 0.14, 0.52));
const GEO_BUS_POST = sharedGeo(new THREE.CylinderGeometry(0.07, 0.07, 2.75, 6));
const GEO_BUS_SIGN = sharedGeo(new THREE.BoxGeometry(1.8, 0.46, 0.1));
const GEO_BENCH_SEAT = sharedGeo(new THREE.BoxGeometry(1.7, 0.1, 0.5));
const GEO_BENCH_BACK = sharedGeo(new THREE.BoxGeometry(1.7, 0.45, 0.08));
const GEO_BENCH_LEG = sharedGeo(new THREE.BoxGeometry(0.1, 0.55, 0.44));
const GEO_BIN_BODY = sharedGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.82, 8));
const GEO_BIN_RIM = sharedGeo(new THREE.TorusGeometry(0.27, 0.04, 6, 12).rotateX(Math.PI / 2));
const GEO_BOL_POST = sharedGeo(new THREE.CylinderGeometry(0.1, 0.12, 0.88, 8));
const GEO_BOL_STRIPE = sharedGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.16, 8));

const sharedDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.4 });
const sharedWoodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
const sharedKettleMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.8, roughness: 0.28 });
const sharedUmbrellaMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.72 });
const sharedStoolMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.65 });
const sharedConcreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
const sharedRoofBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 });
const sharedBinMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 });
const sharedYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
const sharedSignalBlackMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 });
const sharedBulbRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
const sharedBulbYellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
const sharedBulbGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

/**
 * All street furniture is anchored with local y = 0 at the base so placing at y = 0.24
 * seats props cleanly flush on sidewalks without floating or sinking.
 */
export function createChaiStall(x, z, baseY = 0.24) {
    const g = new THREE.Group();
    const c = new THREE.Mesh(GEO_CHAI_COUNTER, sharedWoodMat);
    c.position.y = 0.5; c.castShadow = true; c.receiveShadow = true;
    const kettle = new THREE.Mesh(GEO_CHAI_KETTLE, sharedKettleMat);
    kettle.position.set(-0.55, 1.17, 0);
    const p = new THREE.Mesh(GEO_CHAI_POLE, sharedDarkMat);
    p.position.y = 1.4;
    const u = new THREE.Mesh(GEO_CHAI_UMBRELLA, sharedUmbrellaMat);
    u.position.y = 2.85; u.castShadow = true;
    const s = new THREE.Mesh(GEO_CHAI_STOOL, sharedStoolMat);
    s.position.set(1.1, 0.25, 1.0); s.castShadow = true;
    g.add(c, kettle, p, u, s, createLocalizedShading(2.4, 0, 0, 0.015, 0.3));
    g.position.set(x, baseY, z);
    loadValidatedGltf('chai_stall', 'prop').then(res => {
        if (!res || !g.parent) return;
        while (g.children.length > 0) g.remove(g.children[0]);
        g.add(res.scene, createLocalizedShading(2.4, 0, 0, 0.015, 0.3));
    });
    return g;
}

export function createSpeedBreaker(bx, bz, isHoriz, roadW) {
    const w = isHoriz ? roadW - 0.6 : 1.9;
    const d = isHoriz ? 1.9 : roadW - 0.6;
    const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.22, d),
        new THREE.MeshStandardMaterial({ map: getStripedTex(), roughness: 0.7 })
    );
    m.position.set(bx, 0.08, bz);
    m.receiveShadow = true;
    return { mesh: m, data: { x: bx, z: bz, hw: w / 2, hd: d / 2 } };
}

export function createSpeedCamera(cx, cz, poleMat) {
    const g = new THREE.Group();
    const px = cx + HALF_ROAD + 0.8;
    const base = new THREE.Mesh(GEO_PLINTH_ROUND, sharedDarkMat);
    base.position.set(px, 0.07, cz);
    const p = new THREE.Mesh(GEO_CAM_POLE, poleMat);
    p.position.set(px, 2.8, cz);
    p.castShadow = true;
    const camBox = new THREE.Mesh(GEO_CAM_BOX, sharedDarkMat);
    camBox.position.set(cx + HALF_ROAD + 0.4, 5.4, cz);
    camBox.castShadow = true;
    g.add(base, p, camBox, createLocalizedShading(1.2, px, cz, 0.024, 0.28));
    return { group: g, data: { x: cx, z: cz, cd: 0, thresh: 55 } };
}

export function createTrafficSignal(x, z, poleMat, baseY = 0.24) {
    const g = new THREE.Group();
    const plinth = new THREE.Mesh(GEO_PLINTH_SQ, sharedDarkMat);
    plinth.position.y = 0.07; plinth.castShadow = true;
    const pole = new THREE.Mesh(GEO_SIG_POLE, poleMat);
    pole.position.y = 2.2; pole.castShadow = true;
    const box = new THREE.Mesh(GEO_SIG_BOX, sharedSignalBlackMat);
    box.position.y = 4.2; box.castShadow = true;
    const r = new THREE.Mesh(GEO_SIG_BULB, sharedBulbRedMat); r.position.set(0, 4.52, 0.18);
    const y = new THREE.Mesh(GEO_SIG_BULB, sharedBulbYellowMat); y.position.set(0, 4.2, 0.18);
    const gr = new THREE.Mesh(GEO_SIG_BULB, sharedBulbGreenMat); gr.position.set(0, 3.88, 0.18);
    g.add(plinth, pole, box, r, y, gr, createLocalizedShading(0.75, 0, 0, 0.015, 0.26));
    g.position.set(x, baseY, z);
    return g;
}

export function createRoadSign(x, z, label, poleMat, bg = '#1d4ed8', baseY = 0.24) {
    const g = new THREE.Group();
    const collar = new THREE.Mesh(GEO_PLINTH_ROUND, sharedDarkMat);
    collar.position.y = 0.07;
    const pole = new THREE.Mesh(GEO_SIGN_POLE, poleMat);
    pole.position.y = 1.4; pole.castShadow = true;
    const board = new THREE.Mesh(
        GEO_SIGN_BOARD,
        new THREE.MeshBasicMaterial({ map: makeSignTex(label, bg, '#ffffff') })
    );
    board.position.y = 2.75;
    g.add(collar, pole, board, createLocalizedShading(0.65, 0, 0, 0.015, 0.24));
    g.position.set(x, baseY, z);
    return g;
}

export function createBusStop(x, z, rotY = 0, baseY = 0.24) {
    const g = new THREE.Group();
    const roof = new THREE.Mesh(GEO_BUS_ROOF, sharedRoofBlueMat);
    roof.position.y = 2.75; roof.castShadow = true;
    const back = new THREE.Mesh(GEO_BUS_BACK, sharedConcreteMat);
    back.position.set(0, 1.15, -0.78); back.castShadow = true;
    const bench = new THREE.Mesh(GEO_BUS_BENCH, sharedWoodMat);
    bench.position.set(0, 0.52, -0.25);
    [[-2.0, -0.7], [2.0, -0.7]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(GEO_BUS_POST, sharedDarkMat);
        post.position.set(px, 1.38, pz); post.castShadow = true;
        const pad = new THREE.Mesh(GEO_PLINTH_ROUND, sharedDarkMat);
        pad.position.set(px, 0.07, pz);
        g.add(post, pad);
    });
    const sign = new THREE.Mesh(
        GEO_BUS_SIGN,
        new THREE.MeshBasicMaterial({ map: makeSignTex('BUS STOP', '#15803d', '#fef08a') })
    );
    sign.position.set(0, 3.06, 0.5);
    g.add(roof, back, bench, sign, createLocalizedShading(2.4, 0, 0, 0.015, 0.28));
    g.position.set(x, baseY, z);
    g.rotation.y = rotY;
    loadValidatedGltf('bus_stop', 'prop').then(res => {
        if (!res || !g.parent) return;
        while (g.children.length > 0) g.remove(g.children[0]);
        g.add(res.scene, createLocalizedShading(2.4, 0, 0, 0.015, 0.28));
    });
    return g;
}

export function createBench(x, z, rotY = 0, baseY = 0.24) {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(GEO_BENCH_SEAT, sharedWoodMat); seat.position.y = 0.52; seat.castShadow = true;
    const back = new THREE.Mesh(GEO_BENCH_BACK, sharedWoodMat); back.position.set(0, 0.84, -0.22);
    const legL = new THREE.Mesh(GEO_BENCH_LEG, sharedDarkMat); legL.position.set(-0.7, 0.275, 0);
    const legR = legL.clone(); legR.position.x = 0.7;
    g.add(seat, back, legL, legR, createLocalizedShading(0.95, 0, 0, 0.015, 0.24));
    g.position.set(x, baseY, z);
    g.rotation.y = rotY;
    return g;
}

export function createDustbin(x, z, baseY = 0.24) {
    const g = new THREE.Group();
    const bin = new THREE.Mesh(GEO_BIN_BODY, sharedBinMat);
    bin.position.y = 0.41; bin.castShadow = true;
    const rim = new THREE.Mesh(GEO_BIN_RIM, sharedSignalBlackMat);
    rim.position.y = 0.82;
    g.add(bin, rim, createLocalizedShading(0.55, 0, 0, 0.015, 0.22));
    g.position.set(x, baseY, z);
    return g;
}

export function createBollard(x, z, baseY = 0.24) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(GEO_PLINTH_ROUND, sharedDarkMat);
    base.position.y = 0.07;
    const post = new THREE.Mesh(GEO_BOL_POST, sharedYellowMat);
    post.position.y = 0.44; post.castShadow = true;
    const stripe = new THREE.Mesh(GEO_BOL_STRIPE, sharedSignalBlackMat);
    stripe.position.y = 0.66;
    g.add(base, post, stripe);
    g.position.set(x, baseY, z);
    return g;
}
