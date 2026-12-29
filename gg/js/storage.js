const SAVE_KEY = 'galli_rush_3d_edition_v3';

export const saved = {
    stateId: 'dl',
    vehIndex: 0,
    charId: 'rider',
    timeMode: 'day',
    weather: 'clear',
    satEnabled: true,
    cash: 650,
    ownedPaints: { auto: [0], scooter: [0], toto: [0], car: [0], bike: [0] },
    paintChoice: { auto: 0, scooter: 0, toto: 0, car: 0, bike: 0 },
    variantChoice: { auto: 0, scooter: 0, toto: 0, car: 0, bike: 0 },
    upgrades: {
        auto: { eng: 0, tire: 0, brk: 0, nos: 0 },
        scooter: { eng: 0, tire: 0, brk: 0, nos: 0 },
        toto: { eng: 0, tire: 0, brk: 0, nos: 0 },
        car: { eng: 0, tire: 0, brk: 0, nos: 0 },
        bike: { eng: 0, tire: 0, brk: 0, nos: 0 }
    },
    ownedHorns: [0],
    hornChoice: 0,
    ownedGlows: ['off'],
    glowChoice: 'off',
    npcBrain: { enabled: true, provider: 'groq', apiKey: '', model: '' },
    bestTimes: {}
};

try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
        const parsed = JSON.parse(raw);
        Object.assign(saved, parsed);
    }
} catch (e) {}

export function persist() {
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    } catch (e) {}
}
