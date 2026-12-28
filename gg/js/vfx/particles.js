import * as THREE from 'three';

/**
 * Dual-Layer GPU-Batched Particle Engine (2 draw calls total, zero per-frame allocations):
 *   - Smoke/Dust/Water Layer (NormalBlending) for thick drift clouds, dust & droplets
 *   - HDR Glow Layer (AdditiveBlending) for blazing nitro flames, energy trails & collision sparks
 */
function makeSoftTex(sharp = false) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, sharp ? 1 : 3, 32, 32, 30);
    if (sharp) {
        g.addColorStop(0, 'rgba(255,255,255,1.0)');
        g.addColorStop(0.25, 'rgba(255,245,210,0.92)');
        g.addColorStop(0.6, 'rgba(255,190,100,0.38)');
        g.addColorStop(1, 'rgba(255,150,50,0.0)');
    } else {
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.42, 'rgba(255,255,255,0.58)');
        g.addColorStop(0.75, 'rgba(255,255,255,0.18)');
        g.addColorStop(1, 'rgba(255,255,255,0.0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.userData = { isShared: true };
    return t;
}

function createParticleLayer(fxGroup, capacity, tex, additive) {
    const positions = new Float32Array(capacity * 3);
    const colors = new Float32Array(capacity * 3);
    const sizes = new Float32Array(capacity);
    const alphas = new Float32Array(capacity);
    const rotations = new Float32Array(capacity);

    const vx = new Float32Array(capacity);
    const vy = new Float32Array(capacity);
    const vz = new Float32Array(capacity);
    const ax = new Float32Array(capacity);
    const ay = new Float32Array(capacity);
    const az = new Float32Array(capacity);
    const gravity = new Float32Array(capacity);
    const life = new Float32Array(capacity);
    const maxLife = new Float32Array(capacity);
    const baseSize = new Float32Array(capacity);
    const grow = new Float32Array(capacity);
    const baseOpacity = new Float32Array(capacity);
    const rotSpeed = new Float32Array(capacity);

    for (let i = 0; i < capacity; i++) positions[i * 3 + 1] = -999;

    const geometry = new THREE.BufferGeometry();
    geometry.userData = { isShared: true };
    const posAttr = new THREE.BufferAttribute(positions, 3);
    const colAttr = new THREE.BufferAttribute(colors, 3);
    const sizeAttr = new THREE.BufferAttribute(sizes, 1);
    const alphaAttr = new Float32Array(capacity);
    const alphaBuf = new THREE.BufferAttribute(alphas, 1);
    const rotAttr = new THREE.BufferAttribute(rotations, 1);

    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('aColor', colAttr);
    geometry.setAttribute('aSize', sizeAttr);
    geometry.setAttribute('aAlpha', alphaBuf);
    geometry.setAttribute('aRotation', rotAttr);
    void alphaAttr;

    const material = new THREE.ShaderMaterial({
        uniforms: {
            uMap: { value: tex },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            uBoost: { value: additive ? 2.1 : 1.0 }
        },
        vertexShader: /* glsl */ `
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aAlpha;
            attribute float aRotation;
            uniform float uPixelRatio;
            varying vec3 vColor;
            varying float vAlpha;
            varying float vRotation;

            void main() {
                vColor = aColor;
                vAlpha = aAlpha;
                vRotation = aRotation;
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = aSize * uPixelRatio * (560.0 / max(-mvPosition.z, 1.0));
                gl_Position = projectionMatrix * mvPosition;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform sampler2D uMap;
            uniform float uBoost;
            varying vec3 vColor;
            varying float vAlpha;
            varying float vRotation;

            void main() {
                if (vAlpha <= 0.01) discard;
                vec2 uv = gl_PointCoord - 0.5;
                float c = cos(vRotation);
                float s = sin(vRotation);
                uv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
                vec4 tex = texture2D(uMap, uv);
                gl_FragColor = vec4(vColor * uBoost, tex.a * vAlpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    fxGroup.add(points);

    const tmpColor = new THREE.Color();
    let cursor = 0;
    let activeCount = 0;

    function emit(x, y, z, col = 0xe2e8f0, initialVy = 1.5, opts = {}) {
        const i = cursor;
        cursor = (cursor + 1) % capacity;

        const spread = opts.spread ?? 1.8;
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;

        vx[i] = opts.vx !== undefined ? opts.vx : (Math.random() - 0.5) * spread;
        vy[i] = initialVy + (opts.vySpread !== undefined ? (Math.random() - 0.5) * opts.vySpread : Math.random() * 0.7);
        vz[i] = opts.vz !== undefined ? opts.vz : (Math.random() - 0.5) * spread;

        ax[i] = opts.ax ?? 0;
        ay[i] = opts.ay ?? 0;
        az[i] = opts.az ?? 0;
        gravity[i] = opts.gravity ?? 0;

        maxLife[i] = opts.life ?? 0.5;
        life[i] = maxLife[i];

        baseSize[i] = (opts.scale ?? 0.8) * (0.85 + Math.random() * 0.35);
        grow[i] = opts.grow ?? 1.4;
        baseOpacity[i] = opts.opacity ?? 0.7;

        rotations[i] = Math.random() * Math.PI * 2;
        rotSpeed[i] = (Math.random() - 0.5) * (opts.rotSpeed ?? 2.4);

        tmpColor.setHex(col);
        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;

        sizes[i] = baseSize[i];
        alphas[i] = baseOpacity[i];
    }

    function update(dt) {
        let dirty = false;
        let active = 0;
        for (let i = 0; i < capacity; i++) {
            if (life[i] <= 0) continue;
            dirty = true;
            life[i] -= dt;
            if (life[i] <= 0) {
                positions[i * 3 + 1] = -999;
                alphas[i] = 0;
                sizes[i] = 0;
                continue;
            }
            active++;

            vx[i] += ax[i] * dt;
            vy[i] += (ay[i] - gravity[i]) * dt;
            vz[i] += az[i] * dt;

            positions[i * 3] += vx[i] * dt;
            positions[i * 3 + 1] += vy[i] * dt;
            positions[i * 3 + 2] += vz[i] * dt;

            if (positions[i * 3 + 1] < 0.05 && gravity[i] > 0 && vy[i] < 0) {
                positions[i * 3 + 1] = 0.05;
                vy[i] *= -0.38;
                vx[i] *= 0.74;
                vz[i] *= 0.74;
            }

            const t = 1 - life[i] / maxLife[i];
            sizes[i] = Math.max(0.05, baseSize[i] + grow[i] * t);
            alphas[i] = baseOpacity[i] * (1 - t);
            rotations[i] += rotSpeed[i] * dt;
        }
        activeCount = active;
        if (dirty) {
            posAttr.needsUpdate = true;
            colAttr.needsUpdate = true;
            sizeAttr.needsUpdate = true;
            alphaBuf.needsUpdate = true;
            rotAttr.needsUpdate = true;
        }
    }

    return { emit, update, getActiveCount: () => activeCount };
}

export function createParticleEngine(fxGroup, poolSize = 260) {
    const softTex = makeSoftTex(false);
    const glowTex = makeSoftTex(true);
    const smokeLayer = createParticleLayer(fxGroup, Math.max(poolSize, 220), softTex, false);
    const glowLayer = createParticleLayer(fxGroup, Math.max(Math.round(poolSize * 0.75), 160), glowTex, true);

    return {
        emit(x, y, z, col, vy, opts) {
            smokeLayer.emit(x, y, z, col, vy, opts);
        },
        emitGlow(x, y, z, col, vy, opts) {
            glowLayer.emit(x, y, z, col, vy, opts);
        },
        update(dt) {
            smokeLayer.update(dt);
            glowLayer.update(dt);
        },
        getActiveCount() {
            return smokeLayer.getActiveCount() + glowLayer.getActiveCount();
        }
    };
}
