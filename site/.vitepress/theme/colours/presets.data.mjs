// The presets for the Colours pages, read when the site is built.
import { presetRows } from './presets.mjs';

export default {
  watch: ['../../../../src/render/colors.ts', './presets.mjs'],
  load: () => presetRows(),
};
