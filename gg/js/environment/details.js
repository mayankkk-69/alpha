import * as THREE from 'three';
import { HALF_ROAD, ROAD_W } from '../config.js';
import { makeSignTex } from '../textures.js';
import { createLocalizedShading } from '../rendering/shadows.js';
import { createFountainWaterMaterial } from '../shaders/water-shader.js';

const GEO_RB_CURB = new THREE.BoxGeometry(1.45, 0.36, 0.52);
GEO_RB_CURB.userData = { isShared: true };
const GEO_RB_BUSH = new THREE.DodecahedronGeometry(0.62, 0);
GEO_RB_BUSH.userData = { isShared: true };
const GEO_GANTRY_PLINTH = new THREE.BoxGeometry(0.75, 0.32, 0.75);
GEO_GANTRY_PLINTH.userData = { isShared: true };

export function createCentralRoundabout(kerbColor) {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9, metalness: 0.05 });
    const darkCurbMat = new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.86 });
    const accentCurbMat = new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.88 });
    const planterMat = new THREE.MeshStandardMaterial({ color: 0x263f24, roughness: 0.94 });

    // Grounded outer granite ring + alternating weathered stone curb segments
    const rBase = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.9, 0.42, 32), stoneMat);
    rBase.position.y = 0.21; rBase.castShadow = true; rBase.receiveShadow = true;
    g.add(rBase);

    const segs = 16;
    for (let i = 0; i < segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        const blk = new THREE.Mesh(
            GEO_RB_CURB,
            i % 2 === 0 ? accentCurbMat : darkCurbMat
        );
        blk.position.set(Math.sin(ang) * 7.35, 0.34, Math.cos(ang) * 7.35);
        blk.rotation.y = ang;
        blk.castShadow = true; blk.receiveShadow = true;
        g.add(blk);
    }

    // Inner natural landscaped turf ring + sculpted dark granite bollards & layered hedges
    const grassRing = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.7, 0.48, 28), planterMat);
    grassRing.position.y = 0.28; grassRing.receiveShadow = true;
    g.add(grassRing);

    const bushMatA = new THREE.MeshStandardMaterial({ color: 0x1d351d, roughness: 0.92 });
    const bushMatB = new THREE.MeshStandardMaterial({ color: 0x284725, roughness: 0.9 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.42, metalness: 0.72 });
    const bollGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.72, 8);
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rx = Math.sin(a) * 5.65;
        const rz = Math.cos(a) * 5.65;
        if (i % 2 === 0) {
            const b1 = new THREE.Mesh(GEO_RB_BUSH, bushMatA);
            b1.position.set(rx, 0.62, rz);
            b1.scale.set(1.15, 0.65, 1.15);
            b1.castShadow = true;
            const b2 = new THREE.Mesh(GEO_RB_BUSH, bushMatB);
            b2.position.set(rx + Math.cos(a) * 0.45, 0.56, rz - Math.sin(a) * 0.45);
            b2.scale.set(0.8, 0.55, 0.8);
            g.add(b1, b2);
        } else {
            const post = new THREE.Mesh(bollGeo, bronzeMat);
            post.position.set(rx, 0.76, rz);
            post.castShadow = true;
            g.add(post);
        }
    }

    // Tiered stone fountain basin & custom GLSL animated water disc
    const basinWall = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.9, 0.65, 24), stoneMat);
    basinWall.position.y = 0.44; basinWall.castShadow = true; basinWall.receiveShadow = true;
    const rWater = new THREE.Mesh(
        new THREE.CircleGeometry(4.25, 28).rotateX(-Math.PI / 2),
        createFountainWaterMaterial()
    );
    rWater.position.y = 0.77;
    g.add(basinWall, rWater);

    // Stepped stone pedestal grounding the flagpole
    const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 0.75, 16), stoneMat);
    pedBase.position.y = 0.9; pedBase.castShadow = true;
    const pedTop = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.4, 1.15, 16), accentCurbMat);
    pedTop.position.y = 1.82; pedTop.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.32, 10), darkCurbMat);
    collar.position.y = 2.52;

    const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 9.8, 10),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.78, roughness: 0.22 })
    );
    pole.position.y = 7.35; pole.castShadow = true;
    const finial = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2 })
    );
    finial.position.y = 12.3;

    const fc = document.createElement('canvas');
    fc.width = 96; fc.height = 64;
    const fx = fc.getContext('2d');
    fx.fillStyle = '#ff9933'; fx.fillRect(0, 0, 96, 21);
    fx.fillStyle = '#fff'; fx.fillRect(0, 21, 96, 22);
    fx.fillStyle = '#138808'; fx.fillRect(0, 43, 96, 21);
    fx.strokeStyle = '#000080'; fx.lineWidth = 2; fx.beginPath(); fx.arc(48, 32, 7, 0, Math.PI * 2); fx.stroke();

    const flagMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 2.4, 6, 2),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fc), side: THREE.DoubleSide })
    );
    flagMesh.position.set(1.9, 10.9, 0);

    const rbShade = createLocalizedShading(9.2, 0, 0, 0.022, 0.35);
    g.add(pedBase, pedTop, collar, pole, finial, flagMesh, rbShade);
    return { group: g, flagMesh };
}

export function createOverheadGantry(poleMat, st) {
    const g = new THREE.Group();
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
    const spL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.4, 0.45), poleMat);
    spL.position.set(-HALF_ROAD - 0.5, 3.7, -24); spL.castShadow = true;
    const spR = spL.clone();
    spR.position.x = HALF_ROAD + 0.5;
    const plL = new THREE.Mesh(GEO_GANTRY_PLINTH, plinthMat);
    plL.position.set(-HALF_ROAD - 0.5, 0.16, -24);
    const plR = plL.clone();
    plR.position.x = HALF_ROAD + 0.5;
    const gb = new THREE.Mesh(
        new THREE.BoxGeometry(ROAD_W + 0.6, 2.1, 0.25),
        new THREE.MeshBasicMaterial({
            map: makeSignTex(`${st.hw} • ${st.name.toUpperCase()}`, '#0f5132', '#facc15', st.id === 'dl' ? 'CONNAUGHT PLACE • SAT VIEW' : 'DRIVE SAFE • WEAR HELMET')
        })
    );
    gb.position.set(0, 6.6, -24); gb.castShadow = true;
    g.add(plL, plR, spL, spR, gb);
    return g;
}
