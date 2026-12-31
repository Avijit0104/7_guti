// The kids you can play as: the nine from Double Take (Avijit, his cousins Titun, Lullu, Vombol and Bisu, and
// his childhood friends Kanu, Munu, Suvo and Guddu), plus Sat Guti's own Koli and Priyanka. Their looks live in js/kids/cast.js.
// kid: the code-built figure (js/kid.js) shown for a moment while the real kids are still loading.
import { CAST as KIDS } from './kids/cast.js';

const FALLBACK = { Avijit: 0, Titun: 5, Vombol: 2, Lullu: 7, Bisu: 3, Kanu: 8, Munu: 6, Suvo: 1, Guddu: 4, Koli: 7, Priyanka: 5, Panka: 4, Bapi: 2, Tumpa: 5 };
export const CAST = KIDS.map((c, i) => ({ ...c, kid: FALLBACK[c.name] ?? i }));
export const CHARACTER_NAMES = CAST.map((c) => c.name);
