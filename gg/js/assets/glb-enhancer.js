import * as THREE from 'three';
import { markSharedTex } from '../textures.js';
import { applyPolyHavenPbr } from '../materials/pbr-loader.js';

const sharedPelvisGeo = new THREE.CylinderGeometry(0.115, 0.145, 0.16, 12);
const sharedThighGeo = new THREE.CylinderGeometry(0.064, 0.052, 0.39, 10);
const sharedKneeGeo = new THREE.SphereGeometry(0.048, 8, 8);
const sharedCalfGeo = new THREE.CylinderGeometry(0.048, 0.036, 0.39, 10);
const sharedShoeGeo = new THREE.BoxGeometry(0.092, 0.074, 0.185);
const sharedSkirtUnderMat = new THREE.MeshStandardMaterial({ color: 0x1e1b2e, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.45 });
const sharedSkinLegMat = new THREE.MeshStandardMaterial({ color: 0xf6d4bc, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.55 });
const sharedStockingMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.45 });
const sharedPedShoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.1, envMapIntensity: 0.6 });

const _animAxisX = new THREE.Vector3(1, 0, 0);
const _animAxisY = new THREE.Vector3(0, 1, 0);
const _animAxisZ = new THREE.Vector3(0, 0, 1);
const _animQ1 = new THREE.Quaternion();
const _animQ2 = new THREE.Quaternion();
const _animTargetQ = new THREE.Quaternion();

function slerpBone(bone, q1, q2, alpha) {
    if (!bone?.userData?.baseQuat) return;
    _animTargetQ.copy(bone.userData.baseQuat).multiply(q1);
    if (q2) _animTargetQ.multiply(q2);
    bone.quaternion.slerp(_animTargetQ, alpha);
}

const BOT_TRIM_PALETTE = [0x38bdf8, 0xf59e0b, 0x10b981, 0x94a3b8];

const PED_HAIR_PALETTE = [
    null,
    0x3b2a22,   // Warm chestnut brown
    0x5c4033,   // Medium brown
    0x27272a    // Soft charcoal
];

function applyAnisoToMat(m) {
    if (!m) return;
    ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach(slot => {
        if (m[slot]) markSharedTex(m[slot]);
    });
}

function toLitStandard(mat) {
    if (!mat) return mat;
    if (!mat.isMeshBasicMaterial) return mat;
    const std = new THREE.MeshStandardMaterial({
        name: mat.name,
        color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
        map: mat.map || null,
        alphaMap: mat.alphaMap || null,
        alphaTest: mat.alphaTest || 0,
        transparent: !!mat.transparent,
        opacity: mat.opacity ?? 1,
        side: mat.side ?? THREE.FrontSide,
        roughness: 0.78,
        metalness: 0.0,
        envMapIntensity: 0.52
    });
    if (mat.vertexColors) std.vertexColors = true;
    return std;
}

/**
 * Enhances Sketchfab/Blender vehicle GLBs so materials, reflections, glass, tires,
 * lights, and custom Garage paint liveries blend seamlessly into Galli Rush 3D's PBR world.
 */
