/** Fictional fixture for the isolated local server. Not imported by the Lambda. */
import { create, join, newId, note, rotateInvite, update } from './model.ts';
import type { Store } from './store.ts';
import { DAY } from './validation.ts';

export async function demo(store: Store, subject: string) {
  const now = Date.now();
  const players = [
    ['Aanya', 'Patna', 'Illustrated book of constellations', 'I love discovering the winter sky.'],
    ['Dev', 'Mumbai', 'A small sketchbook', 'Pocket size, plain pages for train journeys.'],
    ['Mira', 'Pune', 'Single-origin coffee', 'Medium roast and whole beans.'],
    ['Rohan', 'Jaipur', 'A puzzle for rainy days', 'I like landscapes, around 500 pieces.'],
    ['Zoya', 'Bengaluru', 'A terracotta planter', 'Something small enough for a windowsill.'],
    ['Kabir', 'Kolkata', 'A linen notebook', 'Dotted pages or plain, any colour.'],
  ];
  const state = create(subject, {
    name: 'The Winter Circle', budget: 1500, currency: 'INR',
    deadline: new Date(now + 14 * DAY).toISOString().slice(0,10),
    timezone: 'Asia/Kolkata', displayName: players[0][0], city: players[0][1],
  }, now);
  const invite = rotateInvite(state, now);
  for (const [displayName, city] of players.slice(1)) {
    join(state, 'demo:' + newId(), invite, {displayName, city}, now);
  }
  const ids = state.members.map(m => m.id);
  for (const [i, m] of state.members.entries()) {
    const [, , title, detail] = players[i];
    update(state, m, {
      wishlist: [{title, note:detail}],
      avoid: i === 1 ? 'No leather covers, please.' : '',
    }, now);
    m.leaving = i === 1;
    m.assignmentVersion = 1;
    m.opened = i === 2 || i === 4 || i === 5;
    m.locked = i === 4;
    state.assignments[m.id] = ids[(i + 1) % ids.length];
  }
  // After Dev leaves, Aanya cannot take Mira's name directly. A legal repair
  // requires precisely two changes. Zoya's existing purchase remains protected.
  state.exclusions = [[ids[0],ids[2]]];
  state.status = 'drawn';
  state.inviteDigest = null;
  state.drawnFrom = 6;
  state.version = 7;
  note(state, now, 'Private envelopes are ready.');
  await store.commit(undefined, state);
  return state.id;
}
