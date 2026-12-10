// access texts (en).
export default {
  errors: {
    passwordTooShort: '12 characters minimum',
    invalidDomain: 'invalid domain name',
    notConfigured: 'remote access not configured',
    wrongPassword: 'wrong password',
    wrongCurrentPassword: 'the current password is wrong',
    tooManyAttempts: 'too many attempts, try again in {minutes} min',
    loginRequired: 'login required',
  },
  // Device name when the browser is not recognised ("Browser · Windows")
  browser: 'Browser',
  // Login page (login.html)
  login: {
    appName: 'Claude Dashboard',
    intro: 'Remote access: master password.',
    password: 'Password',
    submit: 'Log in',
    pendingTitle: 'Waiting for approval',
    pendingBefore: 'Approve this device (',
    pendingAfter: ') from the PC: app notification, or 🔒 Remote access in the dashboard.',
    pendingServer: 'Approve this device from a device already approved (⚙ Options → 🔒 Remote access), or on the server, inside the container:',
    cancel: 'Cancel',
    thisDevice: 'this device',
    unreachable: 'server unreachable',
  },
};