export function enhanceVehicleGlb(glb, opts = {}) {
    const {
        customColor = null,
        beamsOn = false,
        paintMat = null,
        glassMat = null,
        brakeMat = null,
        hlGlowMat = null,
        wheels = null,
        frontPivots = null
    } = opts;

    const toRemove = [];
    const customTint = customColor !== null ? new THREE.Color(customColor) : null;
    const clonedMap = new Map();

    glb.traverse(obj => {
        if (obj.isLight || obj.isCamera) {
            toRemove.push(obj);
            return;
        }
        if (/^Wheel_?(FL|FR|LF|RF|F)(_|$)/i.test(obj.name)) {
            if (frontPivots) frontPivots.push(obj);
            if (wheels) wheels.push(obj);
        } else if (/^Wheel_?(RL|RR|LR|R)(_|$)/i.test(obj.name)) {
            if (wheels) wheels.push(obj);
        }

        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;

        const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const outMats = srcMats.map(raw => {
            if (!raw) return raw;
            if (clonedMap.has(raw)) return clonedMap.get(raw);

            const mName = (raw.name || '').toLowerCase();
            const oName = (obj.name || '').toLowerCase();
            const tag = `${mName} ${oName}`;

            // Exact custom shader/material slots from BLENDER_SPEC
            if (paintMat && (obj.name.includes('Paint_Primary') || raw.name === 'Paint_Primary')) {
                clonedMap.set(raw, paintMat);
                return paintMat;
            }
            if (glassMat && (obj.name.includes('Glass') || raw.name === 'Glass')) {
                clonedMap.set(raw, glassMat);
                return glassMat;
            }

            let m = raw.isMeshBasicMaterial ? toLitStandard(raw) : raw.clone();
            applyAnisoToMat(m);

            const isLightCluster = /red_glass|brakelight|taillight|tail_light|headlight|light_glass|lightcluster|kit0_light|coplight|orange_glass|lamp/.test(tag);
            const isTire = /tire|tyre|rubber|tread/.test(tag);
            const isGlass = !isLightCluster && /window|windshield|windscreen|visor|glass/.test(tag);
            const isAlloy = /rim|wheel|alloy|chrome|exhaust|badge|logo|caliper|disc|fork|hub|nut/.test(tag) && !isTire;
            const isInteriorOrDark = /interior|seat|dash|carpet|engine|grille|grid|chassis|carbon|plastic|frame|trim|base_material|handle|mirror/.test(tag);
            const isPaint = !isTire && !isGlass && !isLightCluster && !isAlloy && !isInteriorOrDark &&
                /paint|body|hood|bonnet|door|fender|bumper|skirt|spoiler|trunk|wing|cowl|tank|swat|coloured_geo|vt_liu\.021|material_0/.test(tag);

            if (isLightCluster) {
                if (brakeMat && /red|brake|tail/.test(tag)) {
                    m.color.setHex(0x991b1b);
                    m.emissive = new THREE.Color(0xef4444);
                    m.emissiveIntensity = beamsOn ? 1.5 : 0.7;
                    m.roughness = 0.2;
                } else if (/orange/.test(tag)) {
                    m.color.setHex(0xb45309);
                    m.emissive = new THREE.Color(0xf59e0b);
                    m.emissiveIntensity = beamsOn ? 1.3 : 0.5;
                    m.roughness = 0.2;
                } else {
                    m.emissive = new THREE.Color(0xfff4cc);
                    m.emissiveIntensity = beamsOn ? 2.2 : 0.85;
                    m.roughness = 0.16;
                    if (hlGlowMat) {
                        m.transparent = false;
                    }
                }
                m.envMapIntensity = 0.85;
            } else if (isTire) {
                m.roughness = 0.88;
                m.metalness = 0.0;
                m.envMapIntensity = 0.35;
                if (!m.map) m.color.setHex(0x16181c);
            } else if (isGlass) {
                m.color.setHex(0x0b121c);
                m.roughness = 0.08;
                m.metalness = 0.12;
                m.transparent = true;
                m.opacity = 0.44;
                m.envMapIntensity = 1.25;
            } else if (isAlloy) {
                m.roughness = Math.min(0.32, Math.max(0.14, m.roughness ?? 0.22));
                m.metalness = Math.max(0.78, m.metalness ?? 0.85);
                m.envMapIntensity = 1.1;
            } else if (isInteriorOrDark) {
                m.roughness = Math.max(0.55, m.roughness || 0.65);
                m.metalness = Math.min(0.28, m.metalness ?? 0.12);
                m.envMapIntensity = 0.48;
            } else if (isPaint) {
                const phys = m.isMeshPhysicalMaterial ? m : new THREE.MeshPhysicalMaterial({
                    name: m.name,
                    color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
                    map: m.map || null,
                    normalMap: m.normalMap || null,
                    roughnessMap: m.roughnessMap || null,
                    aoMap: m.aoMap || null
                });
                if (customTint) {
                    phys.color.copy(customTint);
                    // Blend texture slightly if livery-tinted so custom Garage colors work cleanly
                    if (phys.map) phys.color.lerp(new THREE.Color(0xffffff), 0.18);
                }
                phys.roughness = 0.22;
                phys.metalness = 0.45;
                phys.clearcoat = 0.92;
                phys.clearcoatRoughness = 0.08;
                phys.envMapIntensity = 1.28;
                if (!customTint && phys.color) {
                    const lum = 0.2126 * phys.color.r + 0.7152 * phys.color.g + 0.0722 * phys.color.b;
                    if (lum < 0.08) phys.color.offsetHSL(0, 0, 0.08);
                }
                m = phys;
            } else {
                // Clamp extreme Sketchfab values and lift crushed dark bike/car metals slightly
                m.roughness = Math.min(0.88, Math.max(0.18, m.roughness || 0.42));
                m.metalness = Math.min(0.82, Math.max(0.0, m.metalness ?? 0.25));
                m.envMapIntensity = 0.95;
            }

            m.needsUpdate = true;
            clonedMap.set(raw, m);
            return m;
        });

        obj.material = Array.isArray(obj.material) ? outMats : outMats[0];
    });

    toRemove.forEach(o => o.parent?.remove(o));
    return glb;
}

