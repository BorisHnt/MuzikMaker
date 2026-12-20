import { bounce } from './bounce.js'

self.onmessage = ({data})=>{
  try {
    const bytes = bounce(data)
    self.postMessage(bytes,[bytes])
  } catch(e) { self.postMessage({error:e.message}) }
}
