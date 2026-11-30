import { mountTodo } from './app.js'
import { MIN_HEIGHT, MIN_WIDTH } from './view.js'

const stage = document.querySelector<HTMLElement>('#stage')!
// Fill the window up to a phone-like card; the layout never goes below its minimum.
const size = () => ({
  width: Math.max(MIN_WIDTH, Math.min(window.innerWidth - 32, 560)),
  height: Math.max(MIN_HEIGHT, Math.min(window.innerHeight - 32, 760)),
})
const fit = () => {
  const { width, height } = size()
  Object.assign(stage.style, { width: `${width}px`, height: `${height}px` })
}
fit()
const app = mountTodo(stage, { stage: size })
window.addEventListener('resize', () => {
  fit()
  app.render()
})
