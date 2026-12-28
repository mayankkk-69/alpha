<?php
$gameTitle = 'Galli Rush 3D — Open-World Delhi & Indian Cities';
$delhiCenter = [
    'lat' => 28.6315, // Connaught Place, New Delhi
    'lon' => 77.2167,
    'zoom' => 17
];
?><!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title><?= htmlspecialchars($gameTitle) ?></title>
    <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🛺</text></svg>">
    <link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:ital,wght@0,500;0,600;0,700;1,700&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="css/styles.css">
    <script type="importmap">
    {
        "imports": {
            "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
            "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/",
            "three.quarks": "https://esm.sh/three.quarks@0.17.0?external=three",
            "tweakpane": "https://cdn.jsdelivr.net/npm/tweakpane@4/dist/tweakpane.min.js"
        }
    }
    </script>
    <script>
        window.GALLI_CONFIG = {
            tileProxyUrl: 'api/tile.php',
            delhiCenter: <?= json_encode($delhiCenter) ?>
        };
    </script>
</head>
<body>

<div id="canvasWrap"></div>
<div id="speedLines"></div>
<div id="bubbleLayer"></div>
<div id="flashOverlay"></div>

<!-- ==================== LIVE IN-GAME HUD ==================== -->
<div id="hud" class="hidden fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-2.5 sm:p-3.5">
    <!-- Top Row -->
    <div class="flex justify-between items-start gap-2">
        <!-- Top-Left: State Badge, Cash Pill, Heat Stars -->
        <div class="flex flex-col gap-1.5 pointer-events-auto">
            <div class="flex flex-wrap items-center gap-1.5">
                <button id="hudStateBtn" class="tool-pill rounded-xl px-2.5 py-1.5 flex items-center gap-1.5">
                    <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                    <span id="hudStateLabel" class="font-hud text-[11px] sm:text-xs font-bold tracking-wider text-amber-300 uppercase">DL • NH-44</span>
                    <span class="text-[9px] text-slate-300">▾</span>
                </button>
                <div class="glass rounded-xl px-2.5 py-1.5 flex items-center gap-1 border-emerald-400/35">
                    <span class="text-emerald-300 font-bold text-xs">₹</span>
                    <span id="hudCash" class="font-hud text-xs sm:text-sm font-bold text-emerald-300">650</span>
                </div>
                <div id="hudHeatWrap" class="hidden glass rounded-xl px-2.5 py-1 flex items-center gap-1 border-rose-500/60">
                    <span id="hudHeatStars" class="text-xs tracking-wider star-pulse text-amber-400">★</span>
                    <span id="hudHeatLabel" class="font-hud text-[10px] font-bold text-rose-300">EVADE</span>
                </div>
            </div>
        </div>

        <!-- Top-Center: Contextual Mission / Chase Pill -->
        <div id="missionPill" class="hidden glass border-amber-400/60 rounded-2xl px-3.5 py-1.5 flex items-center gap-3 shadow-xl">
            <span id="mPillIcon" class="text-sm">🏁</span>
            <div class="flex flex-col">
                <div class="flex items-center gap-2 leading-none">
                    <span id="mPillTitle" class="font-hud text-[11px] font-bold text-amber-300 uppercase tracking-wider">RACE</span>
                    <span id="mPillTimer" class="font-hud text-xs font-bold text-white">00.0s</span>
                </div>
                <div id="mChaiBarWrap" class="hidden w-28 h-1.5 bg-white/15 rounded-full overflow-hidden mt-1">
                    <div id="mChaiBar" class="h-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400 transition-all" style="width:100%"></div>
                </div>
            </div>
            <span id="mPillStat" class="font-hud text-xs font-bold text-cyan-300">1/6</span>
            <button id="btnAbortMission" class="pointer-events-auto text-[10px] text-slate-400 hover:text-rose-300 font-bold pl-1" title="Cancel Mission">✕</button>
        </div>

        <!-- Top-Right: Sleek Compact Toolbar -->
        <div class="flex flex-wrap justify-end items-center gap-1 pointer-events-auto">
            <button id="btnMap" class="tool-pill rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-cyan-200" title="Switch Map (City / Sea Keep Island)">🏝️ <span class="hidden sm:inline">MAP 2</span></button>
            <button id="btnSat" class="tool-pill active rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-emerald-300" title="Toggle Delhi Satellite Map (S+M)">🛰️ <span class="hidden sm:inline">SAT</span></button>
            <button id="btnMissions" class="tool-pill rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-amber-300" title="Missions (E)">🏁 <span class="hidden sm:inline">E</span></button>
            <button id="btnGarage" class="tool-pill rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-cyan-300" title="Garage (G)">🔧 <span class="hidden sm:inline">G</span></button>
            <button id="btnTime" class="tool-pill rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-amber-200" title="Day / Sunset / Night (L)"><span id="timeIcon">☀️</span></button>
            <button id="btnWeather" class="tool-pill rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-sky-300" title="Clear / Monsoon (M)"><span id="weatherIcon">🌤️</span></button>
            <button id="btnCam" class="tool-pill rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-slate-200" title="Camera (C)"><span id="camLabel">C</span></button>
            <button id="btnRadio" class="tool-pill rounded-xl px-2 py-1.5 font-hud text-[10px] sm:text-[11px] font-bold text-emerald-300" title="Radio (R)"><span id="radioIcon">🔇</span></button>
            <button id="btnHelp" class="tool-pill rounded-xl w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center font-hud text-xs font-bold text-slate-200" title="Controls (?)">?</button>
        </div>
    </div>

    <!-- Center Toasts -->
    <div id="toastWrap" class="fixed top-16 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none z-30"></div>

    <!-- Bottom Row -->
    <div class="flex justify-between items-end gap-2">
        <!-- Bottom-Left: DPR-Scaled Circular GTA Mini-Map Radar -->
        <div class="relative rounded-full p-1 glass border-amber-400/35 shadow-2xl">
            <canvas id="radarCanvas" class="w-[108px] h-[108px] sm:w-[144px] sm:h-[144px] rounded-full block bg-slate-950/90"></canvas>
            <div class="absolute top-1.5 left-1/2 -translate-x-1/2 px-1.5 rounded bg-black/75 text-[8px] font-hud font-bold text-amber-300 tracking-widest">N</div>
            <div id="satBadge" class="hidden absolute bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 rounded bg-emerald-950/85 border border-emerald-400/40 text-[7px] font-hud font-bold text-emerald-300 tracking-wider whitespace-nowrap">DELHI SAT</div>
        </div>

        <!-- Bottom-Center: Minimalist 5-Vehicle Quick-Switch Dock -->
        <div id="vehDock" class="hidden sm:flex glass rounded-2xl p-1 gap-1 pointer-events-auto mb-0.5"></div>

        <!-- Mobile Touch Controls -->
        <div id="touchControls" class="flex sm:hidden items-end gap-1.5 pointer-events-auto pb-0.5">
            <div class="flex gap-1">
                <button id="tLeft" class="touch-btn w-11 h-11 rounded-2xl flex items-center justify-center text-base font-bold text-white">◀</button>
                <button id="tRight" class="touch-btn w-11 h-11 rounded-2xl flex items-center justify-center text-base font-bold text-white">▶</button>
            </div>
            <div class="flex flex-col gap-1">
                <div class="flex gap-1">
                    <button id="tNitro" class="touch-btn h-8 px-2.5 rounded-xl text-[10px] font-hud font-bold text-cyan-300 border-cyan-400/50">NOS</button>
                    <button id="tHorn" class="touch-btn h-8 px-2 rounded-xl text-[10px] font-hud font-bold text-amber-300 border-amber-400/50">📢</button>
                </div>
                <div class="flex gap-1">
                    <button id="tBrake" class="touch-btn h-9 px-2.5 rounded-xl text-[10px] font-hud font-bold text-rose-300 border-rose-400/50">BRK</button>
                    <button id="tGas" class="touch-btn h-9 px-3 rounded-xl text-[10px] font-hud font-bold text-emerald-300 border-emerald-400/50">GAS</button>
                </div>
            </div>
        </div>

        <!-- Bottom-Right: Circular SVG Speedometer + Curved Nitro Arc -->
        <div class="glass rounded-3xl p-2 sm:p-2.5 shadow-2xl border-white/15 flex flex-col items-center w-[150px] sm:w-[190px]">
            <div class="relative w-full aspect-[1.22/1] flex items-center justify-center">
                <svg viewBox="0 0 200 156" class="w-full h-full overflow-visible">
                    <defs>
                        <linearGradient id="speedGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                            <stop offset="0%" stop-color="#22c55e" />
                            <stop offset="65%" stop-color="#f59e0b" />
                            <stop offset="100%" stop-color="#ef4444" />
                        </linearGradient>
                    </defs>
                    <path d="M 18 134 A 91 91 0 1 1 182 134" fill="none" stroke="rgba(56,189,248,0.14)" stroke-width="5" stroke-linecap="round" />
                    <path id="nitroArc" d="M 18 134 A 91 91 0 1 1 182 134" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" stroke-dasharray="382" stroke-dashoffset="0" />
                    <path d="M 30 130 A 77 77 0 1 1 170 130" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="13" stroke-linecap="round" />
                    <path id="speedArc" d="M 30 130 A 77 77 0 1 1 170 130" fill="none" stroke="url(#speedGrad)" stroke-width="13" stroke-linecap="round" stroke-dasharray="324" stroke-dashoffset="324" />
                    <g id="speedTicks" stroke="rgba(255,255,255,0.42)" stroke-width="2"></g>
                    <g id="speedNeedle" transform="rotate(-122 100 100)">
                        <line x1="100" y1="100" x2="100" y2="38" stroke="#f8fafc" stroke-width="3" stroke-linecap="round" />
                        <circle cx="100" cy="100" r="6.5" fill="#f59e0b" stroke="#0f172a" stroke-width="2" />
                    </g>
                </svg>
                <div class="absolute bottom-0 inset-x-0 flex flex-col items-center">
                    <div id="hudSpeed" class="font-hud text-3xl sm:text-4xl font-bold leading-none text-white">0</div>
                    <div class="flex items-center gap-1.5 mt-0.5">
                        <span class="text-[8px] font-bold tracking-widest text-slate-300">KM/H</span>
                        <span id="hudGear" class="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-[10px] font-hud font-bold text-amber-300 leading-none">N</span>
                        <span id="hudDriftBadge" class="hidden px-1.5 py-0.5 rounded bg-amber-400/30 border border-amber-300 text-[8px] font-hud font-bold text-amber-200 leading-none animate-pulse">DRIFT</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>

