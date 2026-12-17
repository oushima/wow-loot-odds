import { createVaporApp } from 'vue'
import './style.css'
import App from './App.vue'
import { hasPlanParams, lastPlan } from './plans'

// KEEP: a shared link takes precedence. Resolve the saved plan before mounting
// so the example never flashes first. See the return-visit browser check.
const remembered = hasPlanParams(location.search) ? null : await lastPlan().catch(() => null)
createVaporApp(App, { remembered }).mount('#app')
// KEEP: a cold load showed fallback type and bare parchment for dozens of frames.
// The startup test delays both resources. Decode them in parallel before the first paint.
const artwork = [...document.images].filter(image => image.src.startsWith(location.origin + '/'))
const fonts = [document.fonts.load('700 18px Caudex'), document.fonts.load('500 16px "Source Sans"')]
Promise.allSettled([...fonts, ...artwork.map(image => image.decode())]).then(async () => {
  await document.fonts.ready
  document.getElementById('app')?.removeAttribute('data-starting')
})
