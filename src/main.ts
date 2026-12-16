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
const localIcons = [...document.images].filter(image => image.src.startsWith(location.origin + '/'))
const artwork = [...document.querySelectorAll<HTMLLinkElement>('link[rel=preload][as=image]')]
  .filter(link => (!link.media || matchMedia(link.media).matches) && !localIcons.some(icon => icon.src === link.href))
  .map(link => {
    const image = new Image()
    image.src = link.href
    return image.decode()
  })
const fonts = [document.fonts.load('700 18px Caudex'), document.fonts.load('500 16px "Source Sans"')]
Promise.allSettled([...artwork, ...fonts, ...localIcons.map(icon => icon.decode())]).then(async () => {
  await document.fonts.ready
  document.getElementById('app')?.removeAttribute('data-starting')
})
