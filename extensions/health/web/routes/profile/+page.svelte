<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import type { DataOf } from '$shell';
  import { EmptyState, enhance, Icon, PageHead, Sheet, todayIn, useT } from '$shell/ui';
  import { writeLine } from '../../lib/connectors';
  import { hms } from '../../lib/format';
  import { ago } from '../../lib/stats';
  import {
    ageOn,
    HR_FLOORS,
    HR_METHODS,
    POWER_FLOORS,
    suggestedHrFloors,
    suggestedPowerFloors,
    type HrMethod,
    type HrZones,
    type PowerZones
  } from '../../lib/profile';
  import type { load } from './+page.server';

  let { data, form }: { data: DataOf<typeof load>; form: { error?: string; queued?: number } | null } = $props();
  const t = useT();
  const p = $derived(data.profile);

  const busy = $derived(data.writes.some((w) => w.state === 'queued' || w.state === 'running'));
  const failed = $derived(data.writes.find((w) => w.state === 'failed' || w.state === 'unsupported'));
  // Writes run within seconds: look again while one waits.
  $effect(() => {
    if (!busy) return;
    const id = setTimeout(() => invalidateAll(), 2500);
    return () => clearTimeout(id);
  });

  const SPORT: Record<string, string> = { DEFAULT: 'All sports', RUNNING: 'Running', CYCLING: 'Cycling', SWIMMING: 'Swimming' };
  const sportName = (s: string) => t(SPORT[s] ?? s.charAt(0) + s.slice(1).toLowerCase());
  const METHOD: Record<HrMethod, string> = { HR_MAX: '% of max HR', HR_RESERVE: '% of HR reserve', LACTATE_THRESHOLD: '% of lactate threshold HR' };
  const HR_HUES = ['blue', 'aqua', 'green', 'orange', 'red'];
  const POWER_HUES = ['blue', 'aqua', 'green', 'yellow', 'orange', 'red', 'violet'];
  const n = (v: number | null | undefined, unit = '') => (v == null ? '–' : `${v.toLocaleString(t.locale)}${unit}`);

  /** "95–113" per zone; the last one is open ("171+"), or ends at the max when known. */
  function ranges(floors: (number | null)[], top: number | null): string[] {
    return floors.map((f, i) => {
      if (f == null) return '–';
      const next = floors[i + 1];
      if (next != null) return `${f}–${next - 1}`;
      return top ? `${f}–${top}` : `${f}+`;
    });
  }

  type Edit = { kind: 'body' } | { kind: 'hr'; z: HrZones } | { kind: 'power'; z: PowerZones };
  let edit = $state<Edit | null>(null);
  // The zone sheet's fields, so "Calculate" can fill the floors from them.
  let method = $state<HrMethod>('HR_MAX');
  let maxHr = $state<number | null>(null);
  let restHr = $state<number | null>(null);
  let lthr = $state<number | null>(null);
  let ftp = $state<number | null>(null);
  let floors = $state<(number | null)[]>([]);
  function open(e: Edit) {
    edit = e;
    if (e.kind === 'hr') {
      method = e.z.method ?? 'HR_MAX';
      maxHr = e.z.max_hr;
      restHr = e.z.resting_hr;
      lthr = e.z.lactate_threshold_hr;
      floors = [...e.z.floors];
    } else if (e.kind === 'power') {
      ftp = e.z.ftp;
      floors = [...e.z.floors];
    }
  }
  const close = () => (edit = null);
  const done = () => async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
    await update({ reset: false });
    if (result.type === 'success') close();
  };
  const suggestion = $derived(
    edit?.kind === 'hr' ? suggestedHrFloors({ method, max_hr: maxHr, resting_hr: restHr, lactate_threshold_hr: lthr }) : edit?.kind === 'power' ? suggestedPowerFloors(ftp) : null
  );
  const today = todayIn();
</script>

<svelte:head><title>{t('Garmin profile')} · {t('Training & Health Data')}</title></svelte:head>

