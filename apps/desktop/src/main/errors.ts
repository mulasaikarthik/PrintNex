/** An error whose message is safe and useful to show to the operator. */
export class UserError extends Error {
  override name = 'UserError';
}
