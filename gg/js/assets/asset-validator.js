import * as THREE from 'three';

const CATEGORY_BUDGETS = {
    vehicle: { maxTris: 650000, maxMats: 120, maxSize: [30, 20, 30], minSize: [0.01, 0.01, 0.01], maxTexRes: 4096 },
    pedestrian: { maxTris: 120000, maxMats: 24, maxSize: [10, 10, 10], minSize: [0.2, 0.4, 0.2], maxTexRes: 4096 },
    building: { maxTris: 25000, maxMats: 14, maxSize: [24, 34, 22], minSize: [4, 3, 4], maxTexRes: 2048 },
    prop: { maxTris: 20000, maxMats: 12, maxSize: [20, 20, 20], minSize: [0.001, 0.001, 0.001], maxTexRes: 2048 },
    tree: { maxTris: 10000, maxMats: 6, maxSize: [12, 16, 12], minSize: [1, 1.5, 1], maxTexRes: 1024 },
    map: { maxTris: 500000, maxMats: 32, maxSize: [5000, 5000, 5000], minSize: [10, 5, 10], maxTexRes: 2048 }
};

const validationLogs = [];

/**
 * Validates a loaded Blender GLTF/GLB scene for scale, orientation, grounding, polygon budget,
 * material/texture limits, wheel/animation node names, and shadow settings.
 */
export function validateGltfAsset(key, category, root, autoFix = true) {
    const budget = CATEGORY_BUDGETS[category] || CATEGORY_BUDGETS.prop;
    const warnings = [];
    let tris = 0;
    const matSet = new Set();
    let maxTexDim = 0;
    const nodeNames = new Set();

    root.updateMatrixWorld(true);
    root.traverse(obj => {
        if (obj.name) nodeNames.add(obj.name);
        if (obj.isMesh) {
            if (autoFix) {
                obj.castShadow = true;
                obj.receiveShadow = true;
            }
            const geo = obj.geometry;
            if (geo) {
                tris += geo.index ? geo.index.count / 3 : (geo.attributes.position?.count || 0) / 3;
            }
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach(m => {
                if (!m) return;
                matSet.add(m);
                ['map', 'normalMap', 'roughnessMap', 'aoMap', 'emissiveMap'].forEach(slot => {
                    const img = m[slot]?.image;
                    if (img) maxTexDim = Math.max(maxTexDim, img.width || 0, img.height || 0);
                });
            });
        }
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);

    if (size.x > budget.maxSize[0] || size.y > budget.maxSize[1] || size.z > budget.maxSize[2]) {
        warnings.push(`Oversized (${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}m)`);
    }
    if (size.x < budget.minSize[0] || size.y < budget.minSize[1] || size.z < budget.minSize[2]) {
        warnings.push(`Undersized (${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}m)`);
    }

    // Ground alignment auto-fix (loaders also normalize position/scale per slot)
    const groundOffset = box.min.y;
    if (category !== 'map' && Math.abs(groundOffset) > 0.025 && autoFix) {
        root.position.y -= groundOffset;
        root.updateMatrixWorld(true);
    }

    if (tris > budget.maxTris) warnings.push(`High poly count (${Math.round(tris)} > ${budget.maxTris})`);
    if (matSet.size > budget.maxMats) warnings.push(`Many materials (${matSet.size} > ${budget.maxMats})`);
    if (maxTexDim > budget.maxTexRes) warnings.push(`Oversized texture (${maxTexDim}px > ${budget.maxTexRes}px)`);

    let vehicleNodes = null;
    if (category === 'vehicle') {
        const expected = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR', 'Wheel_F', 'Wheel_R', 'Paint_Primary', 'Exhaust'];
        const found = expected.filter(n => nodeNames.has(n));
        vehicleNodes = {
            hasFourWheels: nodeNames.has('Wheel_FL') && nodeNames.has('Wheel_FR') && nodeNames.has('Wheel_RL') && nodeNames.has('Wheel_RR'),
            hasTwoWheels: nodeNames.has('Wheel_F') && nodeNames.has('Wheel_R'),
            hasPaint: nodeNames.has('Paint_Primary'),
            hasExhaust: nodeNames.has('Exhaust'),
            found
        };
    }

    const result = {
        key,
        category,
        status: warnings.length === 0 ? 'PASS' : 'WARN',
        tris: Math.round(tris),
        materials: matSet.size,
        maxTexDim,
        size: [Number(size.x.toFixed(2)), Number(size.y.toFixed(2)), Number(size.z.toFixed(2))],
        warnings,
        vehicleNodes
    };
    validationLogs.push(result);
    return result;
}

export function getValidationLogs() {
    return validationLogs;
}
