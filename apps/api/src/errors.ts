/** Only these curated messages can leave the API. No request, graph or AWS errors are logged. */
export class Problem extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function bad(message = 'Check the details and try again.'): never {
  throw new Problem(400, 'BAD_REQUEST', message);
}
export function forbidden(): never {
  throw new Problem(403, 'FORBIDDEN', 'This action is not available to your role.');
}
export function unauthorized(): never {
  throw new Problem(401, 'UNAUTHORIZED', 'Please sign in again.');
}
export function missing(): never {
  throw new Problem(404, 'NOT_FOUND', 'This exchange is not available.');
}
export function conflict(): never {
  throw new Problem(409, 'VERSION_CONFLICT', 'The exchange changed. Refresh before continuing.');
}
export function frozen(): never {
  throw new Problem(409, 'FROZEN', 'This action is unavailable at this stage of the exchange.');
}
export function badInvite(): never {
  throw new Problem(400, 'INVALID_INVITE', 'This invitation is invalid, expired, or no longer open.');
}
export function impossibleRepair(): never {
  throw new Problem(409, 'NO_REPAIR', 'No safe change is possible with this group, its rules and any protected gifts. Nothing changed.');
}
