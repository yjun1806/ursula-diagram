import type { Styles } from '../types.ts';

/** A `text` node placed inside a set or a union. */
export interface VennText {
  id: string;
  label: string;
  line: number;
}

export interface VennSet {
  id: string;
  label: string;
  size?: number;
  sizeText?: string;
  texts: VennText[];
  line: number;
}

export interface VennUnion {
  /** Ids of the sets, in the order written. */
  ids: string[];
  label?: string;
  size?: number;
  sizeText?: string;
  texts: VennText[];
  line: number;
}

export interface Venn {
  title?: string;
  accTitle?: string;
  sets: VennSet[];
  unions: VennUnion[];
  /**
   * What the `style` lines ask: of a set under `set:<id>`, of a union under `union:<ids as the union wrote them, joined by commas>`,
   * of a text under `text:<id>`; and what was not applied of them.
   */
  styles?: Styles;
}
