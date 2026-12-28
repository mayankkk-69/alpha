import * as THREE from 'three';
import { BIOMES, BLOCK_PITCH, ROAD_W, HALF_ROAD, ROAD_COORDS } from './config.js';
import { disposeWorldGroup, makeSignTex, getFacadePool, makeSkyTex, getGlowSpriteTex } from './textures.js';
import { buildVehicleRig } from './vehicles.js';
import { getSatelliteTexture } from './satellite.js';
import { updateLightingMood } from './rendering/lighting.js';
import { createRoadMaterial, createSidewalkMaterial } from './materials/road.js';
import { createPuddleMaterial, applyWetness } from './materials/wet-surfaces.js';
import { updateShaderEnvironment } from './shaders/shader-uniforms.js';
import { buildCityBlockBuilding } from './environment/buildings.js';
import { createTree } from './environment/vegetation.js';
import { createStreetlight } from './environment/streetlights.js';
import {
    createChaiStall,
    createSpeedBreaker,
    createSpeedCamera,
    createTrafficSignal,
    createRoadSign,
    createBusStop,
    createBench,
    createDustbin,
    createBollard
} from './environment/street-furniture.js';
import { createCentralRoundabout, createOverheadGantry } from './environment/details.js';
import { buildGlbShowcaseAndPickups } from './environment/glb-world-props.js';

export const worldData = {
    colliders: [],
    speedBreakers: [],
    puddles: [],
    ripples: [],
    speedCams: [],
    landmarks: [],
    missionPads: [],
    pickups: [],
    lampSprites: [],
    lampPools: [],
    lampPositions: [],
    trees: [],
    facadeMats: [],
    puddleMats: [],
    clouds: [],
    skyMesh: null,
    sunDisc: null,
    sunCorona: null,
    rainLines: null,
    flagMesh: null,
    hornRing: null,
    groundMat: null,
    roadMat: null,
    roadMatV: null
};

function addCol(cx, cz, w, d) {
    worldData.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
}

export function buildSkyAndRain(scene, skyGroup, weather, rainCount = 1600) {
    disposeWorldGroup(skyGroup);
    worldData.skyMesh = new THREE.Mesh(
        new THREE.SphereGeometry(380, 24, 16),
        new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false })
    );
    skyGroup.add(worldData.skyMesh);

    worldData.sunDisc = new THREE.Mesh(
        new THREE.CircleGeometry(14, 24),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, fog: false })
    );
    worldData.sunDisc.position.set(140, 125, -190);
    worldData.sunDisc.lookAt(0, 0, 0);
    skyGroup.add(worldData.sunDisc);

    // Warm atmospheric sun corona halo
    worldData.sunCorona = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowSpriteTex(),
        color: 0xffd28a,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
    }));
    worldData.sunCorona.position.copy(worldData.sunDisc.position);
    worldData.sunCorona.scale.set(95, 95, 1);
    skyGroup.add(worldData.sunCorona);

    worldData.clouds = [];
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, fog: false });
    for (let i = 0; i < 14; i++) {
        const cg = new THREE.Group();
        for (let p = 0; p < 3; p++) {
            const m = new THREE.Mesh(new THREE.SphereGeometry(5 + Math.random() * 4, 7, 7), cMat);
            m.position.set((p - 1) * 6, Math.random() * 2, 0);
            m.scale.set(1.4, 0.6, 1);
            cg.add(m);
        }
        cg.position.set((Math.random() - 0.5) * 300, 68 + Math.random() * 22, (Math.random() - 0.5) * 300);
        skyGroup.add(cg);
        worldData.clouds.push({ g: cg, spd: 1.5 + Math.random() * 2, mat: cMat });
    }

    const pos = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
        const rx = (Math.random() - 0.5) * 90;
        const ry = Math.random() * 45;
        const rz = (Math.random() - 0.5) * 90;
        pos[i * 6] = rx; pos[i * 6 + 1] = ry; pos[i * 6 + 2] = rz;
        pos[i * 6 + 3] = rx - 0.18; pos[i * 6 + 4] = ry - 1.6; pos[i * 6 + 5] = rz;
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    worldData.rainLines = new THREE.LineSegments(
        rGeo,
        new THREE.LineBasicMaterial({ color: 0xcbeafe, transparent: true, opacity: 0.42 })
    );
    worldData.rainLines.visible = weather === 'monsoon';
    scene.add(worldData.rainLines);
}

