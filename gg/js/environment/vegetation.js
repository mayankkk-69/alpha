import * as THREE from 'three';
import { createContactShadow } from '../rendering/shadows.js';
import { applyPolyHavenPbr } from '../materials/pbr-loader.js';
import { loadValidatedGltf } from '../assets/gltf-loader.js';

function sharedGeo(geo) {
    geo.userData = { isShared: true };
    return geo;
}

const GEO_TRUNK_STD = sharedGeo(new THREE.CylinderGeometry(0.16, 0.36, 3.05, 8));
const GEO_TRUNK_PALM_SEG = sharedGeo(new THREE.CylinderGeometry(0.15, 0.24, 2.0, 8));
const GEO_ROOT_FLARE = sharedGeo(new THREE.CylinderGeometry(0.32, 0.56, 0.68, 7));
const GEO_BRANCH = sharedGeo(new THREE.CylinderGeometry(0.06, 0.13, 1.65, 6));
const GEO_FROND_BASE = sharedGeo(new THREE.BoxGeometry(0.42, 0.08, 1.9));
const GEO_FROND_TIP = sharedGeo(new THREE.BoxGeometry(0.28, 0.06, 1.45));
const GEO_COCONUT = sharedGeo(new THREE.DodecahedronGeometry(0.18, 0));
const GEO_LEAF_CARD = sharedGeo(new THREE.PlaneGeometry(2.3, 2.1));
const GEO_FOLIAGE_CORE = sharedGeo(new THREE.IcosahedronGeometry(0.95, 1));

const matCache = new Map();
function cachedMat(key, factory) {
    if (matCache.has(key)) return matCache.get(key);
    const m = factory();
    matCache.set(key, m);
    return m;
}

/**
 * Generates an organic multi-leaf cutout alpha texture so tree canopies look like
 * dense foliage sprays rather than smooth toy clay spheres.
 */
