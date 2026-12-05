import { createRecoveryClient, db } from './data';
import { isAdmin } from './model';
import { passwordError, recoveryTokens, recoveryError, RESET_SENT } from './password-rules';

export async function passwordRecovery(reset: boolean, content: HTMLElement, feedback: HTMLElement) {
  const client = createRecoveryClient();
  const tokens = recoveryTokens(location.hash);
  // Remove credentials/errors immediately, including on invalid or already-used links.
  if (reset) history.replaceState(null, '', location.pathname);
  feedback.textContent = '';
  content.hidden = false;
  const message = (text: string, error = false) => {
    feedback.className = error ? 'error' : 'muted';
    feedback.setAttribute('role', error ? 'alert' : 'status');
    feedback.textContent = text;
  };
  const expired = async () => {
    await client.auth.signOut({scope: 'local'});
    content.innerHTML = '<section class="panel login"><h2>Reset link unavailable</h2><p>This reset link has expired, has already been used, or is invalid. Request a new link to continue.</p><a class="button primary" href="/admin/login?recovery=1">Send a new link</a><p><a href="/admin/login">Back to sign in</a></p></section>';
  };
  if (!reset) {
    content.innerHTML = '<section class="panel login"><h2>Forgot your password?</h2><p>Enter your LIVO admin email to request a reset link.</p><form id="recovery-form"><label class="field">Email<input name="email" type="email" autocomplete="email" required maxlength="254"/></label><button class="primary" type="submit">Send reset link</button></form><p><a href="/admin/login">Back to sign in</a></p></section>';
    const form = content.querySelector<HTMLFormElement>('form')!;
    form.onsubmit = async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector('button')!;
      button.disabled = true;
      message('Sending reset link…');
      try {
        const {error} = await client.auth.resetPasswordForEmail(String(new FormData(form).get('email')).trim(), {
          redirectTo: 'https://livoland.com/admin/reset',
        });
        // Never disclose whether an email belongs to an account.
        if (error && !['user_not_found', 'email_not_confirmed'].includes(error.code || '')) {
          message(recoveryError(error), true);
        } else {
          message(RESET_SENT);
          form.hidden = true;
        }
      } catch {
        message(recoveryError(null), true);
      } finally {button.disabled = false;}
    };
    return;
  }
  if (!tokens) return expired();
  content.innerHTML = '<section class="panel login"><h2>Checking reset link…</h2></section>';
  try {
    const {error} = await client.auth.setSession(tokens);
    if (error) return expired();
    const {data, error: userError} = await client.auth.getUser();
    if (userError || !isAdmin(data.user)) return expired();
  } catch {return expired();}
  content.innerHTML = '<section class="panel login"><h2>Choose a new password</h2><form id="reset-form"><label class="field">New password<input name="password" type="password" autocomplete="new-password" minlength="12" required aria-describedby="password-hint"/></label><p id="password-hint" class="muted">At least 12 characters. A long, unique passphrase is strongest; avoid names and reused passwords.</p><label class="field">Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="12" required/></label><button class="primary" type="submit">Save password</button></form></section>';
  const form = content.querySelector<HTMLFormElement>('form')!;
  form.addEventListener('input', () => message(''));
  form.onsubmit = async event => {
    event.preventDefault();
    const values = new FormData(form), password = String(values.get('password'));
    const invalid = passwordError(password, String(values.get('confirm')));
    if (invalid) {message(invalid, true);return;}
    const button = form.querySelector('button')!;
    button.disabled = true;
    message('Saving password…');
    try {
      // Revalidate the user on the server immediately before the update.
      const {data, error: userError} = await client.auth.getUser();
      if (userError || !isAdmin(data.user)) {await expired();message('Please request a new reset link.', true);return;}
      const {error} = await client.auth.updateUser({password});
      if (error) {
        if (error.status === 401 || error.status === 403 || /expired|not_found|bad_jwt/.test(error.code || '')) {await expired();message('Please request a new reset link.', true);}
        else message(error.status === 429 ? recoveryError(error) : error.code === 'same_password' ? 'Choose a password different from your current password.' : 'The password could not be saved. Try a stronger, unique password or request a new link.', true);
        return;
      }
      await client.auth.signOut({scope: 'local'});
      await db.auth.signOut({scope: 'local'});
      // Require a fresh password sign-in; recovery grants no persistent admin session.
      content.innerHTML = '<section class="panel login"><h2>Password updated</h2><p>Your password has been changed. Sign in with your new password.</p><a class="button primary" href="/admin/login">Sign in</a></section>';
      message('Password updated.');
    } catch {message('Could not save the password. Check your connection and try again.', true);}
    finally {button.disabled = false;}
  };
}
