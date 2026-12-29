import * as THREE from 'three';
import { VEHICLES, CHARACTERS } from './config.js';
import { makePlateTex, getGlowSpriteTex } from './textures.js';
import { createContactShadow } from './rendering/shadows.js';
import { loadValidatedGltf, getManifest } from './assets/gltf-loader.js';
import { enhanceVehicleGlb, enhancePedestrianGlb, enhanceBotGlb, enhancePriestessGlb } from './assets/glb-enhancer.js';
import {
    createCarPaintMaterial,
    sharedTireMaterial,
    sharedRimMaterial,
    sharedChromeMaterial,
    sharedDarkTrimMaterial
} from './materials/vehicles.js';
import { createTintedGlassMaterial } from './materials/glass.js';

const sharedWheelGeo = new THREE.CylinderGeometry(1, 1, 0.24, 18);
sharedWheelGeo.rotateZ(Math.PI / 2);
sharedWheelGeo.userData = { isShared: true };
const sharedTreadGeo = new THREE.TorusGeometry(0.92, 0.14, 6, 18);
sharedTreadGeo.rotateY(Math.PI / 2);
sharedTreadGeo.userData = { isShared: true };

const seatTanMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.8 });
const discMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.25 });

/**
 * Helper to extrude a curved 2D side silhouette (centered horizontally on X, spanning Z)
 * with smooth chamfered bevels so vehicles don't look like boxy toy primitives.
 */
function makeExtrudedSideBody(points, width, bevel = 0.06) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: width - bevel * 2,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2
    });
    // Map shape X -> -Z (front is -Z), shape Y -> +Y, extrude depth -> X centered
    geo.rotateY(Math.PI / 2);
    geo.translate(-(width - bevel * 2) / 2, 0, 0);
    geo.computeVertexNormals();
    return geo;
}

// Sculpted shared chassis geometries
const CAR_BODY_GEO = makeExtrudedSideBody([
    [-1.78, 0.34], [1.78, 0.34], [1.84, 0.72], [1.62, 0.94],
    [1.15, 1.54], [-0.42, 1.56], [-1.02, 0.96], [-1.76, 0.84], [-1.84, 0.56]
], 1.88, 0.08);
CAR_BODY_GEO.userData = { isShared: true };

const BIKE_TANK_GEO = makeExtrudedSideBody([
    [-0.25, 0.82], [0.42, 0.84], [0.36, 1.08], [-0.05, 1.15], [-0.32, 0.98]
], 0.46, 0.05);
BIKE_TANK_GEO.userData = { isShared: true };

const SCOOTER_COWL_GEO = makeExtrudedSideBody([
    [-0.3, 0.36], [0.84, 0.44], [0.88, 0.82], [0.32, 0.88], [-0.15, 0.52]
], 0.66, 0.05);
SCOOTER_COWL_GEO.userData = { isShared: true };

const AUTO_CANOPY_GEO = makeExtrudedSideBody([
    [-0.88, 1.02], [1.06, 1.02], [1.06, 1.72], [0.68, 1.9], [-0.55, 1.86], [-0.88, 1.62]
], 1.48, 0.05);
AUTO_CANOPY_GEO.userData = { isShared: true };

function addRider(bodyTilt, jacketColor, helmetColor, glassMat, lean = 0.25, armForward = -0.58) {
    const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.68 });
    const pantMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 });

    const riderGroup = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.28), jacketMat);
    torso.position.set(0, 1.24, 0.14);
    torso.rotation.x = lean;
    torso.castShadow = true;

    const helm = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 14, 12),
        new THREE.MeshPhysicalMaterial({ color: helmetColor, clearcoat: 1.0, roughness: 0.12 })
    );
    helm.position.set(0, 1.66, 0.14 - lean * 0.45);
    helm.castShadow = true;

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.12), glassMat);
    visor.position.set(0, 1.66, -0.05 - lean * 0.45);

    // Shoulder-angled arms reaching forward to the handlebar
    [-0.26, 0.26].forEach(ax => {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.56, 8), jacketMat);
        arm.position.set(ax * 0.9, 1.28, (0.12 + armForward) * 0.5);
        arm.rotation.x = Math.PI / 2 - 0.32;
        arm.rotation.z = ax < 0 ? -0.18 : 0.18;
        const glove = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), gloveMat);
        glove.position.set(ax * 0.95, 1.2, armForward);
        riderGroup.add(arm, glove);
    });

    // Legs gripping tank/floorboard
    [-0.18, 0.18].forEach(lx => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.56, 8), pantMat);
        leg.position.set(lx, 0.72, 0.08);
        leg.rotation.x = -0.35;
        riderGroup.add(leg);
    });

    riderGroup.name = 'proceduralRider';
    riderGroup.add(torso, helm, visor);
    bodyTilt.add(riderGroup);
    return riderGroup;
}

