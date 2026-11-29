/** @jsxImportSource @quajs/quaui */
import { Box } from '../../src/jsx/index.js'
import { analyzeQssSource, compileQuiTsxProjection } from '../../src/compiler/runtime.js'

export const sheet = `
  #root { width: 160px; height: 120px; border-width: 4px; border-style: solid; padding: 8px; background-color: #ffffff; }
  #plain, #group, #raised, #peer, #nested, #negative {
    position: absolute; left: 10px; top: 8px; width: 80px; height: 36px;
  }
  #plain { padding: 3px; background-color: #aaaaaa; }
  #group { z-index: 0; background-color: #dd3333; }
  #nested { z-index: 99; left: 0px; top: 0px; background-color: #dd8800; }
  #peer { z-index: 2; background-color: #339933; }
  #raised { z-index: 3; left: 0px; top: 0px; background-color: #0066cc; }
  #negative { z-index: -1; left: 0px; top: 0px; background-color: #660099; }
  #thumbnail, #movie, #sound { position: absolute; left: 0px; top: 0px; }
  #thumbnail { left: 12px; }
  #badge { position: absolute; right: 6px; bottom: 4px; width: 50px; height: 24px; padding: 2px; box-sizing: border-box; }
`
export const tree = <Box id="root">
  <Box id="plain"><Box id="raised" onClick="hit" style={{
    ':hover': { backgroundColor: '#223344' },
    ':active': { backgroundColor: '#102030' },
    ':focus-visible': { backgroundColor: '#663399' },
  }} /><Box id="negative" /></Box>
  <Box id="group" shaders={[{ wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }', progress: 0.5, params: [1, 0, 0, 0] }]}><Box id="nested" /></Box><Box id="peer" />
  <Box id="badge" />
  <img id="thumbnail" src="media/picture.png" width={4} height={3} alt="Preview" />
  <video id="movie" src="media/movie.mp4" width={6} height={4} autoplay muted loop />
  <audio id="sound" src="media/tone.wav" muted autoplay volume={0.25} playbackRate={1.25} />
</Box>

export const compiled = compileQuiTsxProjection(tree, { qss: analyzeQssSource(sheet) })
