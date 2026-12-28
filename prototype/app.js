// A small single-page prototype. S is the shared "database", T belongs to this browser tab.
{
const $ = s => document.querySelector(s);
// Escape anything a person typed before it joins HTML. Django templates do this automatically.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cedi = n => 'GH₵' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);


/* ---------- State ---------- */
const KEY = 'seller-prototype-3', TAB = KEY + '-tab';
const fresh = () => { const products = seedProducts(), store = seedStore(); return { products, store, orders: seedOrders(products, store.zones), offers: seedOffers() }; };
const read = (box, key) => { try { return JSON.parse(box.getItem(key)) } catch {} };
let S, T;
try { S = read(localStorage, KEY); T = read(sessionStorage, TAB) } catch {}
S ||= fresh(); T ||= { draft: {}, me: {}, seen: [], buying: null };
const save = () => { try { sessionStorage.setItem(TAB, JSON.stringify(T)); localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('This browser could not save that. Keep this tab open.'); } };
let status = 'All', find = '', shown = 25, period = 7, story = 0, sel = {};

const product = id => S.products.find(p => p.id === id);
const offer = id => S.offers.find(o => o.id === id);
const variant = l => product(l.pid)?.variants.find(v => v.size === l.size);
const stock = p => sum(p.variants, v => v.stock);
const goods = o => sum(o.items, i => i.price * i.qty);
const profit = o => sum(o.items, i => (i.price - i.cost) * i.qty);
const total = o => goods(o) + o.fee;
const live = p => p.published !== false;
const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const val = (form, name, start = '') => esc(T.draft[form]?.[name] ?? start);
const field = (form, name, label, attrs = '', start = '') => `<label>${label}<input id="${form}-${name}" name="${name}" value="${val(form, name, start)}" ${attrs}></label>`;
const toast = m => { $('#toast').textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 2600); };


/* ---------- Links ---------- */
// Each app gets its own ending, so the vendor can see where buyers come from.
const APPS = { instagram: 'Instagram', snapchat: 'Snapchat', whatsapp: 'WhatsApp', tiktok: 'TikTok' };
const BASE = location.protocol === 'file:' || location.hostname === 'localhost' ? location.href.split('#')[0] : 'https://claude.ai/artifact/T6FJds9ySd1BRQfmcZxw2h';
const buyHash = (p, app) => `#buy-${p.slug}${app ? '--' + app : ''}`;
const url = hash => BASE + hash;

