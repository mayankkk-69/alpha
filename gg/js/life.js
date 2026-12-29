import * as THREE from 'three';
import { ROAD_COORDS, HALF_ROAD, LANE_OFF } from './config.js';
import { disposeWorldGroup } from './textures.js';
import { createContactShadow } from './rendering/shadows.js';
import { buildVehicleRig } from './vehicles.js';
import { loadValidatedGltf } from './assets/gltf-loader.js';
import { enhanceVehicleGlb, enhancePedestrianGlb, enhanceBotGlb, animateHumanoidBones } from './assets/glb-enhancer.js';
import { updateNpcBrains } from './npc-brain.js';

export const lifeData = {
    npcs: [],
    aiTraffic: [],
    policeSUV: null,
    activeBubbles: []
};

const bubbleLayer = document.getElementById('bubbleLayer');

function sharedGeo(geo) {
    geo.userData = { isShared: true };
    return geo;
}

// Shared NPC & Cow geometries to eliminate 500+ duplicate primitive buffers
const GEO_COW_BODY = sharedGeo(new THREE.BoxGeometry(0.88, 0.85, 1.5));
const GEO_COW_HUMP = sharedGeo(new THREE.SphereGeometry(0.3, 8, 8));
const GEO_COW_HEAD = sharedGeo(new THREE.BoxGeometry(0.45, 0.45, 0.54));
const GEO_COW_HORN = sharedGeo(new THREE.ConeGeometry(0.055, 0.32, 6));
const GEO_COW_TAIL = sharedGeo(new THREE.CylinderGeometry(0.04, 0.03, 0.6));
const GEO_COW_LEG = sharedGeo(new THREE.BoxGeometry(0.18, 0.62, 0.18));

const GEO_NPC_TORSO = sharedGeo(new THREE.BoxGeometry(0.42, 0.56, 0.24));
const GEO_NPC_HIPS = sharedGeo(new THREE.BoxGeometry(0.38, 0.16, 0.22));
const GEO_NPC_NECK = sharedGeo(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 6));
const GEO_NPC_HEAD = sharedGeo(new THREE.SphereGeometry(0.16, 10, 10));
const GEO_NPC_HAIR = sharedGeo(new THREE.SphereGeometry(0.165, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
const GEO_NPC_CAP = sharedGeo(new THREE.CylinderGeometry(0.15, 0.16, 0.08, 8));
const GEO_NPC_ARM = sharedGeo(new THREE.BoxGeometry(0.12, 0.46, 0.12));
const GEO_NPC_HAND = sharedGeo(new THREE.SphereGeometry(0.055, 6, 6));
const GEO_NPC_LEG = sharedGeo(new THREE.BoxGeometry(0.14, 0.56, 0.14));
const GEO_NPC_SHOE = sharedGeo(new THREE.BoxGeometry(0.15, 0.09, 0.22));
const GEO_NPC_STARS = sharedGeo(new THREE.TorusGeometry(0.3, 0.04, 6, 12).rotateX(Math.PI / 2));

const sharedShoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
const sharedHairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
const sharedStarsMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
const sharedCowDarkMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.85 });

export function lerpAngle(a, b, t) {
    const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + d * Math.min(1, t);
}

export function spawnBubble(pos, text, dur = 2.2) {
    const el = document.createElement('div');
    el.className = 'comic-bubble';
    el.textContent = text;
    bubbleLayer.appendChild(el);
    lifeData.activeBubbles.push({ el, pos: pos.clone(), life: dur });
}

function makeContactShadow(sx, sz) {
    return createContactShadow(sx, sz, 0.015, 0.32);
}

