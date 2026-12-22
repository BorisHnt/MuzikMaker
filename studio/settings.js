export const AUDIO_SETTINGS_KEY='muzikmaker.audio-settings.v1'
export const LATENCY_PROFILES=Object.freeze({performance:10,balanced:25,stability:40})
export const MIN_LATENCY_MS=5
export const MAX_LATENCY_MS=200
export const DEFAULT_AUDIO_SETTINGS=Object.freeze({profile:'balanced',customMs:25,rolling:false,bufferMs:250,profileCpu:false,sleep:false})
export const validBufferMs=value=>Number.isInteger(value)&&value>=50&&value<=2000

export function validLatencyMs(value) {
  return Number.isInteger(value)&&value>=MIN_LATENCY_MS&&value<=MAX_LATENCY_MS
}
export function normalizeAudioSettings(value) {
  const profile=value?.profile
  return {
    profile:profile==='custom'||Object.hasOwn(LATENCY_PROFILES,profile)?profile:'balanced',
    customMs:validLatencyMs(value?.customMs)?value.customMs:DEFAULT_AUDIO_SETTINGS.customMs,
    rolling:value?.rolling===true,bufferMs:validBufferMs(value?.bufferMs)?value.bufferMs:250,
    profileCpu:value?.profileCpu===true,sleep:value?.sleep===true
  }
}
export function latencyMs(value) {
  const s=normalizeAudioSettings(value)
  return s.profile==='custom'?s.customMs:LATENCY_PROFILES[s.profile]
}
export function readAudioSettings(search='',storage) {
  let stored
  try {stored=JSON.parse(storage?.getItem(AUDIO_SETTINGS_KEY)??'null')}catch{}
  const saved=normalizeAudioSettings(stored)
  const raw=new URLSearchParams(search).get('audioLatency')
  const ms=raw===null?NaN:Number(raw)
  if(!validLatencyMs(ms))return saved
  const profile=Object.keys(LATENCY_PROFILES).find(key=>LATENCY_PROFILES[key]===ms)
  return profile?{...saved,profile}:{...saved,profile:'custom',customMs:ms}
}
export function saveAudioSettings(storage,value) {
  try {
    if(!storage)return false
    storage.setItem(AUDIO_SETTINGS_KEY,JSON.stringify(normalizeAudioSettings(value)))
    return true
  }catch{return false}
}

export const performanceOptions=s=>({rolling:s.rolling,bufferMs:s.bufferMs,profile:s.profileCpu,sleep:s.sleep})