/* ---------- Pictures and icons ---------- */
const shots = p => p.photo ? [p.photo] : (p.photos || []).map(f => `img/${f}.jpg`);
const img = (src, alt, cls = '') => `<img src="${esc(src)}" alt="${esc(alt)}" ${cls ? `class="${cls}"` : ''}>`;
const thumb = p => { const s = p && shots(p)[0]; return `<span class="thumb">${s ? img(s, p.name || 'Item') : ''}</span>`; };
const ICON = {
  link: 'M10 14a4 4 0 006 0l4-4a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-4 4a4 4 0 006 6l1-1', offers: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01', camera: 'M4 7h4l2-3h4l2 3h4v13H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  home: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', products: 'M5 8h14l1 13H4zM9 8V6a3 3 0 016 0v2',
  inventory: 'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9', customers: 'M12 11a4 4 0 100-8 4 4 0 000 8zM5 21c0-8 14-8 14 0', reports: 'M5 20V11M12 20V4M19 20v-6', store: 'M3 9l2-5h14l2 5M5 9v11h14V9M3 9h18M10 20v-6h4v6',
  more: 'M4 7h16M4 12h16M4 17h16', bag: 'M5 8h14l1 13H4zM9 8V6a3 3 0 016 0v2', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5', save: 'M6 3h12v18l-6-5-6 5z', plus: 'M12 5v14M5 12h14', chat: 'M21 12a9 9 0 01-13 8l-5 1 1-5a9 9 0 1117-4z', bell: 'M6 17V11a6 6 0 0112 0v6l2 1H4zM10 21h4', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;


/* ---------- Start and story ---------- */
function start() {
  return `<main class="start"><h1>Test both sides</h1><p>Post an item as the vendor, then buy it as the customer. Open the two sides in separate tabs of this browser and they update each other.</p><div class="sides"><a href="#home"><img src="img/teeblack.jpg" alt=""><span><b>I'm the vendor</b>Post items, share links, answer price requests</span></a><a href="#story"><img src="img/hero.jpg" alt=""><span><b>I'm the customer</b>See a post on a story and tap the link</span></a></div></main>`;
}
const storyCard = (p, app) => `<div class="story">${shots(p)[0] ? img(shots(p)[0], p.name) : ''}<div class="who"><span class="avatar">${esc(initials(S.store.name))}</span><b>${esc(S.store.name)}</b></div><a class="sticker" href="${buyHash(p, app)}">${ico('link')}<span>${esc(p.name)}</span></a></div>`;
function storyPage() {
  const list = S.products.filter(live); if (!list.length) return shell('<main class="page"><h1>No posts yet</h1><p style="margin:12px 0 22px">Post an item as the vendor first, and it will show up here.</p><a class="btn dark" href="#new-item">Post an item</a></main>');
  story = (story + list.length) % list.length;
  return `<main class="stage"><div><button class="btn" data-act="story" data-n="-1">Previous</button><button class="btn" data-act="story" data-n="1">Next</button></div>${storyCard(list[story], 'instagram')}<p>This stands in for the vendor's Instagram or Snapchat story. Tap the link on the photo.</p></main>`;
}

/* ---------- Customer pages: no login anywhere ---------- */
const shell = body => `<header class="top"><a class="logo" href="#shop">${esc(S.store.name)}</a><a href="#shop">See all items</a></header>${body}<footer class="foot"><p>${esc(S.store.name)}, WhatsApp ${esc(S.store.whatsapp)}</p><p>${esc(S.store.returns)}</p></footer>`;
const off = p => p.was > p.price ? Math.round((1 - p.price / p.was) * 100) : 0;
const price = p => off(p) ? `<s>${cedi(p.was)}</s> <span class="sale">${cedi(p.price)}</span>` : cedi(p.price);

function shop() {
  const list = S.products.filter(live);
  return shell(`${S.store.cover ? '<div class="cover"><img src="img/hero.jpg" alt="Two models in relaxed cotton clothes against a sunlit wall"></div>' : ''}<main><div class="intro"><h1>${esc(S.store.name)}</h1><p class="mute">${esc(S.store.tagline)}</p></div><div class="grid">${list.map(p => `<a class="card" href="${buyHash(p, 'shop')}"><span class="pic">${shots(p)[0] ? img(shots(p)[0], p.name) : ''}<span class="badge ${off(p) ? 'sale' : ''}">${!stock(p) ? 'Sold out' : off(p) ? off(p) + '% off' : ''}</span></span><span class="cap"><b>${esc(p.name)}</b><span class="num">${price(p)}</span></span></a>`).join('') || '<p class="empty">Nothing here yet.</p>'}</div></main>`);
}
function buy(id) {
  const [slug, app] = id.split('--'), p = S.products.find(p => p.slug === slug);
  if (!p || !live(p)) return shell('<main class="page"><h1>This item is no longer available</h1><p style="margin:12px 0 22px">The shop may have taken it down.</p><a class="btn dark" href="#shop">See all items</a></main>');
  if (sel.pid !== p.id) sel = { pid: p.id, size: p.variants.length === 1 ? p.variants[0].size : '', qty: 1, shot: 0, app: app || 'link' };
  const s = shots(p), left = variant(sel)?.stock || 0, any = stock(p);
  return shell(`<main class="pdp"><div class="photos"><div class="big">${s[0] ? img(s[sel.shot], p.name) : ''}</div>${s.length > 1 ? `<div class="row">${s.map((x, i) => `<button class="shot" data-act="shot" data-i="${i}" aria-pressed="${i === sel.shot}" aria-label="Photo ${i + 1}">${img(x, '')}</button>`).join('')}</div>` : ''}</div>
  <div class="panel"><h1>${esc(p.name)}</h1><p class="cost num">${price(p)}</p>${p.desc ? `<p>${esc(p.desc)}</p>` : ''}
    ${p.variants.length > 1 ? `<div><p class="line"><b>Size</b><span class="mute">${sel.size && left <= 2 ? `Only ${left} left` : ''}</span></p><div class="sizes">${p.variants.map(v => `<button data-act="size" data-v="${esc(v.size)}" aria-pressed="${v.size === sel.size}" ${v.stock ? '' : `disabled aria-label="${esc(v.size)}, sold out"`}>${esc(v.size)}</button>`).join('')}</div></div>` : ''}<p class="err" id="err" role="alert"></p>
    ${any ? `<button class="btn dark large" data-act="order">Order now</button>${p.bargain ? '<button class="btn large" data-act="bargain">Ask for a better price</button>' : ''}` : '<button class="btn large" disabled>Sold out</button>'}<button class="textlink" data-act="ask">${ico('chat')} Message the seller on WhatsApp</button>
    <div class="facts"><p class="line"><span>Delivery</span><span>${S.store.zones.length ? `from ${cedi(Math.min(...S.store.zones.map(z => z.fee)))}` : 'Arranged with the seller'}</span></p><p class="line"><span>Payment</span><span>Mobile Money or cash on delivery</span></p></div></div></main>`);
}
function bargain() {
  const b = T.buying, p = b && product(b.pid); if (!p) return shop();
  const f = 'bargain';
  return shell(`<main class="page narrow"><a class="back" href="${buyHash(p, b.app)}">Back</a><div class="mini head">${thumb(p)}<span><b>${esc(p.name)}</b><span class="mute">${esc(b.size)}, listed at ${cedi(p.price)}</span></span></div><form class="form" data-f="${f}"><h1>Ask for a better price</h1>
    <label>Your price (GH₵)<input class="money" id="${f}-ask" name="ask" type="number" inputmode="decimal" min="1" max="${p.price - .01}" step="0.01" required value="${val(f, 'ask')}"></label>
    ${field(f, 'name', 'Your name', 'required autocomplete="name"', T.me.name)}${field(f, 'phone', 'Phone number', 'required type="tel" pattern="[0-9 +]{10,16}" title="A phone number with at least 10 digits" autocomplete="tel"', T.me.phone)}${field(f, 'note', 'Message to the seller (optional)', 'maxlength="200"')}
    <p class="err" id="err" role="alert"></p><button class="btn dark large">Send price request</button><p class="mute">The seller can accept, suggest another price or say no. You only pay if you order.</p></form></main>`);
}
function offerPage(id) {
  const o = offer(id), p = o && product(o.pid);
  if (!o || !p) return shell('<main class="page"><h1>We could not find that price request</h1></main>');
  const first = esc(o.name.split(' ')[0]), orderBtn = `<button class="btn dark large" data-act="useoffer" data-id="${o.id}">Order at ${cedi(o.price)}</button>`;
  const body = {
    Waiting: `<h1>Waiting for the seller</h1><p>You asked for <b>${cedi(o.ask)}</b>. This page changes when ${esc(S.store.name)} answers, so keep the link.</p><button class="btn dark large" data-act="sendoffer" data-id="${o.id}">${ico('chat')} Tell them on WhatsApp</button>`,
    Accepted: `<h1>Good news, ${first}</h1><p>Your price is</p><p class="deal num">${cedi(o.price)} <s>${cedi(p.price)}</s></p>${orderBtn}<p class="mute">This price is only for you, for one item.</p>`,
    Countered: `<h1>The seller suggests a price</h1><p class="deal num">${cedi(o.counter)} <s>${cedi(p.price)}</s></p><p>You asked for ${cedi(o.ask)}.</p><button class="btn dark large" data-act="takecounter" data-id="${o.id}">Accept ${cedi(o.counter)}</button><button class="btn large" data-act="again" data-id="${o.id}">Ask for another price</button>`,
    Declined: `<h1>The seller can't do ${cedi(o.ask)}</h1><p>You can still order at the listed price or try another one.</p><a class="btn dark large" href="${buyHash(p, 'link')}">Order at ${cedi(p.price)}</a><button class="btn large" data-act="again" data-id="${o.id}">Ask for another price</button>`,
    Ordered: `<h1>You've ordered this</h1><p>You paid the agreed price of ${cedi(o.price)}.</p><a class="btn dark large" href="#track-${o.order}">Follow your order</a>`.replace('You paid the', 'Your order uses the'),
  }[o.status];
  return shell(`<main class="page narrow"><div class="mini head">${thumb(p)}<span><b>${esc(p.name)}</b><span class="mute">${esc(o.size)}, listed at ${cedi(p.price)}</span></span></div><div class="form">${body}</div></main>`);
}
const zoneOptions = form => S.store.zones.map((z, i) => `<option value="${i}" ${val(form, 'zone', '0') === String(i) ? 'selected' : ''}>${esc(z.name)}, ${cedi(z.fee)}</option>`).join('');
const buyingLine = () => { const b = T.buying, p = product(b.pid), o = b.offer && offer(b.offer); return { pid: p.id, name: p.name, size: b.size, qty: o ? 1 : b.qty, price: o ? o.price : p.price, listed: p.price, cost: p.cost }; };
const lines = (items, fee, zone) => `<ul class="lines">${items.map(i => `<li>${thumb(product(i.pid))}<span><b>${esc(i.name)}</b><br><span class="mute">${esc(i.size)}, quantity ${i.qty}${i.price < i.listed ? `, agreed price` : ''}</span></span><span class="num">${i.price < i.listed ? `<s>${cedi(i.listed * i.qty)}</s> ` : ''}${cedi(i.price * i.qty)}</span></li>`).join('')}<li><span>Delivery${zone ? ', ' + esc(zone) : ''}</span><span class="num" id="fee">${cedi(fee)}</span></li><li class="tot"><span>Total</span><span class="num" id="tot">${cedi(sum(items, i => i.price * i.qty) + fee)}</span></li></ul>`;
function checkout() {
  const b = T.buying; if (!b || !product(b.pid) || (b.offer && offer(b.offer)?.status !== 'Accepted')) return shop();
  const f = 'checkout', pay = val(f, 'method', 'momo');
  return shell(`<main class="page split"><form class="form" data-f="${f}"><h1>Where should we send it?</h1>
    ${field(f, 'name', 'Your name', 'required autocomplete="name"', T.me.name)}${field(f, 'phone', 'Phone number', 'required type="tel" pattern="[0-9 +]{10,16}" title="A phone number with at least 10 digits" autocomplete="tel"', T.me.phone)}
    <label>Delivery area<select id="${f}-zone" name="zone">${zoneOptions(f)}</select></label>${field(f, 'address', 'Address or landmark', 'required placeholder="House number, street, nearest landmark"')}
    <fieldset class="pick"><legend>Payment</legend><label><input type="radio" id="pay-momo" name="method" value="momo" ${pay === 'momo' ? 'checked' : ''}> Mobile Money</label><label><input type="radio" id="pay-cash" name="method" value="cash" ${pay === 'cash' ? 'checked' : ''}> Cash on delivery</label></fieldset>
    <p class="err" id="err" role="alert"></p><button class="btn dark large">Place order</button></form><aside class="sum"><b>Your order</b>${lines([buyingLine()], S.store.zones[+val(f, 'zone', '0')]?.fee || 0)}${b.offer ? '' : `<div class="line"><span>Quantity</span><span class="qty"><button data-act="qty" data-n="-1" aria-label="One fewer">−</button><b>${b.qty}</b><button data-act="qty" data-n="1" aria-label="One more">+</button></span></div>`}</aside></main>`);
}
const FLOW = ['New', 'Confirmed', 'Out for delivery', 'Completed'];
function track(num) {
  const o = S.orders.find(o => o.num === +num);
  if (!o) return shell('<main class="page">We could not find that order.</main>');
  const at = FLOW.indexOf(o.status), text = ['Order received', 'Confirmed by the shop', 'On its way to you', 'Delivered'];
  return shell(`<main class="page split"><div class="form"><h1>Thank you, ${esc(o.name.split(' ')[0])}</h1><p>Order ${o.num} is with ${esc(S.store.name)}. Keep this page to follow it.</p>
    ${o.status === 'Cancelled' ? '<p class="err">This order was cancelled.</p>' : `<ol class="steps">${text.map((t, i) => `<li class="${i <= at ? 'ok' : ''}">${t}</li>`).join('')}</ol>`}
    ${o.method === 'momo' && !o.paid && o.status !== 'Cancelled' ? `<div class="note"><b>Pay with Mobile Money</b><p>Send ${cedi(total(o))} to ${esc(S.store.momoNumber)} (${esc(S.store.momoName)}). Use ${o.num} as the reference.</p></div>` : ''}
    <button class="btn dark" data-act="sendorder" data-n="${o.num}">${ico('chat')} Send order on WhatsApp</button></div><aside class="sum"><b>${o.paid ? 'Paid' : o.method === 'cash' ? 'Pay on delivery' : 'Waiting for payment'}</b>${lines(o.items, o.fee, o.zone)}</aside></main>`);
}

/* ---------- Vendor pages ---------- */
const MENU = [['home', 'Home'], ['orders', 'Orders'], ['offers', 'Price requests'], ['items', 'My items'], ['customers', 'Customers'], ['reports', 'Reports']];
const waiting = () => S.offers.filter(o => o.status === 'Waiting').length;
const newCount = () => S.orders.filter(o => o.status === 'New').length;
const initials = n => n.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const count = k => k === 'orders' ? newCount() : k === 'offers' ? waiting() : 0;
const mi = (k, t, at) => `<a href="#${k}" ${k === at ? 'aria-current="page"' : ''}>${ico(k === 'items' ? 'products' : k)}<span>${t}</span>${count(k) ? `<b>${count(k)}</b>` : ''}</a>`;
const desk = (at, title, action, body, sub = '') => `<div class="dash"><aside class="side"><a class="logo" href="#home">${esc(S.store.name)}</a><a class="post" href="#new-item">${ico('camera')} Post an item</a><nav aria-label="Dashboard">${MENU.map(([k, t]) => mi(k, t, at)).join('')}</nav><p>Account</p><nav aria-label="Account">${mi('store', 'My store', at)}</nav></aside>
  <div class="desk"><div class="dtop"><form data-f="find" role="search">${ico('search')}<input id="find" name="find" type="search" placeholder="Search orders" aria-label="Search orders" value="${esc(find)}"></form><a class="avatar" href="#store" aria-label="My store">${esc(initials(S.store.name))}</a></div>
  <main class="main"><header><div><h1>${title}</h1>${sub ? `<p class="mute">${sub}</p>` : ''}</div><div class="row">${action}</div></header>${body}</main></div>
  <nav class="tabbar" aria-label="Dashboard, mobile">${[['home', 'Home'], ['orders', 'Orders'], ['offers', 'Requests'], ['items', 'Items'], ['more', 'More']].map(([k, t]) => mi(k, t, ['customers', 'reports', 'store'].includes(at) ? 'more' : at)).join('')}</nav></div>`;
const tag = s => `<span class="tag ${s.split(' ')[0]}">${s}</span>`;
const paidTag = o => o.status === 'Cancelled' ? '' : `<span class="tag ${o.paid ? 'paid' : 'unpaid'}">${o.paid ? 'Paid' : 'Not paid'}</span>`;
const what = o => esc(o.items[0].name) + (o.items.length > 1 ? ` and ${o.items.length - 1} more` : '');
const orderRow = o => `<a class="ord" href="#order-${o.num}">${thumb(product(o.items[0].pid))}<span class="a"><b>${what(o)}</b><span class="mute">${esc(o.name)}</span></span><span class="b mute">${o.num}<br>${when(o.time)}</span><span class="c">${tag(o.status)}${paidTag(o)}</span><b class="num">${cedi(total(o))}</b></a>`;
const byNew = () => [...S.orders].sort((a, b) => b.time - a.time);
const dayStart = back => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return d.getTime(); };
const between = (from, to) => S.orders.filter(o => o.time >= dayStart(from) && o.time < dayStart(to) && o.status !== 'Cancelled');
const periodPick = () => `<div class="seg">${[7, 30].map(d => `<button data-act="period" data-v="${d}" aria-pressed="${d === period}">${d} days</button>`).join('')}</div>`;

