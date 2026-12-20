// The bridge exposes a narrow typed interface, never arbitrary JS or shell execution.
const obj = (properties = {}, required = []) => ({type:'object',properties,required,additionalProperties:false})
const str = (description) => ({type:'string',description})
const num = (description) => ({type:'number',description})
const int = (description) => ({type:'integer',description})
const bool = {type:'boolean'}
const track = str('Track UUID from get_project, or an alias declared by an earlier add_track operation')
const pattern = {type:'integer',minimum:0,maximum:1023,description:'Zero-based pattern index'}
const op = (name,props,required) => obj({op:{const:name,type:'string'},...props},['op',...required])
export const operations = [
  op('set_tempo',{bpm:{type:'number',minimum:40,maximum:240}},['bpm']),
  op('add_track',{type:str('Instrument module ID from list_modules'),alias:str('Optional batch-local alias'),name:str('Track name')},['type']),
  op('add_effect',{track,type:str('Effect module ID'),alias:str('Optional batch-local alias'),source:track},['track','type']),
  op('set_parameter',{unit:str('Instrument/effect UUID or batch-local alias'),parameter:str('Parameter key'),value:num('Value in the engine units')},['unit','parameter','value']),
  op('set_mix',{track,gain:num('dB: -60 to +6'),pan:num('-1 to +1'),mute:bool,solo:bool},['track']),
  op('set_master',{gain:num('dB: -60 to +6')},['gain']),
  op('set_step',{track,pattern,step:int('Step 0–31'),on:bool,velocity:int('1–127'),probability:int('0–100'),timing:int('ms -30 to 30'),ratchet:int('1–4'),accent:bool},['track','pattern','step','on']),
  op('add_note',{track,pattern,start:num('Start in sequencer steps'),note:int('MIDI pitch 12–119'),duration:num('Length in steps'),velocity:int('1–127'),slide:bool,glide:num('Glide length 0–8 steps'),bend:num('Final pitch offset in semitones -12 to 12'),curve:num('Glide shape 0–1'),expression:num('Final volume fraction 0–1')},['track','pattern','start','note','duration']),
  op('set_clip',{track,slot:int('Zero-based interval of project.length steps. Partial overlaps are rejected'),pattern:{type:'integer',minimum:-1,maximum:1023,description:'-1 empty, otherwise zero-based pattern index'}},['track','slot','pattern']),
  op('add_slot',{},[]),
  op('set_automation',{target:str('Automation target ID from get_project'),scope:{anyOf:[pattern,{const:'song'}]},points:{type:'array',minItems:1,maxItems:256,items:obj({at:num('Position in steps'),value:num('Value in engine units'),curve:{enum:['linear','exponential','bezier','step']},tension:num('0–1')},['at','value'])},enabled:bool},['target','scope','points']),
  op('set_play_mode',{song:bool,pattern},['song'])
]
const scope = [{type:'oauth2',scopes:['studio:control']}]
const tool = (name,description,inputSchema,readOnlyHint) => ({name,description,inputSchema,annotations:{readOnlyHint,destructiveHint:!readOnlyHint,openWorldHint:false},_meta:{securitySchemes:scope},securitySchemes:scope})
export const tools = [
  tool('studio_status','Check whether an authenticated MuzikMaker browser is connected. Get studio IDs if multiple tabs are open.',obj(),true),
  tool('list_modules','Read available synths, drums and effects, including parameter ranges and presets.',obj({studio_id:str('Optional studio ID if several tabs are connected')}),true),
  tool('get_project','Read the current project summary, track IDs, FX, mixer and automation targets. Set detail to true to include the patterns and curves of a specific track.',obj({studio_id:str('Optional studio ID'),track,detail:bool}),true),
  tool('edit_project','Apply a validated batch of edits atomically, through the studio undo history. Use the revision returned by get_project to avoid overwriting manual changes. Existing audio clips, parallel FX and unimplemented features are not supported.',obj({studio_id:str('Optional studio ID'),revision:str('Revision from get_project'),operations:{type:'array',minItems:1,maxItems:64,items:{oneOf:operations}}},['revision','operations']),false),
  tool('transport','Play, pause or stop in an open studio. Audio must first be enabled by clicking Audio on in the browser.',obj({studio_id:str('Optional studio ID'),action:{enum:['play','pause','stop']}},['action']),false)
]