<!-- ==================== MINIMALIST START OVERLAY ==================== -->
<div id="startScreen" class="fixed inset-0 z-30 flex items-center justify-center p-4 pointer-events-none">
    <div class="glass-strong pointer-events-auto w-full max-w-md rounded-3xl p-5 sm:p-6 shadow-2xl">
        <div class="text-center mb-4">
            <div class="inline-block px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-bold tracking-widest uppercase mb-1.5">
                Open-World Indian City • Real Delhi Satellite
            </div>
            <h1 class="font-hud text-4xl sm:text-5xl font-bold italic tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-orange-500 leading-none">
                GALLI RUSH 3D
            </h1>
        </div>

        <button id="btnOpenStates" class="w-full mb-3.5 p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-amber-400/40 flex items-center justify-between transition">
            <div class="flex items-center gap-2.5 text-left">
                <div id="menuStateIcon" class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-lg">🏙️</div>
                <div>
                    <div id="menuStateTitle" class="font-hud text-sm sm:text-base font-bold text-white leading-tight">Delhi • NH-44</div>
                    <div id="menuStateSub" class="text-[10px] text-slate-300">2 Maps • Delhi Satellite &amp; Sea Keep GLB</div>
                </div>
            </div>
            <span class="px-2 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-[10px] font-bold">Change ▾</span>
        </button>

        <div class="mb-2.5">
            <div class="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1">Main Character</div>
            <div class="grid grid-cols-6 gap-1" id="startCharGrid"></div>
        </div>

        <div class="grid grid-cols-5 gap-1.5 mb-4" id="startVehGrid"></div>

        <button id="btnPlay" class="btn-play w-full py-3 rounded-2xl font-hud text-xl font-bold tracking-wider text-white uppercase">
            PLAY
        </button>
    </div>
