import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Package, HandHeart, Truck, Boxes, Plus, MapPin, ArrowUpRight, CheckCircle2, Clock3, ShieldCheck, Users, Award, Printer, X, Zap, Bell, Flame, LogOut } from 'lucide-react';
import { request } from './api';
import { useNavigate } from 'react-router-dom';
import { useAuth, roleNames, useLoad, PageTitle, Stat, Empty, Msg, PhotoInput, AREAS, ITEMS, CONDITIONS, fmtDate, toLocalInput, hoursFromNow } from './shared';

const label = (s) => s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/* ---------------- Overview ---------------- */
export function Dashboard() {
  const { user } = useAuth();
  const { data, error, loading, refresh } = useLoad('/dashboard/stats');
  const act = useLoad('/dashboard/activity');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const s = data?.stats || {};
  const cards = {
    COLLECTION_POINT: [['Total listed', s.totalItems, 'Items you have offered', <Package />], ['Available', s.available, 'Waiting for a match', <Boxes />], ['Reserved', s.reserved, 'Matched to an NGO', <Clock3 />], ['Delivered', s.delivered, 'Reached people in need', <CheckCircle2 />]],
    SHELTER: [['Requested', s.requested, 'Items you asked for', <HandHeart />], ['Matched', s.allocated, 'Donors arranged', <Boxes />], ['Received', s.received, 'Confirmed by you', <CheckCircle2 />], ['Still short', s.shortage, `${s.awaitingConfirmation ?? 0} delivery(ies) awaiting your confirmation`, <Clock3 />]],
    VOLUNTEER: [['Open runs', s.availableRuns, 'Ready to accept', <Truck />], ['Assigned', s.assigned, 'Your pickups', <Clock3 />], ['In progress', s.active, 'Collected, on the way', <MapPin />], ['Completed', s.completed, 'Delivered by you', <CheckCircle2 />]],
    ADMIN: [['Total donations', s.totalDonations, `${s.availableNow ?? 0} still unmatched`, <Package />], ['Pending requests', s.pendingRequests, `${s.openShortage ?? 0} items short`, <HandHeart />], ['Completed deliveries', s.completedDeliveries, `${s.verifiedDeliveries ?? 0} verified by NGOs`, <CheckCircle2 />], ['Volunteer activity', s.activeVolunteers, `of ${s.volunteers ?? 0} volunteers on active runs`, <Users />]]
  }[user.role];
  async function runEngine() {
    setBusy(true); setMsg(''); setErr('');
    try { const r = await request('post', '/admin/auto-allocate'); setMsg(r.results.length ? `Allocated supplies to ${r.results.length} requirement(s): ${r.results.map((x) => `${x.shelterName} +${x.allocated}`).join(', ')}.` : 'Nothing to allocate right now.'); refresh(); act.refresh(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return <>
    <PageTitle eyebrow="YOUR WORKSPACE" title={`Good day, ${user.name?.split(' ')[0] || 'there'}.`} description="Here’s what’s happening across your winter relief activity."
      action={user.role === 'ADMIN' ? <button className="btn btn-primary" disabled={busy} onClick={runEngine}><Zap size={16} /> {busy ? 'Allocating…' : 'Run smart allocation'}</button> : null} />
    <Msg msg={msg} error={err || error} />
    {user.role === 'SHELTER' && !user.verified && <div className="notice">Your organisation is awaiting admin verification. You can post requirements as soon as you are approved.</div>}
    {user.role === 'ADMIN' && s.unverifiedNgos > 0 && <div className="notice">{s.unverifiedNgos} NGO(s) are waiting for verification. Open the <b>Admin</b> tab to review them.</div>}
    <div className="stats-grid">{loading ? [0, 1, 2, 3].map((i) => <div className="stat-card skeleton" key={i} />) : cards.map(([l, v, d, i]) => <Stat key={l} label={l} value={v} detail={d} icon={i} />)}</div>
    <div className="panel"><div className="panel-head"><div><h3>Recent activity</h3><p>Latest updates from your workspace</p></div><Clock3 size={18} /></div>
      <div className="activity-list">{(act.data?.items || []).map((a, i) => <div className="activity-row" key={i}><i className="activity-dot" /><div><b>{a.title}</b><p>{a.description}</p></div><small>{fmtDate(a.createdAt)}</small></div>)}
        {!act.loading && !act.data?.items?.length && <p className="muted">No activity yet.</p>}</div></div>
  </>;
}

/* ---------------- Donations (donor + admin) ---------------- */
export function Donations() {
  const { user } = useAuth();
  const { data, error, loading, refresh } = useLoad('/donations');
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const blank = () => ({ itemType: 'Blanket', quantity: 20, condition: 'Good', area: user.area || 'Indiranagar', address: user.address || '', availableFrom: toLocalInput(new Date()), availableUntil: toLocalInput(hoursFromNow(24 * 7)), photoUrl: '' });
  const [f, setF] = useState(blank);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg(''); setErr('');
    try {
      await request('post', '/donations', { ...f, quantity: Number(f.quantity), availableFrom: new Date(f.availableFrom).toISOString(), availableUntil: f.availableUntil ? new Date(f.availableUntil).toISOString() : undefined, photoUrl: f.photoUrl || undefined });
      setShow(false); setF(blank()); refresh(); setMsg('Donation listed. We will look for the best nearby NGO.');
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  return <>
    <PageTitle eyebrow={user.role === 'ADMIN' ? 'ALL DONATIONS' : 'MY DONATIONS'} title="Donations" description="List blankets and winter clothes. We match them to the nearest urgent requirement."
      action={user.role === 'COLLECTION_POINT' ? <button className="btn btn-primary" onClick={() => setShow(!show)}><Plus size={17} /> Add donation</button> : null} />
    {show && <form className="form-panel" onSubmit={save}><h3>List a donation</h3><div className="form-grid">
      <label>Item type<select value={f.itemType} onChange={set('itemType')}>{ITEMS.map((i) => <option key={i}>{i}</option>)}</select></label>
      <label>Quantity<input type="number" min="1" max="10000" required value={f.quantity} onChange={set('quantity')} /></label>
      <label>Condition<select value={f.condition} onChange={set('condition')}>{CONDITIONS.map((i) => <option key={i}>{i}</option>)}</select></label>
      <label>Pickup area<select value={f.area} onChange={set('area')}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></label>
      <label className="full">Pickup address (shared only with the volunteer who accepts)<input required value={f.address} onChange={set('address')} /></label>
      <label>Available from<input type="datetime-local" required value={f.availableFrom} onChange={set('availableFrom')} /></label>
      <label>Available until<input type="datetime-local" value={f.availableUntil} onChange={set('availableUntil')} /></label>
      <PhotoInput kind="donation" value={f.photoUrl} onChange={(v) => setF({ ...f, photoUrl: v })} /></div>
      <div className="form-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save donation'}</button><button type="button" className="btn btn-soft" onClick={() => setShow(false)}>Cancel</button></div></form>}
    <Msg msg={msg} error={err || error} />
    <div className="panel table-panel"><div className="panel-head"><div><h3>{user.role === 'ADMIN' ? 'Every donation' : 'Your donations'}</h3><p>Track each listing from available to delivered</p></div><Package size={18} /></div>
      {loading ? <p className="muted">Loading donations…</p> : <div className="table-wrap"><table><thead><tr><th>Item</th><th>{user.role === 'ADMIN' ? 'Donor' : 'Pickup'}</th><th>Total</th><th>Available</th><th>Condition</th><th>Status</th></tr></thead><tbody>
        {(data?.items || []).map((d) => <tr key={d.donationId}><td className="item-cell">{d.photoUrl && <img className="thumb" src={d.photoUrl} alt="" />}<span><b>{d.itemType}</b><small>{d.donationId}</small></span></td><td>{user.role === 'ADMIN' ? `${d.collectionPointName} · ${d.area}` : d.area}</td><td>{d.quantity}</td><td><b>{d.availableQuantity}</b></td><td>{d.condition}</td><td><span className="status">{label(d.status)}</span></td></tr>)}</tbody></table>
        {!data?.items?.length && <Empty text="No donations yet. Add your first one." />}</div>}</div>
  </>;
}

/* ---------------- Requirements (NGO + admin; others get the public list) ---------------- */
export function Requirements() {
  const { user } = useAuth();
  const { data, error, loading, refresh } = useLoad('/requirements');
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const blank = () => ({ itemType: 'Blanket', quantity: 100, currentStock: 20, urgency: 'High', requiredBy: toLocalInput(hoursFromNow(72)), area: user.area || 'Koramangala', address: user.address || '', acceptableConditions: [...CONDITIONS] });
  const [f, setF] = useState(blank);
  const [stock, setStock] = useState({});
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggle = (c) => setF({ ...f, acceptableConditions: f.acceptableConditions.includes(c) ? f.acceptableConditions.filter((x) => x !== c) : [...f.acceptableConditions, c] });
  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg(''); setErr('');
    try { await request('post', '/requirements', { ...f, quantity: Number(f.quantity), currentStock: Number(f.currentStock), requiredBy: new Date(f.requiredBy).toISOString() }); setShow(false); setF(blank()); refresh(); setMsg('Requirement posted. Open Matches to run the smart allocation.'); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  async function saveStock(n) {
    setMsg(''); setErr('');
    try { await request('patch', `/requirements/${n.requirementId}/stock`, { currentStock: Number(stock[n.requirementId]) }); setMsg('Inventory updated.'); refresh(); } catch (ex) { setErr(ex.message); }
  }
  const mine = user.role === 'SHELTER' || user.role === 'ADMIN';
  return <>
    <PageTitle eyebrow={mine ? 'REQUIREMENTS' : 'WHERE HELP IS NEEDED'} title={mine ? 'Supply requirements' : 'Open requests'} description={mine ? 'Tell us what you need, how urgent it is and what you already have.' : 'Verified organisations that still need winter supplies.'}
      action={user.role === 'SHELTER' ? <button className="btn btn-primary" disabled={!user.verified} onClick={() => setShow(!show)}><Plus size={17} /> New requirement</button> : null} />
      
    {show && <form className="form-panel" onSubmit={save}><h3>New requirement</h3><div className="form-grid">
      <label>Item type<select value={f.itemType} onChange={set('itemType')}>{ITEMS.map((i) => <option key={i}>{i}</option>)}</select></label>
      <label>Quantity required<input type="number" min="1" required value={f.quantity} onChange={set('quantity')} /></label>
      <label>Current stock<input type="number" min="0" required value={f.currentStock} onChange={set('currentStock')} /></label>
      <label>Urgency<select value={f.urgency} onChange={set('urgency')}><option>Critical</option><option>High</option><option>Normal</option></select></label>
      <label>Required by<input type="datetime-local" required value={f.requiredBy} onChange={set('requiredBy')} /></label>
      <label>Delivery area<select value={f.area} onChange={set('area')}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></label>
      <label className="full">Delivery address (shared only with the assigned volunteer)<input required value={f.address} onChange={set('address')} /></label>
      <div className="full chip-row"><span>Accept conditions:</span>{CONDITIONS.map((c) => <label className="check" key={c}><input type="checkbox" checked={f.acceptableConditions.includes(c)} onChange={() => toggle(c)} /> {c}</label>)}</div></div>
      <div className="form-actions"><button className="btn btn-primary" disabled={busy || !f.acceptableConditions.length}>{busy ? 'Posting…' : 'Post requirement'}</button><button type="button" className="btn btn-soft" onClick={() => setShow(false)}>Cancel</button></div></form>}
    <Msg msg={msg} error={err || error} />
    <div className="cards-grid">{loading ? <p>Loading…</p> : (data?.items || []).map((n) => {
      const covered = n.quantity ? Math.min(100, ((n.quantity - n.shortage) / n.quantity) * 100) : 0;
      return <div className="need-card" key={n.requirementId}>
        <div className="need-top"><span className="item-chip">{n.itemType}</span><span className={`urgency ${n.urgency.toLowerCase()}`}>{n.urgency} priority</span></div>
        <h3>{n.shelterName}</h3><p><MapPin size={14} />{n.area} · needed by {fmtDate(n.requiredBy)}</p>
        <div className="need-amount"><b>{n.quantity - n.shortage} <small>/ {n.quantity}</small></b><span>covered</span></div>
        <div className="bar"><i style={{ width: `${covered}%` }} /></div>
        <small className="muted">{n.shortage} still short · {label(n.status)} · urgency score {n.urgencyScore}</small>
        {mine && n.currentStock !== undefined && <div className="inline-form"><label>Current stock<input type="number" min="0" value={stock[n.requirementId] ?? n.currentStock} onChange={(e) => setStock({ ...stock, [n.requirementId]: e.target.value })} /></label><button className="btn btn-soft btn-small" onClick={() => saveStock(n)}>Update</button></div>}
        {user.role === 'ADMIN' && <small className="muted">Received (verified): {n.quantityVerified}</small>}
      </div>;
    })}{!loading && !data?.items?.length && <Empty text="No open requirements right now." />}</div>
  </>;
}

/* ---------------- Matches ---------------- */
function Factors({ f }) {
  return <span className="factors" title="Distance · Quantity · Urgency · Availability (0-100 each)">{[['D', 'Distance'], ['Q', 'Quantity'], ['U', 'Urgency'], ['A', 'Time']].map(([k, n]) => <i key={k} title={`${n}: ${f[k]}`}>{k} {f[k]}</i>)}</span>;
}
export function Matches() {
  const { user } = useAuth();
  const { data, error, loading, refresh } = useLoad('/matches');
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  async function accept(p) {
    setBusy(p.requirementId); setMsg(''); setErr('');
    try { const r = await request('post', `/requirements/${p.requirementId}/auto-match`); setMsg(`Reserved ${r.allocated} item(s) from ${r.deliveries.length} donor(s). Volunteers have been notified.${r.stillShort ? ` ${r.stillShort} still short.` : ''}`); refresh(); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  const items = data?.items || [];
  return <>
    <PageTitle eyebrow="SMART MATCHING" title={user.role === 'COLLECTION_POINT' ? 'Where your items could go' : 'Smart allocation'} description="Ranked by distance, quantity, urgency and availability. Stock is reserved the moment you accept." />
    <div className="callout"><Boxes size={20} /><div><b>Score = 0.4·Distance + 0.3·Quantity + 0.2·Urgency + 0.1·Availability</b><p>Donations must match the item type, an accepted condition, be unreserved and be available before the deadline. The last donor may be used only in part, so leftovers stay available for other requests.</p></div></div>
    <Msg msg={msg} error={err || error} />
    {loading ? <p>Finding matches…</p> : user.role === 'COLLECTION_POINT' ? <div className="cards-grid">{items.map((m) => <div className="match-card" key={m.donation.donationId}>
      <div className="match-label"><span>YOUR {m.donation.itemType.toUpperCase()}S</span><span>{m.donation.availableQuantity} available</span></div>
      {m.options.length ? m.options.map((o) => <div className="option-row" key={o.requirementId}><div><b>{o.shelterName}</b><small>{o.area} · {o.distanceKm} km · {o.urgency}</small></div><div className="option-right"><b>{o.score}</b><small>could take {o.suggestedQuantity}</small></div></div>) : <p className="muted">No open requirement fits yet. We will keep looking.</p>}</div>)}
      {!items.length && <Empty text="List a donation, or all of yours are already matched. Track them under Deliveries." />}</div>
      : <div className="plan-list">{items.map((p) => <div className="panel plan" key={p.requirementId}>
        <div className="panel-head"><div><h3>{p.need.shelterName} · {p.need.itemType}</h3><p>{p.shortage} short · due {fmtDate(p.need.requiredBy)} · urgency score <b>{p.need.urgencyScore}</b></p></div><span className={`urgency ${p.need.urgency.toLowerCase()}`}>{p.need.urgency}</span></div>
        {p.lines.length ? <div className="table-wrap"><table><thead><tr><th>Donor</th><th>Area</th><th>Take</th><th>Distance</th><th>Score</th><th>Why</th></tr></thead><tbody>
          {p.lines.map((l) => <tr key={l.donationId}><td><b>{l.collectionPointName}</b><small>{l.condition} · {l.available} offered</small></td><td>{l.area}</td><td><b>{l.quantity}</b></td><td>{l.distanceKm} km</td><td><b>{l.score}</b></td><td><Factors f={l.factors} /></td></tr>)}</tbody></table></div> : <p className="muted">No eligible donations yet.</p>}
        <div className="plan-foot"><span>{p.allocated} of {p.shortage} covered{p.stillShort ? ` · ${p.stillShort} still short` : ' · fully covered'}</span>
          <button className="btn btn-primary btn-small" disabled={!p.lines.length || !!busy} onClick={() => accept(p)}>{busy === p.requirementId ? 'Reserving…' : 'Accept smart plan'} <ArrowUpRight size={14} /></button></div></div>)}
        {!items.length && <Empty text="No open requirements. Post one under Requirements." />}</div>}
  </>;
}

/* ---------------- Deliveries ---------------- */
const STEPS = ['ASSIGNED', 'PICKED_UP', 'DELIVERED', 'VERIFIED'];
function Stepper({ status }) {
  const at = STEPS.indexOf(status);
  return <div className="stepper">{STEPS.map((s, i) => <span key={s} className={i <= at ? 'done' : ''}><i />{label(s)}</span>)}</div>;
}
function Certificate({ d, onClose }) {
  return <div className="cert-overlay" onClick={onClose}><div className="cert" onClick={(e) => e.stopPropagation()}>
    <button className="cert-close no-print" onClick={onClose} aria-label="Close"><X size={18} /></button>
    <Award size={38} /><div className="section-kicker">BLANKET RUN · CERTIFICATE OF IMPACT</div>
    <h2>{d.quantity} {d.itemType.toLowerCase()}{d.quantity > 1 ? 's' : ''} delivered</h2>
    <p>This certifies that <b>{d.collectionPointName}</b> donated warm supplies that were collected from {d.pickupArea}, carried by volunteer <b>{d.volunteerName}</b>, and <b>received and confirmed by {d.shelterName}</b> on {fmtDate(d.verifiedAt)}.</p>
    <small>Delivery ID {d.deliveryId} · confirmed with a one-time handover code</small>
    <button className="btn btn-primary no-print" onClick={() => window.print()}><Printer size={16} /> Print / save as PDF</button></div></div>;
}
function DeliveryCard({ d, onChange }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [code, setCode] = useState(''), [proof, setProof] = useState(''), [cert, setCert] = useState(false);
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); onChange(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const mine = d.volunteerId === user.userId;
  return <div className="delivery-card">
    <div className="delivery-head"><span className="status">{label(d.status)}</span><small>{d.deliveryId}</small></div>
    <h3>{d.quantity} × {d.itemType}{d.distanceFromYouKm != null && !mine ? <small className="near"> · {d.distanceFromYouKm} km from you</small> : null}</h3>
    <Stepper status={d.status} />
    <div className="delivery-route">
      <div><i className="route-dot pickup" /><span><small>PICKUP · {d.collectionPointName}</small><b>{d.pickupArea}</b><em>{d.pickupAddress || (user.role === 'VOLUNTEER' ? 'Exact address unlocks when you accept' : 'Address shared only with the volunteer')}</em></span></div>
      <div className="route-line" />
      <div><i className="route-dot drop" /><span><small>DROP-OFF · {d.shelterName}</small><b>{d.dropArea}</b><em>{d.dropAddress || (user.role === 'VOLUNTEER' ? 'Exact address unlocks when you accept' : 'Address shared only with the volunteer')}</em></span></div></div>
    <small className="muted">{d.distanceKm} km route · match score {d.matchScore ?? '—'}{d.volunteerName ? ` · volunteer ${d.volunteerName}` : ' · waiting for a volunteer'}</small>
    {d.proofPhotoUrl && <img className="proof" src={d.proofPhotoUrl} alt="Delivery proof" />}
    {user.role === 'VOLUNTEER' && !d.volunteerId && <div className="delivery-foot"><button className="btn btn-primary btn-small" disabled={busy} onClick={() => run(() => request('post', `/deliveries/${d.deliveryId}/claim`))}>Accept run</button><button className="btn btn-soft btn-small" disabled={busy} onClick={() => run(() => request('post', `/deliveries/${d.deliveryId}/decline`))}>Reject</button></div>}
    {user.role === 'VOLUNTEER' && mine && d.status === 'ASSIGNED' && <div className="delivery-foot"><button className="btn btn-primary btn-small" disabled={busy} onClick={() => run(() => request('patch', `/deliveries/${d.deliveryId}/status`, { status: 'PICKED_UP' }))}>Confirm pickup</button></div>}
    {user.role === 'VOLUNTEER' && mine && d.status === 'PICKED_UP' && <div className="delivery-foot stack"><PhotoInput kind="proof" label="Delivery proof photo (optional)" value={proof} onChange={setProof} /><button className="btn btn-primary btn-small" disabled={busy} onClick={() => run(() => request('patch', `/deliveries/${d.deliveryId}/status`, { status: 'DELIVERED', proofPhoto: proof || undefined }))}>Mark delivered</button></div>}
    {user.role === 'VOLUNTEER' && mine && ['PICKED_UP', 'DELIVERED'].includes(d.status) && d.token && <div className="qr-box"><QRCodeSVG value={d.token} size={96} /><div><small>HANDOVER CODE — show to the NGO</small><b>{d.token}</b></div></div>}
    {user.role === 'SHELTER' && d.status === 'DELIVERED' && <div className="delivery-foot stack"><div className="inline-form"><label>Code from the volunteer<input value={code} placeholder="BR-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label><button className="btn btn-primary btn-small" disabled={busy || !code} onClick={() => run(() => request('post', `/deliveries/${d.deliveryId}/verify`, { token: code }))}><ShieldCheck size={14} /> Confirm receipt</button></div></div>}
    {d.status === 'VERIFIED' && <div className="delivery-foot"><span className="soft-badge"><CheckCircle2 size={13} /> Verified by {d.shelterName}</span><button className="btn btn-soft btn-small" onClick={() => setCert(true)}><Award size={14} /> Certificate</button></div>}
    {err && <div className="alert">{err}</div>}
    {cert && <Certificate d={d} onClose={() => setCert(false)} />}
  </div>;
}
export function Deliveries() {
  const { user } = useAuth();
  const { data, error, loading, refresh } = useLoad('/deliveries');
  const items = data?.items || [];
  const copy = { VOLUNTEER: ['Nearby delivery tasks', 'Accept a run to unlock exact addresses, then confirm each step.'], SHELTER: ['Incoming deliveries', 'When supplies arrive, enter the volunteer’s handover code to confirm receipt.'], COLLECTION_POINT: ['Track your donations', 'See which NGO your items matched with and where they are now.'], ADMIN: ['All deliveries', 'Monitor every run on the platform.'] }[user.role];
  return <>
    <PageTitle eyebrow="DELIVERY COORDINATION" title={copy[0]} description={copy[1]} />
    <Msg error={error} />
    <div className="cards-grid">{loading ? <p>Loading deliveries…</p> : items.map((d) => <DeliveryCard key={d.deliveryId} d={d} onChange={refresh} />)}
      {!loading && !items.length && <Empty text={user.role === 'VOLUNTEER' ? 'No open runs right now. Check back soon.' : 'No deliveries yet. They appear once a smart plan is accepted.'} />}</div>
  </>;
}

/* ---------------- Winter Need Heatmap ---------------- */
export function Heatmap() {
  const { data, error, loading } = useLoad('/heatmap');
  const items = data?.items || [];
  const [pos, setPos] = useState({ minLat: 12.83, maxLat: 13.12, minLng: 77.5, maxLng: 77.8 });
  const W = 620, H = 440;
  const max = Math.max(1, ...items.map((i) => i.shortage));
  const x = (lng) => 30 + ((lng - pos.minLng) / (pos.maxLng - pos.minLng)) * (W - 60);
  const y = (lat) => H - 30 - ((lat - pos.minLat) / (pos.maxLat - pos.minLat)) * (H - 60);
  useEffect(() => {
    if (items.length > 1) { const lat = items.map((i) => i.lat), lng = items.map((i) => i.lng); setPos({ minLat: Math.min(...lat) - 0.04, maxLat: Math.max(...lat) + 0.04, minLng: Math.min(...lng) - 0.04, maxLng: Math.max(...lng) + 0.04 }); }
  }, [data]);
  return <>
    <PageTitle eyebrow="WINTER NEED HEATMAP" title="Where warmth is needed most" description="Verified shortages by area, compared with supplies donors have ready." />
    <Msg error={error} />
    {loading ? <p>Loading map…</p> : <div className="heat-wrap">
      <div className="panel"><svg viewBox={`0 0 ${W} ${H}`} className="heat-svg" role="img" aria-label="Map of shortages by area">
        <rect width={W} height={H} rx="14" fill="#eef4f7" />
        {[1, 2, 3].map((i) => <line key={i} x1={(W / 4) * i} x2={(W / 4) * i} y1="0" y2={H} stroke="#dbe6ec" />)}
        {[1, 2].map((i) => <line key={i} y1={(H / 3) * i} y2={(H / 3) * i} x1="0" x2={W} stroke="#dbe6ec" />)}
        {items.map((a) => { const r = 14 + Math.sqrt(a.shortage / max) * 34; const hot = a.shortage / max;
          return <g key={a.area}><circle cx={x(a.lng)} cy={y(a.lat)} r={r} fill={hot > 0.66 ? '#d9534f' : hot > 0.33 ? '#e58b4e' : a.shortage ? '#e9b44c' : '#7fb89b'} opacity=".62" />
            {a.supply > 0 && <circle cx={x(a.lng)} cy={y(a.lat)} r={Math.max(4, Math.sqrt(a.supply) * 1.4)} fill="#1d6170" />}
            <text x={x(a.lng)} y={y(a.lat) + r + 13} textAnchor="middle" fontSize="11" fill="#27445a" fontWeight="700">{a.area}</text>
            <text x={x(a.lng)} y={y(a.lat) + 4} textAnchor="middle" fontSize="12" fill="#fff" fontWeight="800">{a.shortage || ''}</text></g>; })}
      </svg><div className="legend"><span><i style={{ background: '#d9534f' }} />High shortage</span><span><i style={{ background: '#e58b4e' }} />Medium</span><span><i style={{ background: '#e9b44c' }} />Low</span><span><i style={{ background: '#1d6170' }} />Ready supply (dot)</span></div></div>
      <div className="panel"><div className="panel-head"><div><h3>Areas by shortage</h3><p>Items still needed</p></div><Flame size={18} /></div>
        {items.map((a) => <div className="area-row" key={a.area}><div><b>{a.area}</b><small>{a.requests} request(s){a.critical ? ` · ${a.critical} critical` : ''} · {a.supply} ready nearby</small></div><b>{a.shortage}</b><div className="bar"><i style={{ width: `${(a.shortage / max) * 100}%` }} /></div></div>)}
        {!items.length && <Empty text="No open shortages — every requirement is covered." />}</div></div>}
  </>;
}

/* ---------------- Admin ---------------- */
export function Admin() {
  const users = useLoad('/admin/users'), runs = useLoad('/deliveries');
  const [msg, setMsg] = useState(''), [err, setErr] = useState('');
  async function verify(u, verified) {
    setMsg(''); setErr('');
    try { await request('post', `/admin/ngos/${u.userId}/verify`, { verified }); setMsg(`${u.name} ${verified ? 'verified' : 'unverified'}.`); users.refresh(); } catch (e) { setErr(e.message); }
  }
  const list = users.data?.items || [], deliveries = runs.data?.items || [];
  const ngos = list.filter((u) => u.role === 'SHELTER'), vols = list.filter((u) => u.role === 'VOLUNTEER');
  const volStats = (id) => { const m = deliveries.filter((d) => d.volunteerId === id); return { active: m.filter((d) => ['ASSIGNED', 'PICKED_UP'].includes(d.status)).length, done: m.filter((d) => ['DELIVERED', 'VERIFIED'].includes(d.status)).length }; };
  return <>
    <PageTitle eyebrow="ADMIN" title="Verification & oversight" description="Approve organisations before they can post requirements, and watch volunteer activity." />
    <Msg msg={msg} error={err || users.error} />
    <div className="panel table-panel"><div className="panel-head"><div><h3>NGO verification</h3><p>Only verified organisations can post requirements — this prevents fraud.</p></div><ShieldCheck size={18} /></div>
      <div className="table-wrap"><table><thead><tr><th>Organisation</th><th>Area</th><th>Status</th><th /></tr></thead><tbody>{ngos.map((u) => <tr key={u.userId}><td><b>{u.name}</b><small>{u.email}</small></td><td>{u.area}</td><td><span className={`status ${u.verified ? '' : 'pending'}`}>{u.verified ? 'Verified' : 'Pending'}</span></td><td>{u.verified ? <button className="btn btn-soft btn-small" onClick={() => verify(u, false)}>Revoke</button> : <button className="btn btn-primary btn-small" onClick={() => verify(u, true)}>Verify</button>}</td></tr>)}</tbody></table>{!ngos.length && !users.loading && <Empty text="No NGOs registered yet." />}</div></div>
    <div className="panel table-panel"><div className="panel-head"><div><h3>Volunteer activity</h3><p>Runs in progress and completed</p></div><Users size={18} /></div>
      <div className="table-wrap"><table><thead><tr><th>Volunteer</th><th>Area</th><th>Active runs</th><th>Completed</th></tr></thead><tbody>{vols.map((u) => { const s = volStats(u.userId); return <tr key={u.userId}><td><b>{u.name}</b><small>{u.email}</small></td><td>{u.area}</td><td>{s.active}</td><td>{s.done}</td></tr>; })}</tbody></table>{!vols.length && !users.loading && <Empty text="No volunteers yet." />}</div></div>
  </>;
}

/* ---------------- Notifications ---------------- */
export function Notifications() {
  const { data, error, loading, refresh } = useLoad('/notifications');
  async function readAll() { await request('post', '/notifications/read'); refresh(); }
  const items = data?.items || [];
  return <>
    <PageTitle eyebrow="UPDATES" title="Notifications" description="Matches, pickups and confirmations that involve you." action={<button className="btn btn-soft" onClick={readAll}>Mark all read</button>} />
    <Msg error={error} />
    <div className="panel"><div className="activity-list">{loading ? <p className="muted">Loading…</p> : items.map((n) => <div className={`activity-row ${n.read ? '' : 'unread'}`} key={n.notificationId}><i className="activity-dot" /><div><b>{n.title}</b><p>{n.message}</p></div><small>{fmtDate(n.createdAt)}</small></div>)}
      {!loading && !items.length && <Empty text="You are all caught up." />}</div></div>
  </>;
}

/* ---------------- Profile ---------------- */
export function Profile() {
  const { user, updateUser, logout } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ name: user.name || '', phone: user.phone || '', area: user.area || AREAS[0], address: user.address || '' });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg(''); setErr('');
    try { const r = await request('patch', '/me', f); updateUser({ ...user, ...r.user }); setMsg('Profile saved.'); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  return <>
    <PageTitle eyebrow="ACCOUNT" title="My profile" description="Keep your contact details and area up to date so matches and pickups are accurate." />
    <Msg msg={msg} error={err} />
    <form className="form-panel" onSubmit={save}><div className="form-grid">
      <label>Name<input required value={f.name} onChange={set('name')} /></label>
      <label>Phone<input value={f.phone} onChange={set('phone')} /></label>
      <label>Area<select value={f.area} onChange={set('area')}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></label>
      <label>Email<input value={user.email} disabled /></label>
      <label className="full">Street address (shared only with the assigned volunteer)<input required value={f.address} onChange={set('address')} /></label>
      <label>Role<input value={roleNames[user.role]} disabled /></label>
      {user.role === 'SHELTER' && <label>Verification<input value={user.verified ? 'Verified by admin' : 'Pending admin review'} disabled /></label>}</div>
      <div className="form-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></div></form>
    <div className="form-panel signout-panel"><div><h3>Sign out</h3><p>You will need to sign in again to use Blanket Run on this device.</p></div>
      <button className="btn btn-soft" onClick={() => { logout(); nav('/'); }}><LogOut size={16} /> Sign out</button></div>
  </>;
}