export function applyGroundSatellite(st, satEnabled) {
    if (!worldData.groundMat) return;
    const b = BIOMES[st.biome];
    const satTex = getSatelliteTexture();
    const useSat = satEnabled && st.id === 'dl' && satTex !== null;
    if (useSat) {
        worldData.groundMat.map = satTex;
        worldData.groundMat.color.setHex(0xffffff);
    } else {
        worldData.groundMat.map = null;
        worldData.groundMat.color.setHex(b.ground);
    }
    worldData.groundMat.needsUpdate = true;
}

export function applyEnvironment(scene, lighting, st, timeMode, weather, playerRig, aiTraffic) {
    const b = BIOMES[st.biome];
    const isNight = timeMode === 'night';
    const isSun = timeMode === 'sunset';
    const isRain = weather === 'monsoon';

    if (worldData.skyMesh) {
        if (worldData.skyMesh.material.map) worldData.skyMesh.material.map.dispose();
        const top = isNight ? '#050814' : isSun ? '#3b1d5e' : isRain ? '#293548' : b.skyTop;
        const hor = isNight ? '#1b2b5e' : isSun ? '#fb923c' : isRain ? '#64748b' : b.skyHor;
        worldData.skyMesh.material.map = makeSkyTex(top, hor);
        worldData.skyMesh.material.needsUpdate = true;
    }

    // Sun / Moon disc & warm corona mood positioning
    if (worldData.sunDisc) {
        worldData.sunDisc.visible = !isRain;
        if (isSun) {
            worldData.sunDisc.position.set(170, 30, -160);
            worldData.sunDisc.scale.setScalar(2.1);
            worldData.sunDisc.material.color.setHex(0xffd08a);
        } else if (isNight) {
            worldData.sunDisc.position.set(130, 115, -180);
            worldData.sunDisc.scale.setScalar(0.85);
            worldData.sunDisc.material.color.setHex(0xe2e8f0);
        } else {
            worldData.sunDisc.position.set(140, 96, -185);
            worldData.sunDisc.scale.setScalar(1.25);
            worldData.sunDisc.material.color.setHex(0xfff4cc);
        }
        worldData.sunDisc.lookAt(0, 0, 0);
        if (worldData.sunCorona) {
            worldData.sunCorona.visible = !isRain;
            worldData.sunCorona.position.copy(worldData.sunDisc.position);
            worldData.sunCorona.material.color.setHex(isSun ? 0xff9a52 : isNight ? 0x60a5fa : 0xffe4a3);
            worldData.sunCorona.material.opacity = isSun ? 0.78 : isNight ? 0.25 : 0.45;
            worldData.sunCorona.scale.setScalar(isSun ? 145 : isNight ? 55 : 95);
        }
    }

    // Reactive cloud tint per time & weather
    if (worldData.clouds.length) {
        const cCol = isRain ? 0x475569 : isNight ? 0x1e293b : isSun ? 0xfdba74 : 0xffffff;
        const cOp = isRain ? 0.82 : isNight ? 0.34 : isSun ? 0.72 : 0.76;
        worldData.clouds[0].mat.color.setHex(cCol);
        worldData.clouds[0].mat.opacity = cOp;
    }

    const fogCol = isNight ? 0x0b1226 : isSun ? 0xc46b4b : isRain ? 0x526072 : b.fogDay;
    scene.background = new THREE.Color(fogCol);
    // Closer atmospheric perspective fog so distant blocks blend smoothly into horizon haze
    scene.fog = new THREE.Fog(fogCol, isRain ? 32 : (isSun ? 48 : (isNight ? 46 : 62)), isRain ? 135 : (isSun ? 195 : (isNight ? 185 : 225)));

    updateLightingMood(lighting, timeMode, weather);
    updateShaderEnvironment(timeMode, weather);
    applyWetness(worldData.roadMat, worldData.puddleMats, isRain, isNight, isSun);
    applyWetness(worldData.roadMatV, null, isRain, isNight, isSun);

    const glowInt = isNight ? 1.0 : (isSun || isRain) ? 0.58 : 0;
    const poolBoost = isRain ? 1.45 : 1.0;
    worldData.lampSprites.forEach(s => s.material.opacity = glowInt * 0.85);
    worldData.lampPools.forEach(m => m.opacity = Math.min(0.55, glowInt * 0.28 * poolBoost));
    worldData.facadeMats.forEach(m => m.emissiveIntensity = isNight ? 1.18 : (isSun || isRain) ? 0.44 : 0);

    const beams = isNight || isSun || isRain;
    if (worldData.rainLines) worldData.rainLines.visible = isRain;
    if (playerRig?.headBeam) playerRig.headBeam.visible = beams;
    if (playerRig?.hlGlowMat) playerRig.hlGlowMat.emissiveIntensity = beams ? 3.4 : 1.1;
    aiTraffic.forEach(t => {
        if (t.rig?.headBeam) t.rig.headBeam.visible = beams;
        if (t.rig?.hlGlowMat) t.rig.hlGlowMat.emissiveIntensity = beams ? 3.2 : 1.1;
    });

    document.getElementById('timeIcon').textContent = { day: '☀️', sunset: '🌅', night: '🌙' }[timeMode];
    document.getElementById('weatherIcon').textContent = isRain ? '🌧️' : '🌤️';
}