function makeCow() {
    const g = new THREE.Group();
    const coat = new THREE.MeshStandardMaterial({ color: Math.random() < 0.6 ? 0xf5f5f4 : 0x92400e, roughness: 0.9 });
    // Hooves sit flush at local y = 0 (leg height 0.62 -> center at y = 0.31)
    const body = new THREE.Mesh(GEO_COW_BODY, coat); body.position.y = 0.93; body.castShadow = true;
    const hump = new THREE.Mesh(GEO_COW_HUMP, coat); hump.position.set(0, 1.43, -0.32);
    const head = new THREE.Mesh(GEO_COW_HEAD, coat); head.position.set(0, 1.21, -0.96);
    const hL = new THREE.Mesh(GEO_COW_HORN, sharedCowDarkMat);
    hL.position.set(-0.2, 1.53, -0.92); hL.rotation.z = 0.35;
    const hR = hL.clone(); hR.position.x = 0.2; hR.rotation.z = -0.35;
    const tail = new THREE.Mesh(GEO_COW_TAIL, sharedCowDarkMat);
    tail.position.set(0, 0.93, 0.82); tail.rotation.x = 0.25;
    const legs = [[-0.28, -0.5], [0.28, -0.5], [-0.28, 0.5], [0.28, 0.5]].map(([x, z]) => {
        const l = new THREE.Mesh(GEO_COW_LEG, coat);
        l.position.set(x, 0.31, z); l.castShadow = true;
        g.add(l);
        return l;
    });
    g.add(body, hump, head, hL, hR, tail, makeContactShadow(1.5, 2.2));
    return { g, head, legs, tail };
}

function makeNpc() {
    const g = new THREE.Group();
    const rigPivot = new THREE.Group();
    g.add(rigPivot);

    const shirtColors = [0xf97316, 0x0ea5e9, 0xec4899, 0x22c55e, 0xeab308, 0xf8fafc, 0x8b5cf6, 0xdc2626];
    const pantColors = [0x1e293b, 0x334155, 0x78350f, 0x374151];
    const skinColors = [0xc68642, 0x8d5524, 0xe0ac69];

    const sh = new THREE.MeshStandardMaterial({ color: shirtColors[Math.floor(Math.random() * shirtColors.length)], roughness: 0.78 });
    const pa = new THREE.MeshStandardMaterial({ color: pantColors[Math.floor(Math.random() * pantColors.length)], roughness: 0.85 });
    const sk = new THREE.MeshStandardMaterial({ color: skinColors[Math.floor(Math.random() * skinColors.length)], roughness: 0.65 });

    // Ground-aligned proportions: hip at y = 0.645, leg length 0.56 + shoe 0.09 -> bottom exactly at y = 0.00
    const torso = new THREE.Mesh(GEO_NPC_TORSO, sh); torso.position.y = 1.045; torso.castShadow = true;
    const hips = new THREE.Mesh(GEO_NPC_HIPS, pa); hips.position.y = 0.705;
    const neck = new THREE.Mesh(GEO_NPC_NECK, sk); neck.position.y = 1.355;
    const head = new THREE.Mesh(GEO_NPC_HEAD, sk); head.position.y = 1.515; head.castShadow = true;
    const hair = new THREE.Mesh(GEO_NPC_HAIR, sharedHairMat);
    hair.position.set(0, 1.535, 0);

    if (Math.random() < 0.35) {
        const cap = new THREE.Mesh(GEO_NPC_CAP, new THREE.MeshStandardMaterial({ color: [0x1d4ed8, 0xf59e0b, 0x10b981][Math.floor(Math.random() * 3)] }));
        cap.position.y = 1.635;
        rigPivot.add(cap);
    }

    const armL = new THREE.Group(); armL.position.set(-0.27, 1.28, 0);
    const armLMesh = new THREE.Mesh(GEO_NPC_ARM, sh); armLMesh.position.y = -0.21; armLMesh.castShadow = true;
    const handL = new THREE.Mesh(GEO_NPC_HAND, sk); handL.position.y = -0.46;
    armL.add(armLMesh, handL);

    const armR = new THREE.Group(); armR.position.set(0.27, 1.28, 0);
    const armRMesh = armLMesh.clone();
    const handR = handL.clone();
    armR.add(armRMesh, handR);

    // Hip at y = 0.645 -> leg center -0.28 (height 0.56 -> bottom -0.56) -> shoe center -0.60 (height 0.09 -> bottom -0.645) = 0.00 flush!
    const legL = new THREE.Group(); legL.position.set(-0.1, 0.645, 0);
    const legLMesh = new THREE.Mesh(GEO_NPC_LEG, pa); legLMesh.position.y = -0.28; legLMesh.castShadow = true;
    const shoeL = new THREE.Mesh(GEO_NPC_SHOE, sharedShoeMat); shoeL.position.set(0, -0.6, -0.03); shoeL.castShadow = true;
    legL.add(legLMesh, shoeL);

    const legR = new THREE.Group(); legR.position.set(0.1, 0.645, 0);
    const legRMesh = legLMesh.clone();
    const shoeR = shoeL.clone();
    legR.add(legRMesh, shoeR);

    const stars = new THREE.Mesh(GEO_NPC_STARS, sharedStarsMat);
    stars.position.y = 1.94; stars.visible = false;

    rigPivot.add(torso, hips, neck, head, hair, armL, armR, legL, legR, stars);
    g.add(makeContactShadow(0.88, 0.88));
    return { g, rigPivot, torso, legL, legR, armL, armR, stars };
}