/**
 * Converts unlit anime/human GLB materials to sunlit MeshStandardMaterial, adds subtle per-NPC
 * color variety, relaxes stiff A-pose arms, and extracts bone references for runtime walking animation.
 */
export function enhancePedestrianGlb(pedRoot, variantSeed = 0) {
    const hairTint = PED_HAIR_PALETTE[variantSeed % PED_HAIR_PALETTE.length];

    // Completely collapse fantasy wings/tail bones (match Wing02_L_90, Tail_02_141, etc.)
    pedRoot.traverse(obj => {
        if (/^(Wing|Tail)/i.test(obj.name || '')) {
            obj.scale.set(0, 0, 0);
        }
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;

        const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const outMats = srcMats.map(raw => {
            if (!raw) return raw;
            const mName = (raw.name || '').toLowerCase();
            let m = toLitStandard(raw);
            if (m === raw) m = raw.clone();
            applyAnisoToMat(m);

            // Note: in 3d_anime_character_girl_for_blender_c1.glb, mesh[2] (face/skin) uses material named "glasses"
            if (mName.includes('hair') && !mName.includes('shadow')) {
                m.roughness = 0.6;
                m.metalness = 0.05;
                m.envMapIntensity = 0.55;
                if (hairTint) m.color.setHex(hairTint);
                else m.color.setHex(0xffffff);
            } else {
                // Keep skin, face, eyes & clothing bright and naturally sunlit
                m.color.setHex(0xffffff);
                m.transparent = false;
                m.opacity = 1.0;
                m.roughness = 0.72;
                m.metalness = 0.0;
                m.envMapIntensity = 0.62;
                m.emissive = new THREE.Color(0x2a211d);
                m.emissiveIntensity = 0.16;
            }
            m.needsUpdate = true;
            return m;
        });
        obj.material = Array.isArray(obj.material) ? outMats : outMats[0];
    });

    // Extract Humanoid Bones (Three.js GLTFLoader sanitizes spaces to underscores: "Left leg_108" -> "Left_leg_108")
    const bones = {
        hips: null,
        legL: null, legR: null,
        kneeL: null, kneeR: null,
        ankleL: null, ankleR: null,
        armL: null, armR: null,
        elbowL: null, elbowR: null,
        wristL: null, wristR: null,
        shoulderL: null, shoulderR: null,
        spine: null, chest: null, head: null,
        hair: []
    };

    pedRoot.traverse(obj => {
        const n = obj.name || '';
        if (/^Hips/i.test(n)) bones.hips = obj;
        else if (/^Left[\s_]?leg/i.test(n)) bones.legL = obj;
        else if (/^Right[\s_]?leg/i.test(n)) bones.legR = obj;
        else if (/^Left[\s_]?knee/i.test(n)) bones.kneeL = obj;
        else if (/^Right[\s_]?knee/i.test(n)) bones.kneeR = obj;
        else if (/^Left[\s_]?ankle/i.test(n)) bones.ankleL = obj;
        else if (/^Right[\s_]?ankle/i.test(n)) bones.ankleR = obj;
        else if (/^Left[\s_]?arm/i.test(n)) bones.armL = obj;
        else if (/^Right[\s_]?arm/i.test(n)) bones.armR = obj;
        else if (/^Left[\s_]?elbow/i.test(n)) bones.elbowL = obj;
        else if (/^Right[\s_]?elbow/i.test(n)) bones.elbowR = obj;
        else if (/^Left[\s_]?wrist/i.test(n)) bones.wristL = obj;
        else if (/^Right[\s_]?wrist/i.test(n)) bones.wristR = obj;
        else if (/^Left[\s_]?shoulder/i.test(n)) bones.shoulderL = obj;
        else if (/^Right[\s_]?shoulder/i.test(n)) bones.shoulderR = obj;
        else if (/^Spine/i.test(n)) bones.spine = obj;
        else if (/^Chest/i.test(n)) bones.chest = obj;
        else if (/^Head/i.test(n)) bones.head = obj;
        else if (/^Hair[\s_]?(Side|Front)/i.test(n)) bones.hair.push(obj);
    });

    // Complete missing lower-body geometry by attaching pelvis cap, thighs, knees, stockings & shoes onto skeleton leg bones
    if (bones.hips) {
        const pelvis = new THREE.Mesh(sharedPelvisGeo, sharedSkirtUnderMat);
        pelvis.position.set(0, -0.05, 0); pelvis.castShadow = true; pelvis.frustumCulled = false;
        bones.hips.add(pelvis);
    }
    if (bones.legL && bones.kneeL && bones.ankleL) {
        const thighL = new THREE.Mesh(sharedThighGeo, sharedSkinLegMat);
        thighL.position.set(0, 0.19, 0); thighL.castShadow = true; thighL.frustumCulled = false;
        bones.legL.add(thighL);
        const kneeCapL = new THREE.Mesh(sharedKneeGeo, sharedSkinLegMat);
        kneeCapL.frustumCulled = false;
        bones.kneeL.add(kneeCapL);
        const calfL = new THREE.Mesh(sharedCalfGeo, sharedStockingMat);
        calfL.position.set(0, 0.19, 0); calfL.castShadow = true; calfL.frustumCulled = false;
        bones.kneeL.add(calfL);
        const shoeL = new THREE.Mesh(sharedShoeGeo, sharedPedShoeMat);
        shoeL.position.set(0, 0.04, -0.035); shoeL.castShadow = true; shoeL.frustumCulled = false;
        bones.ankleL.add(shoeL);
    }
    if (bones.legR && bones.kneeR && bones.ankleR) {
        const thighR = new THREE.Mesh(sharedThighGeo, sharedSkinLegMat);
        thighR.position.set(0, 0.19, 0); thighR.castShadow = true; thighR.frustumCulled = false;
        bones.legR.add(thighR);
        const kneeCapR = new THREE.Mesh(sharedKneeGeo, sharedSkinLegMat);
        kneeCapR.frustumCulled = false;
        bones.kneeR.add(kneeCapR);
        const calfR = new THREE.Mesh(sharedCalfGeo, sharedStockingMat);
        calfR.position.set(0, 0.19, 0); calfR.castShadow = true; calfR.frustumCulled = false;
        bones.kneeR.add(calfR);
        const shoeR = new THREE.Mesh(sharedShoeGeo, sharedPedShoeMat);
        shoeR.position.set(0, 0.04, -0.035); shoeR.castShadow = true; shoeR.frustumCulled = false;
        bones.ankleR.add(shoeR);
    }

    // Relax wide A-pose arms comfortably down alongside torso & slightly bend elbows
    const relaxQ = new THREE.Quaternion().setFromAxisAngle(_animAxisX, -0.62);
    if (bones.armL) bones.armL.quaternion.multiply(relaxQ);
    if (bones.armR) bones.armR.quaternion.multiply(relaxQ);
    const elbowQ = new THREE.Quaternion().setFromAxisAngle(_animAxisZ, 0.25);
    if (bones.elbowL) bones.elbowL.quaternion.multiply(elbowQ);
    if (bones.elbowR) bones.elbowR.quaternion.multiply(elbowQ.clone().invert());

    Object.keys(bones).forEach(k => {
        const b = bones[k];
        if (Array.isArray(b)) {
            b.forEach(hb => {
                hb.userData.baseRot = hb.rotation.clone();
                hb.userData.baseQuat = hb.quaternion.clone();
            });
        } else if (b) {
            b.userData.baseRot = b.rotation.clone();
            b.userData.baseQuat = b.quaternion.clone();
        }
    });

    return bones;
}