</div>

<!-- ==================== LIVE 3D GARAGE DRAWER [G] ==================== -->
<div id="garageDrawer" class="hidden fixed top-14 right-3 bottom-24 z-40 w-[290px] sm:w-[320px] glass-strong rounded-3xl p-4 flex flex-col shadow-2xl pointer-events-auto">
    <div class="flex items-center justify-between mb-2">
        <div>
            <h2 class="font-hud text-lg font-bold text-cyan-300 leading-none">🔧 GARAGE</h2>
            <div id="garVehName" class="text-[10px] text-slate-300 mt-0.5">Auto-Rickshaw</div>
        </div>
        <button id="btnCloseGarage" class="w-7 h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold">✕</button>
    </div>
    <div class="custom-scroll flex-1 overflow-y-auto pr-1 space-y-3">
        <div>
            <div class="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Main Character</div>
            <div id="garChars" class="grid grid-cols-3 gap-1.5"></div>
        </div>
        <div id="garVariantsWrap" class="hidden">
            <div class="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Model Variant</div>
            <div id="garVariants" class="grid grid-cols-2 gap-1.5"></div>
        </div>
        <div>
            <div class="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Paint Livery</div>
            <div id="garPaints" class="grid grid-cols-4 gap-1.5"></div>
        </div>
        <div>
            <div class="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Performance (Lv 0–3)</div>
            <div id="garUpgrades" class="space-y-1.5"></div>
        </div>
        <div>
            <div class="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Horn Pack [H]</div>
            <div id="garHorns" class="grid grid-cols-3 gap-1.5"></div>
        </div>
        <div>
            <div class="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Night Underglow (₹250)</div>
            <div id="garGlows" class="grid grid-cols-5 gap-1.5"></div>
        </div>
        <button id="btnResprayCooldown" class="hidden w-full py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-hud text-xs font-bold">Clear Police Heat (Free)</button>
    </div>