function figures() {
  const now = between(period - 1, -1), old = between(period * 2 - 1, period - 1), paid = l => l.filter(o => o.paid);
  const stat = (name, f, show, tint) => { const a = f(now), b = f(old), d = b ? Math.round((a - b) / b * 100) : null; return `<div class="${tint}"><span>${name}</span><p class="num">${show(a)}</p>${d === null ? '' : `<em class="${d < 0 ? 'down' : 'up'}">${d < 0 ? '▼' : '▲'} ${Math.abs(d)}%</em> <small>was ${show(b)}</small>`}</div>`; };
  return `<div class="stats">${stat('Sales', l => sum(paid(l), goods), cedi, 'peach')}${stat('Estimated profit', l => sum(paid(l), profit), cedi, 'mint')}${stat('Orders', l => l.length, String, 'sky')}${stat('Average order', l => l.length ? Math.round(sum(l, goods) / l.length) : 0, cedi, 'rose')}</div>`;
}
const series = () => Array.from({ length: period }, (_, i) => { const l = between(period - 1 - i, period - 2 - i).filter(o => o.paid); return { d: new Date(dayStart(period - 1 - i)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), sales: sum(l, goods), profit: sum(l, profit) }; });
const chart = () => `<div class="key"><span><i style="background:var(--c1)"></i>Sales</span><span><i style="background:var(--c2)"></i>Profit</span></div><div id="line" class="linebox" tabindex="0" aria-label="Sales and profit by day. Use the arrow keys to read each day."></div><details class="tbl"><summary>Show as a table</summary><table><tr><th>Day</th><th>Sales</th><th>Profit</th></tr>${series().map(x => `<tr><td>${x.d}</td><td>${cedi(x.sales)}</td><td>${cedi(x.profit)}</td></tr>`).join('')}</table></details>`;
function draw() {
  const box = $('#line'); if (!box) return;
  const D = series(), W = box.clientWidth, H = 230, L = 46, R = 14, T = 12, B = 28, peak = Math.max(100, ...D.map(x => x.sales)), unit = 10 ** Math.floor(Math.log10(peak)), step = [.5, 1, 2, 2.5, 5].map(k => k * unit).find(k => k * 4 >= peak) || unit * 5, max = step * 4;
  const x = i => L + i * (W - L - R) / (D.length - 1), y = v => T + (H - T - B) * (1 - v / max), path = k => D.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[k]).toFixed(1)).join(''), every = Math.ceil(D.length / (W < 480 ? 4 : 7));
  box.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true">${[0, 1, 2, 3, 4].map(k => `<path d="M${L} ${y(k * step)}H${W - R}" stroke="#ececee"/><text x="${L - 8}" y="${y(k * step) + 4}" text-anchor="end">${(k * step).toLocaleString('en-GB')}</text>`).join('')}${D.map((p, i) => i % every ? '' : `<text x="${x(i)}" y="${H - 6}" text-anchor="${!i ? 'start' : i === D.length - 1 ? 'end' : 'middle'}">${p.d}</text>`).join('')}<path class="cross" d=""/><path d="${path('sales')}" fill="none" stroke="var(--c1)" stroke-width="2" stroke-linejoin="round"/><path d="${path('profit')}" fill="none" stroke="var(--c2)" stroke-width="2" stroke-linejoin="round"/><g class="pts"></g></svg><div class="tip" hidden></div>`;
  let at = -1; const tip = box.querySelector('.tip');
  const show = i => { at = Math.max(0, Math.min(D.length - 1, i)); const p = D[at]; box.querySelector('.cross').setAttribute('d', `M${x(at)} ${T}V${H - B}`); box.querySelector('.pts').innerHTML = [['sales', 1], ['profit', 2]].map(([k, n]) => `<circle cx="${x(at)}" cy="${y(p[k])}" r="5" fill="var(--c${n})" stroke="#fff" stroke-width="2"/>`).join(''); tip.hidden = false; tip.innerHTML = `<b>${p.d}</b><br>Sales ${cedi(p.sales)}<br>Profit ${cedi(p.profit)}`; tip.style.left = Math.max(0, Math.min(W - 140, x(at) + (x(at) > W / 2 ? -150 : 12))) + 'px'; };
  const hide = () => { at = -1; tip.hidden = true; box.querySelector('.pts').innerHTML = ''; box.querySelector('.cross').setAttribute('d', ''); };
  box.onpointermove = box.onpointerdown = e => show(Math.round((e.clientX - box.getBoundingClientRect().left - L) / ((W - L - R) / (D.length - 1))));
  box.onpointerleave = box.onblur = hide; box.onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); show(at < 0 ? D.length - 1 : at + k); } };
}
const best = () => { const m = {}; for (const o of between(period - 1, -1)) for (const i of o.items) m[i.pid] = (m[i.pid] || 0) + i.qty; return Object.entries(m).map(([id, n]) => [product(+id), n]).filter(x => x[0]).sort((a, b) => b[1] - a[1]); };
const people = list => { const by = {}; for (const o of list) (by[o.phone.replace(/\D/g, '')] ||= []).push(o); return Object.values(by).map(os => ({ os, name: os[0].name, spent: sum(os.filter(o => o.paid && o.status !== 'Cancelled'), goods) })).sort((a, b) => b.spent - a.spent); };

