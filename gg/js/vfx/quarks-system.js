import * as THREE from 'three';
import { getGlowSpriteTex } from '../textures.js';

/**
 * three.quarks BatchedRenderer VFX System with safe async import, quality-scaled budgets,
 * clean enable/disable toggle, and seamless fallback to the native GPU ShaderMaterial pool.
 */
export function createQuarksSystem(fxGroup, quality) {
    let enabled = quality.particleQuality !== 'low';
    let ready = false;
    let batchRenderer = null;
    const systems = {};

    function makeSoftSmokeTex() {
        const c = document.createElement('canvas');
        c.width = 64; c.height = 64;
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
        g.addColorStop(0, 'rgba(255,255,255,0.92)');
        g.addColorStop(0.45, 'rgba(240,244,248,0.52)');
        g.addColorStop(1, 'rgba(255,255,255,0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
        const t = new THREE.CanvasTexture(c);
        t.userData = { isShared: true };
        return t;
    }

    async function init() {
        try {
            const Q = await import('three.quarks');
            const {
                BatchedRenderer,
                ParticleSystem,
                ConstantValue,
                IntervalValue,
                ConstantColor,
                ColorOverLife,
                SizeOverLife,
                ColorRange,
                PiecewiseBezier,
                Bezier,
                ConeEmitter,
                PointEmitter,
                RenderMode,
                ApplyForce
            } = Q;

            batchRenderer = new BatchedRenderer();
            fxGroup.add(batchRenderer);

            const smokeTex = makeSoftSmokeTex();
            const glowTex = getGlowSpriteTex();
            const mult = quality.particleQuality === 'high' ? 1.0 : 0.65;

            // 1. Drift tire smoke plumes
            const driftSmoke = new ParticleSystem({
                duration: 1,
                looping: true,
                startLife: new IntervalValue(0.45, 0.9),
                startSpeed: new IntervalValue(1.4, 3.2),
                startSize: new IntervalValue(0.7, 1.25),
                startColor: new ConstantColor(new THREE.Vector4(0.92, 0.95, 0.98, 0.55)),
                worldSpace: true,
                maxParticle: Math.round(120 * mult),
                emissionOverTime: new ConstantValue(0),
                shape: new ConeEmitter({ radius: 0.35, angle: 0.55 }),
                material: new THREE.MeshBasicMaterial({ map: smokeTex, transparent: true, depthWrite: false }),
                renderMode: RenderMode.BillBoard,
                behaviors: [
                    new SizeOverLife(new PiecewiseBezier([[new Bezier(0.6, 1.1, 1.6, 2.2), 0]])),
                    new ColorOverLife(new ColorRange(new THREE.Vector4(0.95, 0.97, 1.0, 0.55), new THREE.Vector4(0.85, 0.88, 0.92, 0.0)))
                ]
            });
            driftSmoke.emitter.rotation.x = -Math.PI / 2;
            fxGroup.add(driftSmoke.emitter);
            batchRenderer.addSystem(driftSmoke);

            // 2. Nitro exhaust flame core (Additive HDR)
            const nitroFlame = new ParticleSystem({
                duration: 1,
                looping: true,
                startLife: new IntervalValue(0.14, 0.24),
                startSpeed: new IntervalValue(4.5, 7.5),
                startSize: new IntervalValue(0.55, 0.95),
                startColor: new ConstantColor(new THREE.Vector4(1.0, 0.58, 0.14, 0.95)),
                worldSpace: true,
                maxParticle: Math.round(90 * mult),
                emissionOverTime: new ConstantValue(0),
                shape: new ConeEmitter({ radius: 0.14, angle: 0.28 }),
                material: new THREE.MeshBasicMaterial({
                    map: glowTex,
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending
                }),
                renderMode: RenderMode.StretchedBillBoard,
                speedFactor: 0.22,
                behaviors: [
                    new SizeOverLife(new PiecewiseBezier([[new Bezier(1.0, 0.75, 0.35, 0.05), 0]])),
                    new ColorOverLife(new ColorRange(new THREE.Vector4(1.0, 0.9, 0.45, 1.0), new THREE.Vector4(0.22, 0.75, 0.98, 0.0)))
                ]
            });
            fxGroup.add(nitroFlame.emitter);
            batchRenderer.addSystem(nitroFlame);

            // 3. Collision sparks burst (Additive StretchedBillBoard + gravity)
            const collisionSparks = new ParticleSystem({
                duration: 0.6,
                looping: false,
                startLife: new IntervalValue(0.25, 0.5),
                startSpeed: new IntervalValue(4.5, 10.5),
                startSize: new IntervalValue(0.22, 0.44),
                startColor: new ConstantColor(new THREE.Vector4(1.0, 0.85, 0.25, 1.0)),
                worldSpace: true,
                maxParticle: Math.round(80 * mult),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: [{
                    time: 0,
                    count: new ConstantValue(24),
                    cycle: 1,
                    interval: 0,
                    probability: 1
                }],
                shape: new PointEmitter(),
                material: new THREE.MeshBasicMaterial({
                    map: glowTex,
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending
                }),
                renderMode: RenderMode.StretchedBillBoard,
                speedFactor: 0.35,
                behaviors: [
                    new ApplyForce(new THREE.Vector3(0, -14, 0), new ConstantValue(1)),
                    new ColorOverLife(new ColorRange(new THREE.Vector4(1.0, 0.95, 0.55, 1.0), new THREE.Vector4(1.0, 0.3, 0.05, 0.0)))
                ]
            });
            fxGroup.add(collisionSparks.emitter);
            batchRenderer.addSystem(collisionSparks);

            // 4. Tire water spray mist
            const waterSpray = new ParticleSystem({
                duration: 1,
                looping: true,
                startLife: new IntervalValue(0.25, 0.48),
                startSpeed: new IntervalValue(2.0, 4.4),
                startSize: new IntervalValue(0.4, 0.78),
                startColor: new ConstantColor(new THREE.Vector4(0.85, 0.95, 1.0, 0.52)),
                worldSpace: true,
                maxParticle: Math.round(80 * mult),
                emissionOverTime: new ConstantValue(0),
                shape: new ConeEmitter({ radius: 0.26, angle: 0.48 }),
                material: new THREE.MeshBasicMaterial({ map: smokeTex, transparent: true, depthWrite: false }),
                renderMode: RenderMode.BillBoard,
                behaviors: [
                    new ApplyForce(new THREE.Vector3(0, -9, 0), new ConstantValue(1)),
                    new SizeOverLife(new PiecewiseBezier([[new Bezier(0.6, 1.1, 1.35, 1.5), 0]]))
                ]
            });
            waterSpray.emitter.rotation.x = -Math.PI / 2.4;
            fxGroup.add(waterSpray.emitter);
            batchRenderer.addSystem(waterSpray);

            systems.driftSmoke = driftSmoke;
            systems.nitroFlame = nitroFlame;
            systems.collisionSparks = collisionSparks;
            systems.waterSpray = waterSpray;
            ready = true;
        } catch (err) {
            console.warn('[three.quarks] Using built-in GPU particle fallback:', err?.message || err);
            ready = false;
        }
    }

    init();

    function update(dt) {
        if (!ready || !enabled || !batchRenderer) return;
        batchRenderer.update(dt);
        // Reset continuous emission rates each frame so idle emitters stop smoothly
        if (systems.driftSmoke) systems.driftSmoke.emissionOverTime.value = 0;
        if (systems.nitroFlame) systems.nitroFlame.emissionOverTime.value = 0;
        if (systems.waterSpray) systems.waterSpray.emissionOverTime.value = 0;
    }

    function emitDrift(x, z, speedKmh) {
        if (!ready || !enabled || !systems.driftSmoke) return false;
        systems.driftSmoke.emitter.position.set(x, 0.26, z);
        systems.driftSmoke.emissionOverTime.value = Math.min(70, 28 + Math.abs(speedKmh) * 0.45);
        return true;
    }

    function emitNitro(x, y, z, heading) {
        if (!ready || !enabled || !systems.nitroFlame) return false;
        systems.nitroFlame.emitter.position.set(x, y, z);
        systems.nitroFlame.emitter.rotation.set(0, heading, 0);
        systems.nitroFlame.emissionOverTime.value = 95;
        return true;
    }

    function emitCollision(x, y, z) {
        if (!ready || !enabled || !systems.collisionSparks) return false;
        systems.collisionSparks.emitter.position.set(x, y, z);
        systems.collisionSparks.restart();
        return true;
    }

    function emitWaterSpray(x, z) {
        if (!ready || !enabled || !systems.waterSpray) return false;
        systems.waterSpray.emitter.position.set(x, 0.25, z);
        systems.waterSpray.emissionOverTime.value = 48;
        return true;
    }

    function setEnabled(on) {
        enabled = !!on;
        if (batchRenderer) batchRenderer.visible = enabled;
    }

    return {
        isReady: () => ready && enabled,
        isEnabled: () => enabled,
        setEnabled,
        update,
        emitDrift,
        emitNitro,
        emitCollision,
        emitWaterSpray
    };
}