<PageHead title={t('Garmin profile')} sub={p?.fetched_at ? t('From Garmin Connect, fetched {when}', { when: ago(p.fetched_at, undefined, t) }) : t('From Garmin Connect')}>
  {#snippet actions()}
    <form method="POST" action="?/refresh" use:enhance>
      <button class="btn-glass btn-icon" class:spin={busy} aria-label={t('Fetch from Garmin again')} disabled={!data.connected}><Icon name="refresh" /></button>
    </form>
  {/snippet}
</PageHead>

{#if busy}
  <p class="status" role="status"><span class="dot"></span>{t('Talking to Garmin…')}</p>
{:else if failed}
  <p class="status bad" role="alert">{writeLine(failed, t)}</p>
{/if}

{#if !p}
  <EmptyState
    mood={data.connected ? 'idle' : 'tired'}
    title={data.connected ? t('Fetching your Garmin profile') : t('Garmin is not connected')}
  >
    <p>{data.connected ? t('It shows here in a few seconds.') : t('Sign in to Garmin in System settings, then your profile and zones show here.')}</p>
  </EmptyState>
{:else}
  <div class="section-head">
    <h2>{t('You')}</h2>
    <button type="button" class="btn-plain btn-sm" onclick={() => open({ kind: 'body' })}>{t('Edit')}</button>
  </div>
  <div class="list-group">
    {@render line('Weight', n(p.weight_kg, ' kg'))}
    {@render line('Height', n(p.height_cm, ' cm'))}
    {@render line('Birth date', p.birth_date ? `${p.birth_date} · ${t('{n} years', { n: ageOn(p.birth_date, today) ?? '–' })}` : '–')}
    {@render line('Gender', p.gender === 'MALE' ? t('Male') : p.gender === 'FEMALE' ? t('Female') : '–')}
    {@render line('Sleep', p.sleep_time && p.wake_time ? `${p.sleep_time}–${p.wake_time}` : '–')}
  </div>

  <div class="section-head">
    <h2>{t('Thresholds')}</h2>
    <button type="button" class="btn-plain btn-sm" onclick={() => open({ kind: 'body' })}>{t('Edit')}</button>
  </div>
  <div class="list-group">
    {@render line('Lactate threshold HR', n(p.lactate_threshold_hr, ' bpm'))}
    {@render line('Threshold pace', p.threshold_pace_s_per_km ? `${hms(p.threshold_pace_s_per_km)} /km` : '–', t('measured by the watch'))}
    {#if p.vo2max_running}{@render line('VO2 max, running', n(p.vo2max_running))}{/if}
    {#if p.vo2max_cycling}{@render line('VO2 max, cycling', n(p.vo2max_cycling))}{/if}
  </div>

  <div class="section-head"><h2>{t('Heart rate zones')}</h2></div>
  {#each p.hr_zones as z (z.sport)}
    {@const r = ranges(z.floors, z.max_hr)}
    <button type="button" class="card zones" onclick={() => open({ kind: 'hr', z })} aria-label={t('Edit the heart rate zones: {sport}', { sport: sportName(z.sport) })}>
      <span class="zones-head">
        <b>{sportName(z.sport)}</b>
        <span class="muted">{z.method ? t(METHOD[z.method]) : ''}</span>
        <Icon name="edit" size={18} />
      </span>
      <span class="facts">
        <span>{t('Max')} <b>{n(z.max_hr)}</b></span>
        <span>{t('Resting')} <b>{n(z.resting_hr)}</b></span>
        <span>{t('LTHR')} <b>{n(z.lactate_threshold_hr)}</b></span>
      </span>
      <span class="bars">
        {#each r as range, i (i)}
          <span class="bar" style:--c="var(--hue-{HR_HUES[i]})"><i>Z{i + 1}</i><b>{range}</b></span>
        {/each}
      </span>
    </button>
  {:else}
    <p class="muted">{t('Garmin sent no heart rate zones.')}</p>
  {/each}

  <div class="section-head"><h2>{t('Power zones')}</h2></div>
  {#each p.power_zones as z (z.sport)}
    {@const r = ranges(z.floors, null)}
    <button type="button" class="card zones" onclick={() => open({ kind: 'power', z })} aria-label={t('Edit the power zones: {sport}', { sport: sportName(z.sport) })}>
      <span class="zones-head">
        <b>{sportName(z.sport)}</b>
        <span class="muted">FTP {n(z.ftp, ' W')}</span>
        <Icon name="edit" size={18} />
      </span>
      <span class="bars seven">
        {#each r as range, i (i)}
          <span class="bar" style:--c="var(--hue-{POWER_HUES[i]})"><i>Z{i + 1}</i><b>{range}</b></span>
        {/each}
      </span>
    </button>
  {:else}
    <button type="button" class="btn-tinted btn-block" onclick={() => open({ kind: 'power', z: { sport: 'CYCLING', ftp: null, floors: Array(POWER_FLOORS).fill(null) } })}>
      <Icon name="plus" size={20} />{t('Set FTP and power zones')}
    </button>
  {/each}
{/if}

{#snippet line(label: string, value: string, sub?: string)}
  <div class="list-row">
    <span class="list-text">
      <span class="list-title">{t(label)}</span>
      {#if sub}<span class="list-sub">{sub}</span>{/if}
    </span>
    <span class="list-end value">{value}</span>
  </div>
{/snippet}

{#if edit && p}
  <Sheet title={edit.kind === 'body' ? t('You') : edit.kind === 'hr' ? `${t('Heart rate zones')} · ${sportName(edit.z.sport)}` : `${t('Power zones')} · ${sportName(edit.z.sport)}`} onclose={close}>
    {#if edit.kind === 'body'}
      <form method="POST" action="?/body" class="form" use:enhance={done}>
        <div class="two">
          <label>{t('Weight')} (kg)<input name="weight_kg" type="number" inputmode="decimal" step="0.1" min="20" max="400" value={p.weight_kg ?? ''} /></label>
          <label>{t('Height')} (cm)<input name="height_cm" type="number" inputmode="decimal" step="0.5" min="50" max="260" value={p.height_cm ?? ''} /></label>
        </div>
        <div class="two">
          <label>{t('Birth date')}<input name="birth_date" type="date" value={p.birth_date ?? ''} max={today} /></label>
          <label>{t('Gender')}
            <select name="gender" value={p.gender ?? ''}>
              <option value="">–</option>
              <option value="MALE">{t('Male')}</option>
              <option value="FEMALE">{t('Female')}</option>
            </select>
          </label>
        </div>
        <label>{t('Lactate threshold HR')} (bpm)<input name="lactate_threshold_hr" type="number" inputmode="numeric" min="80" max="230" value={p.lactate_threshold_hr ?? ''} /></label>
        <div class="two">
          <label>{t('Bedtime')}<input name="sleep_time" type="time" value={p.sleep_time ?? ''} /></label>
          <label>{t('Wake time')}<input name="wake_time" type="time" value={p.wake_time ?? ''} /></label>
        </div>
        <p class="hint">{t('A new weight goes to Garmin as a weigh-in today.')}</p>
        {#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
        <button class="btn-primary btn-lg btn-block">{t('Save to Garmin')}</button>
      </form>
    {:else}
      {@const hr = edit.kind === 'hr'}
      <form method="POST" action={hr ? '?/hr' : '?/power'} class="form" use:enhance={done}>
        <input type="hidden" name="sport" value={edit.z.sport} />
        {#if edit.kind === 'hr'}
          <div class="segmented full" role="group" aria-label={t('Zones from')}>
            {#each HR_METHODS as m (m)}
              <button type="button" aria-pressed={method === m} onclick={() => (method = m)}>
                {t(m === 'HR_MAX' ? 'Max HR' : m === 'HR_RESERVE' ? 'HR reserve' : 'LTHR')}
              </button>
            {/each}
          </div>
          <input type="hidden" name="method" value={method} />
          <div class="three">
            <label>{t('Max')}<input name="max_hr" type="number" inputmode="numeric" min="100" max="240" bind:value={maxHr} /></label>
            <label>{t('Resting')}<input name="resting_hr" type="number" inputmode="numeric" min="25" max="120" bind:value={restHr} /></label>
            <label>{t('LTHR')}<input name="lactate_threshold_hr" type="number" inputmode="numeric" min="80" max="230" bind:value={lthr} /></label>
          </div>
        {:else}
          <label>FTP (W)<input name="ftp" type="number" inputmode="numeric" min="30" max="800" bind:value={ftp} /></label>
        {/if}
        <fieldset class="floors">
          <legend>{t('Zone starts at')} ({hr ? 'bpm' : 'W'})</legend>
          {#each { length: hr ? HR_FLOORS : POWER_FLOORS } as _, i (i)}
            <label style:--c="var(--hue-{(hr ? HR_HUES : POWER_HUES)[i]})"><i>Z{i + 1}</i><input name="z{i + 1}" type="number" inputmode="numeric" min="0" bind:value={floors[i]} /></label>
          {/each}
        </fieldset>
        <button type="button" class="btn-tinted btn-block" disabled={!suggestion} onclick={() => suggestion && (floors = [...suggestion])}>
          <Icon name="refresh" size={18} />{hr ? t('Calculate the zones from these numbers') : t('Calculate the zones from FTP')}
        </button>
        {#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
        <button class="btn-primary btn-lg btn-block">{t('Save to Garmin')}</button>
      </form>
    {/if}
  </Sheet>
{/if}

<style>
  .status {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-3);
    color: var(--ink-2);
    font-size: var(--text-md);
  }
  .status.bad {
    color: var(--critical-ink);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
    animation: pulse 1s ease-in-out infinite alternate;
  }
  @keyframes pulse {
    to {
      opacity: 0.3;
    }
  }
  .spin :global(svg) {
    animation: turn 1s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dot,
    .spin :global(svg) {
      animation: none;
    }
  }
  .value {
    font-family: var(--font-rounded);
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .zones {
    display: grid;
    gap: var(--space-3);
    width: 100%;
    margin-bottom: var(--space-3);
    padding: var(--space-4);
    border: 0;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .zones-head {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    font-size: var(--text-lg);
  }
  .zones-head .muted {
    flex: 1;
    font-size: var(--text-md);
  }
  .zones-head :global(svg) {
    color: var(--ink-4);
    align-self: center;
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    font-size: var(--text-md);
    color: var(--ink-3);
  }
  .facts b {
    color: var(--ink);
    font-family: var(--font-rounded);
  }
  .bars {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: var(--space-1);
  }
  .bars.seven {
    grid-template-columns: repeat(7, 1fr);
  }
  /* Seven zones do not fit a phone's width in one row: four and three. */
  @media (max-width: 640px) {
    .bars.seven {
      grid-template-columns: repeat(4, 1fr);
    }
  }
  .bar {
    display: grid;
    gap: 2px;
    padding: var(--space-2) var(--space-1);
    border-radius: var(--radius-xs);
    border-top: 4px solid var(--c);
    background: var(--fill-2);
    text-align: center;
    min-width: 0;
  }
  .bar i {
    font-style: normal;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .bar b {
    font-family: var(--font-rounded);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .form {
    display: grid;
    gap: var(--space-4);
  }
  .form label {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
    color: var(--ink-2);
  }
  .form :is(input, select) {
    width: 100%;
  }
  .two,
  .three {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .three {
    grid-template-columns: repeat(3, 1fr);
  }
  .floors {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
  }
  .floors legend {
    margin-bottom: var(--space-2);
    font-size: var(--text-sm);
    color: var(--ink-2);
  }
  .floors label {
    border-left: 4px solid var(--c);
    padding-left: var(--space-2);
  }
  .floors i {
    font-style: normal;
  }
  .hint {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--ink-3);
  }
  .error {
    margin: 0;
    color: var(--critical-ink);
  }
</style>