/**
 * Drives expressive full-body & hand-gesture animations on humanoid GLB skeletons
 * for walking, idling, cheering/waving, fleeing, and realistic motorcycle/vehicle riding.
 */
export function animateHumanoidBones(bones, rigPivot, phase, walkBlend = 1, reactBlend = 0, mode = 'walk', steer = 0, dt = 0.016, rideCtx = null) {
    if (!bones) return;
    const alpha = Math.min(1, Math.max(0.12, dt * 11));

    if (mode === 'ride') {
        const speedKmh = rideCtx?.speedKmh ?? 0;
        const braking = !!rideCtx?.braking;
        const accel = !!rideCtx?.accelerating;
        const speedNorm = Math.min(1, speedKmh / 110);
        const stopped = speedKmh < 4.5;
        const engineBuzz = Math.sin(phase * 3.8) * (0.012 + speedNorm * 0.015);

        // 1. Legs: plant left boot on asphalt when stopped; straddle & flare inside knee during cornering!
        const leftFlare = stopped ? -0.42 : (-0.28 - Math.max(0, steer) * 0.34);
        const rightFlare = -0.28 - Math.max(0, -steer) * 0.34;
        _animQ1.setFromAxisAngle(_animAxisX, stopped ? -0.45 : -1.08);
        _animQ2.setFromAxisAngle(_animAxisZ, leftFlare);
        slerpBone(bones.legL, _animQ1, _animQ2, alpha);

        _animQ1.setFromAxisAngle(_animAxisX, -1.08);
        _animQ2.setFromAxisAngle(_animAxisZ, -rightFlare);
        slerpBone(bones.legR, _animQ1, _animQ2, alpha);

        _animQ1.setFromAxisAngle(_animAxisX, stopped ? 0.35 : 1.18);
        slerpBone(bones.kneeL, _animQ1, null, alpha);
        _animQ1.setFromAxisAngle(_animAxisX, 1.18);
        slerpBone(bones.kneeR, _animQ1, null, alpha);

        // 2. Arms: reach FORWARD (+Z in model space -> L z=-1.04, R z=+1.04) to grip the handlebars!
        const reach = 1.02 + speedNorm * 0.14 + (braking ? 0.08 : 0);
        _animQ1.setFromAxisAngle(_animAxisZ, -reach + steer * 0.24);
        _animQ2.setFromAxisAngle(_animAxisX, -0.18 - speedNorm * 0.16);
        slerpBone(bones.armL, _animQ1, _animQ2, alpha);

        _animQ1.setFromAxisAngle(_animAxisZ, reach + steer * 0.24);
        _animQ2.setFromAxisAngle(_animAxisX, -0.18 - speedNorm * 0.16);
        slerpBone(bones.armR, _animQ1, _animQ2, alpha);

        // Bent elbows absorbing road bumps + right-hand throttle twist when accelerating
        const elbowBend = braking ? 0.18 : 0.42 + speedNorm * 0.18 + engineBuzz;
        _animQ1.setFromAxisAngle(_animAxisZ, -elbowBend);
        slerpBone(bones.elbowL, _animQ1, null, alpha);
        _animQ1.setFromAxisAngle(_animAxisZ, elbowBend);
        slerpBone(bones.elbowR, _animQ1, null, alpha);

        _animQ1.setFromAxisAngle(_animAxisX, accel ? -0.35 : 0.05);
        slerpBone(bones.wristR, _animQ1, null, alpha);

        // 3. Torso & Chest: upright idle -> aero crouch tuck over fuel tank at high speed + lean into corners!
        const tuckPitch = stopped ? 0.16 : (0.28 + speedNorm * 0.34 + (braking ? -0.08 : 0) + engineBuzz);
        _animQ1.setFromAxisAngle(_animAxisX, tuckPitch);
        _animQ2.setFromAxisAngle(_animAxisZ, -steer * (0.22 + speedNorm * 0.18));
        slerpBone(bones.spine, _animQ1, _animQ2, alpha);

        _animQ1.setFromAxisAngle(_animAxisX, speedNorm * 0.22);
        slerpBone(bones.chest, _animQ1, null, alpha);

        // 4. Head: glance at traffic when stopped, look forward & into apex through turns while keeping horizon level!
        const headYaw = stopped ? Math.sin(phase * 0.28) * 0.32 : steer * 0.36;
        const headLift = -(tuckPitch * 0.65);
        _animQ1.setFromAxisAngle(_animAxisY, headYaw);
        _animQ2.setFromAxisAngle(_animAxisX, headLift);
        slerpBone(bones.head, _animQ1, _animQ2, alpha);

        // 5. Wind-swept hair physics proportional to motorcycle speed!
        if (bones.hair && bones.hair.length) {
            const windBack = speedNorm * 0.58;
            const flutter = Math.sin(phase * (2.6 + speedNorm * 4.5)) * (0.04 + speedNorm * 0.14);
            for (let h = 0; h < bones.hair.length; h++) {
                _animQ1.setFromAxisAngle(_animAxisX, windBack + flutter * ((h % 2) ? 1 : -0.8));
                slerpBone(bones.hair[h], _animQ1, null, alpha);
            }
        }
        return;
    }

    const isPause = mode === 'pause';
    const isCheer = mode === 'cheer';
    const isFlee = mode === 'flee' || mode === 'hurry';
    const strideAmp = isPause || isCheer ? 0.03 : isFlee ? 0.68 : 0.52;
    const armAmp = isPause ? 0.06 : isFlee ? 0.64 : 0.48;

    const s = Math.sin(phase) * walkBlend;
    const c = Math.cos(phase) * walkBlend;
    const kBendL = Math.max(0, -Math.sin(phase)) * (isPause || isCheer ? 0.04 : isFlee ? 0.78 : 0.58) * walkBlend;
    const kBendR = Math.max(0, Math.sin(phase)) * (isPause || isCheer ? 0.04 : isFlee ? 0.78 : 0.58) * walkBlend;

    _animQ1.setFromAxisAngle(_animAxisX, s * strideAmp);
    slerpBone(bones.legL, _animQ1, null, alpha);
    _animQ1.setFromAxisAngle(_animAxisX, -s * strideAmp);
    slerpBone(bones.legR, _animQ1, null, alpha);
    _animQ1.setFromAxisAngle(_animAxisX, kBendL);
    slerpBone(bones.kneeL, _animQ1, null, alpha);
    _animQ1.setFromAxisAngle(_animAxisX, kBendR);
    slerpBone(bones.kneeR, _animQ1, null, alpha);
    _animQ1.setFromAxisAngle(_animAxisX, Math.max(0, s) * (isPause || isCheer ? 0 : 0.24));
    slerpBone(bones.ankleL, _animQ1, null, alpha);
    _animQ1.setFromAxisAngle(_animAxisX, Math.max(0, -s) * (isPause || isCheer ? 0 : 0.24));
    slerpBone(bones.ankleR, _animQ1, null, alpha);

    // Expressive Arms, Elbows & Hand Wave Gestures (silky slerp transitions)
    _animQ1.setFromAxisAngle(_animAxisZ, -s * armAmp + reactBlend * 1.1);
    slerpBone(bones.armL, _animQ1, null, alpha);
    _animQ1.setFromAxisAngle(_animAxisZ, Math.max(0, -s) * 0.35 + reactBlend * 0.5);
    slerpBone(bones.elbowL, _animQ1, null, alpha);
    _animQ1.setFromAxisAngle(_animAxisZ, Math.sin(phase * 1.5) * 0.14);
    slerpBone(bones.wristL, _animQ1, null, alpha);

    if (isCheer) {
        _animQ1.setFromAxisAngle(_animAxisX, 1.55);
        _animQ2.setFromAxisAngle(_animAxisZ, Math.sin(phase * 2.0) * 0.38);
        slerpBone(bones.armR, _animQ1, _animQ2, alpha);
    } else {
        _animQ1.setFromAxisAngle(_animAxisZ, s * armAmp - reactBlend * 1.1);
        slerpBone(bones.armR, _animQ1, null, alpha);
    }
    const waveElbow = isCheer ? -0.5 + Math.sin(phase * 2.2) * 0.35 : -Math.max(0, s) * 0.35 - reactBlend * 0.5;
    _animQ1.setFromAxisAngle(_animAxisZ, waveElbow);
    slerpBone(bones.elbowR, _animQ1, null, alpha);
    const waveWrist = isCheer ? Math.sin(phase * 3.0) * 0.45 : Math.sin(phase * 1.5) * 0.14;
    _animQ1.setFromAxisAngle(_animAxisZ, waveWrist);
    slerpBone(bones.wristR, _animQ1, null, alpha);

    _animQ1.setFromAxisAngle(_animAxisY, s * (isPause || isCheer ? 0.02 : 0.1));
    _animQ2.setFromAxisAngle(_animAxisX, isFlee ? 0.14 : 0.03 * Math.sin(phase * 0.5));
    slerpBone(bones.spine, _animQ1, _animQ2, alpha);
    _animQ1.setFromAxisAngle(_animAxisY, isCheer ? 0 : Math.sin(phase * 0.38) * (isPause ? 0.32 : 0.16));
    slerpBone(bones.head, _animQ1, null, alpha);

    if (rigPivot) {
        rigPivot.rotation.z += (c * (isPause || isCheer ? 0.004 : 0.02) - rigPivot.rotation.z) * alpha;
    }
}

