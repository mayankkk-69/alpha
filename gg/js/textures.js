import * as THREE from 'three';
import { BIOMES } from './config.js';

let maxAniso = 1;
const texCache = new Map();

export function setMaxAnisotropy(aniso) {
    maxAniso = aniso;
}

export function markSharedTex(tex) {
    tex.userData = { isShared: true };
    tex.anisotropy = maxAniso;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
}

export function disposeMaterial(mat) {
    if (!mat) return;
    ['map', 'emissiveMap', 'roughnessMap', 'bumpMap', 'alphaMap'].forEach(k => {
        const t = mat[k];
        if (t && !t.userData?.isShared) t.dispose();
    });
    mat.dispose();
}

export function disposeWorldGroup(group) {
    while (group.children.length > 0) {
        const obj = group.children[0];
        obj.traverse(child => {
            if (child.isInstancedMesh && typeof child.dispose === 'function') child.dispose();
            if (child.geometry && !child.geometry.userData?.isShared) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) child.material.forEach(disposeMaterial);
                else disposeMaterial(child.material);
            }
        });
        group.remove(obj);
    }
}

/**
 * Shared soft radial contact shadow decal texture for grounded vehicles, NPCs, cows & trees.
 */
export function getContactShadowTex() {
    if (texCache.has('cshadow')) return texCache.get('cshadow');
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = markSharedTex(new THREE.CanvasTexture(c));
    texCache.set('cshadow', t);
    return t;
}

/**
 * Rich asphalt road texture: aggregate grain, subtle hairline cracks, tire wear ruts, edge dust & oil drips.
 */
export function getAsphaltTex(hex) {
    const k = 'asp_' + hex;
    if (texCache.has(k)) return texCache.get(k);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 512, 512);

    // Aggregate speckle grain
    for (let i = 0; i < 14000; i++) {
        const g = 24 + Math.random() * 58;
        ctx.fillStyle = `rgba(${g},${g},${g + 4},${0.18 + Math.random() * 0.22})`;
        ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }

    // Subtle dusty shoulder wear along outer edges
    const edgeL = ctx.createLinearGradient(0, 0, 48, 0);
    edgeL.addColorStop(0, 'rgba(130, 118, 96, 0.28)');
    edgeL.addColorStop(1, 'rgba(130, 118, 96, 0)');
    ctx.fillStyle = edgeL;
    ctx.fillRect(0, 0, 48, 512);

    const edgeR = ctx.createLinearGradient(512, 0, 464, 0);
    edgeR.addColorStop(0, 'rgba(130, 118, 96, 0.28)');
    edgeR.addColorStop(1, 'rgba(130, 118, 96, 0)');
    ctx.fillStyle = edgeR;
    ctx.fillRect(464, 0, 48, 512);

    // Worn dark tire track ruts
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(92, 0, 52, 512);
    ctx.fillRect(368, 0, 52, 512);

    // Asphalt repair patch with darker tar seam
    ctx.fillStyle = 'rgba(20, 22, 28, 0.36)';
    ctx.fillRect(140, 64, 96, 68);
    ctx.strokeStyle = 'rgba(8, 9, 12, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(140, 64, 96, 68);

    // Subtle tar crack lines
    ctx.strokeStyle = 'rgba(10, 10, 14, 0.38)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 6; k++) {
        let px = 80 + Math.random() * 352;
        let py = Math.random() * 512;
        ctx.beginPath();
        ctx.moveTo(px, py);
        for (let s = 0; s < 5; s++) {
            px += (Math.random() - 0.5) * 34;
            py += 14 + Math.random() * 24;
            ctx.lineTo(px, py);
        }
        ctx.stroke();
    }

    // Subtle oil patch & painted curb-edge lane hint
    ctx.fillStyle = 'rgba(8, 10, 16, 0.24)';
    ctx.beginPath();
    ctx.ellipse(256, 210, 34, 18, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(248, 250, 252, 0.28)';
    ctx.fillRect(14, 0, 5, 512);
    ctx.fillRect(493, 0, 5, 512);

    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    markSharedTex(t);
    texCache.set(k, t);
    return t;
}