const taps = p => sum(Object.values(p.taps || {}), n => n);
const sold = p => S.orders.filter(o => o.status !== 'Cancelled' && o.items.some(i => i.pid === p.id)).length;

const offerCard = o => { const p = product(o.pid); if (!p) return ''; const gain = o.ask - p.cost, state = { Accepted: `You accepted ${cedi(o.price)}`, Countered: `You suggested ${cedi(o.counter)}`, Declined: 'You said no', Ordered: `Ordered at ${cedi(o.price)}` }[o.status];
  return `<article class="offer">${thumb(p)}<div><p class="line"><b>${esc(o.name)}</b><span class="mute">${when(o.time)}</span></p><p class="mute">${esc(p.name)}, ${esc(o.size)}</p><p class="ask num">${cedi(o.ask)} <s>${cedi(p.price)}</s></p>${o.note ? `<p>“${esc(o.note)}”</p>` : ''}<p class="${gain < 0 ? 'err' : 'mute'}">${gain < 0 ? `You would lose ${cedi(-gain)} at this price` : `You would still make ${cedi(gain)}`}</p>
  ${o.status === 'Waiting' ? `<div class="row"><button class="btn dark" data-act="accept" data-id="${o.id}">Accept ${cedi(o.ask)}</button><button class="btn" data-act="counter" data-id="${o.id}">Suggest a price</button><button class="btn danger" data-act="decline" data-id="${o.id}">Decline</button></div>` : `<div class="row"><span class="tag ${o.status}">${state}</span>${o.order ? `<a href="#order-${o.order}">Order ${o.order}</a>` : `<button class="textlink" data-act="telloffer" data-id="${o.id}">${ico('chat')} Send the answer on WhatsApp</button>`}</div>`}</div></article>`; };
