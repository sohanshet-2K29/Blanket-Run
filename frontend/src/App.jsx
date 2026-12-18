import React, { useEffect, useMemo, useState } from 'react';
import { Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import { HeartHandshake, LayoutDashboard, Package, HandHeart, Truck, LogOut, Menu, X, ArrowUpRight, ShieldCheck, AlertCircle, Snowflake, Boxes, Flame, Bell, Users, UserCircle, Eye, EyeOff } from 'lucide-react';
import { request, isAwsMode } from './api';
import { loginCognito, logoutCognito, registerCognito, confirmCognito } from './auth';
import { AuthCtx, useAuth, roleNames, roleBlurbs, SELF_REGISTER_ROLES, AREAS } from './shared';
import { Dashboard, Donations, Requirements, Matches, Deliveries, Heatmap, Admin, Notifications, Profile } from './pages';
import { Analytics } from '@vercel/analytics/react';
// Session persistence: the JWT and profile live in localStorage; an expired local token is dropped on load.
function tokenExpired(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 < Date.now(); } catch { return true; }
}
function savedUser() {
  try {
    const token = localStorage.getItem('blanket_run_token'), user = JSON.parse(localStorage.getItem('blanket_run_user'));
    if (!token || !user) return null;
    if (!isAwsMode && tokenExpired(token)) { localStorage.removeItem('blanket_run_token'); localStorage.removeItem('blanket_run_user'); return null; }
    return user;
  } catch { return null; }
}
const persist = (token, user) => { localStorage.setItem('blanket_run_token', token); localStorage.setItem('blanket_run_user', JSON.stringify(user)); };

