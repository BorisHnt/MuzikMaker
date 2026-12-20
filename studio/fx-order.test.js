import test from 'node:test'
import assert from 'node:assert/strict'
import { demo, makeModule, validate } from './project.js'
import { makeLane } from './automation.js'
import { Engine } from './engine.js'
import { bounce } from './bounce.js'
import { dropPosition, moveEffect } from './fx-order.js'

test('Rack handles folded and expanded effects in both directions',()=>{
  const panels=[{top:0,bottom:148},{top:155,bottom:197},{top:204,bottom:420}]
  const drop=(from,y)=>dropPosition(panels,from,50,y,true).to
  assert.equal(drop(0,173),1)
  assert.equal(drop(0,222),2)
  assert.equal(drop(2,18),0)
  assert.equal(drop(2,180),1)
  assert.equal(drop(1,151),1)
  assert.equal(drop(1,199),1)
})

test('Routing uses the target line and gap, including wrapped chains',()=>{
  const chips=Array.from({length:6},(_,i)=>({
    left:i%3*110,right:i%3*110+90,top:i<3?0:38,bottom:i<3?28:66
  }))
  const drop=(from,x,y)=>dropPosition(chips,from,x,y,false).to
  assert.equal(drop(0,155,15),1)
  assert.equal(drop(0,320,44),5)
  assert.equal(drop(5,45,12),0)
  assert.equal(drop(4,100,45),4)
  assert.equal(drop(4,15,45),3)
  assert.equal(drop(3,215,15),2)
})

test('Moves preserve identity, automation, sidechains and running DSP state',()=>{
  const p=demo(),t=p.tracks[0]
  const [drive,limiter]=t.fx
  const side={...makeModule('pulse-sc1'),source:p.tracks[1].id}
  const duplicate=makeModule(drive.type)
  duplicate.params.bypass=1
  t.fx.push(side,duplicate)
  p.lanes=[makeLane(p,drive.id+'/drive',0)]
  const engine=new Engine(48000)
  engine.update(p)
  const before=engine.tracks.get(t.id).units
  assert.ok(moveEffect(t,0,3))
  assert.deepEqual(t.fx,[limiter,side,duplicate,drive])
  assert.equal(t.fx[3],drive)
  assert.equal(t.fx[2].params.bypass,1)
  assert.equal(t.fx[1].source,p.tracks[1].id)
  const restored=validate(JSON.parse(JSON.stringify(p)))
  engine.update(restored)
  assert.ok(engine.automation.buses.get(drive.id).drive)
  for(const f of t.fx)assert.equal(engine.tracks.get(t.id).units.get(f.id),before.get(f.id))
  assert.ok(moveEffect(t,3,0))
  for(const [a,b] of [[1,1],[0,4],[-1,0],[1,.5]])assert.equal(moveEffect(t,a,b),false)
  assert.deepEqual(t.fx,[drive,limiter,side,duplicate])
})

test('Effect order reaches the rendered signal and moving back restores the original WAV',()=>{
  const p=demo()
  p.tracks.length=1;p.length=2
  const t=p.tracks[0]
  t.fx[1].params.gain=12
  const start=bounce(p,24000)
  moveEffect(t,0,1)
  assert.notDeepEqual(bounce(p,24000),start)
  moveEffect(t,1,0)
  assert.deepEqual(bounce(p,24000),start)
})
