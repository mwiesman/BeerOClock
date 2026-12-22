'worklet';

/** Picks which style draws the scene. Every style draws the same simulation. */
import { Skia } from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import type { PourStyle } from '../../data/pourStyles';
import type { ContainerShape } from '../containers';
import type { Stage } from '../draw';
import { Art, createArt, drawFrame } from '../render';
import type { Sim } from '../simulation';
import { CartoonArt, createCartoon, drawCartoon } from './cartoon';
import { ChalkArt, createChalk, drawChalk } from './chalk';
import { createNeon, drawNeon, NeonArt } from './neon';
import { createPixel, drawPixel, PixelArt } from './pixel';
import { createSpace, drawSpace, SpaceArt } from './space';

/** One style, set up for one vessel and screen. Exactly one of the arts is filled in. */
export interface Scenery {
  style: PourStyle;
  painted?: Art; cartoon?: CartoonArt; pixel?: PixelArt; chalk?: ChalkArt; neon?: NeonArt; space?: SpaceArt;
}

/** `poured` is how many beers have been poured out before this one. */
export function createScenery(style: PourStyle, shape: ContainerShape, stage: Stage, poured: number): Scenery {
  switch (style) {
    case 'cartoon': return { style, cartoon: createCartoon(shape, stage) };
    case 'pixel': return { style, pixel: createPixel(shape, stage) };
    case 'chalk': return { style, chalk: createChalk(shape, stage, poured) };
    case 'neon': return { style, neon: createNeon(shape, stage) };
    case 'space': return { style, space: createSpace(shape, stage) };
    default: return { style, painted: createArt(shape, stage, style === 'backbar') };
  }
}

export function recordScene(sim: Sim, scenery: Scenery, stage: Stage): SkPicture {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, stage.width, stage.height));
  if (scenery.painted) drawFrame(canvas, sim, scenery.painted, stage);
  else if (scenery.cartoon) drawCartoon(canvas, sim, scenery.cartoon, stage);
  else if (scenery.pixel) drawPixel(canvas, sim, scenery.pixel, stage);
  else if (scenery.chalk) drawChalk(canvas, sim, scenery.chalk, stage);
  else if (scenery.neon) drawNeon(canvas, sim, scenery.neon, stage);
  else if (scenery.space) drawSpace(canvas, sim, scenery.space, stage);
  return recorder.finishRecordingAsPicture();
}