// Reusable Spatial Hash Grid (zero per-frame allocations) for O(N) NPC separation & avoidance
const NPC_CELL_SIZE = 2.2;
const npcGridBuckets = new Map();
const npcBucketPool = [];
const _qAxisX = new THREE.Vector3(1, 0, 0);
const _qAxisY = new THREE.Vector3(0, 1, 0);
const _qAxisZ = new THREE.Vector3(0, 0, 1);
const _qTmp = new THREE.Quaternion();

export function updateNpcSpatialGridAndAvoidance(npcs, dt, state, worldColliders, npcDetailDistSq, frameCount) {
    updateNpcBrains(npcs, dt, state, spawnBubble);
    npcGridBuckets.clear();
    let poolIdx = 0;

    // 1. Insert all NPCs into spatial cells
    for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const cx = Math.floor(n.g.position.x / NPC_CELL_SIZE);
        const cz = Math.floor(n.g.position.z / NPC_CELL_SIZE);
        const key = (cx + 512) * 1024 + (cz + 512);
        let bucket = npcGridBuckets.get(key);
        if (!bucket) {
            bucket = npcBucketPool[poolIdx] || (npcBucketPool[poolIdx] = []);
            bucket.length = 0;
            poolIdx++;
            npcGridBuckets.set(key, bucket);
        }
        bucket.push(i);
    }

    // 2. Step movement, animation blending, neighbor separation, and wall pushout
    for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const brainMult = n.brainSpeedMult ?? 1.0;
        n.phase += dt * (brainMult < 0.1 ? 1.2 : 6.5 * Math.max(0.6, brainMult));

        if (n.react > 0) {
            n.react -= dt;
            n.reactBlend = Math.min(1, n.reactBlend + dt * 10);
            n.stars.visible = true;
            n.stars.rotation.z += dt * 7;
            n.g.position.x += n.vx * dt;
            n.g.position.z += n.vz * dt;
            n.vx *= 0.9;
            n.vz *= 0.9;
        } else {
            n.reactBlend = Math.max(0, n.reactBlend - dt * 6);
            n.stars.visible = false;
            const bState = n.brainState || 'stroll';

            if (bState === 'cheer') {
                // Stop walking and turn smoothly to face the player while waving!
                const lookAng = Math.atan2(state.x - n.g.position.x, state.z - n.g.position.z);
                n.g.rotation.y = lerpAngle(n.g.rotation.y, lookAng, dt * 7);
            } else if (bState === 'pause') {
                // Stand still peacefully looking slightly toward the passing street
                const roadAng = Math.atan2(state.x - n.g.position.x, state.z - n.g.position.z);
                if ((state.x - n.g.position.x) ** 2 + (state.z - n.g.position.z) ** 2 < 24 * 24) {
                    n.g.rotation.y = lerpAngle(n.g.rotation.y, roadAng, dt * 3.5);
                }
            } else if (bState === 'flee') {
                // Actually run AWAY from the player/danger and face the direction of travel
                const awayX = n.g.position.x - state.x;
                const awayZ = n.g.position.z - state.z;
                const len = Math.hypot(awayX, awayZ) || 1;
                const fleeSpd = n.spd * Math.max(1.35, n.brainSpeedMult ?? 1.5) * dt;
                n.g.position.x = Math.max(-128, Math.min(128, n.g.position.x + (awayX / len) * fleeSpd));
                n.g.position.z = Math.max(-128, Math.min(128, n.g.position.z + (awayZ / len) * fleeSpd));
                n.g.rotation.y = lerpAngle(n.g.rotation.y, Math.atan2(awayX, awayZ), dt * 9);
            } else {
                const mv = n.spd * (n.brainSpeedMult ?? 1.0) * n.dir * dt;
                if (n.axis === 'x') {
                    n.g.position.x += mv;
                    if (Math.abs(n.g.position.x) > 128) n.dir *= -1;
                    n.g.rotation.y = lerpAngle(n.g.rotation.y, n.dir > 0 ? Math.PI / 2 : -Math.PI / 2, dt * 8);
                } else {
                    n.g.position.z += mv;
                    if (Math.abs(n.g.position.z) > 128) n.dir *= -1;
                    n.g.rotation.y = lerpAngle(n.g.rotation.y, n.dir > 0 ? 0 : Math.PI, dt * 8);
                }
            }
        }

        // Dynamic bot eye status glow (cyan = patrol, gold = cheer, red-orange = flee/startled)
        if (n.eyeMats && n.eyeMats.length) {
            const targetCol = (n.react > 0 || n.brainState === 'flee') ? 0xf97316
                : n.brainState === 'cheer' ? 0xfacc15
                : 0x38bdf8;
            if (n.lastEyeHex !== targetCol) {
                n.lastEyeHex = targetCol;
                for (let e = 0; e < n.eyeMats.length; e++) n.eyeMats[e].emissive.setHex(targetCol);
            }
        }

        // Blended walk + recoil pose (distance-culled bone skinning for locked 60 FPS)
        const distSq = (n.g.position.x - state.x) ** 2 + (n.g.position.z - state.z) ** 2;
        if (n.mixer) {
            if (distSq < 55 * 55 && (distSq < 32 * 32 || frameCount % 2 === i % 2)) {
                const wantRun = (n.react > 0 || n.brainState === 'flee' || n.brainState === 'hurry') && n.runAction;
                const wantIdle = !wantRun && n.brainState === 'pause' && n.idleAction;
                const wantJump = !wantRun && n.brainState === 'cheer' && n.jumpAction;
                const targetAct = wantRun ? n.runAction : wantJump ? n.jumpAction : wantIdle ? n.idleAction : n.walkAction;
                if (targetAct && n.activeAction !== targetAct) {
                    n.activeAction?.fadeOut(0.18);
                    targetAct.reset().fadeIn(0.18).play();
                    n.activeAction = targetAct;
                }
                n.mixer.update(dt * (distSq < 32 * 32 ? 1.0 : 2.0) * (wantRun ? 1.35 : 1.0));
                if (n.isHoverBot) {
                    n.rigPivot.position.y = 0.75 + Math.sin(n.phase * 0.8) * 0.16;
                }
            }
        } else if (distSq < 55 * 55 && (distSq < 32 * 32 || frameCount % 2 === i % 2)) {
            const walkBlend = 1 - n.reactBlend;
            const sw = Math.sin(n.phase) * 0.44 * walkBlend;
            const recoilArm = -1.1 * n.reactBlend;
            n.legL.rotation.x = lerpAngle(n.legL.rotation.x, sw, dt * 14);
            n.legR.rotation.x = lerpAngle(n.legR.rotation.x, -sw, dt * 14);
            n.armL.rotation.x = lerpAngle(n.armL.rotation.x, -sw * 0.72 + recoilArm, dt * 14);
            n.armR.rotation.x = lerpAngle(n.armR.rotation.x, sw * 0.72 + recoilArm, dt * 14);
            n.rigPivot.position.y = Math.abs(Math.sin(n.phase)) * (n.brainState === 'pause' ? 0.006 : 0.032) * walkBlend;
            if (n.isGlb && n.glbBones) {
                animateHumanoidBones(n.glbBones, n.rigPivot, n.phase, walkBlend, n.reactBlend, n.brainState || 'walk', 0, dt);
            } else if (n.isGlb) {
                n.rigPivot.rotation.z = Math.sin(n.phase) * 0.035 * walkBlend;
            } else {
                n.torso.rotation.x = 0.06 * walkBlend - 0.16 * n.reactBlend;
            }
        }

        // Spatial grid neighbor separation (checks only 3x3 adjacent cells)
        const cx = Math.floor(n.g.position.x / NPC_CELL_SIZE);
        const cz = Math.floor(n.g.position.z / NPC_CELL_SIZE);
        for (let ox = -1; ox <= 1; ox++) {
            for (let oz = -1; oz <= 1; oz++) {
                const key = (cx + ox + 512) * 1024 + (cz + oz + 512);
                const bucket = npcGridBuckets.get(key);
                if (!bucket) continue;
                for (let b = 0; b < bucket.length; b++) {
                    const j = bucket[b];
                    if (j <= i) continue;
                    const o = npcs[j];
                    const dx = n.g.position.x - o.g.position.x;
                    const dz = n.g.position.z - o.g.position.z;
                    const d2 = dx * dx + dz * dz;
                    if (d2 > 0.0001 && d2 < 0.85 * 0.85) {
                        const d = Math.sqrt(d2);
                        const push = (0.85 - d) * 0.5;
                        const nx = dx / d, nz = dz / d;
                        n.g.position.x += nx * push; n.g.position.z += nz * push;
                        o.g.position.x -= nx * push; o.g.position.z -= nz * push;
                    }
                }
            }
        }

        // Smooth vehicle avoidance nudge & static building collider pushout
        const vdx = n.g.position.x - state.x;
        const vdz = n.g.position.z - state.z;
        const vd2 = vdx * vdx + vdz * vdz;
        if (state.started && !state.inGarage && vd2 > 3.2 && vd2 < 20.0 && Math.abs(state.speedKmh) > 12) {
            const vd = Math.sqrt(vd2);
            n.g.position.x += (vdx / vd) * dt * 1.4;
            n.g.position.z += (vdz / vd) * dt * 1.4;
        }

        for (let cIdx = 0; cIdx < worldColliders.length; cIdx++) {
            const c = worldColliders[cIdx];
            if (n.g.position.x > c.minX - 0.55 && n.g.position.x < c.maxX + 0.55 && n.g.position.z > c.minZ - 0.55 && n.g.position.z < c.maxZ + 0.55) {
                const dL = Math.abs(n.g.position.x - (c.minX - 0.55)), dR = Math.abs((c.maxX + 0.55) - n.g.position.x);
                const dT = Math.abs(n.g.position.z - (c.minZ - 0.55)), dB = Math.abs((c.maxZ + 0.55) - n.g.position.z);
                const mn = Math.min(dL, dR, dT, dB);
                if (mn === dL) n.g.position.x = c.minX - 0.55; else if (mn === dR) n.g.position.x = c.maxX + 0.55;
                else if (mn === dT) n.g.position.z = c.minZ - 0.55; else n.g.position.z = c.maxZ + 0.55;
            }
        }
    }
}