export function getSidewalkTex(hex) {
    const k = 'sw_' + hex;
    if (texCache.has(k)) return texCache.get(k);
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 256, 256);

    // Interlocking paver variation + subtle damage & roadside dirt
    for (let y = 0; y < 256; y += 32) {
        const offset = (y / 32) % 2 === 0 ? 0 : 16;
        for (let x = -16; x < 272; x += 32) {
            const shade = Math.random() * 22 - 11;
            ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade / 255})` : `rgba(0,0,0,${-shade / 255})`;
            ctx.fillRect(x + offset + 1, y + 1, 30, 30);
            ctx.strokeStyle = 'rgba(0,0,0,0.24)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x + offset, y, 32, 32);
        }
    }
    // Roadside dirt speckle & hairline pavement crack
    ctx.fillStyle = 'rgba(92, 74, 52, 0.18)';
    ctx.fillRect(0, 0, 256, 18);
    ctx.fillRect(0, 238, 256, 18);
    ctx.strokeStyle = 'rgba(20, 20, 24, 0.32)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(42, 70); ctx.lineTo(66, 84); ctx.lineTo(78, 106); ctx.stroke();

    // Small circular manhole cover & rectangular storm drain grate
    ctx.fillStyle = '#334155';
    ctx.beginPath(); ctx.arc(196, 196, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(28, 18, 28, 14);
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5;
    for (let gx = 32; gx < 54; gx += 6) {
        ctx.beginPath(); ctx.moveTo(gx, 18); ctx.lineTo(gx, 32); ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    markSharedTex(t);
    texCache.set(k, t);
    return t;
}

export function getStripedTex() {
    if (texCache.has('sb')) return texCache.get('sb');
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 128, 32);
    ctx.fillStyle = '#18181b';
    for (let x = -32; x < 160; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 32);
        ctx.lineTo(x + 14, 32);
        ctx.lineTo(x + 28, 0);
        ctx.lineTo(x + 14, 0);
        ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    markSharedTex(t);
    texCache.set('sb', t);
    return t;
}

export function getShutterTex(baseHex = '#334155') {
    const k = 'shut_' + baseHex;
    if (texCache.has(k)) return texCache.get(k);
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(0, y, 128, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(0, y + 6, 128, 2);
    }
    const t = markSharedTex(new THREE.CanvasTexture(c));
    texCache.set(k, t);
    return t;
}

export function getGlowSpriteTex() {
    if (texCache.has('glow')) return texCache.get('glow');
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,245,200,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = markSharedTex(new THREE.CanvasTexture(c));
    texCache.set('glow', t);
    return t;
}

export function getPuddleTex() {
    if (texCache.has('puddle')) return texCache.get('puddle');
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
    g.addColorStop(0, 'rgba(220,240,255,0.95)');
    g.addColorStop(0.55, 'rgba(120,175,230,0.65)');
    g.addColorStop(1, 'rgba(80,120,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(64, 64, 58, 42, 0.3, 0, Math.PI * 2);
    ctx.fill();
    const t = markSharedTex(new THREE.CanvasTexture(c));
    texCache.set('puddle', t);
    return t;
}

export function makeSignTex(title, bg, fg, sub = '') {
    const k = `sg_${title}_${bg}_${sub}`;
    if (texCache.has(k)) return texCache.get(k);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 144;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 144);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 502, 134);
    ctx.fillStyle = fg;
    ctx.font = 'bold 42px Chakra Petch, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, sub ? 52 : 74);
    if (sub) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 24px Inter, sans-serif';
        ctx.fillText(sub, 256, 102);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    markSharedTex(t);
    texCache.set(k, t);
    return t;
}

export function makePlateTex(prefix) {
    const k = 'pl_' + prefix;
    if (texCache.has(k)) return texCache.get(k);
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 128, 32);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 28);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(3, 3, 16, 26);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${prefix} 01 GR`, 72, 17);
    const t = markSharedTex(new THREE.CanvasTexture(c));
    texCache.set(k, t);
    return t;
}

/**
 * Richer cached facade pool: subtle plaster grain, baked vertical AO (ground & eave shadow),
 * stone dado plinth, reflected window glass, frames, sills & night emissives.
 */
