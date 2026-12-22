export const AUDIO_SETTINGS_KEY='muzikmaker.audio-settings.v1'
export const LATENCY_PROFILES=Object.freeze({performance:10,balanced:25,stability:40})
export const MIN_LATENCY_MS=5
export const MAX_LATENCY_MS=200
export const DEFAULT_AUDIO_SETTINGS=Object.freeze({profile:'balanced',customMs:25})

export function validLatencyMs(value) {
  return Number.isInteger(value)&&value>=MIN_LATENCY_MS&&value<=MAX_LATENCY_MS
}
export function normalizeAudioSettings(value) {
  const profile=value?.profile
  return {
    profile:profile==='custom'||Object.hasOwn(LATENCY_PROFILES,profile)?profile:'balanced',
    customMs:validLatencyMs(value?.customMs)?value.customMs:DEFAULT_AUDIO_SETTINGS.customMs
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
  return profile?{...saved,profile}:{profile:'custom',customMs:ms}
}
export function saveAudioSettings(storage,value) {
  try {
    if(!storage)return false
    storage.setItem(AUDIO_SETTINGS_KEY,JSON.stringify(normalizeAudioSettings(value)))
    return true
  }catch{return false}
}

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
        <div class="settings-actions"><small id="settings-status" role="status">Pause playback before applying. Changing latency restarts the audio engine.</small><button type="submit" class="settings-apply">Apply</button></div>
      </form>
    </section>
    <section class="settings-panel" aria-labelledby="diagnostics-heading">
      <div class="settings-section-head"><h3 id="diagnostics-heading">Audio diagnostics</h3><span data-setting-metric="state">Audio off</span></div>
      <div class="settings-metrics">
        ${[['requested','Requested latency'],['base','Engine latency'],['output','Device latency'],['sampleRate','Sample rate'],['underruns','Underruns'],['underrunMs','Underrun duration']].map(([key,title])=>`<div class="settings-metric"><small>${title}</small><output data-setting-metric="${key}">—</output></div>`).join('')}
      </div>
      <small class="settings-note">The browser may ignore the requested latency. Actual measurements depend on the device; unavailable statistics are not treated as zero.</small>
    </section>`
}