export function buildCity(cityGroup, st, satEnabled, opts = {}) {
    const useLOD = opts.enableLOD !== false;
    const b = BIOMES[st.biome];
    disposeWorldGroup(cityGroup);

    worldData.colliders = [];
    worldData.speedBreakers = [];
    worldData.puddles = [];
    worldData.ripples = [];
    worldData.speedCams = [];
    worldData.landmarks = [];
    worldData.missionPads = [];
    worldData.lampSprites = [];
    worldData.lampPools = [];
    worldData.lampPositions = [];
    worldData.trees = [];
    worldData.facadeMats = [];
    worldData.puddleMats = [];

    const facadePool = getFacadePool(st.biome);
    const satTex = getSatelliteTexture();
    const useSat = satEnabled && st.id === 'dl' && satTex !== null;

    const gndMat = new THREE.MeshStandardMaterial({
        map: useSat ? satTex : null,
        color: useSat ? 0xffffff : b.ground,
        roughness: 0.96
    });
    worldData.groundMat = gndMat;
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(460, 460), gndMat);
    gnd.rotation.x = -Math.PI / 2;
    gnd.position.y = -0.08;
    gnd.receiveShadow = true;
    cityGroup.add(gnd);

    const roadMatH = createRoadMaterial(b.road, 22, 1);
    const roadMatV = createRoadMaterial(b.road, 1, 22);
    worldData.roadMat = roadMatH;
    worldData.roadMatV = roadMatV;
    const sideMat = createSidewalkMaterial(b.sidewalk);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const curbMatA = new THREE.MeshStandardMaterial({ color: b.kerbA, roughness: 0.78 });
    const curbMatB = new THREE.MeshStandardMaterial({ color: b.kerbB, roughness: 0.8 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 });
    const insMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
    const wireMat = new THREE.LineBasicMaterial({ color: 0x0f172a });

    const span = BLOCK_PITCH * 6 + ROAD_W;
    const lot = BLOCK_PITCH - ROAD_W;
    const dashTransforms = [];
    const yellowTransforms = [];
    const zebraTransforms = [];
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.15, 7.6, 6);
    const crossGeo = new THREE.BoxGeometry(1.8, 0.12, 0.12);
    const insGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6);
    const roadPlaneHGeo = new THREE.PlaneGeometry(span, ROAD_W).rotateX(-Math.PI / 2);
    const roadPlaneVGeo = new THREE.PlaneGeometry(ROAD_W, span).rotateX(-Math.PI / 2);

    ROAD_COORDS.forEach(c => {
        const rx = new THREE.Mesh(roadPlaneHGeo, roadMatH);
        rx.position.set(0, 0.01, c); rx.receiveShadow = true;
        const rz = new THREE.Mesh(roadPlaneVGeo, roadMatV);
        rz.position.set(c, 0.014, 0); rz.receiveShadow = true;
        cityGroup.add(rx, rz);

        // Double yellow center lines along primary inner avenues (0 & ±48)
        if (Math.abs(c) <= 48) {
            [-0.22, 0.22].forEach(off => {
                yellowTransforms.push([0, 0.027, c + off, 0, span, 0.14]);
                yellowTransforms.push([c + off, 0.027, 0, Math.PI / 2, span, 0.14]);
            });
        } else {
            for (let p = -140; p <= 140; p += 10) {
                if (ROAD_COORDS.some(rc => Math.abs(p - rc) < 9)) continue;
                dashTransforms.push([p, 0.028, c, 0]);
                dashTransforms.push([c, 0.028, p, Math.PI / 2]);
            }
        }

        if (Math.abs(c) <= 96) {
            [-96, -48, 0, 48, 96].forEach((px, i, arr) => {
                const pz = c + HALF_ROAD + 0.9;
                const pole = new THREE.Mesh(poleGeo, poleMat);
                pole.scale.y = 1.12;
                pole.position.set(px + 9, 4.25, pz);
                pole.castShadow = true;
                const crossArm = new THREE.Mesh(crossGeo, poleMat);
                crossArm.position.set(px + 9, 8.0, pz);
                const insL = new THREE.Mesh(insGeo, insMat);
                insL.position.set(px + 8.3, 8.15, pz);
                const insR = insL.clone();
                insR.position.x = px + 9.7;
                cityGroup.add(pole, crossArm, insL, insR);
                if (i < arr.length - 1) {
                    const curve = new THREE.QuadraticBezierCurve3(
                        new THREE.Vector3(px + 9, 7.95, pz),
                        new THREE.Vector3((px + arr[i + 1]) / 2 + 9, 7.2, pz),
                        new THREE.Vector3(arr[i + 1] + 9, 7.95, pz)
                    );
                    cityGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(10)), wireMat));
                }
            });
        }
    });

    const zebraMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.85 });
    ROAD_COORDS.forEach(rx => {
        ROAD_COORDS.forEach(rz => {
            if (Math.abs(rx) > 96 || Math.abs(rz) > 96) return;
            for (let s = -4.5; s <= 4.5; s += 2.2) {
                zebraTransforms.push([rx + s, 0.03, rz + HALF_ROAD + 1.1]);
                zebraTransforms.push([rx + s, 0.03, rz - HALF_ROAD - 1.1]);
            }
        });
    });

    // InstancedMesh helper for road dashes, yellow lines & zebra crossings (replaces ~250 draw calls with 3)
    const dummy = new THREE.Object3D();
    if (dashTransforms.length) {
        const dashInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.2, 0.26).rotateX(-Math.PI / 2), dashMat, dashTransforms.length);
        dashTransforms.forEach(([x, y, z, ry], i) => {
            dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
            dashInst.setMatrixAt(i, dummy.matrix);
        });
        dashInst.instanceMatrix.needsUpdate = true;
        cityGroup.add(dashInst);
    }
    if (yellowTransforms.length) {
        const yelInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), yellowLineMat, yellowTransforms.length);
        yellowTransforms.forEach(([x, y, z, ry, sx, sz], i) => {
            dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sx, 1, sz); dummy.updateMatrix();
            yelInst.setMatrixAt(i, dummy.matrix);
        });
        yelInst.instanceMatrix.needsUpdate = true;
        cityGroup.add(yelInst);
    }
    if (zebraTransforms.length) {
        const zebInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.5, 0.65).rotateX(-Math.PI / 2), zebraMat, zebraTransforms.length);
        zebraTransforms.forEach(([x, y, z], i) => {
            dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
            zebInst.setMatrixAt(i, dummy.matrix);
        });
        zebInst.instanceMatrix.needsUpdate = true;
        cityGroup.add(zebInst);
    }

    [[0, 24], [18, 0], [-20, 0], [48, 18], [-48, -18], [0, -36], [26, 48], [-28, 48], [48, -24], [-48, 24], [10, -12], [-10, 12]].forEach(([px, pz]) => {
        const mat = createPuddleMaterial();
        worldData.puddleMats.push(mat);
        const rad = 2.6 + Math.random() * 1.8;
        const pMesh = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, rad * 1.4), mat);
        pMesh.rotation.x = -Math.PI / 2; pMesh.rotation.z = Math.random() * Math.PI;
        pMesh.position.set(px, 0.032, pz);
        cityGroup.add(pMesh);
        worldData.puddles.push({ x: px, z: pz, r: rad * 0.85, mesh: pMesh });

        const rip = new THREE.Mesh(
            new THREE.RingGeometry(0.2, 0.32, 20),
            new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
        );
        rip.rotation.x = -Math.PI / 2; rip.position.set(px, 0.038, pz);
        cityGroup.add(rip);
        worldData.ripples.push({ mesh: rip, t: Math.random() * 2 });
    });

    [[0, 32, true], [0, -32, true], [32, 0, false], [-32, 0, false], [-48, -22, true], [48, 22, true]].forEach(([bx, bz, h]) => {
        const sb = createSpeedBreaker(bx, bz, h, ROAD_W);
        cityGroup.add(sb.mesh);
        worldData.speedBreakers.push(sb.data);
    });

    [[0, -64], [64, 0], [-64, 48]].forEach(([cx, cz]) => {
        const cam = createSpeedCamera(cx, cz, poleMat);
        cityGroup.add(cam.group);
        worldData.speedCams.push(cam.data);
    });

    const rb = createCentralRoundabout(b.kerbA);
    worldData.flagMesh = rb.flagMesh;
    cityGroup.add(rb.group);
    addCol(0, 0, 11.2, 11.2);
    worldData.landmarks.push({ x: 0, z: 0, name: 'Roundabout', color: '#facc15' });

    cityGroup.add(createOverheadGantry(poleMat, st));

    const swGeo = new THREE.BoxGeometry(lot, 0.24, lot);
    const curbUnitGeo = new THREE.BoxGeometry(1, 0.28, 1);
    const curbMatShared = curbMatA;
    const curbMats = [curbMatShared, curbMatB];
    const curbBoxesA = [];
    const curbBoxesB = [];

    let sIdx = 0, bbIdx = 0;
    for (let bi = -3; bi < 3; bi++) {
        for (let bj = -3; bj < 3; bj++) {
            const cx = bi * BLOCK_PITCH + BLOCK_PITCH / 2;
            const cz = bj * BLOCK_PITCH + BLOCK_PITCH / 2;
            const sw = new THREE.Mesh(swGeo, sideMat);
            sw.position.set(cx, 0.12, cz); sw.receiveShadow = true;
            cityGroup.add(sw);

            // Raised chamfered curb border around inner blocks (collected into InstancedMesh)
            if (Math.abs(bi) <= 1 && Math.abs(bj) <= 1) {
                const arr = (bi + bj) % 2 === 0 ? curbBoxesA : curbBoxesB;
                arr.push([cx, 0.14, cz - lot / 2, lot + 0.3, 0.36]);
                arr.push([cx, 0.14, cz + lot / 2, lot + 0.3, 0.36]);
                arr.push([cx - lot / 2, 0.14, cz, 0.36, lot + 0.3]);
                arr.push([cx + lot / 2, 0.14, cz, 0.36, lot + 0.3]);
            }

            const lx = cx - lot / 2 + 1.1, lz = cz - lot / 2 + 1.1;
            const lamp = createStreetlight(lx, lz, poleMat, b.lampCol);
            worldData.lampSprites.push(lamp.sprite);
            worldData.lampPools.push(lamp.poolMat);
            worldData.lampPositions.push({ x: lx, z: lz });
            cityGroup.add(lamp.group);

            if (bi === 1 && bj === -1) {
                const grass = new THREE.Mesh(new THREE.BoxGeometry(lot - 4, 0.16, lot - 4), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.9 }));
                grass.position.set(cx, 0.24 + 0.08, cz); grass.receiveShadow = true;
                cityGroup.add(grass);
                [[-7, -7], [7, -7], [0, 0]].forEach(([ox, oz]) => {
                    const tr = createTree(cx + ox, cz + oz, b.treeLeaf, b.treeType, 0.4, useLOD);
                    worldData.trees.push(tr);
                    cityGroup.add(tr);
                });
                cityGroup.add(createBench(cx - 5, cz + 12, 0, 0.24));
                cityGroup.add(createDustbin(cx - 3.6, cz + 12, 0.24));
                worldData.landmarks.push({ x: cx, z: cz, name: 'Park', color: '#22c55e' });
            } else if (bi === 0 && bj === 0) {
                const canopy = new THREE.Mesh(new THREE.BoxGeometry(15, 0.7, 11), new THREE.MeshStandardMaterial({ color: 0x0284c7 }));
                canopy.position.set(cx, 5.4, cz);
                canopy.castShadow = true;
                const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5 });
                [[-6.8, -4.8], [6.8, -4.8], [-6.8, 4.8], [6.8, 4.8]].forEach(([px, pz]) => {
                    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 5.1, 8), postMat);
                    post.position.set(cx + px, 0.24 + 2.55, cz + pz);
                    post.castShadow = true;
                    cityGroup.add(post);
                });
                cityGroup.add(canopy);
                cityGroup.add(createChaiStall(cx - 9, cz + 8, 0.24));
                cityGroup.add(createBench(cx + 8, cz + 11, 0, 0.24));
                cityGroup.add(createDustbin(cx + 9.4, cz + 11, 0.24));
                addCol(cx - 9, cz + 8, 3.2, 2.2);
                worldData.landmarks.push({ x: cx, z: cz, name: 'Chai Hub', color: '#f97316' });
            } else if (bi === -1 && bj === 0) {
                const hosp = new THREE.Mesh(new THREE.BoxGeometry(19, 11, 17), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 }));
                hosp.position.set(cx, 0.24 + 5.5, cz); hosp.castShadow = true; hosp.receiveShadow = true;
                const sg = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.9, 0.3), new THREE.MeshBasicMaterial({ map: makeSignTex('CITY HOSPITAL', '#dc2626', '#ffffff', '24x7 EMERGENCY') }));
                sg.position.set(cx, 0.24 + 11.95, cz + 8.35);
                const brk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.0, 0.24), poleMat);
                brk.position.set(cx - 3.2, 0.24 + 11.3, cz + 8.35);
                const brk2 = brk.clone(); brk2.position.x = cx + 3.2;
                cityGroup.add(hosp, brk, brk2, sg);
                cityGroup.add(createRoadSign(cx - 8, cz + lot / 2 - 1.2, 'HOSPITAL', poleMat, '#dc2626', 0.24));
                addCol(cx, cz, 19, 17);
                worldData.landmarks.push({ x: cx, z: cz, name: 'Hospital', color: '#ef4444' });
            } else {
                const bldg = buildCityBlockBuilding(cx, cz, bi, bj, st, facadePool, sIdx, bbIdx, useLOD);
                sIdx++;
                if (bldg.usedBillboard) bbIdx++;
                worldData.facadeMats.push(bldg.facadeMat);
                cityGroup.add(bldg.group);
                addCol(bldg.collider.cx, bldg.collider.cz, bldg.collider.w, bldg.collider.d);

                const tr = createTree(cx + lot / 2 - 2.5, cz + lot / 2 - 2.5, b.treeLeaf, b.treeType, 0.24, useLOD);
                worldData.trees.push(tr);
                cityGroup.add(tr);

                if (Math.abs(bi) <= 1 && Math.abs(bj) <= 1) {
                    const pRig = buildVehicleRig(sIdx % 2 === 0 ? 'scooter' : 'auto', null, st.plate);
                    pRig.root.position.set(cx - 4, 0, cz + lot / 2 - 1.4);
                    pRig.root.rotation.y = Math.PI / 2;
                    cityGroup.add(pRig.root);
                    addCol(cx - 4, cz + lot / 2 - 1.4, 2.2, 1.5);
                }
            }
        }
    }

    [curbBoxesA, curbBoxesB].forEach((list, idx) => {
        if (!list.length) return;
        const cInst = new THREE.InstancedMesh(curbUnitGeo, curbMats[idx], list.length);
        cInst.receiveShadow = true;
        list.forEach(([x, y, z, sx, sz], i) => {
            dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(sx, 1, sz); dummy.updateMatrix();
            cInst.setMatrixAt(i, dummy.matrix);
        });
        cInst.instanceMatrix.needsUpdate = true;
        cityGroup.add(cInst);
    });

    // Street furniture: traffic signals, bus stops, road signs & corner bollards (all sidewalk-grounded at y = 0.24)
    [[HALF_ROAD + 1.2, HALF_ROAD + 1.2], [-HALF_ROAD - 1.2, -HALF_ROAD - 1.2], [48 + HALF_ROAD + 1.2, HALF_ROAD + 1.2], [-48 - HALF_ROAD - 1.2, -HALF_ROAD - 1.2]].forEach(([tx, tz]) => {
        cityGroup.add(createTrafficSignal(tx, tz, poleMat, 0.24));
    });
    cityGroup.add(createBusStop(24, HALF_ROAD + 3.2, Math.PI, 0.24));
    cityGroup.add(createBusStop(-24, -HALF_ROAD - 3.2, 0, 0.24));
    cityGroup.add(createRoadSign(HALF_ROAD + 1.6, 26, 'MAX 50', poleMat, '#b91c1c', 0.24));
    cityGroup.add(createRoadSign(-HALF_ROAD - 1.6, -26, 'NO HORN', poleMat, '#1d4ed8', 0.24));
    [[-10, 10], [-8.5, 10], [10, 10], [8.5, 10], [-10, -10], [10, -10]].forEach(([bx, bz]) => {
        cityGroup.add(createBollard(bx, bz, 0.24));
    });

    [{ x: 12, z: 14, col: 0x22d3ee, type: 'garage' }, { x: -12, z: 14, col: 0xfacc15, type: 'missions' }, { x: 18, z: 24, col: 0xf97316, type: 'chai' }].forEach(p => {
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(2.0, 2.5, 24),
            new THREE.MeshBasicMaterial({ color: p.col, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(p.x, 0.06, p.z);
        cityGroup.add(ring);
        worldData.missionPads.push({ ...p, mesh: ring, cd: 0 });
    });

    worldData.hornRing = new THREE.Mesh(
        new THREE.RingGeometry(0.9, 1.4, 28),
        new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    worldData.hornRing.rotation.x = -Math.PI / 2;
    worldData.hornRing.visible = false;
    cityGroup.add(worldData.hornRing);

    // Cyber Tech Showcase Plaza + Spinning 3D Street Pickups (uses all remaining GLB assets)
    worldData.pickups = buildGlbShowcaseAndPickups(cityGroup);

    document.getElementById('hudStateLabel').textContent = `${st.plate} • ${st.hw}`;
    document.getElementById('menuStateIcon').textContent = b.icon;
    document.getElementById('menuStateTitle').textContent = `${st.name} • ${st.hw}`;
    document.getElementById('menuStateSub').textContent = st.id === 'dl' ? `${b.name} • Real Satellite Map` : `${b.name} • 36 States/UTs`;
}
