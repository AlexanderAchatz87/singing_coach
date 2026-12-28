import { abgleichen, type Klang } from './abgleich';
import type { Lied } from '../types';

onmessage = (e: MessageEvent<{ lied: Lied; klang: Klang }>) => postMessage(abgleichen(e.data.lied, e.data.klang));