/**
 * Calibrates static STL/Tripo character GLB (black-ponytail_priestess) for natural outdoor lighting.
 */
export function enhancePriestessGlb(root) {
    root.traverse(obj => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const outMats = srcMats.map(raw => {
            if (!raw) return raw;
            const m = raw.isMeshBasicMaterial ? toLitStandard(raw) : raw.clone();
            applyAnisoToMat(m);
            m.roughness = Math.min(0.84, Math.max(0.45, m.roughness ?? 0.68));
            m.metalness = Math.min(0.25, m.metalness ?? 0.05);
            m.envMapIntensity = 0.65;
            m.needsUpdate = true;
            return m;
        });
        obj.material = Array.isArray(obj.material) ? outMats : outMats[0];
    });
    return root;
}

/**
 * Enhances animated Robot Enemy GLBs with cohesive urban patrol metal & reactive status-eye materials.
 */
export function enhanceBotGlb(botRoot, variantSeed = 0) {
    const trimHex = BOT_TRIM_PALETTE[variantSeed % BOT_TRIM_PALETTE.length];
    const eyeMats = [];
    botRoot.traverse(obj => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const outMats = srcMats.map(raw => {
            if (!raw) return raw;
            const m = raw.isMeshBasicMaterial ? toLitStandard(raw) : raw.clone();
            applyAnisoToMat(m);
            const name = (m.name || '').toLowerCase();
            if (/eye|visor|glow|light|energy|red|cyan/.test(name)) {
                m.emissive = new THREE.Color(0x38bdf8);
                m.emissiveIntensity = 1.65;
                m.roughness = 0.2;
                eyeMats.push(m);
            } else if (/main2|orange|edge/.test(name)) {
                m.color.lerp(new THREE.Color(trimHex), 0.38);
                m.roughness = 0.42;
                m.metalness = 0.62;
                m.envMapIntensity = 0.9;
            } else {
                m.roughness = Math.min(0.65, Math.max(0.32, m.roughness ?? 0.45));
                m.metalness = Math.max(0.45, m.metalness ?? 0.55);
                m.envMapIntensity = 0.85;
            }
            m.needsUpdate = true;
            return m;
        });
        obj.material = Array.isArray(obj.material) ? outMats : outMats[0];
    });
    return { root: botRoot, eyeMats };
}

