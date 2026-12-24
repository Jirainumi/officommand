import { useOffice } from '../../client';
import { ahead } from '../plan/layout';
import { isFree } from '../plan/walkways';
import type { World } from '../world';

/** Into the eyes of the person next to the user, and back again. */
export function changeEyes(world: World) {
  const { camera, aim, leave } = useOffice.getState();
  if (camera.kind === 'walk') {
    if (world.reading) aim({ kind: 'eyes', agentId: world.reading });
    return;
  }
  if (camera.kind !== 'eyes') return;
  if (!world.onFoot) return leave();
  // Back on one's own feet, next to the person.
  const person = world.crowd.people.get(camera.agentId);
  const spot =
    person &&
    [2.4, -2.4, 1.6, -1.6, Math.PI]
      .map((side) => ahead(person, person.heading + side, 1))
      .find((at) => isFree(at, 0.27));
  if (person && spot) {
    const heading = Math.atan2(person.x - spot.x, person.z - spot.z);
    Object.assign(world.walker, spot, { heading, pitch: -0.1 });
  }
  aim({ kind: 'walk' });
}

/** With the person next to the user, or the one whose eyes they look through. */
export function talk({ reading }: World) {
  const { service, openChat } = useOffice.getState();
  if (reading && service?.chat) openChat(reading);
}
