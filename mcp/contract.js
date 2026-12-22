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
  start:num('Start in sequencer steps'),note:int('MIDI pitch 0–127'),duration:num('Length in steps'),
  velocity:int('1–127'),slide:bool,glide:num('Automatic glide length, 0–8 steps'),
  glideFrom:{type:['string','null'],description:'Source note UUID or alias for a directed polyphonic glide. The slide plays from the end of the source to the start of the destination. Null uses automatic chord voice leading.'},
  glideSources:{type:'array',uniqueItems:true,items:str('Source note UUID or alias'),description:'Replace the complete list of directed glide sources. Send slide: true to enable the links. Do not combine with glideFrom.'},
  bend:num('Final pitch offset in semitones -12 to 12'),curve:num('Glide shape 0–1'),
  expression:num('Final volume fraction 0–1'),accent:bool,detune:num('Pitch offset in semitones')
}
const spectrum = {type:'array',minItems:32,maxItems:32,items:{type:'number',minimum:0,maximum:1}}
const genome = obj({
  which:{enum:['a','b','child']},ratio:num('FM ratio'),index:num('FM index'),grainPitch:num('Grain pitch ratio'),
  spectrum,harmonic:int('Harmonic number 1–32'),amplitude:num('Harmonic amplitude 0–1')
},['which'])
const alias=str('Optional batch-local alias')
const scopePattern={anyOf:[pattern,{const:'song'}]}
const points={type:'array',minItems:1,maxItems:256,items:obj({
  at:num('Position in steps'),value:num('Value in engine units'),
  curve:{enum:['linear','exponential','bezier','step']},tension:num('0–1')
},['at','value'])}
const drumFields={step:int('Step 0–31'),on:bool,velocity:int('1–127'),probability:int('0–100'),
  timing:int('ms -30 to 30'),ratchet:int('1–4'),accent:bool}
