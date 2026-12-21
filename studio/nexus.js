import { algorithmPatch } from '../dsp/src/instruments/nexus-graph.js'
import { nexusPresets } from '../dsp/src/instruments/nexus-parameters.js'
import { modules } from './project.js'

const spec=modules.get('nexus-f4')
export const nexusPresetParams=name=>{
  const preset=nexusPresets[name]
  return {...spec.preset,...algorithmPatch(preset.algorithm),...preset.patch}
}

export function applyNexusPreset(t,name) {
  if(t.type!=='nexus-f4'||!Object.hasOwn(nexusPresets,name))throw Error('Unknown Nexus F-4 preset')
  t.params=nexusPresetParams(name)
}

export function applyNexusAlgorithm(t,index) {
  if(t.type!=='nexus-f4'||!Number.isInteger(index))throw Error('Unknown Nexus algorithm')
  Object.assign(t.params,algorithmPatch(index),{schemaVersion:2})
}
