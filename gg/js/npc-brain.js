import { saved, persist } from './storage.js';
import { NPC_QUIPS } from './config.js';

const LOCAL_CHEERS = ['Wah kya drift hai!', 'Mast bike boss!', 'Dhoom macha di!', 'Hero entry!'];
const LOCAL_FLEE = ['Bhaago police!', 'Side hato!', 'Arre bachao!', 'Rasta khali karo!'];
const LOCAL_HORN = ['Haan bhai side de raha!', 'Arre horn kam bajao!', 'Rasta lo pilot!', 'Hato hato!'];
const LOCAL_RAIN = ['Baarish aa gayi!', 'Chai peene chalein?', 'Bheeg gaye yaar!'];
const LOCAL_PAUSE = ['Chai break...', 'Gadi mast hai!', 'Phone check...'];

const brainRuntime = {
    enabled: true,
    provider: 'groq',
    apiKey: '',
    model: '',
    inFlight: false,
    cooldown: 2.0,
    notifiedLive: false,
    lastStatus: 'Groq (.env) / Local AI',
    lastError: null
};

export function initNpcBrain() {
    const cfg = saved.npcBrain || {};
    brainRuntime.enabled = cfg.enabled !== false;
    brainRuntime.provider = cfg.provider || 'groq';
    brainRuntime.apiKey = (cfg.apiKey || '').trim();
    brainRuntime.model = (cfg.model || '').trim();
    brainRuntime.lastStatus = !brainRuntime.enabled
        ? 'Local Street AI'
        : brainRuntime.provider === 'groq'
            ? 'Groq (.env) Ready'
            : (brainRuntime.apiKey ? `${brainRuntime.provider.toUpperCase()} AI Ready` : 'Local Street AI');
}

export function setNpcBrainConfig({ enabled, provider, apiKey, model } = {}) {
    if (enabled !== undefined) brainRuntime.enabled = !!enabled;
    if (provider !== undefined) brainRuntime.provider = provider;
    if (apiKey !== undefined) brainRuntime.apiKey = apiKey.trim();
    if (model !== undefined) brainRuntime.model = model.trim();
    brainRuntime.lastError = null;
    brainRuntime.cooldown = 1.0;

    saved.npcBrain = {
        enabled: brainRuntime.enabled,
        provider: brainRuntime.provider,
        apiKey: brainRuntime.apiKey,
        model: brainRuntime.model
    };
    persist();

    brainRuntime.lastStatus = !brainRuntime.enabled
        ? 'Local Street AI'
        : brainRuntime.provider === 'groq'
            ? 'Groq (.env) Ready'
            : (brainRuntime.apiKey ? `${brainRuntime.provider.toUpperCase()} AI Ready` : 'Local Street AI');
    return getNpcBrainStatus();
}

export function getNpcBrainStatus() {
    return {
        enabled: brainRuntime.enabled,
        provider: brainRuntime.provider,
        hasKey: brainRuntime.provider === 'groq' || !!brainRuntime.apiKey,
        status: brainRuntime.lastStatus,
        error: brainRuntime.lastError
    };
}

function applyDecision(npc, dec, spawnBubble) {
    if (!npc || !dec) return;
    const valid = new Set(['stroll', 'pause', 'hurry', 'cheer', 'flee']);
    if (valid.has(dec.behavior)) npc.brainState = dec.behavior;
    if (typeof dec.speedMult === 'number' && Number.isFinite(dec.speedMult)) {
        npc.brainSpeedMult = Math.max(0, Math.min(1.85, dec.speedMult));
    }
    if (dec.turn) npc.dir *= -1;
    npc.brainTimer = 4.5 + Math.random() * 4.5;
    if (dec.quip && typeof dec.quip === 'string' && spawnBubble && npc.g) {
        const pos = npc.g.position.clone();
        pos.y += 1.95;
        spawnBubble(pos, dec.quip.slice(0, 42), 2.8);
    }
}