export default function App() {
  const [user, setUser] = useState(savedUser);
  const auth = useMemo(() => ({
    user,
    async login(email, password) {
      let result;
      if (isAwsMode) {
        const c = await loginCognito(email, password);
        localStorage.setItem('blanket_run_token', c.token);
        try { result = { ...(await request('get', '/me')), token: c.token }; } catch (e) { localStorage.removeItem('blanket_run_token'); throw e; }
      } else {
        result = await request('post', '/auth/login', { email, password });
      }
      persist(result.token, result.user);
      setUser(result.user);
      return result.user;
    },
    /** Local mode: creates the account and signs in. AWS mode: Cognito sign-up, then confirm the emailed code (see Register). */
    async register(form) {
      if (isAwsMode) { await registerCognito(form); return null; }
      const result = await request('post', '/auth/register', form);
      persist(result.token, result.user);
      setUser(result.user);
      return result.user;
    },
    confirm: (email, code) => confirmCognito(email, code),
    updateUser(next) { localStorage.setItem('blanket_run_user', JSON.stringify(next)); setUser(next); },
    logout() {
      if (isAwsMode) logoutCognito();
      localStorage.removeItem('blanket_run_user'); localStorage.removeItem('blanket_run_token');
      setUser(null);
    }
  }), [user]);
  return <AuthCtx.Provider value={auth}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={user ? <Navigate to="/app" replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/app" replace /> : <Register />} />
      <Route path="/app/*" element={user ? <Shell /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    <Analytics />
  </AuthCtx.Provider>;
}

function Brand({ size = 22 }) {
  return <Link to="/" className="brand"><span className="brand-icon"><HeartHandshake size={size} /></span> blanket<span>run</span></Link>;
}

function Landing() {
  const [stats, setStats] = useState(null);
  useEffect(() => { request('get', '/public/stats').then((r) => setStats(r.stats)).catch(() => { }); }, []);
  const n = (v) => (v == null ? '—' : v.toLocaleString('en-IN'));
  return <div className="landing">
    <nav className="topnav wrap"><Brand /><div className="navlinks"><a href="#how">How it works</a><a href="#impact">Our impact</a><Link className="btn btn-outline" to="/login">Sign in <ArrowUpRight size={16} /></Link><Link className="btn btn-primary" to="/register">Register</Link></div></nav>
    <main className="hero wrap"><div className="hero-copy"><div className="eyebrow"><Snowflake size={15} /> SMART WINTER DONATION & DISTRIBUTION</div><h1>Warmth should<br />never be <em>out of reach.</em></h1>
      <p className="hero-lead">Blanket Run matches spare blankets and winter clothes with verified shelters and NGOs, then sends volunteers to collect and deliver them — with proof at every step.</p>
      <div className="hero-actions"><Link to="/login" className="btn btn-primary">Donate or request supplies <ArrowUpRight size={17} /></Link><a className="btn btn-soft" href="#how">See how it works</a></div>
      <div className="trust"><span><ShieldCheck size={16} /> Verified NGOs</span><span><HeartHandshake size={16} /> Confirmed deliveries</span></div></div>
      <div className="hero-art"><div className="sun"></div><div className="hill hill-back"></div><div className="hill hill-front"></div><div className="art-card"><div className="art-card-head"><span className="live-dot"></span> LIVE RELIEF SNAPSHOT</div><div className="art-number">{n(stats?.itemsDelivered)} <small>items delivered</small></div><div className="art-progress"><span style={{ width: stats && stats.itemsDonated ? `${Math.min(100, (stats.itemsDelivered / stats.itemsDonated) * 100)}%` : '8%' }}></span></div><div className="art-foot"><span>Listed by donors</span><strong>{n(stats?.itemsDonated)}</strong></div></div><div className="floating-tag"><HeartHandshake size={18} /> Every item finds a way</div></div></main>
    <section className="impact wrap" id="impact"><div><strong>One connected network.</strong><span>Four roles. One shared mission.</span></div><div className="impact-stat"><b>{n(stats?.itemsDelivered)}</b><span>Items delivered</span></div><div className="impact-stat"><b>{n(stats?.ngosVerified)}</b><span>Verified NGOs</span></div><div className="impact-stat"><b>{n(stats?.volunteers)}</b><span>Volunteers</span></div></section>
    <section className="how wrap" id="how"><div className="section-kicker">HOW BLANKET RUN WORKS</div><h2>From spare blankets<br />to warmer winters.</h2><div className="how-grid">
      <Info icon={<Package />} title="Donate supplies" text="List blankets, jackets or sweaters with a photo, condition and pickup time." />
      <Info icon={<HandHeart />} title="Request supplies" text="Verified NGOs post what they need, how urgently, and what stock they already hold." />
      <Info icon={<Boxes />} title="Smart allocation" text="The engine scores donors by distance, quantity, urgency and availability, and reserves stock." />
      <Info icon={<Truck />} title="Volunteer delivery" text="Volunteers accept runs, collect, deliver, and the NGO confirms receipt with a one-time code." /></div></section>
    <footer className="footer wrap"><Brand size={20} /><span>Small acts. Warmer winters.</span></footer>
  </div>;
}
const Info = ({ icon, title, text }) => <div className="info-card"><div className="info-icon">{icon}</div><h3>{title}</h3><p>{text}</p></div>;

function Login() {
  const { login } = useAuth(); const nav = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(e) { e.preventDefault(); setBusy(true); setError(''); try { await login(email, password); nav('/app'); } catch (err) { setError(err.message || 'Sign-in failed.'); } finally { setBusy(false); } }
  return <div className="login-page"><Link to="/" className="brand login-brand"><span className="brand-icon"><HeartHandshake /></span> blanket<span>run</span></Link>
    <div className="login-card"><div className="section-kicker">WELCOME TO BLANKET RUN</div><h1>Make warmth<br />go further.</h1><p>Sign in to coordinate winter relief in your community.</p>
      <form onSubmit={submit}><label>Email address<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>

        <label>Password
          <div style={{ position: 'relative' }}>
            <input type={showPassword ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} style={{ paddingRight: '46px' }} />
            <button type="button" onClick={() => setShowPassword((prev) => !prev)} aria-label={showPassword ? 'Hide password' : 'Show password'} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', border: 0, background: 'transparent', cursor: 'pointer', color: '#777', display: 'flex', alignItems: 'center', padding: '5px' }}>
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
        </label>
        {error && <div className="alert"><AlertCircle size={16} />{error}</div>}<button className="btn btn-primary full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowUpRight size={17} /></button></form>
      <p className="switch-auth">New here? <Link to="/register">Create an account</Link></p><Link to="/" className="back-link">← Back to home</Link></div>
    <p className="mini-quote"><Snowflake size={14} /> “The smallest act of kindness is worth more than the grandest intention.” — Oscar Wilde</p>
  </div>;
}

function Register() {
  const { register, confirm, login } = useAuth(); const nav = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [f, setF] = useState({ role: 'COLLECTION_POINT', name: '', email: '', password: '', phone: '', area: AREAS[0], address: '' });
  const [step, setStep] = useState('form'), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const label = f.role === 'COLLECTION_POINT' ? 'Your name / organisation' : f.role === 'SHELTER' ? 'NGO / organisation name' : 'Your full name';
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { const u = await register(f); if (u) nav('/app'); else setStep('confirm'); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function confirmCode(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await confirm(f.email, code); await login(f.email, f.password); nav('/app'); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <div className="login-page"><Link to="/" className="brand login-brand"><span className="brand-icon"><HeartHandshake /></span> blanket<span>run</span></Link>
    <div className="login-card register-card"><div className="section-kicker">CREATE YOUR ACCOUNT</div><h1>Join the warmth<br />network.</h1>
      {step === 'confirm' ? <form onSubmit={confirmCode}><p>We emailed a confirmation code to <b>{f.email}</b>.</p><label>Confirmation code<input required value={code} onChange={(e) => setCode(e.target.value)} /></label>
        {error && <div className="alert"><AlertCircle size={16} />{error}</div>}<button className="btn btn-primary full" disabled={busy}>{busy ? 'Confirming…' : 'Confirm and sign in'}</button></form>
        : <form onSubmit={submit}>
          <div className="role-cards">{SELF_REGISTER_ROLES.map((r) => <button type="button" key={r} className={f.role === r ? 'on' : ''} onClick={() => setF({ ...f, role: r })}><b>{roleNames[r]}</b><span>{roleBlurbs[r]}</span></button>)}</div>
          <label>{label}<input required minLength={2} value={f.name} onChange={set('name')} /></label>
          <label>Email address<input type="email" required value={f.email} onChange={set('email')} /></label>
          <label>Password (min 8 characters{isAwsMode ? ', upper + lower case + number' : ''})
            <div style={{ position: 'relative' }}>
              <input type={showPassword ? 'text' : 'password'} required minLength={isAwsMode ? 10 : 8} value={f.password} onChange={set('password')} style={{ paddingRight: '46px' }} />
              <button type="button" onClick={() => setShowPassword((prev) => !prev)} aria-label={showPassword ? 'Hide password' : 'Show password'} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', border: 0, background: 'transparent', cursor: 'pointer', color: '#777', display: 'flex', alignItems: 'center', padding: '5px' }}>
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </label>
          <div className="two-col">

            <label>
              Phone Number
              <input
                type="tel"
                placeholder="Enter 10-digit phone number"
                value={f.phone}
                maxLength={10}
                minLength={10}
                inputMode="numeric"
                pattern="[0-9]{10}"
                required
                onChange={(e) => {
                  const value = e.target.value
                    .replace(/\D/g, '')
                    .slice(0, 10);

                  setF({ ...f, phone: value });
                }}
              />
              {f.phone.length > 0 && f.phone.length < 10 && (
                <small style={{ color: '#b3261e' }}>
                  Please enter {10 - f.phone.length} more digits.
                </small>
              )}
              {f.phone.length === 10 && (
                <small style={{ color: '#2f7d5c' }}>
                  ✓ Valid phone number length
                </small>
              )}
            </label>

            <label>Area<select value={f.area} onChange={set('area')}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></label></div>
          <label>Street address<input required value={f.address} onChange={set('address')} /></label>
          {f.role === 'SHELTER' && <div className="notice">NGOs are reviewed by an admin before they can post requirements.</div>}
          {error && <div className="alert"><AlertCircle size={16} />{error}</div>}<button className="btn btn-primary full" disabled={busy}>{busy ? 'Creating account…' : 'Create account'} <ArrowUpRight size={17} /></button></form>}
      <p className="switch-auth">Already registered? <Link to="/login">Sign in</Link></p></div>
    <p className="mini-quote"><Snowflake size={14} /> Donors give. NGOs receive. Volunteers connect the two.</p>
  </div>;
}

const NAV = {
  COLLECTION_POINT: [['', 'Overview', LayoutDashboard], ['donations', 'My donations', Package], ['matches', 'Matches', Boxes], ['deliveries', 'Track donations', Truck], ['requirements', 'Open requests', HandHeart], ['heatmap', 'Need heatmap', Flame], ['notifications', 'Notifications', Bell], ['profile', 'My profile', UserCircle]],
  SHELTER: [['', 'Overview', LayoutDashboard], ['requirements', 'Requirements', HandHeart], ['matches', 'Smart matching', Boxes], ['deliveries', 'Deliveries', Truck], ['heatmap', 'Need heatmap', Flame], ['notifications', 'Notifications', Bell], ['profile', 'My profile', UserCircle]],
  VOLUNTEER: [['', 'Overview', LayoutDashboard], ['deliveries', 'Delivery tasks', Truck], ['heatmap', 'Need heatmap', Flame], ['notifications', 'Notifications', Bell], ['profile', 'My profile', UserCircle]],
  ADMIN: [['', 'Overview', LayoutDashboard], ['admin', 'Verification', Users], ['donations', 'Donations', Package], ['requirements', 'Requirements', HandHeart], ['matches', 'Smart matching', Boxes], ['deliveries', 'Deliveries', Truck], ['heatmap', 'Need heatmap', Flame], ['notifications', 'Notifications', Bell], ['profile', 'My profile', UserCircle]]
};

/** Protected route: users whose role is not allowed are sent back to their own dashboard. */
function Guard({ roles, children }) {
  const { user } = useAuth();
  return roles.includes(user.role) ? children : <Navigate to="/app" replace />;
}

function Shell() {
  const { user, logout } = useAuth(); const [open, setOpen] = useState(false); const loc = useLocation(); const nav = useNavigate();
  const [unread, setUnread] = useState(0);
  useEffect(() => { request('get', '/notifications').then((r) => setUnread(r.items.filter((n) => !n.read).length)).catch(() => { }); }, [loc.pathname]);
  // A stale or invalid saved session sends the user back to sign in.
  useEffect(() => { request('get', '/me').catch((e) => { if (/sign in|token/i.test(e.message)) { logout(); nav('/login'); } }); }, []);
  const items = NAV[user.role] || NAV.VOLUNTEER;
  const base = '/app';
  return <div className="app-shell"><aside className={`sidebar ${open ? 'sidebar-open' : ''}`}><Brand />
    <div className="workspace-label">WORKSPACE</div><div className="side-role"><span className="avatar">{user.name?.[0] || 'B'}</span><div className="side-role-info"><b>{user.name}</b><small>{roleNames[user.role]}</small>{user.role === 'SHELTER' && !user.verified && <span className="verification-badge"><ShieldCheck size={12} /> Pending admin verification</span>}</div></div>
    <nav>{items.map(([p, name, Icon]) => { const to = p ? `${base}/${p}` : base; return <Link key={to} onClick={() => setOpen(false)} className={loc.pathname === to ? 'active' : ''} to={to}><Icon size={18} />{name}{p === 'notifications' && unread > 0 && <em className="badge">{unread}</em>}</Link>; })}</nav>
    <div className="sidebar-bottom"><div className="help-box"><HeartHandshake size={18} /><b>Every item matters.</b><span>Thank you for being part of the warmth network.</span></div></div></aside>
    <main className="main-area"><header className="app-header"><button className="mobile-menu" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button><div><span className="breadcrumb">Workspace / </span><b>{roleNames[user.role]}</b></div>
      <div className="header-right"><span className={`mode-pill ${isAwsMode ? 'aws' : 'local'}`}><i></i>{isAwsMode ? 'AWS connected mode' : 'Local demo mode'}</span><Link to="/app/profile" className="avatar small-avatar" title="My profile">{user.name?.[0] || 'B'}</Link></div></header>
      <div className="page-content"><Routes>
        <Route index element={<Dashboard />} />

        <Route path="donations" element={<Guard roles={['COLLECTION_POINT', 'ADMIN']}><Donations /></Guard>} />
        <Route path="requirements" element={<Requirements />} />
        <Route path="matches" element={<Guard roles={['COLLECTION_POINT', 'SHELTER', 'ADMIN']}><Matches /></Guard>} />
        <Route path="deliveries" element={<Deliveries />} /><Route path="heatmap" element={<Heatmap />} /><Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="admin" element={<Guard roles={['ADMIN']}><Admin /></Guard>} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
      
      </div></main>
      </div>;
}
