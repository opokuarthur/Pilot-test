// Shared by the login, My Account and Accounts pages: the "PIN or password" choice
// and the checks that match the server's rules.
const PIN_RULE = /^\d{6,12}$/;
const PASSWORD_MIN = 8;

function credentialProblem(type, secret, confirm) {
  if (type === 'pin') {
    if (!PIN_RULE.test(secret)) return 'PIN must be 6 to 12 digits (numbers only).';
  } else if ([...secret].length < PASSWORD_MIN) {
    return `Password must be at least ${PASSWORD_MIN} characters.`;
  }
  if (confirm !== undefined && secret !== confirm) {
    return type === 'pin' ? 'The two PINs do not match.' : 'The two passwords do not match.';
  }
  return null;
}

/**
 * Wires a PIN/Password choice to its inputs.
 * opts: { group, secret, confirm?, secretLabel, confirmLabel?, words: { pin, password, confirmPin, confirmPassword } }
 */
function setupCredentialChoice(opts) {
  let type = 'pin';
  const words = Object.assign(
    {
      pin: 'PIN (6 to 12 digits)',
      password: 'Password (at least 8 characters)',
      confirmPin: 'Type the PIN again',
      confirmPassword: 'Type the password again',
    },
    opts.words || {}
  );

  function apply(newType) {
    type = newType === 'password' ? 'password' : 'pin';
    opts.group.querySelectorAll('[data-type]').forEach((b) => {
      const on = b.dataset.type === type;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    for (const input of [opts.secret, opts.confirm]) {
      if (!input) continue;
      input.value = '';
      if (type === 'pin') input.setAttribute('inputmode', 'numeric');
      else input.removeAttribute('inputmode');
    }
    opts.secretLabel.textContent = type === 'pin' ? words.pin : words.password;
    if (opts.confirmLabel) opts.confirmLabel.textContent = type === 'pin' ? words.confirmPin : words.confirmPassword;
  }

  opts.group.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-type]');
    if (btn && btn.dataset.type !== type) apply(btn.dataset.type);
  });
  apply(opts.initial || 'pin');

  return {
    get type() {
      return type;
    },
    set(newType) {
      apply(newType);
    },
    problem() {
      return credentialProblem(type, opts.secret.value, opts.confirm ? opts.confirm.value : undefined);
    },
  };
}