async function queryRemoteBrain(npcs, state, spawnBubble) {
    if (brainRuntime.inFlight || !brainRuntime.enabled) return;
    if (brainRuntime.provider !== 'groq' && !brainRuntime.apiKey) return;

    // Pick up to 4 nearest NPCs within 38m of player
    const nearby = [];
    for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const dx = n.g.position.x - state.x;
        const dz = n.g.position.z - state.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 38 * 38) nearby.push({ idx: i, dist: Math.round(Math.sqrt(d2)), n });
    }
    if (!nearby.length) return;
    nearby.sort((a, b) => a.dist - b.dist);
    const batch = nearby.slice(0, 4);

    brainRuntime.inFlight = true;
    brainRuntime.lastStatus = `${brainRuntime.provider.toUpperCase()} Thinking...`;

    const prompt = `You control NPC street pedestrians in an Indian open-world driving game (Delhi).
World state: time=${state.timeMode}, weather=${state.weather}, playerSpeedKmh=${Math.round(Math.abs(state.speedKmh))}, drifting=${!!state.isDrifting}, policeHeat=${state.heat || 0}.
Nearby NPCs: ${JSON.stringify(batch.map(b => ({ id: b.idx, type: b.n.isHoverBot ? 'hover_bot' : b.n.isBot ? 'patrol_bot' : 'civilian', distM: b.dist, state: b.n.brainState || 'stroll' })))}.
Return ONLY a JSON object {"decisions":[{"id":number,"behavior":"stroll"|"pause"|"hurry"|"cheer"|"flee","speedMult":number,"quip":string,"turn":boolean}]}. Keep quip short Hinglish (max 5 words, optional empty string for some).`;

    try {
        let list = [];
        if (brainRuntime.provider === 'groq') {
            const res = await fetch('api/npc-brain.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    world: {
                        timeMode: state.timeMode,
                        weather: state.weather,
                        playerSpeedKmh: Math.round(Math.abs(state.speedKmh)),
                        drifting: !!state.isDrifting,
                        policeHeat: state.heat || 0
                    },
                    npcs: batch.map(b => ({
                        id: b.idx,
                        type: b.n.isHoverBot ? 'hover_bot' : b.n.isBot ? 'patrol_bot' : 'civilian',
                        distM: b.dist,
                        state: b.n.brainState || 'stroll'
                    }))
                })
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (!data.ok) {
                brainRuntime.lastError = data.reason || 'Local fallback';
                brainRuntime.lastStatus = data.fallback ? `Local AI (${data.reason})` : `Fallback (${data.reason})`;
                return;
            }
            list = Array.isArray(data.decisions) ? data.decisions : [];
        } else {
            let jsonText = '';
            if (brainRuntime.provider === 'openai') {
                const res = await fetch('https://api.openai.com/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${brainRuntime.apiKey}`
                    },
                    body: JSON.stringify({
                        model: brainRuntime.model || 'gpt-4o-mini',
                        response_format: { type: 'json_object' },
                        messages: [{ role: 'user', content: prompt }],
                        temperature: 0.7,
                        max_tokens: 260
                    })
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                jsonText = data?.choices?.[0]?.message?.content || '';
            } else {
                const model = brainRuntime.model || 'gemini-2.0-flash';
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(brainRuntime.apiKey)}`;
                const res = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: prompt }] }],
                        generationConfig: {
                            responseMimeType: 'application/json',
                            temperature: 0.7,
                            maxOutputTokens: 280
                        }
                    })
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                jsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            }
            const parsed = JSON.parse(jsonText);
            list = Array.isArray(parsed) ? parsed : (parsed?.decisions || []);
        }

        list.forEach(dec => {
            const target = npcs[dec.id];
            if (target) applyDecision(target, dec, spawnBubble);
        });
        brainRuntime.lastError = null;
        brainRuntime.lastStatus = `${brainRuntime.provider.toUpperCase()} AI Active`;
        const badge = document.getElementById('npcBrainStatus');
        if (badge) badge.textContent = brainRuntime.lastStatus;
        if (!brainRuntime.notifiedLive) {
            brainRuntime.notifiedLive = true;
            console.info(`[NPC Brain] Connected via ${brainRuntime.provider.toUpperCase()} (${list.length} NPCs directed)`);
        }
    } catch (err) {
        brainRuntime.lastError = err?.message || 'API error';
        brainRuntime.lastStatus = `Fallback (${brainRuntime.lastError})`;
    } finally {
        brainRuntime.inFlight = false;
    }
}

/**
 * Updates autonomous NPC behaviors every frame (zero-cost local brain + optional rate-limited LLM API director).
 */
export function updateNpcBrains(npcs, dt, state, spawnBubble) {
    for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (n.brainTimer === undefined) {
            n.brainState = 'stroll';
            n.brainSpeedMult = 1.0;
            n.brainTimer = 2 + Math.random() * 6;
        }
        n.brainTimer -= dt;

        const dx = n.g.position.x - state.x;
        const dz = n.g.position.z - state.z;
        const d2 = dx * dx + dz * dz;

        if (state.started && !state.inGarage && d2 < 16 * 16) {
            if ((state.heat || 0) >= 1 && n.brainState !== 'flee') {
                n.brainState = 'flee';
                n.brainSpeedMult = 1.65;
                n.brainTimer = 3.5;
                if (Math.random() < 0.25 && spawnBubble) {
                    const p = n.g.position.clone(); p.y += 1.9;
                    spawnBubble(p, LOCAL_FLEE[i % LOCAL_FLEE.length], 2.0);
                }
            } else if (state.isDrifting && n.brainState !== 'cheer' && Math.random() < 0.03) {
                n.brainState = 'cheer';
                n.brainSpeedMult = 0.0;
                n.brainTimer = 3.0;
                if (spawnBubble) {
                    const p = n.g.position.clone(); p.y += 1.9;
                    spawnBubble(p, LOCAL_CHEERS[i % LOCAL_CHEERS.length], 2.2);
                }
            } else if (Math.abs(state.speedKmh) > 85 && d2 < 8.5 * 8.5 && n.brainState !== 'flee') {
                // Step back reasonably if a supercar/bike blasts right past the curb
                n.brainState = 'flee';
                n.brainSpeedMult = 1.45;
                n.brainTimer = 2.0;
            }
        }

        if (n.brainTimer <= 0) {
            const roll = Math.random();
            if (state.weather === 'monsoon' && roll < 0.55) {
                n.brainState = 'hurry';
                n.brainSpeedMult = 1.4;
                n.brainTimer = 3.5 + Math.random() * 3.0;
                if (d2 < 20 * 20 && Math.random() < 0.16 && spawnBubble) {
                    const p = n.g.position.clone(); p.y += 1.9;
                    spawnBubble(p, LOCAL_RAIN[i % LOCAL_RAIN.length], 2.0);
                }
            } else if (roll < 0.18) {
                n.brainState = 'pause';
                n.brainSpeedMult = 0.0;
                n.brainTimer = 2.2 + Math.random() * 2.5;
                if (d2 < 20 * 20 && Math.random() < 0.22 && spawnBubble) {
                    const p = n.g.position.clone(); p.y += 1.9;
                    spawnBubble(p, LOCAL_PAUSE[i % LOCAL_PAUSE.length], 1.8);
                }
            } else if (roll < 0.34) {
                n.brainState = 'hurry';
                n.brainSpeedMult = 1.35;
                n.brainTimer = 3.0 + Math.random() * 3.5;
            } else {
                n.brainState = 'stroll';
                n.brainSpeedMult = 0.9 + Math.random() * 0.22;
                n.brainTimer = 4.0 + Math.random() * 5.0;
                if (roll > 0.92 && d2 < 18 * 18 && spawnBubble) {
                    const p = n.g.position.clone(); p.y += 1.9;
                    spawnBubble(p, NPC_QUIPS[i % NPC_QUIPS.length], 1.8);
                }
            }
        }
    }

    if (brainRuntime.enabled && (brainRuntime.provider === 'groq' || brainRuntime.apiKey) && state.started && !state.inGarage) {
        brainRuntime.cooldown -= dt;
        if (brainRuntime.cooldown <= 0) {
            brainRuntime.cooldown = 8.0;
            queryRemoteBrain(npcs, state, spawnBubble);
        }
    }
}

/**
 * Immediate, reasonable NPC reaction when the player honks nearby (H key).
 */
export function triggerNpcBrainHorn(npcs, state, spawnBubble) {
    if (!npcs) return;
    let bubbled = 0;
    for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const dx = n.g.position.x - state.x;
        const dz = n.g.position.z - state.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 17 * 17) {
            if (d2 < 9 * 9) {
                n.brainState = 'flee';
                n.brainSpeedMult = 1.45;
                n.brainTimer = 2.4;
            } else {
                n.brainState = 'cheer';
                n.brainSpeedMult = 0.0;
                n.brainTimer = 2.2;
            }
            if (bubbled < 2 && spawnBubble) {
                bubbled++;
                const p = n.g.position.clone(); p.y += 1.95;
                spawnBubble(p, LOCAL_HORN[i % LOCAL_HORN.length], 2.0);
            }
        }
    }
}

if (typeof window !== 'undefined') {
    window.npcBrain = {
        setConfig: setNpcBrainConfig,
        getStatus: getNpcBrainStatus
    };
}
