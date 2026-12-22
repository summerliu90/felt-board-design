import type { Layer } from '../types'
import { contentMatrix, frameOf, IDENTITY, multiply, type Mat } from '../render/geometry'
import { imageEditability } from './editable.mjs'

// Groups can scale and rotate their children. Use the same transforms as the canvas;
// translation does not affect the printed length of the two pixel axes.
export function sourceWarnings(layers: Layer[], unitsPerCm = 20) {
  const warnings: { name: string; label: string }[] = []
  function visit(layer: Layer, parent: Mat) {
    if (!layer.visible || layer.opacity === 0) return
    if (layer.type === 'group') {
      const matrix = multiply(parent, contentMatrix(layer, frameOf(layer)))
      for (const child of layer.children ?? []) visit(child, matrix)
    } else if (layer.type === 'image' && layer.image) {
      const [a,b,c,d] = multiply(parent, contentMatrix(layer, frameOf(layer)))
      const {crop, originalWidth, originalHeight} = layer.image
      const width = (crop?.width ?? originalWidth ?? layer.width) * Math.hypot(a,b)
      const height = (crop?.height ?? originalHeight ?? layer.height) * Math.hypot(c,d)
      const info = imageEditability({...layer, width, height}, unitsPerCm)
      if (info.low) warnings.push({name:layer.name, label:info.label})
    }
  }
  for (const layer of layers) visit(layer, IDENTITY)
  return warnings
}
