// Fixed ratios keep the FM and grain layers pitched in the four musical modes.
// Mode profiles shape the macros while leaving their stored values editable.
export const morphogenModes = Object.freeze({
  harmonic: { ratio: 2, grainPitch: 1, drift: 0, fm: .38, grains: .55, cross: .15, feedback: .35, motion: .65, tilt: .1 },
  ethereal: { ratio: 3, grainPitch: 2, drift: 0, fm: .30, grains: .85, cross: .18, feedback: .28, motion: 1, tilt: -.20 },
  organic: { ratio: 1, grainPitch: 1, drift: 0, fm: .34, grains: .72, cross: .25, feedback: .45, motion: 1.35, tilt: .32 },
  abyss: { ratio: 1, grainPitch: .5, drift: 0, fm: .42, grains: .74, cross: .30, feedback: .60, motion: .55, tilt: .85 },
  anomaly: { ratio: null, grainPitch: null, drift: 1, fm: 1, grains: 1, cross: 1, feedback: 1, motion: 1, tilt: 0 }
})

export function isMorphogenMode(mode) {
  return typeof mode === 'string' && Object.hasOwn(morphogenModes, mode)
}