/**
 * Weathers flat plastic prop GLBs (Streetlights, AC units, Water Tanks, Antennas)
 * with realistic roughness, muted urban tones, and Poly Haven micro-normal texture.
 */
export function enhancePropGlb(propRoot, kind = 'urban') {
    propRoot.traverse(obj => {
        if (!obj.isMesh) return;
        obj.castShadow = kind === 'streetlight';
        obj.receiveShadow = true;

        const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const outMats = srcMats.map(raw => {
            if (!raw) return raw;
            let m = raw.isMeshBasicMaterial ? toLitStandard(raw) : raw.clone();
            applyAnisoToMat(m);
            const mName = (m.name || '').toLowerCase();

            if (kind === 'streetlight' && mName === 'light') {
                m.color.setHex(0xfff4d6);
                m.emissive = new THREE.Color(0xffc978);
                m.emissiveIntensity = 1.1;
                m.roughness = 0.25;
                m.metalness = 0.0;
                m.envMapIntensity = 0.6;
            } else if (/orange/.test(mName)) {
                m.color.setHex(0xb45309); // Muted weathered rust/terracotta instead of toy orange
                m.roughness = 0.78;
                m.metalness = 0.14;
                m.envMapIntensity = 0.5;
            } else if (/lightgrey|white/.test(mName)) {
                m.color.multiplyScalar(0.78); // Remove harsh chalky white
                m.roughness = 0.8;
                m.metalness = 0.12;
                m.envMapIntensity = 0.45;
                if (!m.normalMap) {
                    applyPolyHavenPbr(m, 'damaged_plaster', { keepDiffuse: true, repeatX: 2, repeatY: 2, normalScale: 0.55 });
                }
            } else {
                m.roughness = 0.66;
                m.metalness = 0.42;
                m.envMapIntensity = 0.55;
                if (!m.normalMap) {
                    applyPolyHavenPbr(m, 'corrugated_iron', { keepDiffuse: true, repeatX: 2, repeatY: 2, normalScale: 0.45 });
                }
            }
            m.needsUpdate = true;
            return m;
        });

        obj.material = Array.isArray(obj.material) ? outMats : outMats[0];
    });
    return propRoot;
}
