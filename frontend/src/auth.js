import { CognitoUserPool, CognitoUser, AuthenticationDetails, CognitoUserAttribute } from 'amazon-cognito-identity-js';
const poolId = import.meta.env.VITE_COGNITO_USER_POOL_ID;
const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID;
const pool = poolId && clientId ? new CognitoUserPool({ UserPoolId: poolId, ClientId: clientId }) : null;
const need = () => { if (!pool) throw new Error('Cognito is not configured. Check frontend/.env.'); return pool; };

export function loginCognito(email, password) {
  try { need(); } catch (e) { return Promise.reject(e); }
  const user = new CognitoUser({ Username: email, Pool: pool });
  return new Promise((resolve, reject) => user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), {
    onSuccess: (session) => resolve({ token: session.getIdToken().getJwtToken() }),
    onFailure: (e) => reject(new Error(e.code === 'UserNotConfirmedException' ? 'Please confirm your email first (check your inbox for the code).' : e.message || 'Sign-in failed.'))
  }));
}
/** Registration: Cognito emails a confirmation code, then the user confirms and signs in. */
export function registerCognito({ email, password, name, role, area, address, phone }) {
  try { need(); } catch (e) { return Promise.reject(e); }
  const attr = (Name, Value) => new CognitoUserAttribute({ Name, Value: String(Value || '') });
const attrs = [
  attr('email', email),
  attr('name', name),
  attr('address', address),
  attr('custom:role', role),
  attr('custom:area', area),
  attr('custom:phone', phone)
].filter((a) => a.Value);
  return new Promise((resolve, reject) => pool.signUp(email, password, attrs, null, (err) => (err ? reject(new Error(err.message)) : resolve())));
}
export function confirmCognito(email, code) {
  try { need(); } catch (e) { return Promise.reject(e); }
  const user = new CognitoUser({ Username: email, Pool: pool });
  return new Promise((resolve, reject) => user.confirmRegistration(code.trim(), true, (err) => (err ? reject(new Error(err.message)) : resolve())));
}
/** Session persistence: Cognito keeps the refresh token in localStorage; this silently gets a fresh ID token. */
export function refreshCognitoToken() {
  return new Promise((resolve) => {
    const user = pool?.getCurrentUser();
    if (!user) return resolve(null);
    user.getSession((err, session) => resolve(err || !session?.isValid() ? null : session.getIdToken().getJwtToken()));
  });
}
export function logoutCognito() { pool?.getCurrentUser()?.signOut(); }
