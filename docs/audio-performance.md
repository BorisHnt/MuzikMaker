# Studio — buffered audio playback

The studio already uses an AudioWorklet. The render quantum remains 128 samples
and the DSP, offline bounce, note scheduling and project schema are unchanged.

## Latency and troubleshooting

The AudioContext now requests 25 ms of native output buffering instead of the
minimal-latency interactive profile. This is roughly 1200 samples at 48 kHz, but
is only a browser hint, not a guaranteed buffer size. No additional artificial
DelayNode or ring buffer is inserted in the audio graph.

After saving your project and reloading, append one of the following to the
studio URL if needed:
- `?audioLatency=10` for responsive auditioning (less headroom);
- `?audioLatency=25` (default);
- `?audioLatency=40` for complex sessions (more headroom).

Hover the Audio button to see requested latency, actual base and output latency
(if supported), sample rate and underrun count (only if the browser exposes
AudioContext.playbackStats). Unsupported measurements read "unavailable". An
underrun counter is cumulative for the current context, not a per-module CPU
measurement. Firefox and other browsers may ignore the latency hint or omit
playbackStats. These values do not include every plugin's internal latency.

## Reduced real-time workload

- Consecutive pure project snapshots (knob previews etc.) are coalesced to at
  most one per 33 ms absent control events. A pending snapshot is always sent
  before live notes, transport, seek, or any other control message. The initial
  project is sent immediately. This never changes saved project data.
- Peak/transport updates are 30 Hz; expensive Atlas, Pulse and Morphogen meter
  data are not generated outside the rack. Nexus spectrum and Chroma FFT
  display refresh at about 15 Hz. DSP continues at full sample rate.
- Automation computes the shared transport clock once per sample per quantum
  instead of recomputing it independently for every lane. Interpolation and
  loop handling retain their original semantics.

## Further work

This is a low-risk first pass, not a complete asynchronous buffering engine.
A separate producer worker with a bounded stereo ring buffer could absorb
short DSP scheduling spikes, but would need isolation headers, safe transport
flush, underrun reporting, and latency coordination with live MIDI. A finite
buffer cannot fix sustained CPU overload. Per-module profiling and complete
plugin-delay compensation (especially sidechains and bypass) are separate
changes, not included. Test a real dense session at 10/25/40 ms and inspect
the actual latency and available underrun count; prefer 25 ms if stable.

Reference: https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/AudioContext
Reference: https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/playbackStats

## Settings tab

The Settings tab provides Performance (10 ms), Balanced (25 ms), Stability
(40 ms) and Custom (integer 5–200 ms). Preferences persist separately from
project files under the browser-local audio settings key. A URL latency
override is honored temporarily and removed when applying an explicit choice.
Pause playback and disarm recording to apply changes. If audio is active,
changing the effective latency closes the existing context and creates a new
one; currently sounding voices and effect tails are cleared, and playback can
resume from the previous sequencer step. Unsupported browser metrics are marked
unavailable. The diagnostic card also updates when the audio engine is idle.

## Advanced performance / rolling PCM buffer

The Settings tab now has independent opt-in controls for rolling rendering,
sampled DSP profiling, and idle-track sleep. These prefs remain browser-local
and are not written into the musical project.

- Rolling buffer: 50–2000 ms, default target 250 ms when enabled. The native
  AudioContext latency and the rolling PCM target are independent. In
  arrangement/song playback, a dedicated module Worker renders the same
  Engine into stereo chunks (up to 1024 frames), transferred via a
  MessageChannel to the AudioWorklet. The worklet owns a bounded stereo
  circular buffer (capacity rounded to 128-frame quanta), requests chunks
  only when space is available, and waits for prefill before advancing its
  audible transport. No SharedArrayBuffer, blocking waits or isolation
  headers are required. The producer uses one bounded request in flight.
- Underruns: output silence, hold the musical clock and refill; count
  episodes and missed audio duration separately from native device
  underruns. A stalled worker falls back to direct DSP after 3 seconds
  without prefill progress. Generation IDs discard obsolete PCM on seek,
  stop and edit. Native device buffering still adds its own latency.
- Limitations: only song/arrangement playback when not recording. A project
  edit or live note switches to direct rendering for the current playback;
  pause/play to re-enable buffered playback. The switch reconstructs the
  engine at the audible transport frame and may truncate effect tails or
  sustained notes (no state transfer from the ahead-of-time engine). The
  buffered mode reports master peaks; individual live rack scopes and track
  meters are not rendered by the direct engine during buffered playback.
  This separates rendering and playback threads but does not parallelize
  individual synths or overcome sustained DSP overload.
- Profiler: optional wall-clock sampling every eighth 128-frame quantum,
  reports time per instrument, FX, track total and master, total deadline
  load, peak and sampled over-budget count. Direct profiling may be
  unavailable on browsers without a WorkletPerformance timer; the worker
  has its own Performance clock. Figures represent elapsed render time,
  not hardware CPU percentages. See
  https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletGlobalScope/performance
- Experimental idle sleep: opt-in, only after all voices are inactive,
  no pending note events, signals are below 1e-8, half a second plus the
  declared serial FX tail has elapsed; excludes sidechain sources/targets,
  automations and frozen FX. Wakes on an event or project edit. Free-running
  oscillators/modulation may resume with a different phase, so default off.
- DSP core: end parameter smoothing when floating-point rounding prevents
  further convergence, avoiding permanently "moving" controls.

Suggested first test: leave native latency at 125 ms (or lower if stable),
enable rolling memory at 500 ms and DSP profiler, then start arrangement
playback from Settings. Check fill, buffer gaps and deadline load over
several measures. Raise target to 1000 ms if short bursts exhaust the fill.
If measured load stays >100%, extra memory does not solve sustained overload;
investigate the expensive modules. Disable the experimental sleep option
when comparing sound exactly. All features are opt-in.

Validation: automated tests verify bounded stereo ring order and wrap,
prefill/underrun/epoch handling, worker vs direct PCM equality, live-edit
fallback, profiler math and sleeping/wake behavior. Browser and actual
device playback must still be validated on the deployed studio.