export function getFacadePool(biomeKey) {
    const k = 'fp_' + biomeKey;
    if (texCache.has(k)) return texCache.get(k);
    const pool = BIOMES[biomeKey].buildings.map(hex => {
        const c1 = document.createElement('canvas'); c1.width = 256; c1.height = 256;
        const c2 = document.createElement('canvas'); c2.width = 256; c2.height = 256;
        const x1 = c1.getContext('2d', { willReadFrequently: true }), x2 = c2.getContext('2d');
        x1.fillStyle = '#' + hex.toString(16).padStart(6, '0');
        x1.fillRect(0, 0, 256, 256);
        x2.fillStyle = '#000';
        x2.fillRect(0, 0, 256, 256);

        // Subtle plaster texture grain & fine vertical weathering streaks
        for (let i = 0; i < 1800; i++) {
            x1.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
            x1.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
        }
        for (let i = 0; i < 24; i++) {
            x1.fillStyle = 'rgba(0,0,0,0.04)';
            x1.fillRect(Math.random() * 256, Math.random() * 140, 2 + Math.random() * 4, 24 + Math.random() * 60);
        }

        // Baked vertical ambient occlusion (eave shadow at top, damp/dirt grime near sidewalk base)
        const aoTop = x1.createLinearGradient(0, 0, 0, 32);
        aoTop.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
        aoTop.addColorStop(1, 'rgba(15, 23, 42, 0)');
        x1.fillStyle = aoTop;
        x1.fillRect(0, 0, 256, 32);

        const aoBot = x1.createLinearGradient(0, 208, 0, 256);
        aoBot.addColorStop(0, 'rgba(15, 23, 42, 0)');
        aoBot.addColorStop(1, 'rgba(15, 23, 42, 0.42)');
        x1.fillStyle = aoBot;
        x1.fillRect(0, 208, 256, 48);

        // Lower stone dado trim band
        x1.fillStyle = 'rgba(30, 41, 59, 0.18)';
        x1.fillRect(0, 232, 256, 24);
        x1.fillStyle = 'rgba(255, 255, 255, 0.12)';
        x1.fillRect(0, 230, 256, 2);

        // Floor cornices, recessed dark architectural glass, aluminum mullions & realistic sills
        for (let y = 14; y < 228; y += 52) {
            x1.fillStyle = 'rgba(0,0,0,0.34)';
            x1.fillRect(0, y - 9, 256, 6);
            x1.fillStyle = 'rgba(255,255,255,0.09)';
            x1.fillRect(0, y - 3, 256, 2);

            for (let x = 14; x < 240; x += 48) {
                // Dark anodized aluminum outer frame & deep recess shadow
                x1.fillStyle = '#1e242d';
                x1.fillRect(x - 2, y - 2, 32, 34);
                x1.fillStyle = '#090e17';
                x1.fillRect(x, y, 28, 30);

                // Realistic dark architectural glass gradient + subtle interior blind variation
                const glassGrad = x1.createLinearGradient(x, y, x + 28, y + 30);
                glassGrad.addColorStop(0, 'rgba(56, 78, 102, 0.36)');
                glassGrad.addColorStop(0.5, 'rgba(18, 26, 38, 0.72)');
                glassGrad.addColorStop(1, 'rgba(8, 12, 20, 0.92)');
                x1.fillStyle = glassGrad;
                x1.fillRect(x + 2, y + 2, 24, 26);

                if (Math.random() < 0.38) {
                    x1.fillStyle = 'rgba(148, 163, 184, 0.12)';
                    x1.fillRect(x + 2, y + 2, 24, 7 + Math.random() * 8);
                }

                // Slim dark aluminum mullion divider
                x1.fillStyle = '#252d3a';
                x1.fillRect(x + 13, y, 2, 30);
                x1.fillRect(x, y + 16, 28, 2);
                // Concrete sill & soft drop shadow
                x1.fillStyle = 'rgba(180, 186, 194, 0.32)';
                x1.fillRect(x - 3, y + 30, 34, 3);
                x1.fillStyle = 'rgba(0, 0, 0, 0.38)';
                x1.fillRect(x - 3, y + 33, 34, 4);

                if (Math.random() < 0.48) {
                    x2.fillStyle = Math.random() < 0.75 ? '#f5d08a' : '#93c5fd';
                    x2.fillRect(x + 2, y + 2, 24, 26);
                    x2.fillStyle = '#0b0f17';
                    x2.fillRect(x + 13, y + 2, 2, 26);
                }
            }
        }
        return {
            map: markSharedTex(new THREE.CanvasTexture(c1)),
            emissiveMap: markSharedTex(new THREE.CanvasTexture(c2))
        };
    });
    texCache.set(k, pool);
    return pool;
}

export function makeSkyTex(top, hor) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top);
    g.addColorStop(0.58, hor);
    g.addColorStop(1, hor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 16, 256);
    return new THREE.CanvasTexture(c);
}
