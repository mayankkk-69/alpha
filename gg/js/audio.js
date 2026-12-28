import { HORNS } from './config.js';

export class AudioSystem {
    constructor() {
        this.ctx = null;
        this.engOsc = null;
        this.engGain = null;
        this.screechGain = null;
        this.rainGain = null;
        this.sirenTimer = 0;
        this.sirenAlt = false;
        this.radioMode = 0; // 0 off, 1 lofi, 2 synth
        this.radioTick = 0;
        this.radioStep = 0;
    }

    init() {
        if (this.ctx) return;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AC();

            this.engOsc = this.ctx.createOscillator();
            this.engOsc.type = 'sawtooth';
            const lp = this.ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 340;
            this.engGain = this.ctx.createGain();
            this.engGain.gain.value = 0;
            this.engOsc.connect(lp);
            lp.connect(this.engGain);
            this.engGain.connect(this.ctx.destination);
            this.engOsc.start();

            const bufLen = this.ctx.sampleRate * 1.5;
            const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

            const scrSrc = this.ctx.createBufferSource();
            scrSrc.buffer = buf;
            scrSrc.loop = true;
            const bp = this.ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 1800;
            bp.Q.value = 5;
            this.screechGain = this.ctx.createGain();
            this.screechGain.gain.value = 0;
            scrSrc.connect(bp);
            bp.connect(this.screechGain);
            this.screechGain.connect(this.ctx.destination);
            scrSrc.start();

            const rSrc = this.ctx.createBufferSource();
            rSrc.buffer = buf;
            rSrc.loop = true;
            const rlp = this.ctx.createBiquadFilter();
            rlp.type = 'lowpass';
            rlp.frequency.value = 950;
            this.rainGain = this.ctx.createGain();
            this.rainGain.gain.value = 0;
            rSrc.connect(rlp);
            rlp.connect(this.rainGain);
            this.rainGain.connect(this.ctx.destination);
            rSrc.start();
        } catch (e) {}
    }

    resume() {
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }

    tone(freq, dur, type = 'sine', vol = 0.07, slide = null) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, now);
        if (slide) o.frequency.exponentialRampToValueAtTime(slide, now + dur);
        g.gain.setValueAtTime(vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        o.connect(g);
        g.connect(this.ctx.destination);
        o.start(now);
        o.stop(now + dur + 0.02);
    }

    update(dt, kmh, veh, active, screech, isRain, heat) {
        if (!this.ctx || !this.engOsc) return;
        const now = this.ctx.currentTime;
        if (!active) {
            this.engGain.gain.setTargetAtTime(0, now, 0.08);
            this.screechGain.gain.setTargetAtTime(0, now, 0.06);
            this.rainGain.gain.setTargetAtTime(0, now, 0.15);
            return;
        }
        const r = Math.min(1, Math.abs(kmh) / veh.maxKmh);
        this.engOsc.type = veh.id === 'toto' ? 'sine' : 'sawtooth';
        this.engOsc.frequency.setTargetAtTime(veh.engBase + r * 125, now, 0.05);
        this.engGain.gain.setTargetAtTime((veh.id === 'toto' ? 0.01 : 0.018) + r * 0.024, now, 0.05);
        this.screechGain.gain.setTargetAtTime(Math.min(0.05, screech * 0.05), now, 0.04);
        this.rainGain.gain.setTargetAtTime(isRain ? 0.032 : 0, now, 0.25);

        if (heat > 0) {
            this.sirenTimer -= dt;
            if (this.sirenTimer <= 0) {
                this.sirenTimer = 0.42;
                this.tone(this.sirenAlt ? 660 : 880, 0.36, 'triangle', 0.03);
                this.sirenAlt = !this.sirenAlt;
            }
        }

        if (this.radioMode > 0) {
            this.radioTick -= dt;
            if (this.radioTick <= 0) {
                if (this.radioMode === 1) {
                    this.radioTick = 0.44;
                    const chords = [261.6, 293.7, 329.6, 246.9];
                    if (this.radioStep % 2 === 0) this.tone(chords[(this.radioStep >> 1) % 4], 0.4, 'sine', 0.028);
                    if (this.radioStep % 4 === 0) this.tone(95, 0.14, 'triangle', 0.06, 40);
                    else this.tone(240, 0.06, 'triangle', 0.025, 110);
                } else {
                    this.radioTick = 0.22;
                    const bass = [110, 110, 130.8, 146.8, 110, 110, 164.8, 146.8];
                    this.tone(bass[this.radioStep % 8], 0.18, 'sawtooth', 0.022);
                    if (this.radioStep % 2 === 0) this.tone(82, 0.12, 'triangle', 0.05, 36);
                }
                this.radioStep++;
            }
        }
    }

    playHorn(hornIdx) {
        const h = HORNS[hornIdx] || HORNS[0];
        h.freqs.forEach((f, i) => setTimeout(() => this.tone(f, 0.24, 'sawtooth', 0.055), i * (hornIdx === 1 ? 90 : 0)));
    }
    playBump(s = 1) { this.tone(140, 0.15, 'triangle', Math.min(0.2, 0.12 * s), 36); }
    playBoing() { this.tone(280, 0.18, 'sine', 0.09, 590); }
    playMoo() { this.tone(135, 0.34, 'sawtooth', 0.08, 108); }
    playSplash() { this.tone(420, 0.14, 'triangle', 0.04, 180); }
    playShutter() { this.tone(1200, 0.06, 'square', 0.05, 400); }
    playCash() {
        this.tone(784, 0.12, 'sine', 0.07);
        setTimeout(() => this.tone(1046, 0.18, 'sine', 0.08), 70);
    }
    playThunder() { this.tone(72, 0.9, 'sawtooth', 0.06, 28); }
}

export const sfx = new AudioSystem();
