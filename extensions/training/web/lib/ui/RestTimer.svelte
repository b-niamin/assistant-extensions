<script lang="ts">
  import { Sheet, useT } from '$shell/ui';
  import { fly } from 'svelte/transition';
  import { after, clampS, mmss, OLD_KEY, PREFS_KEY, readPrefs, type Phase, type TimerPrefs } from '../timer';

  /**
   * The workout timer: two countdowns, work (started with a tap) and rest (right after work, or when a set
   * is ticked). A round button shows the time; tap it for the lengths and the settings. A running countdown
   * opens big in a sheet, where it can start over. Focusing a seconds field of an exercise loads its value:
   * a set's time becomes the work, the exercise's rest the rest, and a button next to the timer starts it.
   */
  const t = useT();
  let prefs = $state<TimerPrefs>(readPrefs(null));
  try {
    prefs = readPrefs(localStorage.getItem(PREFS_KEY), localStorage.getItem(OLD_KEY));
  } catch {
    /* no storage */
  }
  const save = () => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* none */
    }
  };

  // svelte-ignore state_referenced_locally
  let work = $state(prefs.work);
  // svelte-ignore state_referenced_locally
  let rest = $state(prefs.rest);
  /** What a tap on the start button next to the timer starts (the field focused last). */
  let cue = $state<Phase | null>(null);
  let label = $state('');
  let phase = $state<Phase | null>(null);
  let open = $state(false);
  let big = $state(false);
  let end = $state(0);
  let total = $state(90000);
  let now = $state(Date.now());
  let buzzed = false;
  let worked = $state(false);
  let iv: ReturnType<typeof setInterval> | undefined;
  let lock: { release: () => Promise<void> } | null = null;

  const buzz = (p: number | number[]) => {
    try {
      navigator.vibrate?.(p);
    } catch {
      /* none */
    }
  };
  async function keepAwake(on: boolean) {
    try {
      if (on && !lock) lock = (await (navigator as Navigator & { wakeLock?: { request: (k: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen')) ?? null;
      else if (!on && lock) {
        await lock.release();
        lock = null;
      }
    } catch {
      lock = null;
    }
  }

  const on = $derived(phase !== null);
  const ms = $derived(end - now);
  const shown = $derived(cue === 'work' ? work : rest);
  const left = $derived(on ? Math.max(0, Math.ceil(ms / 1000)) : shown);
  const done = $derived(on && left === 0);
  const frac = $derived(on ? 1 - Math.min(1, Math.max(0, ms) / total) : 0);
  const next = $derived(phase ? after(phase, prefs) : null);

  function start(p: Phase, sec = p === 'work' ? work : rest) {
    sec = clampS(sec);
    if (p === 'work') {
      work = sec;
      worked = true;
    } else rest = sec;
    phase = p;
    total = sec * 1000;
    end = Date.now() + total;
    now = Date.now();
    buzzed = false;
    open = false;
    keepAwake(true);
    clearInterval(iv);
    iv = setInterval(tick, 250);
  }
  function tick() {
    now = Date.now();
    if (end - now > 0 || !phase) {
      if (phase && end - now < -20000) stop();
      return;
    }
    if (!buzzed) {
      buzzed = true;
      const n = after(phase, prefs);
      if (n) {
        buzz([200, 100, 200]);
        start(n);
        return;
      }
      buzz([120, 80, 120]);
    }
    if (end - now < -20000) stop();
  }
  export function stop() {
    clearInterval(iv);
    phase = null;
    big = false;
    cue = worked ? 'work' : null;
    keepAwake(false);
  }
  /** A seconds field was focused: a set's time (work) and the exercise's rest wait for a tap. */
  export function load(sec: { work?: number; rest?: number; label?: string }) {
    if (sec.work) work = clampS(sec.work);
    if (sec.rest) rest = clampS(sec.rest);
    if (sec.label !== undefined) label = sec.label;
    if (!on) cue = sec.work ? 'work' : sec.rest ? 'rest' : cue;
  }
  /** A set was ticked: rest now (unless resting already), or offer it when the setting is off. */
  export function ticked(sec: number, name = '') {
    rest = clampS(sec);
    label = name;
    if (!prefs.restOnTick) {
      if (!on) cue = 'rest';
      return;
    }
    if (phase === 'rest' && !done) return;
    start('rest', rest);
  }
  function restart() {
    if (phase) start(phase, Math.round(total / 1000));
    buzz(12);
  }
  function adj(d: number) {
    end += d * 1000;
    total = Math.max(1000, total + d * 1000);
    if (end > Date.now()) buzzed = false;
    buzz(8);
  }
  function step(p: Phase, d: number) {
    if (p === 'work') prefs.work = work = clampS(work + d);
    else prefs.rest = rest = clampS(rest + d);
    save();
    buzz(8);
  }
  function go(p: Phase) {
    start(p);
    big = true;
    buzz(12);
  }
  function primary() {
    if (phase === 'work' && next) start(next);
    else stop();
    buzz(12);
  }
  $effect(() => () => {
    clearInterval(iv);
    keepAwake(false);
  });
  const PHASES: Phase[] = ['work', 'rest'];
  const RC = 182.2;
  const RBC = 628.3;
  const name = (p: Phase) => (p === 'work' ? t('Work') : t('Rest'));
</script>

<div class="rest" class:run={on} class:end={done} class:work={phase === 'work' || (!on && cue === 'work')} aria-live="polite">
  <button
    type="button"
    class="fab glass"
    aria-label={on ? t('{phase}: {time} left, show it big', { phase: name(phase ?? 'rest'), time: mmss(left) }) : t('Timer: show or hide its settings')}
    onclick={() => {
      if (on) big = true;
      else open = !open;
      buzz(8);
    }}
  >
    <svg viewBox="0 0 64 64" aria-hidden="true"><circle class="bgc" cx="32" cy="32" r="29" />{#if on}<circle class="fg" cx="32" cy="32" r="29" stroke-dasharray={RC} stroke-dashoffset={(RC * frac).toFixed(1)} />{/if}</svg>
    <span class="fab-t"><small>{name(phase ?? cue ?? 'rest')}</small><b>{mmss(left)}</b></span>
  </button>
  {#if !on && !open && cue}
    <button type="button" class="go glass" class:work={cue === 'work'} onclick={() => go(cue ?? 'rest')} transition:fly={{ x: 18, duration: 200 }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
      <span><small>{name(cue)}</small><b>{mmss(cue === 'work' ? work : rest)}</b></span>
    </button>
  {/if}
  {#if open && !on}
    <div class="rest-panel glass" role="group" aria-label={t('Timer')} transition:fly={{ y: 18, duration: 200 }}>
      {#each PHASES as p (p)}
        <div class="rp-row" class:work={p === 'work'}>
          <span class="rp-l">{name(p)}</span>
          <span class="stepper">
            <button type="button" aria-label={p === 'work' ? t('5 seconds shorter') : t('15 seconds shorter')} onclick={() => step(p, p === 'work' ? -5 : -15)}>−</button>
            <output>{mmss(p === 'work' ? work : rest)}</output>
            <button type="button" aria-label={p === 'work' ? t('5 seconds longer') : t('15 seconds longer')} onclick={() => step(p, p === 'work' ? 5 : 15)}>+</button>
          </span>
          <button type="button" class="btn-primary rp-go" aria-label={t('Start: {phase}', { phase: name(p) })} onclick={() => go(p)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
          </button>
        </div>
      {/each}
      <label class="check rp-sw"><input type="checkbox" role="switch" bind:checked={prefs.autoRest} onchange={save} /> {t('Rest right after work')}</label>
      <label class="check rp-sw"><input type="checkbox" role="switch" bind:checked={prefs.restOnTick} onchange={save} /> {t('Rest when a set is ticked')}</label>
      <p class="rp-hint">{t('Tap a seconds field of an exercise and its time loads here.')}</p>
    </div>
  {/if}
</div>
{#if big && phase}
  <Sheet title={label ? `${name(phase)} · ${label}` : name(phase)} onclose={() => (big = false)}>
    <div class="rbig" class:end={done} class:work={phase === 'work'} aria-live="polite">
      <div class="rbig-ring">
        <svg viewBox="0 0 220 220" aria-hidden="true"><circle class="bgc" cx="110" cy="110" r="100" /><circle class="fg" cx="110" cy="110" r="100" stroke-dasharray={RBC} stroke-dashoffset={(RBC * frac).toFixed(1)} /></svg>
        <div class="rbig-t"><small>{name(phase)}</small><b>{mmss(left)}</b><span>{done ? t('Time is up!') : next ? t('then rest {time}', { time: mmss(rest) }) : t('left')}</span></div>
      </div>
      <div class="rbig-btns">
        <button type="button" class="btn" aria-label={t('15 seconds shorter')} onclick={() => adj(-15)}>−15</button>
        <button type="button" class="btn" aria-label={t('5 seconds longer')} onclick={() => adj(5)}>+5 s</button>
        <button type="button" class="btn" aria-label={t('15 seconds longer')} onclick={() => adj(15)}>+15</button>
      </div>
      {#if phase === 'rest' && done && worked}
        <button type="button" class="btn-tinted btn-lg btn-block rbig-work" onclick={() => go('work')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>{t('Work {time}', { time: mmss(work) })}
        </button>
      {/if}
      <div class="rbig-end">
        <button type="button" class="btn btn-lg" onclick={restart}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4.5h4.5" /></svg>{t('Start over')}
        </button>
        <button type="button" class="btn-primary btn-lg" onclick={primary}>{phase === 'work' && next ? t('Rest now') : done ? t('Done') : t('Stop')}</button>
      </div>
    </div>
  </Sheet>
{/if}