export function spawnCityLife(npcGroup, trafficGroup, platePrefix, beamsOn) {
    disposeWorldGroup(npcGroup);
    disposeWorldGroup(trafficGroup);
    lifeData.npcs = [];
    lifeData.aiTraffic = [];

    for (let i = 0; i < 28; i++) {
        const m = makeNpc();
        const axis = Math.random() < 0.5 ? 'x' : 'z';
        const road = ROAD_COORDS[Math.floor(Math.random() * (ROAD_COORDS.length - 2)) + 1];
        const side = Math.random() < 0.5 ? -1 : 1;
        const x = axis === 'x' ? (Math.random() * 2 - 1) * 115 : road + side * (HALF_ROAD + 2.2);
        const z = axis === 'z' ? (Math.random() * 2 - 1) * 115 : road + side * (HALF_ROAD + 2.2);
        m.g.position.set(x, 0.24, z);
        npcGroup.add(m.g);
        const npcEntry = { ...m, mixer: null, axis, dir: Math.random() < 0.5 ? 1 : -1, spd: 1.7 + Math.random() * 2.0, phase: Math.random() * 6, react: 0, reactBlend: 0, vx: 0, vz: 0 };
        lifeData.npcs.push(npcEntry);

        const pedPool = ['civilian_a', 'civilian_b', 'bot_legs', 'civilian_a', 'bot_large', 'civilian_b', 'bot_flying', 'bot_legs_gun', 'civilian_a', 'bot_large_gun', 'civilian_b', 'bot_flying_gun'];
        const pedKey = pedPool[i % pedPool.length];
        const isBot = pedKey.startsWith('bot_');
        loadValidatedGltf(pedKey, 'pedestrian').then(res => {
            if (!res || !m.g.parent) return;
            const ped = res.scene;
            const bones = isBot ? null : enhancePedestrianGlb(ped, i);
            const botEnh = isBot ? enhanceBotGlb(ped, i) : null;
            let isSkinned = false;
            ped.traverse(o => { if (o.isSkinnedMesh) isSkinned = true; });
            if (isSkinned && bones?.legL) {
                // Skinned human rigs already stand at y = 0 with Hips at ~0.84m; Box3 ignores bone posing and would over-scale & sink her
                ped.scale.setScalar(1.06);
                ped.position.set(0, 0, 0);
            } else {
                const box = new THREE.Box3().setFromObject(ped);
                const sz = new THREE.Vector3();
                box.getSize(sz);
                const targetH = pedKey.startsWith('bot_large') ? 2.1 : pedKey.startsWith('bot_flying') ? 1.3 : 1.72;
                if (sz.y > 0.001) {
                    ped.scale.multiplyScalar(targetH / sz.y);
                    ped.updateMatrixWorld(true);
                }
                const fitted = new THREE.Box3().setFromObject(ped);
                const c = new THREE.Vector3();
                fitted.getCenter(c);
                ped.position.set(-c.x, -fitted.min.y, -c.z);
            }
            while (m.rigPivot.children.length > 0) m.rigPivot.remove(m.rigPivot.children[0]);
            m.rigPivot.add(ped);
            npcEntry.isGlb = true;
            npcEntry.isBot = isBot;
            npcEntry.eyeMats = botEnh?.eyeMats || null;
            npcEntry.isHoverBot = pedKey.startsWith('bot_flying');
            npcEntry.glbBones = bones;
            if (res.animations && res.animations.length > 0) {
                const mixer = new THREE.AnimationMixer(ped);
                const walkClip = res.animations.find(c => /walk/i.test(c.name)) || res.animations[0];
                const runClip = res.animations.find(c => /run/i.test(c.name)) || null;
                const idleClip = res.animations.find(c => /idle/i.test(c.name)) || null;
                const jumpClip = res.animations.find(c => /jump/i.test(c.name)) || null;
                const walkAct = mixer.clipAction(walkClip);
                walkAct.play();
                npcEntry.mixer = mixer;
                npcEntry.walkAction = walkAct;
                npcEntry.runAction = runClip ? mixer.clipAction(runClip) : null;
                npcEntry.idleAction = idleClip ? mixer.clipAction(idleClip) : null;
                npcEntry.jumpAction = jumpClip ? mixer.clipAction(jumpClip) : null;
                npcEntry.activeAction = walkAct;
            }
        });
    }

    const types = ['auto', 'scooter', 'car', 'toto', 'bike', 'cow'];
    for (let i = 0; i < 12; i++) {
        const type = types[i % types.length];
        let rig = null, cow = null, mesh;
        if (type === 'cow') {
            cow = makeCow();
            mesh = cow.g;
        } else {
            rig = buildVehicleRig(type, null, platePrefix, 0x000000, beamsOn, 0, null, true);
            mesh = rig.root;
        }
        const axis = Math.random() < 0.5 ? 'x' : 'z';
        const road = ROAD_COORDS[Math.floor(Math.random() * ROAD_COORDS.length)];
        const dir = Math.random() < 0.5 ? 1 : -1;
        const along = (Math.random() * 2 - 1) * 110;
        mesh.position.set(axis === 'x' ? along : road + dir * LANE_OFF, 0, axis === 'z' ? along : road - dir * LANE_OFF);
        mesh.rotation.y = axis === 'z' ? (dir === 1 ? Math.PI : 0) : (dir === 1 ? -Math.PI / 2 : Math.PI / 2);
        trafficGroup.add(mesh);
        const bs = type === 'cow' ? 1.9 : type === 'toto' ? 7 : type === 'auto' ? 10 : 13.5;
        lifeData.aiTraffic.push({
            type, rig, cow, mesh, axis, dir, baseSpeed: bs, speed: bs,
            radius: type === 'car' ? 1.7 : type === 'cow' ? 1.0 : 1.2,
            turnCD: 0, stuckT: 0, cowWaitT: 0, phase: Math.random() * 6, hopY: 0, hopV: 0, braking: false, turnSig: 0
        });
    }

    const pRig = buildVehicleRig('car', 0xf8fafc, 'POL', 0x000000, beamsOn, 0, null, true);
    const barR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.22), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    barR.position.set(-0.28, 1.8, 0.1);
    const barB = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.22), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
    barB.position.set(0.28, 1.8, 0.1);
    pRig.bodyTilt.add(barR, barB);
    pRig.root.visible = false;
    trafficGroup.add(pRig.root);
    lifeData.policeSUV = { rig: pRig, barR, barB, x: 48, z: 48, heading: 0, speed: 0, glbLoaded: false };
}