export function settingsView(p,ui) {
  const saved=normalizeAudioSettings(ui.audioSettings)
  const draft=normalizeAudioSettings(ui.audioDraft??saved)
  const profiles=[
    ['performance','Performance','Responsive playing'],
    ['balanced','Balanced','Default for production'],
    ['stability','Stability','Complex arrangements'],
    ['custom','Custom','Set your own latency']
  ]
  return `<div class="heading"><div><h2>Settings</h2><small>Audio engine / Playback preferences</small></div></div>
    <section class="settings-panel" aria-labelledby="latency-heading">
      <div class="settings-section-head"><h3 id="latency-heading">Audio buffering</h3><span data-settings-active>${latencyMs(saved)} ms requested</span></div>
      <form id="audio-settings">
        <fieldset class="settings-profiles"><legend class="settings-legend">Latency profile</legend>
          ${profiles.map(([key,title,description])=>`<label class="settings-profile">
            <input type="radio" name="latencyProfile" value="${key}" ${draft.profile===key?'checked':''}>
            <span class="settings-profile-name">${title}</span>
            <strong>${key==='custom'?'5–200':LATENCY_PROFILES[key]} <span>ms</span></strong>
            <small>${description}</small>
          </label>`).join('')}
        </fieldset>
        <div class="settings-custom">
          <label for="custom-latency">Custom latency <small>5–200 ms · whole milliseconds</small></label>
          <div class="settings-number"><input id="custom-latency" name="customLatency" type="number" min="${MIN_LATENCY_MS}" max="${MAX_LATENCY_MS}" step="1" value="${draft.customMs}" ${draft.profile==='custom'?'':'disabled'} required><span>ms</span></div>
        </div>
        <div class="settings-performance">
          <h3>Performance &amp; rolling memory</h3>
          <label class="settings-switch"><span>Rolling buffer <small>Arrangement playback · dedicated rendering worker</small></span><input type="checkbox" name="rolling" ${draft.rolling?'checked':''}></label>
          <div class="settings-custom"><label for="rolling-ms">Buffer target <small>50–2000 ms · independent of device latency</small></label><div class="settings-number"><input type="number" id="rolling-ms" name="bufferMs" min="50" max="2000" step="1" value="${draft.bufferMs}" ${draft.rolling?'':'disabled'} required><span>ms</span></div></div>
          <label class="settings-switch"><span>DSP profiler <small>Instrument / FX processing time, sampled every 8 blocks</small></span><input type="checkbox" name="profileCpu" ${draft.profileCpu?'checked':''}></label>
          <label class="settings-switch"><span>Idle track sleep <small>Experimental · skips quiet, non-automated tracks after their tails</small></span><input type="checkbox" name="sleep" ${draft.sleep?'checked':''}></label>
          <small>Rolling playback returns to direct mode on project edits or live notes. Restart playback to prefill the buffer again.</small>
        </div>
        <div class="settings-actions"><small id="settings-status" role="status">Pause playback before applying. Changing latency restarts the audio engine.</small><button type="submit" class="settings-apply">Apply</button></div>
      </form>
    </section>
    <section class="settings-panel" aria-labelledby="diagnostics-heading">
      <div class="settings-section-head"><h3 id="diagnostics-heading">Audio diagnostics</h3><span data-setting-metric="state">Audio off</span></div>
      <div class="settings-metrics">
        ${[['requested','Requested latency'],['base','Engine latency'],['output','Device latency'],['sampleRate','Sample rate'],['underruns','Underruns'],['underrunMs','Underrun duration']].map(([key,title])=>`<div class="settings-metric"><small>${title}</small><output data-setting-metric="${key}">—</output></div>`).join('')}
      </div>
      <small class="settings-note">The browser may ignore the requested latency. Actual measurements depend on the device; unavailable statistics are not treated as zero.</small>
    </section>
    <section class="settings-panel" aria-labelledby="monitor-heading">
      <div class="settings-section-head"><h3 id="monitor-heading">MCP audio monitor</h3><span data-setting-metric="monitor">Off</span></div>
      <div class="settings-actions"><small>30 seconds of stereo Master output in local memory. No microphone. Audio leaves the browser only on explicit MCP excerpt requests. Stopping clears the capture.</small><button type="button" class="settings-apply" id="audio-monitor-toggle">Enable</button></div>
    </section>
    <section class="settings-panel" aria-labelledby="performance-heading">
      <div class="settings-section-head"><h3 id="performance-heading">DSP performance</h3><span data-setting-metric="mode">Direct</span></div>
      <div class="settings-metrics">
        ${[['ringFill','Rolling fill'],['ringTarget','Rolling target'],['ringUnderruns','Buffer underruns'],['ringGap','Buffer gap duration'],['dspLoad','DSP deadline load'],['dspPeak','Peak render time'],['overBudget','Sampled blocks over budget'],['sleeping','Sleeping tracks']].map(([key,title])=>`<div class="settings-metric"><small>${title}</small><output data-setting-metric="${key}">—</output></div>`).join('')}
      </div>
      <div class="settings-fill" role="progressbar" aria-label="Rolling buffer fill" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
      <table class="settings-profile-table"><thead><tr><th>Track / module</th><th>Time / block</th><th>Deadline load</th></tr></thead><tbody id="dsp-profile-rows"><tr><td colspan="3">Enable the profiler and play audio.</td></tr></tbody></table>
      <small class="settings-note">DSP load is processing time relative to the 128-frame deadline, not system CPU usage. Worker timings are measured ahead of playback; direct timings depend on browser timer support.</small>
    </section>`
}
