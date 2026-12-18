import React, { createContext, useContext, useEffect, useState } from 'react';
import { request, uploadPhoto } from './api';
import { Snowflake, Camera } from 'lucide-react';

export const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const roleNames = { COLLECTION_POINT: 'Donor', SHELTER: 'NGO', VOLUNTEER: 'Volunteer', ADMIN: 'Admin' };
export const roleBlurbs = {
  COLLECTION_POINT: 'I have blankets and winter clothes to donate',
  SHELTER: 'We run a shelter or relief group that needs supplies',
  VOLUNTEER: 'I can collect and deliver supplies'
};
export const SELF_REGISTER_ROLES = ['COLLECTION_POINT', 'SHELTER', 'VOLUNTEER'];
export const AREAS = ['Indiranagar', 'Koramangala', 'Whitefield', 'Jayanagar', 'HSR Layout', 'Malleshwaram', 'Yelahanka', 'Hebbal', 'Marathahalli', 'Rajajinagar', 'BTM Layout', 'Electronic City'];
export const ITEMS = ['Blanket', 'Jacket', 'Sweater'];
export const CONDITIONS = ['New', 'Good', 'Usable'];

export function useLoad(path) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    request('get', path)
      .then((data) => alive && setState({ data, error: '', loading: false }))
      .catch((e) => alive && setState({ data: null, error: e.message, loading: false }));
    return () => { alive = false; };
  }, [path, tick]);
  return { ...state, refresh: () => setTick((x) => x + 1) };
}

export const PageTitle = ({ eyebrow, title, description, action }) => (
  <div className="page-title"><div><div className="section-kicker">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>
);
export const Stat = ({ icon, label, value, detail }) => (
  <div className="stat-card"><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value ?? '—'}</strong><small>{detail}</small></div>
);
export const Empty = ({ text }) => (
  <div className="empty"><div><Snowflake size={23} /></div><b>Nothing here just yet</b><p>{text}</p></div>
);
export const Msg = ({ msg, error }) => (<>{msg && <div className="notice">{msg}</div>}{error && <div className="alert">{error}</div>}</>);

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const toLocalInput = (d) => { const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 16); };
export const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000);

export function PhotoInput({ kind, value, onChange, label = 'Photo (optional)' }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  async function pick(e) {
    const file = e.target.files?.[0]; if (!file) return;
    setBusy(true); setErr('');
    try { onChange(await uploadPhoto(file, kind), URL.createObjectURL(file)); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  return (
    <label className="photo-input">{label}
      <span className="photo-row"><span className="btn btn-soft btn-small"><Camera size={15} /> {busy ? 'Uploading…' : value ? 'Change photo' : 'Add photo'}</span>
        <input type="file" accept="image/*" onChange={pick} hidden />{value && <i className="photo-ok">attached ✓</i>}</span>
      {err && <small className="photo-err">{err}</small>}
    </label>
  );
}
