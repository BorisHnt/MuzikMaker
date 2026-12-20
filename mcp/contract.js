// The bridge exposes a narrow typed interface, never arbitrary JS or shell execution.
const obj = (properties = {}, required = []) => ({type:'object',properties,required,additionalProperties:false})
const str = (description) => ({type:'string',description})
const num = (description) => ({type:'number',description})
const int = (description) => ({type:'integer',description})
const bool = {type:'boolean'}
const track = str('Track UUID from get_project, or an alias declared by an earlier add_track operation')
const pattern = {type:'integer',minimum:0,maximum:1023,description:'Zero-based pattern index'}
const op = (name,props,required) => obj({op:{const:name,type:'string'},...props},['op',...required])
const modes = {enum:['harmonic','ethereal','organic','abyss','anomaly']}
const clip = str('Clip UUID or batch-local alias')
const clipFields = {
  start:int('Start in song steps, zero-based'),length:int('Length in steps'),pattern,
  name:str('Clip name'),period:int('Source cycle length'),offset:int('Offset into cycle'),
  transpose:int('Semitones'),velocity:int('Velocity scale, percent')
}
const noteFields = {
  start:num('Start in sequencer steps'),note:int('MIDI pitch 12–119'),duration:num('Length in steps'),
  velocity:int('1–127'),slide:bool,glide:num('Glide length 0–8 steps'),
  bend:num('Final pitch offset in semitones -12 to 12'),curve:num('Glide shape 0–1'),
  expression:num('Final volume fraction 0–1'),accent:bool,detune:num('Pitch offset in semitones')
}
const spectrum = {type:'array',minItems:32,maxItems:32,items:{type:'number',minimum:0,maximum:1}}
const genome = obj({
  which:{enum:['a','b','child']},ratio:num('FM ratio'),index:num('FM index'),grainPitch:num('Grain pitch ratio'),
  spectrum,harmonic:int('Harmonic number 1–32'),amplitude:num('Harmonic amplitude 0–1')
},['which'])
export const operations = [
  op('set_tempo',{bpm:{type:'number',minimum:40,maximum:240}},['bpm']),
  op('add_track',{type:str('Instrument module ID from list_modules'),alias:str('Optional batch-local alias'),name:str('Track name')},['type']),
  op('replace_instrument',{track,type:str('New instrument module ID'),
    convert:{...bool,description:'Opt into conversion between synth notes and drum steps. Clips, effects and mixer settings stay on the track.'}},['track','type']),
  op('add_effect',{track,type:str('Effect module ID'),alias:str('Optional batch-local alias'),source:track},['track','type']),
  op('set_parameter',{unit:str('Instrument/effect UUID or batch-local alias'),parameter:str('Parameter key'),value:num('Value in the engine units')},['unit','parameter','value']),
  op('set_parameters',{unit:str('Module UUID or alias'),parameters:{type:'array',minItems:1,maxItems:64,
    items:obj({parameter:str('Parameter key'),value:num('Value in the engine units')},['parameter','value'])}},['unit','parameters']),
  op('set_swing',{swing:int('Swing percent 0–60')},['swing']),
  op('set_mix',{track,gain:num('dB: -60 to +6'),pan:num('-1 to +1'),mute:bool,solo:bool},['track']),
  op('set_master',{gain:num('dB: -60 to +6')},['gain']),
  op('set_step',{track,pattern,step:int('Step 0–31'),on:bool,velocity:int('1–127'),probability:int('0–100'),timing:int('ms -30 to 30'),ratchet:int('1–4'),accent:bool},['track','pattern','step','on']),
  op('add_note',{track,pattern,...noteFields,alias:str('Batch-local alias')},['track','pattern','start','note','duration']),
  op('edit_note',{track,pattern,id:str('Note UUID or alias'),...noteFields,remove:bool},['track','pattern','id']),
  op('add_clip',{track,...clipFields,alias:str('Batch-local alias')},['track','start','length']),
  op('edit_clip',{track,clip,...clipFields,copy:bool,destination:track,unlink:bool,remove:bool,alias:str('Batch-local alias')},['track','clip']),
  op('split_clip',{track,clip,at:int('Song step at which to split'),alias:str('Alias for the right clip')},['track','clip','at']),
  op('set_loop',{start:int('Start step'),end:int('Exclusive end step'),enabled:bool},[]),
  op('set_section',{start:int('Start step'),name:str('Section name'),remove:bool},['start']),
  op('rename_track',{track,name:str('Track name')},['track','name']),
  op('remove_track',{track},['track']),
  op('edit_effect',{track,effect:str('Effect UUID or alias'),index:int('Final position in chain'),source:track,remove:bool},['track','effect']),
  op('remove_automation',{id:str('Automation lane UUID')},['id']),
  op('set_nexus_preset',{track,preset:str('Nexus F-4 preset name from list_modules')},['track','preset']),
  op('set_nexus_algorithm',{track,algorithm:{type:'integer',minimum:1,maximum:12,description:'Nexus algorithm ID from list_modules'}},['track','algorithm']),
  op('set_atlas_preset',{track,preset:str('Atlas S-2 preset name from list_modules')},['track','preset']),
  op('atlas_scene',{track,scene:{type:'integer',minimum:0,maximum:3,description:'A/Silk, B/Air, C/Dusk, D/Warm'},action:{enum:['store','recall']}},['track','scene','action']),
  op('set_pulse_preset',{track,preset:str('Pulse B-1 preset name from list_modules')},['track','preset']),
  op('set_morphogen',{track,mode:modes,preset:int('Pad preset index from list_modules'),seed:int('Next genome seed'),genome,
    action:{enum:['generate','cross','mutate','parentA','parentB','child','keepA','keepB']},
    patch:{type:'object',description:'Complete Morphogen BZ patch from get_project track detail'}},['track']),
  op('set_clip',{track,slot:int('Zero-based interval of project.length steps. Partial overlaps are rejected'),pattern:{type:'integer',minimum:-1,maximum:1023,description:'-1 empty, otherwise zero-based pattern index'}},['track','slot','pattern']),
  op('add_slot',{},[]),
  op('set_automation',{target:str('Automation target from get_project, or alias/parameter or mix:alias/gain'),scope:{anyOf:[pattern,{const:'song'}]},points:{type:'array',minItems:1,maxItems:256,items:obj({at:num('Position in steps'),value:num('Value in engine units'),curve:{enum:['linear','exponential','bezier','step']},tension:num('0–1')},['at','value'])},enabled:bool},['target','scope','points']),
  op('set_play_mode',{song:bool,pattern},['song'])
]
const scope = [{type:'oauth2',scopes:['studio:control']}]
const tool = (name,description,inputSchema,readOnlyHint) => ({name,description,inputSchema,annotations:{readOnlyHint,destructiveHint:!readOnlyHint,openWorldHint:false},_meta:{securitySchemes:scope},securitySchemes:scope})
export const tools = [
  tool('studio_status','Check whether an authenticated MuzikMaker browser is connected. Get studio IDs if multiple tabs are open.',obj(),true),
  tool('list_modules','Read available synths, drums and effects, including parameter ranges and presets.',obj({studio_id:str('Optional studio ID if several tabs are connected')}),true),
  tool('get_project','Read the current project summary, track IDs, FX, mixer and automation targets. Set detail to true to include the patterns and curves of a specific track.',obj({studio_id:str('Optional studio ID'),track,detail:bool}),true),
  tool('edit_project','Apply a validated batch of edits atomically, through the studio undo history. Use the revision returned by get_project to avoid overwriting manual changes. Existing audio clips, parallel FX and unimplemented features are not supported.',obj({studio_id:str('Optional studio ID'),revision:str('Revision from get_project'),operations:{type:'array',minItems:1,maxItems:64,items:{oneOf:operations}}},['revision','operations']),false),
  tool('transport','Play, pause, stop or seek in an open studio. Audio must first be enabled by clicking Audio on in the browser.',obj({studio_id:str('Optional studio ID'),action:{enum:['play','pause','stop','seek']},step:int('Zero-based position for seek')},['action']),false)
]
