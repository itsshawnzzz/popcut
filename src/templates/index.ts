import type { Template } from '../core/template';
import flash from './flash.json';
import pop from './pop.json';
import stack from './stack.json';

/** To add a template, drop a JSON file here and list it. */
export const templates = [pop, stack, flash] as Template[];