function buildDriverAnchor(vehicleId, charId, glassMat) {
    const anchor = new THREE.Group();
    anchor.name = 'mainCharAnchor';

    // Exact seated driver position per vehicle class (facing -Z forward)
    const seat = vehicleId === 'bike'
        ? { x: 0, y: 0.72, z: 0.16, scale: 0.92 }
        : vehicleId === 'scooter'
            ? { x: 0, y: 0.62, z: 0.18, scale: 0.9 }
            : vehicleId === 'car'
                ? { x: -0.38, y: 0.52, z: 0.12, scale: 0.76 }
                : { x: 0, y: 0.62, z: -0.22, scale: 0.85 };

    anchor.position.set(seat.x, seat.y, seat.z);
    const driverState = { anchor, group: null, bones: null, mixer: null, charId, phase: 0, isProcedural: false, rightArm: null };
    if (!charId) return driverState;

    const charDef = CHARACTERS.find(c => c.id === charId) || CHARACTERS[0];

    if (charDef.kind === 'procedural') {
        const grp = new THREE.Group();
        const jacketMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.58 });
        const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
        const pantMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
        const gloveMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });
        const helmMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, clearcoat: 1.0, roughness: 0.12 });

        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.26), jacketMat);
        torso.position.set(0, 0.42, 0.04); torso.rotation.x = 0.28; torso.castShadow = true;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.12, 0.27), stripeMat);
        stripe.position.set(0, 0.48, 0.04); stripe.rotation.x = 0.28;
        const helm = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), helmMat);
        helm.position.set(0, 0.82, -0.06); helm.castShadow = true;
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.11, 0.12), glassMat);
        visor.position.set(0, 0.82, -0.22);

        const armL = new THREE.Group();
        armL.position.set(-0.24, 0.58, -0.04);
        const armLMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.54, 8), jacketMat);
        armLMesh.position.set(0, -0.08, -0.22); armLMesh.rotation.x = Math.PI / 2 - 0.25;
        const gloveL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), gloveMat);
        gloveL.position.set(0, -0.15, -0.46);
        armL.add(armLMesh, gloveL);

        const armR = new THREE.Group();
        armR.position.set(0.24, 0.58, -0.04);
        const armRMesh = armLMesh.clone();
        const gloveR = gloveL.clone();
        armR.add(armRMesh, gloveR);

        [-0.18, 0.18].forEach(lx => {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.058, 0.55, 8), pantMat);
            leg.position.set(lx, 0.02, -0.06); leg.rotation.x = -0.5; leg.castShadow = true;
            grp.add(leg);
        });

        grp.add(torso, stripe, helm, visor, armL, armR);
        grp.scale.setScalar(seat.scale);
        anchor.add(grp);
        driverState.group = grp;
        driverState.isProcedural = true;
        driverState.rightArm = armR;
        return driverState;
    }

    loadValidatedGltf(charDef.glbKey, charDef.kind).then(res => {
        if (!res || !anchor.parent) return;
        const model = res.scene;
        const isBot = charDef.glbKey.startsWith('bot_');
        if (charDef.id === 'anime_girl') {
            driverState.bones = enhancePedestrianGlb(model, 0);
            model.scale.setScalar(0.95 * seat.scale);
            // Model faces +Z by default; rotate 180° so character faces -Z forward along vehicle
            model.rotation.y = Math.PI;
            model.position.set(0, -0.62 * seat.scale, 0.08);
        } else if (isBot) {
            enhanceBotGlb(model);
            const box = new THREE.Box3().setFromObject(model);
            const sz = new THREE.Vector3(); box.getSize(sz);
            if (sz.y > 0.001) model.scale.multiplyScalar((1.15 * seat.scale) / sz.y);
            model.rotation.y = Math.PI;
            model.updateMatrixWorld(true);
            const fb = new THREE.Box3().setFromObject(model);
            const c = new THREE.Vector3(); fb.getCenter(c);
            model.position.set(-c.x, -fb.min.y - 0.12, -c.z);
            if (res.animations && res.animations.length > 0) {
                const mixer = new THREE.AnimationMixer(model);
                const idleClip = res.animations.find(cl => /idle|walk/i.test(cl.name)) || res.animations[0];
                mixer.clipAction(idleClip).play();
                driverState.mixer = mixer;
            }
        } else {
            enhancePriestessGlb(model);
            const box = new THREE.Box3().setFromObject(model);
            const sz = new THREE.Vector3(); box.getSize(sz);
            if (sz.y > 0.001) model.scale.multiplyScalar((1.32 * seat.scale) / sz.y);
            model.rotation.y = Math.PI;
            model.updateMatrixWorld(true);
            const fb = new THREE.Box3().setFromObject(model);
            const c = new THREE.Vector3(); fb.getCenter(c);
            model.position.set(-c.x, -fb.min.y - 0.22, -c.z);
        }
        anchor.add(model);
        driverState.group = model;
    });

    return driverState;
}