</div>

<!-- ==================== MISSIONS HUB MODAL [E] ==================== -->
<div id="missionsModal" class="hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="glass-strong w-full max-w-lg rounded-3xl p-5 shadow-2xl">
        <div class="flex items-center justify-between mb-3">
            <h2 class="font-hud text-2xl font-bold text-amber-300">🏁 Missions &amp; Races</h2>
            <button id="btnCloseMissions" class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold">✕</button>
        </div>
        <div class="space-y-2.5 text-xs">
            <div class="glass rounded-2xl p-3 border-amber-400/30">
                <div class="font-hud font-bold text-sm text-white mb-1.5">Street Races (vs 2 AI Rivals)</div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    <button data-race="0" class="btnStartRace py-2 px-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 font-hud font-bold text-amber-200">Roundabout Dash<br><span class="text-[9px] text-emerald-300">₹600–₹900</span></button>
                    <button data-race="1" class="btnStartRace py-2 px-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 font-hud font-bold text-amber-200">NH Express Sprint<br><span class="text-[9px] text-emerald-300">₹800–₹1150</span></button>
                    <button data-race="2" class="btnStartRace py-2 px-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 font-hud font-bold text-amber-200">Bazaar Drift Loop<br><span class="text-[9px] text-emerald-300">₹1000–₹1400</span></button>
                </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button id="btnStartTrial" class="glass rounded-2xl p-3 border-cyan-400/40 hover:bg-cyan-500/15 text-left transition">
                    <div class="font-hud font-bold text-sm text-cyan-300">⏱️ Time Trial</div>
                    <div class="text-[11px] text-slate-300 mt-0.5">Solo sprint through 6 gates. Beat Gold/Silver/Bronze par!</div>
                    <div class="text-[10px] font-bold text-emerald-300 mt-1">Reward: ₹350–₹1,000</div>
                </button>
                <button id="btnStartChai" class="glass rounded-2xl p-3 border-orange-400/40 hover:bg-orange-500/15 text-left transition">
                    <div class="font-hud font-bold text-sm text-orange-300">☕ Garam Chai Express</div>
                    <div class="text-[11px] text-slate-300 mt-0.5">Deliver hot chai to 4 stops before it cools down!</div>
                    <div class="text-[10px] font-bold text-emerald-300 mt-1">Reward: ₹400–₹1,200</div>
                </button>
            </div>
        </div>
    </div>
</div>

