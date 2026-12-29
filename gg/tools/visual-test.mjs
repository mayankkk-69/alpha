/**
 * Automated Headless Chrome Visual Regression & GPU Metrics Runner (zero external npm deps).
 * Uses Node.js built-in WebSocket + fetch against an isolated headless Chrome instance.
 *
 * Usage:
 *   node tools/visual-test.mjs <tag> [outDir]
 * Example:
 *   node tools/visual-test.mjs baseline
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const TAG = process.argv[2] || 'phase';
const OUT_DIR = process.argv[3] || path.join(os.tmpdir(), 'galli-vr', TAG);
const TARGET_URL = process.env.GALLI_URL || 'http://localhost/alpha/gg/';
const CHROME_PATH = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].find(p => fs.existsSync(p));

if (!CHROME_PATH) {
    console.error('No Chrome or Edge executable found.');
    process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'galli-chrome-'));

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

async function createCDP(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
        ws.addEventListener('open', res, { once: true });
        ws.addEventListener('error', rej, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    const consoleErrors = [];

    ws.addEventListener('message', ev => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) {
            const { res, rej } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) rej(new Error(msg.error.message));
            else res(msg.result);
        } else if (msg.method === 'Runtime.exceptionThrown') {
            consoleErrors.push(msg.params.exceptionDetails?.text || 'Runtime exception');
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
            consoleErrors.push(msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
        }
    });

    function send(method, params = {}) {
        const id = ++msgId;
        return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
        });
    }

    async function evalJS(expression) {
        const out = await send('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true
        });
        if (out.exceptionDetails) {
            throw new Error(out.exceptionDetails.text || 'Eval exception');
        }
        return out.result?.value;
    }

    async function screenshot(name) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        const filePath = path.join(OUT_DIR, `${name}.png`);
        fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
        return filePath;
    }

    function close() {
        ws.close();
    }

    return { send, evalJS, screenshot, consoleErrors, close };
}

async function main() {
    const port = 9330 + Math.floor(Math.random() * 400);
    const chrome = spawn(CHROME_PATH, [
        '--headless=new',
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${userDataDir}`,
        '--window-size=1280,720',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--use-angle=swiftshader-webgl',
        '--enable-unsafe-swiftshader',
        '--no-first-run',
        '--no-default-browser-check',
        TARGET_URL
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    let cdp = null;
    try {
        // Wait for DevTools HTTP endpoint
        let pageTarget = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            try {
                const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
                pageTarget = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
                if (pageTarget) break;
            } catch {}
        }
        if (!pageTarget) throw new Error('Timed out waiting for headless Chrome DevTools.');

        cdp = await createCDP(pageTarget.webSocketDebuggerUrl);
        await cdp.send('Page.enable');
        await cdp.send('Runtime.enable');

        // Wait for game canvas & UI
        for (let i = 0; i < 40; i++) {
            const ready = await cdp.evalJS(`!!document.querySelector('#canvasWrap canvas') && !!document.getElementById('btnPlay')`);
            if (ready) break;
            await sleep(250);
        }
        await sleep(1400);

        // Start game & open Perf Monitor (P)
        await cdp.evalJS(`
            document.getElementById('btnPlay').click();
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p' }));
        `);
        await sleep(1200);

        const hasVR = await cdp.evalJS(`!!window.__GALLI_VR__`);
        const report = { tag: TAG, url: TARGET_URL, hasVR, presets: {}, errors: [] };

        if (hasVR) {
            const shots = [
                'main_road',
                'roundabout',
                'garage',
                'chai_stall',
                'night_street',
                'monsoon_road',
                'vehicle_drift',
                'nitro_activation'
            ];
            for (const s of shots) {
                const stats = await cdp.evalJS(`window.__GALLI_VR__.capturePreset('${s}')`);
                await sleep(450);
                const livePerf = await cdp.evalJS(`window.__GALLI_VR__.readStats()`);
                const file = await cdp.screenshot(s);
                report.presets[s] = { ...stats, ...livePerf, file };
            }
        } else {
            // Untouched baseline capture using standard HUD buttons/keys
            const readDomPerf = () => cdp.evalJS(`(() => {
                const rows = [...document.querySelectorAll('#perfBody > div')];
                const out = {};
                for (const r of rows) {
                    const spans = r.querySelectorAll('span');
                    if (spans.length === 2) out[spans[0].textContent.trim()] = spans[1].textContent.trim();
                }
                return out;
            })()`);

            report.presets.main_road = { perf: await readDomPerf(), file: await cdp.screenshot('01_main_road') };

            // Night mode (Day -> Sunset -> Night)
            await cdp.evalJS(`document.getElementById('btnTime').click(); document.getElementById('btnTime').click();`);
            await sleep(900);
            report.presets.night_street = { perf: await readDomPerf(), file: await cdp.screenshot('02_night_street') };

            // Back to Day + Monsoon
            await cdp.evalJS(`document.getElementById('btnTime').click(); document.getElementById('btnWeather').click();`);
            await sleep(900);
            report.presets.monsoon_road = { perf: await readDomPerf(), file: await cdp.screenshot('03_monsoon_road') };

            // Clear weather + Garage
            await cdp.evalJS(`document.getElementById('btnWeather').click(); document.getElementById('btnGarage').click();`);
            await sleep(900);
            report.presets.garage = { perf: await readDomPerf(), file: await cdp.screenshot('04_garage') };
        }

        report.errors = cdp.consoleErrors;
        const jsonPath = path.join(OUT_DIR, 'report.json');
        fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
        console.log(JSON.stringify(report, null, 2));
    } finally {
        try { cdp?.close(); } catch {}
        try { chrome.kill('SIGKILL'); } catch {}
        try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
