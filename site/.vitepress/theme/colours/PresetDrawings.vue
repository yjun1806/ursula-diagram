<script setup>
// The drawings of one colour preset in both schemes side by side, read from the engine at build time
// (./presets.data.mjs). Each panel sets every colour variable of its scheme, so the light panel stays light on a dark
// page and the other way round.
//
// Usage in Markdown: <PresetDrawings name="blueprint" />
import { computed } from 'vue';
import { data as presets } from './presets.data.mjs';
import { useLang, useWords } from '../locale.js';

const props = defineProps({ name: { type: String, required: true } });

const code = useLang();
const WORDS = {
  en: { light: 'Light', dark: 'Dark' },
  ko: { light: '밝은 모드', dark: '어두운 모드' },
};
const w = useWords(WORDS, code);

const preset = computed(() => {
  const found = presets.find((p) => p.name === props.name);
  if (!found) throw new Error(`PresetDrawings: no preset named ${props.name}`);
  return found;
});

/** The variables of a scheme as an inline style: they beat the fallbacks written into the drawing. */
const vars = (mode) => Object.entries(preset.value[mode]).map(([name, value]) => `--ursula-${name}:${value}`).join(';');
</script>

<template>
  <div class="pd">
    <figure v-for="mode in ['light', 'dark']" :key="mode" class="pd-panel" :style="vars(mode)">
      <figcaption class="pd-label">{{ w[mode] }}</figcaption>
      <div v-for="d in preset.drawings" :key="d.id" class="pd-drawing" v-html="d[mode]" />
    </figure>
  </div>
</template>

<style scoped>
.pd {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin: 16px 0 20px;
}
@media (max-width: 720px) {
  .pd {
    grid-template-columns: minmax(0, 1fr);
  }
}
.pd-panel {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 12px;
  min-width: 0;
  background: var(--ursula-paper);
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
}
.pd-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--ursula-muted);
}
.pd-drawing {
  overflow-x: auto;
}
.pd-drawing :deep(svg) {
  display: block;
  max-width: 100%;
  height: auto;
}
</style>