let leafClusterTex = null;
function getLeafClusterTex() {
    if (leafClusterTex) return leafClusterTex;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    const leaves = 68;
    for (let i = 0; i < leaves; i++) {
        const ang = (i / leaves) * Math.PI * 2 + (i % 5) * 0.4;
        const rad = 18 + ((i * 37) % 72);
        const cx = 128 + Math.cos(ang) * rad;
        const cy = 128 + Math.sin(ang) * rad * 0.92;
        const rot = ang + (i % 3 - 1) * 0.5;
        const lw = 16 + (i % 4) * 4;
        const lh = 30 + (i % 3) * 6;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        const g = ctx.createLinearGradient(0, -lh / 2, 0, lh / 2);
        const shade = 75 + (i % 5) * 14;
        g.addColorStop(0, `rgb(${shade + 12}, ${shade + 42}, ${shade - 10})`);
        g.addColorStop(1, `rgb(${shade - 18}, ${shade + 12}, ${shade - 22})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -lh / 2);
        ctx.quadraticCurveTo(lw * 0.75, 0, 0, lh / 2);
        ctx.quadraticCurveTo(-lw * 0.75, 0, 0, -lh / 2);
        ctx.fill();
        ctx.restore();
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.userData = { isShared: true };
    leafClusterTex = t;
    return t;
}

/**
 * Realistic Indian street vegetation with Poly Haven bark PBR, curved branches,
 * crossed alpha-cutout leaf cards (replacing clay spheres), optional Blender GLB upgrade,
 * LOD, and wind sway.
 */
export function createTree(x, z, leafCol, type, baseY = 0.24, useLOD = true) {
    const lod = new THREE.LOD();
    const g = new THREE.Group();
    const proxy = new THREE.Group();
    const canopyPivot = new THREE.Group();
    const isPalm = type === 'palm';
    const isPine = type === 'pine';
    const seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233)) % 1;

    const trunkMat = cachedMat('trunk_pbr_' + (isPalm ? 'palm' : 'std'), () =>
        applyPolyHavenPbr(
            new THREE.MeshStandardMaterial({ color: isPalm ? 0x6b4e38 : 0x4f3622, roughness: 0.94 }),
            'bark_brown_02',
            { repeatX: 1, repeatY: 2, tint: isPalm ? 0x7c624d : 0x654c38, normalScale: 1.0 }
        )
    );

    // Muted realistic foliage tint (never neon toy green)
    const cMain = new THREE.Color(leafCol).multiplyScalar(0.76);
    const hexKey = cMain.getHexString();
    const leafTex = getLeafClusterTex();
    const mCardMain = cachedMat('leaf_card_' + hexKey, () => new THREE.MeshStandardMaterial({
        map: leafTex,
        color: cMain,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.86
    }));
    const mCoreDark = cachedMat('leaf_core_' + hexKey, () => new THREE.MeshStandardMaterial({
        color: cMain.clone().multiplyScalar(0.55),
        roughness: 0.92
    }));

    // Grounded flared trunk base (no green toy cone spikes around trunk)
    const flare = new THREE.Mesh(GEO_ROOT_FLARE, trunkMat);
    flare.position.y = 0.34;
    flare.rotation.y = seed * Math.PI;
    flare.castShadow = true;
    g.add(flare);

    if (isPalm) {
        let curY = 0;
        let curX = 0;
        const lean = (seed - 0.5) * 0.45;
        for (let s = 0; s < 3; s++) {
            const seg = new THREE.Mesh(GEO_TRUNK_PALM_SEG, trunkMat);
            const tilt = (s + 1) * 0.075 * (lean >= 0 ? 1 : -1);
            seg.scale.set(1 - s * 0.14, 1, 1 - s * 0.14);
            seg.position.set(curX + Math.sin(tilt) * 0.85, curY + 0.95, 0);
            seg.rotation.z = -tilt;
            seg.castShadow = true;
            g.add(seg);
            curX += Math.sin(tilt) * 1.75;
            curY += 1.85;
        }

        canopyPivot.position.set(curX, curY, 0);
        const cocoMat = cachedMat('coco', () => new THREE.MeshStandardMaterial({ color: 0x56351c, roughness: 0.82 }));
        for (let c = 0; c < 4; c++) {
            const ca = c * 1.57;
            const coco = new THREE.Mesh(GEO_COCONUT, cocoMat);
            coco.position.set(Math.sin(ca) * 0.24, -0.15, Math.cos(ca) * 0.24);
            canopyPivot.add(coco);
        }

        for (let i = 0; i < 9; i++) {
            const ang = (i / 9) * Math.PI * 2 + seed * 0.5;
            const frondGrp = new THREE.Group();
            const base = new THREE.Mesh(GEO_FROND_BASE, mCardMain);
            base.position.set(0, 0.24, 0.92);
            base.rotation.x = -0.12;
            base.castShadow = true;

            const tip = new THREE.Mesh(GEO_FROND_TIP, mCardMain);
            tip.position.set(0, -0.02, 2.38);
            tip.rotation.x = 0.42;
            tip.castShadow = true;

            frondGrp.add(base, tip);
            frondGrp.rotation.y = ang;
            frondGrp.rotation.x = 0.14 + (i % 3) * 0.08;
            canopyPivot.add(frondGrp);
        }
    } else {
        const trunk = new THREE.Mesh(GEO_TRUNK_STD, trunkMat);
        trunk.position.y = 1.52;
        trunk.rotation.z = (seed - 0.5) * 0.07;
        trunk.castShadow = true;
        g.add(trunk);

        [
            [-0.58, 2.85, 0.25, 0.68, 0.18],
            [0.62, 2.75, -0.22, -0.62, -0.2],
            [0.08, 2.9, -0.58, 0.1, -0.64]
        ].forEach(([bx, by, bz, rz, rx]) => {
            const br = new THREE.Mesh(GEO_BRANCH, trunkMat);
            br.position.set(bx, by, bz);
            br.rotation.set(rx, 0, rz);
            br.castShadow = true;
            g.add(br);
        });

        // Crossed alpha-cutout leaf cards around a small inner shadow core
        canopyPivot.position.y = isPine ? 3.55 : 3.45;
        const clusterOffsets = isPine
            ? [[0, 0.2, 0, 1.1], [0, 1.0, 0, 0.85], [0, 1.75, 0, 0.6]]
            : [[0, 0.55, 0, 1.28], [-1.15, 0.2, 0.5, 0.96], [1.15, 0.25, -0.45, 0.98], [0.2, 1.15, 0.35, 0.92]];

        clusterOffsets.forEach(([ox, oy, oz, sc], idx) => {
            const core = new THREE.Mesh(GEO_FOLIAGE_CORE, mCoreDark);
            core.position.set(ox, oy, oz);
            core.scale.set(sc * 0.85, sc * 0.55, sc * 0.85);
            canopyPivot.add(core);

            for (let p = 0; p < 3; p++) {
                const card = new THREE.Mesh(GEO_LEAF_CARD, mCardMain);
                card.position.set(ox, oy, oz);
                card.scale.setScalar(sc);
                card.rotation.set(
                    p === 2 ? Math.PI / 2.2 : (p - 0.5) * 0.28,
                    seed * 3 + idx * 0.7 + (p * Math.PI) / 3,
                    (p - 1) * 0.2
                );
                card.castShadow = true;
                canopyPivot.add(card);
            }
        });
    }

    g.add(canopyPivot);
    g.add(createContactShadow(4.6, 4.6, 0.015, 0.36));

    // Distant LOD proxy
    const pTrunk = new THREE.Mesh(GEO_TRUNK_STD, trunkMat);
    pTrunk.position.y = 1.52;
    const pCard = new THREE.Mesh(GEO_LEAF_CARD, mCardMain);
    pCard.position.y = isPalm ? 5.2 : 3.8;
    pCard.scale.setScalar(1.45);
    proxy.add(pTrunk, pCard);

    lod.addLevel(g, 0);
    if (useLOD) lod.addLevel(proxy, 105);
    lod.position.set(x, baseY, z);
    lod.userData.swayPivot = canopyPivot;
    lod.userData.swayPhase = x * 0.17 + z * 0.13;

    const treeKey = isPalm ? 'palm' : isPine ? 'pine' : 'neem';
    loadValidatedGltf(treeKey, 'tree').then(res => {
        if (!res || !lod.parent) return;
        while (g.children.length > 0) g.remove(g.children[0]);
        g.add(res.scene, createContactShadow(4.6, 4.6, 0.015, 0.36));
    });

    return lod;
}
