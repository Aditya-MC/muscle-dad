/**
 * Where to go after a successful login/register. Set by the auth form before submitting. Both
 * the form and the GuestOnly guard read it (whichever runs first wins; they agree), and it is
 * overwritten on every submit, so it never needs clearing.
 */
let target: string | null = null;

export const postAuthRedirect = {
  set: (path: string | null) => {
    target = path;
  },
  /** Side-effect free; safe to call during render (StrictMode renders twice). */
  peek: (): string | null => target,
};
