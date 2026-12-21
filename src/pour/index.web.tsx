import type { ComponentProps } from 'react';
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type PourSceneComponent from './PourScene';

const CANVASKIT = 'https://cdn.jsdelivr.net/npm/canvaskit-wasm@0.40.0/bin/full/';

/** Browsers have to download Skia (as WebAssembly) before anything can draw. */
export default function PourScene(props: ComponentProps<typeof PourSceneComponent>) {
  return (
    <WithSkiaWeb
      opts={{ locateFile: (file) => CANVASKIT + file }}
      getComponent={() => import('./PourScene')}
      componentProps={props}
    />
  );
}
