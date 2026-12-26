// Operating room: every procedure, grouped by specialty. Each one is its own small game (see engine.js for the shape).
import { HEART } from './procs/heart.js';
import { BRAIN } from './procs/brain.js';
import { EYE } from './procs/eye.js';
import { ENT } from './procs/ent.js';
import { LUNG } from './procs/lung.js';
import { GUT } from './procs/gut.js';
import { KIDNEY } from './procs/kidney.js';
import { BONE } from './procs/bone.js';
import { SKIN } from './procs/skin.js';
import { WOMEN } from './procs/women.js';
import { CANCER } from './procs/cancer.js';

export const SPECIALTIES = [
  { id: 'heart', name: 'Heart & vessels' }, { id: 'brain', name: 'Brain & nerves' }, { id: 'eye', name: 'Eye' },
  { id: 'ent', name: 'Ear, nose & throat' }, { id: 'lung', name: 'Lungs' }, { id: 'gut', name: 'Stomach & gut' },
  { id: 'kidney', name: 'Kidney & bladder' }, { id: 'bone', name: 'Bones & joints' }, { id: 'skin', name: 'Skin & repair' },
  { id: 'women', name: "Women's health" }, { id: 'cancer', name: 'Cancer' },
];
export const PROCS = [...HEART, ...BRAIN, ...EYE, ...ENT, ...LUNG, ...GUT, ...KIDNEY, ...BONE, ...SKIN, ...WOMEN, ...CANCER];
