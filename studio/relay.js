import { relayAliases, relayDefaults, relayLegacyPatch } from '../dsp/src/effects/relay-parameters.js'

const legacyKeys=['sync','bpm','division','time','feedback','tone','mix','pingPong','bypass']
export function migrateRelay(unit,lanes,check) {
  const {params,id}=unit
  if(Object.hasOwn(params,'schemaVersion'))return
  check(Object.keys(params).length===legacyKeys.length&&legacyKeys.every(key=>Object.hasOwn(params,key)))
  const next={...relayDefaults,...params,...relayLegacyPatch(params)}
  for(const lane of Array.isArray(lanes)?lanes:[]) {
    if(typeof lane?.target!=='string')continue
    const [target,key]=lane.target.split('/')
    if(target!==id||!Object.hasOwn(relayAliases,key))continue
    lane.target=id+'/'+relayAliases[key]
    // Cross at either endpoint exactly reproduces the fixed stereo/ping-pong matrices.
    if(key==='pingPong')next.routing=2
  }
  unit.params=next
}

export const relaySnapshot=params=>Object.fromEntries(Object.keys(relayDefaults).map(key=>[key,params[key]]))