export function ensurePoliceGlbLoaded(beamsOn = false) {
    const pol = lifeData.policeSUV;
    if (!pol || pol.glbLoaded || !pol.rig?.root?.parent) return;
    pol.glbLoaded = true;
    const { rig: pRig, barR, barB } = pol;

    loadValidatedGltf('police_suv', 'vehicle').then(res => {
        if (!res || !pRig.root.parent) return;
        const glb = res.scene;
        enhanceVehicleGlb(glb, { beamsOn });
        const box = new THREE.Box3().setFromObject(glb);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        if (sz.x > sz.z * 1.15) {
            glb.rotation.y += Math.PI / 2;
        }
        glb.rotation.y += Math.PI;
        glb.updateMatrixWorld(true);
        box.setFromObject(glb);
        box.getSize(sz);
        glb.scale.multiplyScalar(4.2 / Math.max(sz.z, 0.01));
        glb.updateMatrixWorld(true);
        const fitted = new THREE.Box3().setFromObject(glb);
        const c = new THREE.Vector3();
        fitted.getCenter(c);
        glb.position.set(-c.x, -fitted.min.y, -c.z);
        pRig.root.children.slice().forEach(ch => {
            if (ch !== pRig.bodyTilt && ch !== pRig.headBeam && ch !== pRig.underglow) ch.visible = false;
        });
        while (pRig.bodyTilt.children.length > 0) pRig.bodyTilt.remove(pRig.bodyTilt.children[0]);
        pRig.bodyTilt.add(glb, barR, barB);
    });
}