export function buildVehicleRig(id, customColor = null, platePrefix = 'DL', glowHex = 0x000000, beamsOn = false, variantIdx = 0, charId = null, isTraffic = false) {
    const spec = VEHICLES.find(v => v.id === id) || VEHICLES[0];
    const bodyCol = customColor !== null ? customColor : spec.defCol;
    const root = new THREE.Group();
    const bodyTilt = new THREE.Group();
    root.add(bodyTilt);

    const paintMat = createCarPaintMaterial(bodyCol);
    const darkMat = sharedDarkTrimMaterial;
    const chromeMat = sharedChromeMaterial;
    const glassMat = createTintedGlassMaterial();
    const brakeMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.5 });
    const blinkLMat = new THREE.MeshStandardMaterial({ color: 0x78350f, emissive: 0xf59e0b, emissiveIntensity: 0 });
    const blinkRMat = new THREE.MeshStandardMaterial({ color: 0x78350f, emissive: 0xf59e0b, emissiveIntensity: 0 });
    const plateMat = new THREE.MeshBasicMaterial({ map: makePlateTex(platePrefix) });

    const frontPivots = [];
    const wheels = [];

    function addWheel(x, y, z, isFront, r = spec.wRad, hasDisc = false) {
        const piv = new THREE.Group();
        piv.position.set(x, r, z);

        const w = new THREE.Mesh(sharedWheelGeo, sharedTireMaterial);
        w.scale.set(1, r, r);
        w.castShadow = true;

        const tread = new THREE.Mesh(sharedTreadGeo, sharedTireMaterial);
        tread.scale.set(r, r, r);

        const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.25, 12).rotateZ(Math.PI / 2), sharedRimMaterial);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, 0.28, 8).rotateZ(Math.PI / 2), darkMat);
        const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, r * 1.02, 0.055), darkMat);
        const spoke2 = spoke1.clone(); spoke2.rotation.x = Math.PI / 3;
        const spoke3 = spoke1.clone(); spoke3.rotation.x = -Math.PI / 3;
        w.add(rim, hub, spoke1, spoke2, spoke3);

        if (hasDisc) {
            const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.46, r * 0.46, 0.04, 12).rotateZ(Math.PI / 2), discMat);
            disc.position.x = 0.14;
            w.add(disc);
        }

        piv.add(w, tread);
        root.add(piv);
        wheels.push(w);
        if (isFront) frontPivots.push(piv);
    }

    let zF = -1.2, zB = 1.2, hlOffX = 0.45;
    let exhaustLocal = new THREE.Vector3(0.4, 0.34, 1.2);

    if (id === 'auto') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 2.24), paintMat); base.position.y = 0.66; base.castShadow = true;
        const frontNose = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.78, 0.74, 14, 1, false, Math.PI * 0.5, Math.PI), paintMat);
        frontNose.position.set(0, 0.68, -1.04); frontNose.scale.set(1.02, 1, 0.55); frontNose.castShadow = true;
        const trim = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 2.3), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })); trim.position.y = 1.0;

        // Curved canvas canopy profile
        const canopyMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.72 });
        const canopy = new THREE.Mesh(AUTO_CANOPY_GEO, canopyMat); canopy.castShadow = true;
        const backWin = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.32, 0.06), glassMat); backWin.position.set(0, 1.48, 1.08);
        const driverSeat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.44), seatTanMat); driverSeat.position.set(0, 0.96, -0.35);
        const passBench = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.2, 0.5), seatTanMat); passBench.position.set(0, 0.98, 0.55);
        const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, 0.06), chromeMat); handlebar.position.set(0, 1.16, -0.78);
        const meter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.12), new THREE.MeshStandardMaterial({ color: 0xfacc15 })); meter.position.set(0.32, 1.2, -0.74);

        const wind = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.52, 0.06), glassMat); wind.position.set(0, 1.38, -0.88); wind.rotation.x = 0.2;
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.14, 0.18), chromeMat); bumper.position.set(0, 0.42, -1.24);
        const rBumper = bumper.clone(); rBumper.position.z = 1.2;
        const fenderF = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.58), paintMat); fenderF.position.set(0, 0.58, -0.98);
        const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.07), chromeMat); mirL.position.set(-0.9, 1.36, -0.78);
        const mirR = mirL.clone(); mirR.position.x = 0.9;

        bodyTilt.add(base, frontNose, trim, canopy, backWin, driverSeat, passBench, handlebar, meter, wind, bumper, rBumper, fenderF, mirL, mirR);
        addWheel(0, 0, -0.95, true); addWheel(-0.74, 0, 0.75, false); addWheel(0.74, 0, 0.75, false);
        zF = -1.24; zB = 1.18; hlOffX = 0.48;
        exhaustLocal = new THREE.Vector3(-0.4, 0.32, 1.18);
    } else if (id === 'toto') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 2.28), paintMat); base.position.y = 0.64; base.castShadow = true;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.14, 2.26), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })); roof.position.y = 1.9;
        const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 2.3), chromeMat); roofTrim.position.y = 1.84;
        const dSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.42), seatTanMat); dSeat.position.set(0, 0.95, -0.5);
        const pSeatL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 1.1), seatTanMat); pSeatL.position.set(-0.52, 0.96, 0.42);
        const pSeatR = pSeatL.clone(); pSeatR.position.x = 0.52;
        const wind = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.54, 0.06), glassMat); wind.position.set(0, 1.38, -1.04);

        [[-0.68, -0.94], [0.68, -0.94], [-0.68, 0.94], [0.68, 0.94]].forEach(([px, pz]) => {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.16, 6), chromeMat); p.position.set(px, 1.32, pz); bodyTilt.add(p);
        });
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 0.16), chromeMat); bumper.position.set(0, 0.4, -1.18);
        const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.07), darkMat); mirL.position.set(-0.84, 1.3, -0.82);
        const mirR = mirL.clone(); mirR.position.x = 0.84;

        bodyTilt.add(base, roof, roofTrim, dSeat, pSeatL, pSeatR, wind, bumper, mirL, mirR);
        addWheel(0, 0, -0.95, true); addWheel(-0.72, 0, 0.75, false); addWheel(0.72, 0, 0.75, false);
        zF = -1.18; zB = 1.16; hlOffX = 0.45;
        exhaustLocal = new THREE.Vector3(0, 0.25, 1.15);
    } else if (id === 'scooter') {
        const cowl = new THREE.Mesh(SCOOTER_COWL_GEO, paintMat); cowl.castShadow = true;
        const fairing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.78, 12), paintMat);
        fairing.position.set(0, 0.84, -0.58); fairing.rotation.x = -0.18; fairing.scale.set(1.05, 1, 0.6); fairing.castShadow = true;
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.2), darkMat); dash.position.set(0, 1.24, -0.52);
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.8), seatTanMat); seat.position.set(0, 0.88, 0.26);
        const grabRail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.26), chromeMat); grabRail.position.set(0, 0.96, 0.78);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.07), chromeMat); bar.position.set(0, 1.24, -0.56);
        const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.68, 8), chromeMat); exhaust.rotation.x = Math.PI / 2; exhaust.position.set(0.38, 0.36, 0.56);
        const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), chromeMat); mirL.position.set(-0.46, 1.38, -0.56);
        const mirR = mirL.clone(); mirR.position.x = 0.46;

        bodyTilt.add(cowl, fairing, dash, seat, grabRail, bar, exhaust, mirL, mirR);
        addRider(bodyTilt, 0xea580c, 0xfef08a, glassMat, 0.12, -0.52);
        addWheel(0, 0, -0.64, true, spec.wRad, true); addWheel(0, 0, 0.64, false, spec.wRad, false);
        zF = -0.82; zB = 0.84; hlOffX = 0.2;
        exhaustLocal = new THREE.Vector3(0.38, 0.36, 0.94);
    } else if (id === 'bike') {
        const engine = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.56), darkMat); engine.position.set(0, 0.56, -0.08);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 1.38), darkMat); frame.position.set(0, 0.76, 0.1);
        const tank = new THREE.Mesh(BIKE_TANK_GEO, paintMat); tank.castShadow = true;
        const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.64), paintMat);
        tailCowl.position.set(0, 0.94, 0.62); tailCowl.rotation.x = -0.18; tailCowl.castShadow = true;
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.58), darkMat); seat.position.set(0, 0.92, 0.28);

        [-0.14, 0.14].forEach(fx => {
            const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.88, 6), chromeMat);
            fork.position.set(fx, 0.76, -0.68); fork.rotation.x = 0.28;
            bodyTilt.add(fork);
        });

        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.07), chromeMat); bar.position.set(0, 1.18, -0.62);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.07, 0.07), chromeMat); guard.position.set(0, 0.56, -0.48);
        const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.08, 0.86, 8), chromeMat);
        exhaust.rotation.x = Math.PI / 2 + 0.14; exhaust.position.set(0.3, 0.46, 0.56);
        const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), chromeMat); mirL.position.set(-0.42, 1.3, -0.58);
        const mirR = mirL.clone(); mirR.position.x = 0.42;

        bodyTilt.add(engine, frame, tank, tailCowl, seat, bar, guard, exhaust, mirL, mirR);
        addRider(bodyTilt, 0x1e293b, 0xf8fafc, glassMat, 0.34, -0.58);
        addWheel(0, 0, -0.78, true, spec.wRad, true); addWheel(0, 0, 0.78, false, spec.wRad, true);
        zF = -0.94; zB = 0.94; hlOffX = 0.14;
        exhaustLocal = new THREE.Vector3(0.3, 0.5, 1.0);
    } else {
        // Sculpted beveled fastback/hatchback body + recessed dark cabin glass
        const body = new THREE.Mesh(CAR_BODY_GEO, paintMat);
        body.castShadow = true; body.receiveShadow = true;
        const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.48, 0.08), glassMat);
        windshield.position.set(0, 1.24, -0.72); windshield.rotation.x = 0.65;
        const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.44, 0.08), glassMat);
        rearGlass.position.set(0, 1.24, 1.38); rearGlass.rotation.x = -0.72;
        const sideGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 1.6), glassMat);
        sideGlassL.position.set(-0.92, 1.22, 0.35);
        const sideGlassR = sideGlassL.clone(); sideGlassR.position.x = 0.92;

        const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.28), darkMat); spoiler.position.set(0, 1.56, 1.32);
        const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 0.12), darkMat); grille.position.set(0, 0.52, -1.84);
        const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.14), chromeMat); grilleBar.position.set(0, 0.56, -1.85);
        const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.2, 0.22), darkMat); fBumper.position.set(0, 0.34, -1.84);
        const rBumper = fBumper.clone(); rBumper.position.z = 1.84;
        const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8).rotateX(Math.PI / 2), chromeMat);
        exhaust.position.set(0.55, 0.3, 1.88);

        const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.13), paintMat); mirL.position.set(-1.05, 1.04, -0.58);
        const mirR = mirL.clone(); mirR.position.x = 1.05;
        [-0.96, 0.96].forEach(hx => {
            [-0.1, 0.65].forEach(hz => {
                const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.22), chromeMat);
                handle.position.set(hx, 0.84, hz);
                bodyTilt.add(handle);
            });
        });

        bodyTilt.add(body, windshield, rearGlass, sideGlassL, sideGlassR, spoiler, grille, grilleBar, fBumper, rBumper, exhaust, mirL, mirR);
        addWheel(-0.96, 0, -1.14, true, spec.wRad, false); addWheel(0.96, 0, -1.14, true, spec.wRad, false);
        addWheel(-0.96, 0, 1.14, false, spec.wRad, false); addWheel(0.96, 0, 1.14, false, spec.wRad, false);
        zF = -1.86; zB = 1.86; hlOffX = 0.62;
        exhaustLocal = new THREE.Vector3(0.55, 0.3, 2.04);
    }

    const hlGlowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7cc, emissiveIntensity: beamsOn ? 3.4 : 1.1 });
    [-hlOffX, hlOffX].forEach(ox => {
        const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 10).rotateX(Math.PI / 2), chromeMat);
        bezel.position.set(ox, 0.72, zF);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 10), hlGlowMat);
        lens.position.set(ox, 0.72, zF - 0.046);
        lens.rotation.y = Math.PI;
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), brakeMat);
        tl.position.set(ox, 0.72, zB);
        bodyTilt.add(bezel, lens, tl);
    });
    const blL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), blinkLMat); blL.position.set(-hlOffX - 0.18, 0.72, zB);
    const blR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), blinkRMat); blR.position.set(hlOffX + 0.18, 0.72, zB);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.18), plateMat); plate.position.set(0, 0.42, zB + 0.07);
    bodyTilt.add(blL, blR, plate);

    // 3D Nitro Exhaust Flame Cone (hidden unless Nitro active)
    const flameGeo = new THREE.ConeGeometry(0.22, 1.35, 10);
    flameGeo.rotateX(Math.PI / 2);
    const nitroFlame = new THREE.Mesh(
        flameGeo,
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    nitroFlame.position.set(exhaustLocal.x, exhaustLocal.y, exhaustLocal.z + 0.65);
    nitroFlame.visible = false;
    bodyTilt.add(nitroFlame);

    const bGeo = new THREE.ConeGeometry(1.4, 5.2, 12, 1, true);
    bGeo.rotateX(Math.PI / 2);
    const headBeam = new THREE.Mesh(bGeo, new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
    headBeam.position.set(0, 0.42, zF - 2.6);
    headBeam.visible = beamsOn;
    root.add(headBeam);

    const underglow = new THREE.Mesh(
        new THREE.PlaneGeometry(id === 'car' ? 3.4 : 2.5, id === 'car' ? 5.2 : 3.8),
        new THREE.MeshBasicMaterial({
            map: getGlowSpriteTex(),
            color: glowHex || 0x000000,
            transparent: true,
            opacity: glowHex ? 0.58 : 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        })
    );
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.045;
    underglow.visible = !!glowHex;
    root.add(underglow);

    const shadow = createContactShadow(id === 'car' ? 2.6 : 1.9, id === 'car' ? 4.4 : 2.8, 0.025, 0.38);
    root.add(shadow);

    const driver = buildDriverAnchor(id, charId, glassMat);
    if (charId) {
        // Hide procedural bike/scooter fallback rider so selected Main Character takes the seat cleanly
        bodyTilt.children.forEach(ch => { if (ch.name === 'proceduralRider') ch.visible = false; });
        bodyTilt.add(driver.anchor);
    }

    const rig = {
        root,
        bodyTilt,
        frontPivots,
        wheels,
        brakeMat,
        blinkLMat,
        blinkRMat,
        headBeam,
        underglow,
        paintMat,
        hlGlowMat,
        nitroFlame,
        driver,
        wRad: spec.wRad,
        exhaustLocal,
        isElectric: id === 'toto'
    };

    // Non-blocking Blender/Sketchfab GLB upgrade (skip 530k-tri supercar clones on background AI traffic for smooth 60 FPS)
    if (!isTraffic || id === 'toto') {
    getManifest().then(manifest => {
        const variants = manifest?.vehicle_variants?.[id];
        const variant = Array.isArray(variants) && variants.length > 0
            ? (variants[variantIdx] || variants[0])
            : null;
        const meta = variant || manifest?.vehicle_meta?.[id] || {};
        return loadValidatedGltf(id, 'vehicle', variant?.path || null).then(res => ({ res, meta }));
    }).then(({ res, meta }) => {
        if (!res || !rig.root.parent) return;
        const glb = res.scene;
        const glbWheels = [];
        const glbFrontPivots = [];

        enhanceVehicleGlb(glb, {
            customColor,
            beamsOn,
            paintMat,
            glassMat,
            brakeMat,
            hlGlowMat,
            wheels: glbWheels,
            frontPivots: glbFrontPivots
        });
        glb.traverse(obj => {
            if (/^Exhaust$/i.test(obj.name)) {
                rig.exhaustLocal.copy(obj.position);
                nitroFlame.position.set(obj.position.x, obj.position.y, obj.position.z + 0.65);
            }
        });

        // Auto-orient length along Z, apply per-model forward correction (Galli Rush forward is -Z), and normalize scale
        const targetLen = meta.len || (id === 'bike' ? 2.15 : id === 'scooter' ? 1.85 : id === 'toto' ? 3.15 : 4.05);
        let box = new THREE.Box3().setFromObject(glb);
        const size = new THREE.Vector3();
        box.getSize(size);
        if (size.x > size.z * 1.15) {
            glb.rotation.y += Math.PI / 2;
        }
        if (meta.rotYDeg) {
            glb.rotation.y += (meta.rotYDeg * Math.PI) / 180;
        }
        glb.updateMatrixWorld(true);
        box = new THREE.Box3().setFromObject(glb);
        box.getSize(size);
        const curLen = Math.max(size.z, 0.01);
        glb.scale.multiplyScalar(targetLen / curLen);
        glb.updateMatrixWorld(true);

        const fitted = new THREE.Box3().setFromObject(glb);
        const center = new THREE.Vector3();
        const fitSize = new THREE.Vector3();
        fitted.getCenter(center);
        fitted.getSize(fitSize);
        glb.position.set(-center.x, -fitted.min.y, -center.z);

        // Hug ground contact shadow & headlight beams to actual scaled GLB dimensions
        const baseShW = id === 'car' ? 2.6 : 1.9;
        const baseShL = id === 'car' ? 4.4 : 2.8;
        shadow.scale.set(
            Math.max(0.55, (fitSize.x * 1.25) / baseShW),
            Math.max(0.65, (fitSize.z * 1.15) / baseShL),
            1
        );
        headBeam.position.set(0, 0.44, -(fitSize.z * 0.5) - 2.6);

        // Hide procedural fallback wheels when a complete Sketchfab vehicle GLB replaces the rig
        if (!glbWheels.length) {
            root.children.slice().forEach(ch => {
                if (ch !== bodyTilt && ch !== headBeam && ch !== underglow && ch !== shadow) {
                    ch.visible = false;
                }
            });
        }

        while (bodyTilt.children.length > 0) bodyTilt.remove(bodyTilt.children[0]);
        bodyTilt.add(glb, nitroFlame);
        if (charId) bodyTilt.add(driver.anchor);

        if (glbWheels.length) {
            wheels.length = 0;
            wheels.push(...glbWheels);
        }
        if (glbFrontPivots.length) {
            frontPivots.length = 0;
            frontPivots.push(...glbFrontPivots);
        }
    });
    }

    return rig;
}
