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
