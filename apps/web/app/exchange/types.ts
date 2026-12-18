import type { Action, ActionFields, Exchange, ExchangeResponse } from '@santa/contracts';
import type { Task } from './Common';

export interface RoomActions extends Task {
  room: Exchange;
  send: <K extends Action>(action: K, fields: ActionFields[K], expected?: number) => Promise<ExchangeResponse | undefined>;
}
export interface SignedRoom extends RoomActions {
  invite: string;
  local: boolean;
  offline: boolean;
  refresh: () => void;
  clearInvite: () => void;
}
