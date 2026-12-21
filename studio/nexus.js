import { algorithmPatch } from '../dsp/src/instruments/nexus-graph.js'
import { nexusPresets } from '../dsp/src/instruments/nexus-parameters.js'
import { modules } from './project.js'

const spec=modules.get('nexus-f4')
const resolvedPresets=new Map(Object.entries(nexusPresets).map(([name,{algorithm,patch}])=>{
  const params={...spec.preset,...algorithmPatch(algorithm),...patch}
  return [name,{params,entries:Object.entries(params)}]
}))

export const nexusPresetParams=name=>({...resolvedPresets.get(name).params})

export function activeNexusPreset(params) {
  for(const [name,{entries}] of resolvedPresets)if(entries.every(([key,value])=>params[key]===value))return name
}

export function applyNexusPreset(t,name) {
  if(t.type!=='nexus-f4'||!Object.hasOwn(nexusPresets,name))throw Error('Unknown Nexus F-4 preset')
  t.params=nexusPresetParams(name)
}

export function applyNexusAlgorithm(t,index) {
  if(t.type!=='nexus-f4'||!Number.isInteger(index))throw Error('Unknown Nexus algorithm')
  Object.assign(t.params,algorithmPatch(index),{schemaVersion:2})
}