export const operations = [
  op('set_grid',{division:{enum:[8,16,32]},length:{type:'integer',minimum:1,maximum:32}},[]),
  op('set_midi_period',{track,pattern,length:{type:'integer',minimum:1,maximum:2048,description:'MIDI cycle in steps. One measure is the project division.'}},['track','pattern','length']),
  op('resize_song',{length:int('Song length in steps. Shortening preserves clips, sections and automation.')},['length']),
  op('move_track',{track,index:int('New zero-based index')},['track','index']),
  op('duplicate_track',{track,index:int('Insertion index'),name:str('Name for duplicate'),copy_clips:bool,copy_automation:bool,alias},['track']),
  op('remove_tracks',{tracks:{type:'array',minItems:1,maxItems:64,uniqueItems:true,items:track}},['tracks']),
  op('copy_pattern',{track,source:pattern,destination:pattern,copy_automation:bool},['source','destination']),
  op('clear_pattern',{track,pattern,clear_automation:bool},['pattern']),
  op('set_notes',{track,pattern,notes:{type:'array',maxItems:256,items:obj(noteFields,['start','note','duration'])},
    replace:{...bool,description:'Replace pattern notes by default. False appends.'}},['track','pattern','notes']),
  op('edit_glide_links',{track,pattern,length:int('Pattern cycle length, defaults to the MIDI pattern period. A destination may have several sources. A source may be reused for several destinations.'),
    links:{type:'array',minItems:1,maxItems:64,items:obj({
      from:{type:['string','null'],description:'Source note UUID or alias to add. Null removes all incoming links unless remove_from is supplied.'},
      to:str('Destination note UUID or alias'),remove_from:str('With from set to null, remove just this source UUID or alias.'),glide:num('Optional timing in steps if this note later uses automatic glide'),curve:num('Optional curve, 0 to 1')
    },['from','to'])}},['track','pattern','links']),
  op('set_steps',{track,pattern,steps:{type:'array',maxItems:32,items:obj(drumFields,['step','on'])},
    replace:{...bool,description:'True clears steps before applying the batch. Default false.'}},['track','pattern','steps']),
  op('transform_notes',{track,pattern,from:num('Inclusive range start'),to:num('Exclusive range end'),length:int('Cycle length, defaults to the MIDI pattern period'),
    transpose:int('Signed semitones, −48 to 48'),velocity_scale:num('Multiplier, 0 to 4'),
    snap:{enum:[4,8,16,32,64],description:'Quantize to this note denominator'}},['track','pattern']),
  op('trim_clip',{track,clip,start:int('New start in steps'),end:int('New exclusive end in steps')},['track','clip']),
  op('edit_clip_group',{clips:{type:'array',minItems:1,maxItems:64,items:clip},
    action:{enum:['move','copy','duplicate','remove']},delta:int('Step offset for move or copy')},['clips','action']),
  op('merge_midi_clips',{clips:{type:'array',minItems:2,maxItems:64,uniqueItems:true,items:clip},
    name:str('Optional name for the new clip'),alias},['clips']),
  op('reset_parameters',{unit:str('Module UUID or alias'),parameters:{type:'array',minItems:1,maxItems:512,items:str('Parameter key')}},['unit']),
  op('edit_automation',{id:str('Automation lane UUID or alias'),enabled:bool,min:num('Lower value bound'),max:num('Upper value bound'),
    points,remove_at:{type:'array',maxItems:256,items:num('Position of a point to remove')}},['id']),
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
  op('set_step',{track,pattern,...drumFields},['track','pattern','step','on']),
  op('add_note',{track,pattern,...noteFields,alias:str('Batch-local alias')},['track','pattern','start','note','duration']),
  op('edit_note',{track,pattern,id:str('Note UUID or alias'),...noteFields,remove:bool},['track','pattern','id']),
  op('add_clip',{track,...clipFields,alias:str('Batch-local alias')},['track','start','length']),
  op('edit_clip',{track,clip,...clipFields,copy:bool,destination:track,unlink:bool,remove:bool,alias:str('Batch-local alias')},['track','clip']),
  op('split_clip',{track,clip,at:int('Zero-based song step strictly inside the clip. The right clip gets an independent pattern.'),alias:str('Alias for the right clip')},['track','clip','at']),
  op('split_clips',{clips:{type:'array',minItems:1,maxItems:64,uniqueItems:true,items:clip},
    at:int('Zero-based song step. Split all listed clips crossing this position and return their right-hand clip IDs.')},['clips','at']),
  op('split_notes',{track,pattern,ids:{type:'array',minItems:1,maxItems:256,uniqueItems:true,items:str('Note UUID or batch-local alias')},
    at:num('Position in pattern steps, including fractional steps. Split selected notes crossing this position.'),
    length:int('Pattern cycle length, defaults to the MIDI pattern period'),alias:str('For a single selected note, batch-local alias for the new right-hand note')},['track','pattern','ids','at']),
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
  op('set_automation',{target:str('Automation target from get_project, or alias/parameter or mix:alias/gain'),scope:scopePattern,
    points,enabled:bool,min:num('Lower value bound'),max:num('Upper value bound'),alias},['target','scope','points']),
  op('set_play_mode',{song:bool,pattern},['song'])
]
const scope=[{type:'oauth2',scopes:['studio:control']}]
const studio_id=str('Optional studio ID if several tabs are connected')
const tool=(name,description,props,required,readOnlyHint,destructiveHint=!readOnlyHint)=>({
  name,description,inputSchema:obj({studio_id,...props},required),
  annotations:{readOnlyHint,destructiveHint,openWorldHint:false},
  _meta:{securitySchemes:scope},securitySchemes:scope
})
export const tools = [
  {...tool('studio_status','Check whether an authenticated MuzikMaker browser is connected.',{},[],true),inputSchema:obj()},
  tool('list_modules','Read module parameter keys, ranges, choices and presets. Use compact=true to list IDs, then pass module for one full schema.',
    {module:str('Exact module ID, such as nexus-f4'),kind:{enum:['instrument','effect']},compact:bool},[],true),
  tool('get_project','Read the current project revision, tracks, mix and arrangement. Use compact=true for a large project and track_only with a track UUID for targeted reads.',
    {track,track_only:bool,detail:bool,pattern,compact:bool,include_targets:bool,from:num('First note start in steps, inclusive'),to:num('Last note start in steps, exclusive')},[],true),
  tool('get_automation','Read automation curves with their actual point values. Filter by lane, target, track or scope.',
    {id:str('Lane UUID'),target:str('Automation target ID'),track,scope:scopePattern},[],true),
  tool('session_info','Read playback position, selected track, current view, audio readiness, recent track peaks, audio performance summary and undo availability.',{},[],true),
  tool('get_performance','Read current audio/DSP diagnostics and recent local performance history. DSP load is relative to the render deadline, not system CPU. Memory is limited to the stereo ring and optional browser JS heap. Enable DSP profiler in Settings for timings.',
    {limit:{type:'integer',minimum:1,maximum:60,description:'Number of one-second historical samples (default 15)'},offset:{type:'integer',minimum:0,maximum:299,description:'Skip this many newest historical samples (default 0)'},include_modules:{...bool,description:'Include current per-module DSP timings (default true)'}},[],true),
  tool('audio_monitor','Enable, disable or inspect a local rolling 30-second stereo master-output capture. Disabled by default; no microphone, no continuous network transfer. Stop clears the buffer.',{action:{enum:['start','stop','status']}},['action'],false,false),
  tool('capture_audio','Return the latest output excerpt as a bounded WAV audio content block with measured mix and spectrum. Monitor must be enabled first.',{seconds:{type:'number',minimum:.25,maximum:5},offset_seconds:{type:'number',minimum:0,maximum:29.99,description:'Seconds before the newest captured sample at which the excerpt ends; default 0'}},[],true),
  tool('analyze_mix','Measure the recent captured master PCM: sample peaks, RMS, crest, clipping, stereo correlation and side energy. No audio bytes returned.',{seconds:{type:'number',minimum:.25,maximum:5},offset_seconds:{type:'number',minimum:0,maximum:29.99,description:'Seconds before the newest captured sample at which the excerpt ends; default 0'}},[],true),
  tool('analyze_spectrum','Measure recent captured master PCM: stereo frequency band power, peaks, centroid and mix metrics. No audio bytes returned.',{seconds:{type:'number',minimum:.25,maximum:5},offset_seconds:{type:'number',minimum:0,maximum:29.99,description:'Seconds before the newest captured sample at which the excerpt ends; default 0'}},[],true),
  tool('render_audio','Start an offline master or solo track excerpt while paused; poll action read with job_id to retrieve WAV and analysis. Cancel discards the job. No edit to the project.',{action:{enum:['start','read','cancel']},job_id:str('Job ID from start'),track,start_step:int('Start step, defaults to 0'),seconds:{type:'number',minimum:.25,maximum:5}},['action'],false,false),
  tool('edit_project','Apply a validated batch atomically through the studio undo history. Use the revision from get_project. The project is local to the authenticated browser.',
    {revision:str('Revision from get_project'),operations:{type:'array',minItems:1,maxItems:64,items:{oneOf:operations}}},['revision','operations'],false),
  tool('history','Undo or redo the latest project edit in the studio, guarded by its current revision.',
    {revision:str('Revision from get_project'),action:{enum:['undo','redo']}},['revision','action'],false),
  tool('transport','Play, pause, stop or seek in an open studio. Audio must first be enabled locally. For play, step is optional.',
    {action:{enum:['play','pause','stop','seek']},step:int('Zero-based position for seek or play')},['action'],false,false),
  tool('audition','Preview a drum hit or up to eight synth notes in the browser without recording into the project. Omit notes for a drum. Audio must be enabled locally.',
    {track,notes:{type:'array',minItems:1,maxItems:8,uniqueItems:true,items:{type:'integer',minimum:12,maximum:119}},
      velocity:{type:'integer',minimum:1,maximum:127},duration_ms:{type:'integer',minimum:40,maximum:3000}},['track'],false,false),
  tool('focus','Show a studio view and optionally select a track or arranger clip. Playback and project data are unchanged.',
    {view:{enum:['rack','sequencer','arranger','mixer','routing','settings']},track,clip},['view'],false,false)
]