function offers() {
  const list = [...S.offers].sort((a, b) => b.time - a.time), open = list.filter(o => o.status === 'Waiting'), done = list.filter(o => o.status !== 'Waiting');
  return desk('offers', 'Price requests', '', `<div class="stackx slim"><section class="box">${open.map(offerCard).join('') || '<p class="mute">No one is waiting for an answer.</p>'}</section>${done.length ? `<h2 style="margin:8px 0 -6px">Answered</h2><section class="box">${done.map(offerCard).join('')}</section>` : ''}</div>`, 'When you accept, the price changes for that customer only.');
}
function home() {
  const n = newCount(), w = waiting(), todo = [w && `<a href="#offers"><b>${w}</b> price ${w === 1 ? 'request' : 'requests'} to answer</a>`, n && `<button data-act="shownew"><b>${n}</b> new ${n === 1 ? 'order' : 'orders'} to confirm</button>`].filter(Boolean);
  return desk('home', 'Welcome back', '', `<a class="postbig" href="#new-item">${ico('camera')}<span><b>Post an item</b>Add a photo and price, get a link to share</span></a>${todo.length ? `<div class="todo">${todo.join('')}</div>` : ''}
  <div class="line" style="margin:24px 0 12px;align-items:center"><h2 style="margin:0">How you're doing</h2>${periodPick()}</div>${figures()}<div class="cols"><section class="box"><h2>Sales and profit</h2>${chart()}</section>
  <section class="box"><div class="line"><h2>Best sellers</h2><a href="#reports">Report</a></div>${best().slice(0, 4).map(([p, q]) => `<a class="mini" href="#share-${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><span class="mute">${cedi(p.price)}</span></span><span class="pill">${q} sold</span></a>`).join('') || '<p class="mute">No sales in this period yet.</p>'}</section></div>
  <section class="box" style="margin-top:18px"><div class="line"><h2>Latest orders</h2><a href="#orders">View all</a></div>${byNew().slice(0, 5).map(orderRow).join('') || '<p class="mute">Orders will show up here as soon as someone buys from your link.</p>'}</section>`);
}
function items() {
  return desk('items', 'My items', '<a class="btn dark" href="#new-item">Post an item</a>', `<section class="box">${S.products.map(p => { const n = stock(p); return `<div class="itemrow"><a class="mini" href="#edit-${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><span class="mute">${cedi(p.price)}, ${live(p) ? n ? n + ' left' : 'sold out' : 'hidden'}</span></span></a><span class="mute small">${taps(p)} link taps<br>${sold(p)} orders</span><a class="btn" href="#share-${p.id}">${ico('link')} Share</a></div>`; }).join('') || '<p class="mute">Nothing posted yet. Your first item takes a photo, a name and a price.</p>'}</section>`);
}
function itemForm(id) {
  const p = product(+id), f = p ? 'edit' + p.id : 'newitem'; if (id && !p) return items();
  const d = T.draft[f] || {}, sizes = d.sizes ? d.sizes.split(',').filter(Boolean) : p ? p.variants.map(v => v.size) : [], all = [...new Set(['S', 'M', 'L', 'XL', 'XXL', ...sizes])].filter(z => z !== 'One size'), plain = !sizes.filter(z => z !== 'One size').length, photo = d.photo || (p && shots(p)[0]);
  const qty = z => `<label class="stk"><span>${esc(z)}</span><input id="${f}-st-${esc(z)}" name="st:${esc(z)}" type="number" min="0" inputmode="numeric" value="${val(f, 'st:' + z, p?.variants.find(v => v.size === z)?.stock ?? 1)}"></label>`;
  return desk('items', p ? 'Edit item' : 'Post an item', p ? `<a class="btn" href="#share-${p.id}">${ico('link')} Share</a>` : '', `<form class="postform" data-f="${f}" data-id="${p?.id || ''}"><label class="drop" id="drop">${photo ? img(photo, 'Your photo') : `<span>${ico('camera')}<b>Add the photo you'd post</b></span>`}<input type="file" id="${f}-file" accept="image/*" aria-label="Photo"></label>
    <div class="form">${field(f, 'name', 'What is it?', 'required placeholder="Black shirt"', p?.name)}<div class="pair">${field(f, 'price', 'Selling price (GH₵)', 'type="number" inputmode="decimal" min="1" step="0.01" required', p?.price)}${field(f, 'cost', 'What it cost you (GH₵)', 'type="number" inputmode="decimal" min="0" step="0.01" required', p?.cost)}</div><p class="gain" id="gain"></p>
    <div><p><b>Sizes</b> <span class="mute">tap the ones you have, or skip</span></p><div class="chips">${all.map(z => `<button type="button" data-act="togglesize" data-v="${esc(z)}" aria-pressed="${sizes.includes(z)}">${esc(z)}</button>`).join('')}</div></div>
    <div><p><b>How many do you have?</b></p><div class="stks">${plain ? qty('One size').replace('<span>One size</span>', '<span>In stock</span>') : sizes.filter(z => z !== 'One size').map(qty).join('')}</div></div>
    <label class="check"><input type="checkbox" id="${f}-bargain" name="bargain" ${(d.bargain ?? (p ? p.bargain : true)) ? 'checked' : ''}><span><b>Customers can bargain</b><br><span class="mute">They send you a price and you decide</span></span></label>
    <details ${p ? 'open' : ''}><summary>More details</summary><div class="form" style="padding:8px 0">${field(f, 'desc', 'Description', '', p?.desc)}${field(f, 'was', 'Old price, if this is on sale (GH₵)', 'type="number" min="0" step="0.01"', p?.was || '')}${p ? `<label class="check"><input type="checkbox" id="${f}-hide" name="hide" ${(d.hide ?? !live(p)) ? 'checked' : ''}><span>Hide this item, so its link stops working</span></label>` : ''}</div></details>
    <p class="err" id="err" role="alert"></p><button class="btn dark large">${p ? 'Save changes' : 'Get my link'}</button></div></form>`);
}
function share(id) {
  const p = product(+id); if (!p) return items();
  return desk('items', 'Your link is ready', `<a class="btn" href="#edit-${p.id}">Edit item</a>`, `<div class="share">${storyCard(p, 'preview')}<div class="stackx"><section class="box"><h2>Copy the link for where you post</h2>${Object.entries(APPS).map(([k, t]) => `<div class="applink"><b>${t}</b><button class="btn" data-act="copylink" data-id="${p.id}" data-app="${k}">${ico('link')} Copy link</button></div>`).join('')}<p class="mute" style="margin-top:12px">On Instagram and Snapchat, post your photo as usual and paste this with the link sticker. Each app has its own link, so you can see which one brings buyers.</p></section>
    <section class="box"><h2>Test it as a customer</h2><div class="row"><a class="btn dark" href="${esc(url(buyHash(p, 'instagram')))}" target="_blank" rel="noopener">Open in a new tab</a><a class="btn" href="${buyHash(p, 'instagram')}">Open here</a></div></section></div></div>`, `${esc(p.name)}, ${cedi(p.price)}`);
}
function more() { return desk('more', 'More', '', `<section class="box">${[['customers', 'Customers'], ['reports', 'Reports'], ['store', 'My store']].map(([k, t]) => `<a class="mini" href="#${k}">${ico(k)}<b>${t}</b></a>`).join('')}<a class="mini" href="#shop">${ico('eye')}<b>See my shop page</b></a></section>`); }
function orders() {
  const q = find.toLowerCase().trim(), hit = byNew().filter(o => !q || `${o.num} ${o.name} ${o.phone} ${o.items.map(i => i.name).join(' ')}`.toLowerCase().includes(q)), list = hit.filter(o => status === 'All' || o.status === status);
  return desk('orders', 'Orders', '<button class="btn" data-act="csv">Export</button><a class="btn dark" href="#new-order">Add an order</a>', `<div class="tabs">${['All', ...FLOW, 'Cancelled'].map(s => `<button data-act="status" data-v="${s}" aria-pressed="${s === status}">${s} <span class="mute">${s === 'All' ? hit.length : hit.filter(o => o.status === s).length}</span></button>`).join('')}</div><section class="box">${list.slice(0, shown).map(orderRow).join('') || '<p class="empty">No orders here.</p>'}${list.length > shown ? `<button class="btn" data-act="showmore" style="margin-top:14px">Show 25 more</button>` : ''}</section>`, q ? `Results for “${esc(find)}”` : '');
}
function order(num) {
  const o = S.orders.find(o => o.num === +num);
  if (!o) return desk('orders', 'Order not found', '', '<a href="#orders">All orders</a>');
  const next = FLOW[FLOW.indexOf(o.status) + 1], open = o.status !== 'Cancelled' && o.status !== 'Completed', verb = { Confirmed: 'Confirm order', 'Out for delivery': 'Send out for delivery', Completed: 'Mark as delivered' };
  const info = (k, v) => `<li><span class="mute">${k}</span><span>${v}</span></li>`;
  return desk('orders', 'Order ' + o.num, tag(o.status) + paidTag(o), `<div class="cols"><section class="box">${lines(o.items, o.fee, o.zone)}<p class="mute">Estimated profit on this order: ${cedi(profit(o))}</p><div class="row" style="margin-top:18px">${open ? `<button class="btn dark" data-act="next" data-n="${o.num}">${verb[next]}</button>` : ''}${o.status !== 'Cancelled' ? `<button class="btn" data-act="paid" data-n="${o.num}">${o.paid ? 'Mark as not paid' : 'Mark as paid'}</button>` : ''}${open ? `<button class="btn danger" data-act="cancel" data-n="${o.num}">Cancel order</button>` : ''}</div></section>
    <section class="box stackx"><div class="row"><span class="avatar">${esc(initials(o.name))}</span><h2 style="margin:0">${esc(o.name)}</h2></div><ul class="lines info">${info('Phone', esc(o.phone))}${info('Area', esc(o.zone))}${info('Address', esc(o.address))}${info('Pays by', o.method === 'momo' ? 'Mobile Money' : 'Cash on delivery')}${info('Came from', esc(o.source))}${info('Ordered', when(o.time))}</ul><button class="btn" data-act="tellcustomer" data-n="${o.num}">${ico('chat')} Message on WhatsApp</button><a class="btn" href="#track-${o.num}">See what the customer sees</a></section></div>`);
}
function newOrder() {
  const f = 'manual', opts = S.products.flatMap(p => p.variants.map((v, i) => v.stock ? `<option value="${p.id}:${i}" ${val(f, 'item') === p.id + ':' + i ? 'selected' : ''}>${esc(p.name)}, ${esc(v.size)}, ${cedi(p.price)} (${v.stock} left)</option>` : '')).join('');
  if (!opts) return desk('orders', 'Add an order', '', '<p>Post an item with stock first.</p>');
  return desk('orders', 'Add an order', '', `<form class="form box" data-f="${f}" style="max-width:640px"><label>Item<select id="${f}-item" name="item">${opts}</select></label><div class="pair">${field(f, 'qty', 'Quantity', 'type="number" min="1" required inputmode="numeric"', 1)}${field(f, 'agreed', 'Agreed price each, if you bargained', 'type="number" min="0.01" step="0.01"')}</div>
    <div class="pair">${field(f, 'name', 'Customer name', 'required')}${field(f, 'phone', 'Phone number', 'required type="tel" pattern="[0-9 +]{10,16}" title="A phone number with at least 10 digits"')}</div><div class="pair"><label>Came from<select id="${f}-source" name="source">${[...Object.values(APPS), 'In person'].map(s => `<option ${val(f, 'source') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Delivery area<select id="${f}-zone" name="zone">${zoneOptions(f)}</select></label></div>${field(f, 'address', 'Address or landmark')}
    <label>Payment<select id="${f}-pay" name="pay"><option value="paid">Already paid by Mobile Money</option><option value="momo" ${val(f, 'pay') === 'momo' ? 'selected' : ''}>Mobile Money, not paid yet</option><option value="cash" ${val(f, 'pay') === 'cash' ? 'selected' : ''}>Cash on delivery</option></select></label><p class="err" id="err" role="alert"></p><button class="btn dark">Save order</button></form>`, 'For orders that came through a DM, a call or in person.');
}
function customers() {
  const list = people(byNew());
  return desk('customers', 'Customers', '', `<section class="box">${list.map(({ os, name, spent }) => `<details class="cust"><summary><span class="avatar">${esc(initials(name))}</span><span><b>${esc(name)}</b><span class="mute">${esc(os[0].phone)}</span></span><span class="mute">${os.length} ${os.length === 1 ? 'order' : 'orders'}</span><b class="num">${cedi(spent)}</b></summary>${os.slice(0, 10).map(orderRow).join('')}</details>`).join('')}</section>`, `${list.length} people have ordered from you. Tap a name to see their latest orders.`);
}
const bars = rows => { const m = Math.max(1, ...rows.map(r => r[1])); return `<div class="bars">${rows.map(([n, v, t]) => `<div><p class="line"><span>${esc(n)}</span><b class="num">${t}</b></p><div class="t" style="width:${v / m * 100}%"></div></div>`).join('') || '<p class="mute">No sales in this period yet.</p>'}</div>`; };
function reports() {
  const now = between(period - 1, -1), src = {}, cut = sum(now, o => sum(o.items, i => Math.max(0, (i.listed || i.price) - i.price) * i.qty)); for (const o of now.filter(o => o.paid)) src[o.source] = (src[o.source] || 0) + goods(o);
  const top = S.products.filter(p => taps(p)).sort((a, b) => taps(b) - taps(a));
  return desk('reports', 'Reports', periodPick(), `${figures()}<div class="stackx"><section class="box"><h2>Sales and profit by day</h2>${chart()}</section><div class="cols even"><section class="box"><h2>Where paid sales come from</h2>${bars(Object.entries(src).sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, v, cedi(v)]))}</section><section class="box"><h2>Items sold</h2>${bars(best().map(([p, n]) => [p.name, n, n + ' sold']))}</section></div>
    <section class="box"><h2>How many taps become orders, all time</h2><table><tr><th>Item</th><th>Link taps</th><th>Orders</th><th>Rate</th></tr>${top.map(p => `<tr><td>${esc(p.name)}</td><td>${taps(p)}</td><td>${sold(p)}</td><td>${Math.round(sold(p) / taps(p) * 100)}%</td></tr>`).join('')}</table></section><p>Bargaining lowered your prices by <b>${cedi(cut)}</b> in the last ${period} days.</p><p class="mute">Sales and profit count paid orders, without delivery fees. Profit is the price each customer paid minus what the item cost you.</p></div>`);
}
function store() {
  const f = 'store', s = S.store;
  return desk('store', 'My store', '<a class="btn" href="#shop">View my shop</a><button class="btn" data-act="shareshop">Share my shop</button>', `<form data-f="${f}" class="cols"><div class="form box">${field(f, 'name', 'Store name', 'required', s.name)}${field(f, 'tagline', 'One line about your shop', '', s.tagline)}${field(f, 'whatsapp', 'WhatsApp number', 'required type="tel"', s.whatsapp)}<div class="pair">${field(f, 'momoName', 'Mobile Money name', '', s.momoName)}${field(f, 'momoNumber', 'Mobile Money number', 'type="tel"', s.momoNumber)}</div><label>Returns policy<textarea id="${f}-returns" name="returns">${val(f, 'returns', s.returns)}</textarea></label><button class="btn dark">Save store</button></div>
    <div class="box"><h2>Delivery fees (GH₵)</h2><div class="vgrid">${s.zones.map((z, i) => `<label><span>${esc(z.name)}</span><input id="${f}-z${i}" name="z${i}" type="number" min="0" required value="${val(f, 'z' + i, z.fee)}"></label>`).join('')}</div><p class="mute" style="margin-top:16px">Taking Mobile Money inside the app, paid straight to you, is planned for a later version.</p></div></form>`);
}

/* ---------- Router: the #name in the address picks the page ---------- */
const PAGES = { start, story: storyPage, shop, bargain, checkout, home, orders, offers, items, more, customers, reports, store, 'new-order': newOrder, 'new-item': () => itemForm() };
const PREFIX = { buy, offer: offerPage, track, order, edit: itemForm, share };
const VENDOR = ['home', 'orders', 'order', 'offers', 'items', 'more', 'customers', 'reports', 'store', 'new', 'edit', 'share'];
const ro = new ResizeObserver(([e]) => { const s = e.target.querySelector('svg'); if (s && +s.getAttribute('width') !== e.target.clientWidth) draw(); });
const where = () => { const h = location.hash.slice(1) || 'start', cut = h.indexOf('-'); return [h, cut < 0 ? h : h.slice(0, cut), cut < 0 ? '' : h.slice(cut + 1)]; };
function render(top) {
  const [h, head, rest] = where();
  $('#app').innerHTML = PAGES[h] ? PAGES[h]() : PREFIX[head] && rest ? PREFIX[head](rest) : start();
  const v = VENDOR.includes(head);
  $('#to-shop').toggleAttribute('aria-current', !v && h !== 'start'); $('#to-dash').toggleAttribute('aria-current', v);
  if (top) scrollTo(0, 0);
  draw(); if ($('#line')) ro.observe($('#line')); gain();
}
// Count a link tap once per tab. The vendor's own preview does not count.
function tap() {
  const [, head, rest] = where(); if (head !== 'buy') return;
  const [slug, app = 'link'] = rest.split('--'), p = S.products.find(p => p.slug === slug);
  if (p && app !== 'preview' && !T.seen.includes(slug + app)) { T.seen.push(slug + app); (p.taps ||= {})[app] = (p.taps[app] || 0) + 1; save(); }
}
addEventListener('hashchange', () => { sel = {}; if ($('#dlg').open) $('#dlg').close(); tap(); render(true); });
const go = h => { if (location.hash === '#' + h) render(true); else location.hash = h; };
// Another tab changed something: take its data, and redraw unless someone is typing here.
addEventListener('storage', e => {
  if (e.key !== KEY || !e.newValue) return;
  const w = waiting(), n = newCount(); S = JSON.parse(e.newValue);
  if (!document.activeElement?.closest('form') && !$('#dlg').open) stay();
  if (VENDOR.includes(where()[1])) { if (waiting() > w) toast('New price request'); else if (newCount() > n) toast('New order'); }
});

/* ---------- Dialogs ---------- */
const dialog = html => { $('#dlg').innerHTML = html; if (!$('#dlg').open) $('#dlg').showModal(); };
const message = (title, note, text, button = 'Copy message') => dialog(`<h2>${title}</h2><p class="mute sm" style="margin-top:6px">${note}</p><div class="bubble" id="msg">${esc(text)}</div><div class="row"><button class="btn dark" data-act="copy">${button}</button><button class="btn" data-act="close">Close</button></div>`);
const listItems = o => o.items.map(i => `${i.qty} x ${i.name} (${i.size})`).join('\n');
const WA = 'In the real app this opens WhatsApp with the message already written.';


/* ---------- Orders and stock ---------- */
function place(o) { // The server will do this inside a database transaction, so the last item can't sell twice.
  const short = o.items.find(i => (variant(i)?.stock || 0) < i.qty);
  if (short) { $('#err').textContent = `Only ${variant(short)?.stock || 0} left of ${short.name} (${short.size}).`; return; }
  o.items.forEach(i => variant(i).stock -= i.qty);
  o.num = Math.max(1000, ...S.orders.map(x => x.num)) + 1; o.time = Date.now(); o.status ||= 'New';
  S.orders.push(o); return o.num;
}
const stay = () => { const y = scrollY, f = document.activeElement?.dataset, open = f?.act && Object.entries(f); render(); scrollTo(0, y); // keep the scroll position and the focused button
  if (open) [...document.querySelectorAll('[data-act]')].find(b => open.every(([k, v]) => b.dataset[k] === v))?.focus({ preventScroll: true }); };
const chosen = () => { if (sel.size) return true; $('#err').textContent = 'Choose a size first.'; $('#err').scrollIntoView({ block: 'center' }); return false; };
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const sourceName = app => APPS[app] || (app === 'shop' ? 'Shop page' : 'Direct link');
function gain() { const g = $('#gain'), f = g?.closest('form'); if (!g) return; const a = +f.price.value, c = +f.cost.value; g.textContent = a && f.cost.value !== '' ? a >= c ? `You make ${cedi(a - c)} on each one` : `You lose ${cedi(c - a)} on each one` : ''; g.classList.toggle('sale', a < c); }

const ACTIONS = {
  reset() { dialog('<h2>Start again?</h2><p style="margin:10px 0 18px">Go back to the sample shop, or start empty to feel what a new vendor sees. Both clear what you added.</p><div class="row"><button class="btn dark" data-act="doreset">Sample shop</button><button class="btn" data-act="empty">Empty shop</button><button class="btn" data-act="close">Cancel</button></div>'); },
  doreset() { clean(fresh()); go('start'); },
  empty() { const f = fresh(); clean({ ...f, products: [], orders: [], offers: [], store: { ...f.store, name: 'My Shop', tagline: '', momoName: 'My Shop', cover: false } }); go('home'); },
  close() { $('#dlg').close(); },
  async copy() { try { await navigator.clipboard.writeText($('#msg').textContent); toast('Copied'); $('#dlg').close(); } catch { getSelection().selectAllChildren($('#msg')); } },
  async copylink(d) { const l = url(buyHash(product(+d.id), d.app)); try { await navigator.clipboard.writeText(l); toast(`${APPS[d.app]} link copied`); } catch { message('Your link', 'Select and copy this link.', l, 'Copy link'); } },
  story(d) { story += +d.n; stay(); },
  shot(d) { sel.shot = +d.i; stay(); },
  size(d) { sel.size = d.v; stay(); },
  order() { if (chosen()) { T.buying = { pid: sel.pid, size: sel.size, qty: 1, app: sel.app }; go('checkout'); } },
  bargain() { if (chosen()) { T.buying = { pid: sel.pid, size: sel.size, qty: 1, app: sel.app }; go('bargain'); } },
  qty(d) { const b = T.buying; b.qty = Math.max(1, Math.min(variant(b)?.stock || 1, b.qty + +d.n)); stay(); },
  ask() { const p = product(sel.pid); message('Message the seller', WA, `Hello ${S.store.name}, I have a question about the ${p.name}${sel.size && p.variants.length > 1 ? ` (${sel.size})` : ''}, ${cedi(p.price)}.\n${url(buyHash(p))}`); },
  sendoffer(d) { const o = offer(d.id), p = product(o.pid); message('Tell the seller', WA, `Hello ${S.store.name}, I sent a price request for the ${p.name} (${o.size}). You listed it at ${cedi(p.price)} and I'm asking for ${cedi(o.ask)}. - ${o.name}`); },
  useoffer(d) { const o = offer(d.id); if (o.status !== 'Accepted') return stay(); T.buying = { pid: o.pid, size: o.size, qty: 1, offer: o.id, app: o.app }; go('checkout'); },
  takecounter(d) { const o = offer(d.id); if (o.status !== 'Countered') return stay(); o.price = o.counter; o.status = 'Accepted'; ACTIONS.useoffer(d); },
  again(d) { const o = offer(d.id); T.buying = { pid: o.pid, size: o.size, qty: 1, app: o.app, redo: o.id }; go('bargain'); },
  accept(d) { const o = offer(d.id); if (o.status !== 'Waiting') return stay(); o.price = o.ask; o.status = 'Accepted'; stay(); ACTIONS.telloffer(d); },
  decline(d) { const o = offer(d.id); if (o.status !== 'Waiting') return stay(); o.status = 'Declined'; stay(); toast('Declined'); },
  counter(d) { const o = offer(d.id), p = product(o.pid); dialog(`<form class="form" data-f="counter" data-id="${o.id}"><h2 style="margin:0">Suggest a price to ${esc(o.name)}</h2><p>They asked for ${cedi(o.ask)}. You listed it at ${cedi(p.price)} and it cost you ${cedi(p.cost)}.</p><label>Your price (GH₵)<input class="money" id="counter-price" name="price" type="number" inputmode="decimal" min="${o.ask}" max="${p.price}" step="0.01" required></label><div class="row"><button class="btn dark">Send this price</button><button type="button" class="btn" data-act="close">Cancel</button></div></form>`); },
  telloffer(d) { const o = offer(d.id), p = product(o.pid), first = o.name.split(' ')[0]; message(`Tell ${esc(first)}`, `Their page has already changed. ${WA}`, `Hello ${first}, ${{ Accepted: `yes, you can have the ${p.name} for ${cedi(o.price)}. Order here:`, Countered: `I can do ${cedi(o.counter)} for the ${p.name}. Answer here:`, Declined: `sorry, I can't do ${cedi(o.ask)} for the ${p.name}. You can still order here:` }[o.status]}\n${url('#offer-' + o.id)}`); },
  togglesize(d) { const f = document.querySelector('.postform'), k = f.dataset.f, p = product(+f.dataset.id), t = T.draft[k] ||= {}, cur = (t.sizes ?? (p ? p.variants.map(v => v.size).join() : '')).split(',').filter(z => z && z !== 'One size'), i = cur.indexOf(d.v); i < 0 ? cur.push(d.v) : cur.splice(i, 1); const base = ['S', 'M', 'L', 'XL', 'XXL']; cur.sort((a, b) => base.indexOf(a) - base.indexOf(b)); t.sizes = cur.join() || 'One size'; stay(); },
  shareshop() { message('Share your shop page', 'Paste this in your bio, so people can see everything you have.', url('#shop'), 'Copy link'); },
  sendorder(d) { const o = S.orders.find(o => o.num === +d.n); message('Send your order', WA, `Hello ${S.store.name}, I just placed order ${o.num}.\n\n${listItems(o)}\n\nTotal with delivery: ${cedi(total(o))}\nDeliver to: ${o.address}, ${o.zone}\nName: ${o.name}`); },
  tellcustomer(d) { const o = S.orders.find(o => o.num === +d.n), t = { New: 'we have received your order', Confirmed: 'your order is confirmed', 'Out for delivery': 'your order is on its way', Completed: 'thank you for shopping with us', Cancelled: 'your order has been cancelled' }; message(`Message ${esc(o.name)}`, WA, `Hello ${o.name.split(' ')[0]}, ${t[o.status]}.\n\nOrder ${o.num}\n${listItems(o)}\nTotal: ${cedi(total(o))}\n\n${S.store.name}`); },
  shownew() { status = 'New'; find = ''; go('orders'); },
  status(d) { status = d.v; shown = 25; stay(); },
  period(d) { period = +d.v; stay(); },
  next(d) { const o = S.orders.find(o => o.num === +d.n); o.status = FLOW[FLOW.indexOf(o.status) + 1]; render(); toast('Order is now: ' + o.status); },
  paid(d) { const o = S.orders.find(o => o.num === +d.n); o.paid = !o.paid; render(); },
  cancel(d) { dialog(`<h2>Cancel order ${+d.n}?</h2><p style="margin:10px 0 18px">The items go back into your stock.</p><div class="row"><button class="btn danger" data-act="docancel" data-n="${+d.n}">Cancel this order</button><button class="btn" data-act="close">Keep order</button></div>`); },
  docancel(d) { const o = S.orders.find(o => o.num === +d.n); o.status = 'Cancelled'; o.items.forEach(i => { const v = variant(i); if (v) v.stock += i.qty; }); $('#dlg').close(); render(); toast('Cancelled, stock returned'); },
  csv() {
    // A leading = + - or @ could run as a formula in a spreadsheet, so it gets an apostrophe.
    const q = x => { x = String(x); return '"' + (/^[=+\-@]/.test(x) ? "'" : '') + x.replaceAll('"', '""') + '"'; };
    message('Export orders', 'In the real app this downloads a file that opens in Google Sheets or Excel.', [['Order', 'Date', 'Customer', 'Phone', 'Items', 'Total', 'Paid', 'Status'], ...byNew().map(o => [o.num, when(o.time), o.name, o.phone, listItems(o).replaceAll('\n', '; '), total(o), o.paid ? 'Yes' : 'No', o.status])].map(r => r.map(q).join(',')).join('\n'), 'Copy the data');
  },
};
const clean = data => { S = data; T = { draft: {}, me: {}, seen: [], buying: null }; sel = {}; status = 'All'; find = ''; story = 0; save(); $('#dlg').close(); };
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) { if (b.matches('a')) e.preventDefault(); ACTIONS[b.dataset.act](b.dataset); save(); } });

/* ---------- Forms ---------- */
const SUBMIT = {
  find(d) { find = d.find; status = 'All'; shown = 25; return 'orders'; },
  bargain(d) {
    const b = T.buying, p = product(b.pid), ask = +d.ask, old = b.redo && offer(b.redo);
    if (!(ask > 0 && ask < p.price)) { $('#err').textContent = `Enter a price below ${cedi(p.price)}.`; return; }
    T.me = { name: d.name.trim(), phone: d.phone.trim() };
    const o = old || { id: token(), pid: p.id, size: b.size, app: b.app }; Object.assign(o, { ...T.me, note: d.note.trim(), ask, status: 'Waiting', time: Date.now() });
    if (!old) S.offers.push(o); return 'offer-' + o.id;
  },
  counter(d, form) { const o = offer(form.dataset.id); if (o.status === 'Waiting') { o.counter = +d.price; o.status = 'Countered'; } save(); render(); ACTIONS.telloffer({ id: o.id }); },
  checkout(d) {
    const z = S.store.zones[d.zone], b = T.buying, o = b.offer && offer(b.offer); if (b.offer && o?.status !== 'Accepted') { $('#err').textContent = 'This agreed price has already been used.'; return; }
    T.me = { name: d.name.trim(), phone: d.phone.trim() };
    const num = place({ ...T.me, address: d.address.trim(), zone: z.name, fee: z.fee, method: d.method, paid: false, source: sourceName(b.app), items: [buyingLine()] });
    if (num) { if (o) { o.status = 'Ordered'; o.order = num; } T.buying = null; return 'track-' + num; }
  },
  manual(d) {
    const [pid, i] = d.item.split(':').map(Number), p = product(pid), z = S.store.zones[d.zone];
    const num = place({ name: d.name.trim(), phone: d.phone.trim(), address: d.address.trim() || 'Not given', zone: z.name, fee: z.fee, method: d.pay === 'cash' ? 'cash' : 'momo', paid: d.pay === 'paid', status: 'Confirmed', source: d.source, items: [{ pid, name: p.name, size: p.variants[i].size, qty: +d.qty, price: +d.agreed || p.price, listed: p.price, cost: p.cost }] });
    if (num) return 'order-' + num;
  },
  store(d) { S.store.zones.forEach((z, i) => z.fee = +d['z' + i]); for (const k of ['name', 'tagline', 'whatsapp', 'momoName', 'momoNumber', 'returns']) S.store[k] = d[k].trim(); toast('Store saved'); return 'store'; },
  item(d, form) {
    const f = form.dataset.f, photo = T.draft[f]?.photo, sizes = [...form.querySelectorAll('.stks input')].map(i => ({ size: i.name.slice(3), stock: Math.max(0, Math.floor(+i.value || 0)) }));
    let p = product(+form.dataset.id), isNew = !p;
    if (isNew && !photo) { $('#err').textContent = 'Add a photo first.'; return; }
    if (isNew) { const id = Math.max(0, ...S.products.map(p => p.id)) + 1, base = d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'; p = { id, slug: S.products.some(x => x.slug === base) ? base + '-' + id : base, taps: {} }; S.products.unshift(p); }
    Object.assign(p, { name: d.name.trim(), price: +d.price, cost: +d.cost, desc: d.desc.trim(), was: +d.was || 0, bargain: !!d.bargain, published: !d.hide, photo: photo || p.photo, variants: sizes });
    if (!isNew) toast('Saved'); return isNew ? 'share-' + p.id : 'items';
  },
};
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.dataset.f, to = (SUBMIT[f] || SUBMIT.item)(Object.fromEntries(new FormData(e.target)), e.target);
  if (to) { delete T.draft[f]; save(); go(to); }
});
document.addEventListener('input', e => {
  const t = e.target, form = t.form?.dataset.f; if (!form || form === 'find' || form === 'counter' || t.type === 'file') return;
  (T.draft[form] ||= {})[t.name] = t.type === 'checkbox' ? t.checked : t.value; gain();
  if (form === 'checkout' && t.name === 'zone') { const fee = S.store.zones[t.value].fee, i = buyingLine(); $('#fee').textContent = cedi(fee); $('#tot').textContent = cedi(i.price * i.qty + fee); }
  try { sessionStorage.setItem(TAB, JSON.stringify(T)) } catch {}
});
document.addEventListener('change', async e => { // Shrink a phone photo before keeping it; the server will do the same.
  const t = e.target; if (t.type !== 'file' || !t.files[0]) return; const f = t.form.dataset.f;
  try {
    const im = await createImageBitmap(t.files[0]), k = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    (T.draft[f] ||= {}).photo = c.toDataURL('image/jpeg', .78); save(); stay();
  } catch { toast('That file is not a photo we can read'); }
});
tap(); render();
}