<!-- ==================== STATES / UT MODAL ==================== -->
<div id="stateModal" class="hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="glass-strong w-full max-w-2xl max-h-[82vh] rounded-3xl p-5 flex flex-col shadow-2xl">
        <div class="flex items-center justify-between mb-3">
            <div>
                <h2 class="font-hud text-xl sm:text-2xl font-bold text-amber-300 leading-none">Select Map</h2>
                <p class="text-[11px] text-slate-300 mt-0.5">Delhi Satellite City &amp; Sea Keep Island (3D GLB)</p>
            </div>
            <button id="btnCloseStates" class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold">✕</button>
        </div>
        <input id="stateSearch" type="text" placeholder="Search state, UT, plate or highway..."
               class="w-full px-3.5 py-2 mb-3 rounded-xl bg-slate-900/90 border border-white/15 focus:border-amber-400 outline-none text-sm text-white placeholder-slate-400" />
        <div id="stateList" class="custom-scroll flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1"></div>
    </div>
</div>

<!-- ==================== CONTROLS MODAL [?] ==================== -->
<div id="helpModal" class="hidden fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="glass-strong w-full max-w-sm rounded-3xl p-5 shadow-2xl">
        <div class="flex items-center justify-between mb-3">
            <h2 class="font-hud text-xl font-bold text-amber-300">Controls</h2>
            <button id="btnCloseHelp" class="w-7 h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold">✕</button>
        </div>
        <div class="space-y-1 text-xs text-slate-200 mb-4">
            <div class="flex justify-between py-1 border-b border-white/10"><span>Drive / Steer / Rev</span><kbd class="text-amber-300 font-mono">WASD / Arrows</kbd></div>
            <div class="flex justify-between py-1 border-b border-white/10"><span>Brake / Drift</span><kbd class="text-rose-300 font-mono">SPACE</kbd></div>
            <div class="flex justify-between py-1 border-b border-white/10"><span>Nitro Boost</span><kbd class="text-cyan-300 font-mono">SHIFT</kbd></div>
            <div class="flex justify-between py-1 border-b border-white/10"><span>Horn / Shockwave</span><kbd class="text-amber-300 font-mono">H</kbd></div>
            <div class="flex justify-between py-1 border-b border-white/10"><span>Missions / Garage</span><kbd class="text-cyan-300 font-mono">E / G</kbd></div>
            <div class="flex justify-between py-1 border-b border-white/10"><span>Time / Weather / Cam</span><kbd class="text-cyan-300 font-mono">L / M / C</kbd></div>
            <div class="flex justify-between py-1 border-b border-white/10"><span>Radio / Vehicles</span><kbd class="text-emerald-300 font-mono">R / 1–5</kbd></div>
            <div class="flex justify-between py-1"><span>Satellite Toggle</span><kbd class="text-emerald-300 font-mono">SAT Button</kbd></div>
        </div>
        <div class="glass rounded-2xl p-3 mb-3 border border-cyan-400/25 space-y-2">
            <div class="flex items-center justify-between">
                <span class="font-hud text-xs font-bold text-cyan-300">🧠 AI NPC Brain</span>
                <span id="npcBrainStatus" class="text-[10px] font-bold text-emerald-300">Local Street AI</span>
            </div>
            <div class="flex gap-1.5">
                <select id="npcBrainProvider" class="px-2 py-1.5 rounded-lg bg-slate-900/90 border border-white/15 text-[11px] text-white outline-none">
                    <option value="groq">Groq (.env)</option>
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                </select>
                <input id="npcBrainKey" type="password" placeholder="Paste API Key (saved locally)..."
                       class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-white/15 text-[11px] text-white placeholder-slate-400 outline-none" />
            </div>
            <div class="flex gap-1.5">
                <button id="btnSaveNpcBrain" class="flex-1 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400/40 font-hud font-bold text-[10px] text-cyan-200">Save &amp; Activate</button>
                <button id="btnClearNpcBrain" class="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-hud font-bold text-[10px] text-slate-300">Clear</button>
            </div>
        </div>
        <div class="flex gap-2">
            <button id="btnResetPos" class="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-hud font-bold text-xs">↺ Reset Pos</button>
            <button id="btnBackMenu" class="flex-1 py-2 rounded-xl bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/40 font-hud font-bold text-xs text-amber-200">Main Menu</button>
        </div>
    </div>
</div>

<script type="module" src="js/main.js?v=<?= filemtime('js/main.js') ?>"></script>
</body>
</html>
