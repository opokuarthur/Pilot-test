// A small single-page prototype. State lives in S; each page is a function that returns HTML.
{
const $ = s => document.querySelector(s);
// Escape anything a person typed before it joins HTML. Django templates do this automatically.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cedi = n => 'GH₵' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);

/* ---------- State ---------- */
const KEY = 'seller-prototype-2';
const fresh = () => { const products = seedProducts(), store = seedStore(); return { products, store, orders: seedOrders(products, store.zones), cart: [], saved: [], draft: {} }; };
let S;
try { S = JSON.parse(sessionStorage.getItem(KEY)) } catch {}
S ||= fresh();
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S)) } catch {} };
// What is being looked at right now; not worth saving.
let cat = 'All', query = '', searching = false, status = 'All', find = '', shown = 25, period = 7, sel = {};

const product = id => S.products.find(p => p.id === id);
const variant = l => product(l.pid)?.variants.find(v => v.size === l.size && v.colour === l.colour);
const stock = p => sum(p.variants, v => v.stock);
const goods = o => sum(o.items, i => i.price * i.qty);
const profit = o => sum(o.items, i => (i.price - i.cost) * i.qty);
const total = o => goods(o) + o.fee;
const live = p => p.published !== false;
const colours = p => [...new Set(p.variants.map(v => v.colour))];
const sizesOf = p => [...new Set(p.variants.map(v => v.size))];
const hex = c => COLOURS[c.toLowerCase()] || '#8a8a8f';
const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const val = (form, name, start = '') => esc(S.draft[form]?.[name] ?? start);
const field = (form, name, label, attrs = '', start = '') => `<label>${label}<input id="${form}-${name}" name="${name}" value="${val(form, name, start)}" ${attrs}></label>`;
const toast = m => { $('#toast').textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 2600); };

/* ---------- Pictures and icons ---------- */
// A photo the vendor uploaded wins; otherwise use the photos for this colour, then any colour.
const shots = (p, c) => p.photo ? [p.photo] : (p.photos?.[c] || Object.values(p.photos || {})[0] || []).map(f => `img/${f}.jpg`);
const img = (src, alt, cls = '') => `<img src="${esc(src)}" alt="${esc(alt)}" ${cls ? `class="${cls}"` : ''}>`;
const thumb = (p, c) => { const s = p && shots(p, c)[0]; return `<span class="thumb">${s ? img(s, p.name || 'Product') : ''}</span>`; };
const ICON = {
  home: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', products: 'M5 8h14l1 13H4zM9 8V6a3 3 0 016 0v2',
  inventory: 'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9', customers: 'M12 11a4 4 0 100-8 4 4 0 000 8zM5 21c0-8 14-8 14 0', reports: 'M5 20V11M12 20V4M19 20v-6', store: 'M3 9l2-5h14l2 5M5 9v11h14V9M3 9h18M10 20v-6h4v6',
  more: 'M4 7h16M4 12h16M4 17h16', bag: 'M5 8h14l1 13H4zM9 8V6a3 3 0 016 0v2', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5', save: 'M6 3h12v18l-6-5-6 5z', plus: 'M12 5v14M5 12h14', chat: 'M21 12a9 9 0 01-13 8l-5 1 1-5a9 9 0 1117-4z', bell: 'M6 17V11a6 6 0 0112 0v6l2 1H4zM10 21h4', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

/* ---------- Storefront pages ---------- */
const shell = (body, over) => `<header class="top ${over ? 'over' : ''}"><nav aria-label="Shop"><a href="#shop" data-act="cat" data-v="All">Shop all</a>${shopCats().slice(0, 3).map(c => `<a href="#shop" class="wide" data-act="cat" data-v="${esc(c)}">${esc(c)}</a>`).join('')}</nav>
  <a class="logo" href="#shop">${esc(S.store.name)}</a>
  <div class="tools"><button data-act="search" aria-label="Search">${ico('search')}</button><button data-act="cat" data-v="Saved" aria-label="Saved items, ${S.saved.length}">${ico('save')}${S.saved.length ? `<b>${S.saved.length}</b>` : ''}</button><a href="#cart" aria-label="Basket, ${sum(S.cart, l => l.qty)} items">${ico('bag')}${S.cart.length ? `<b>${sum(S.cart, l => l.qty)}</b>` : ''}</a></div></header>${body}
  <footer class="foot"><div><h3>${esc(S.store.name)}</h3><p>WhatsApp ${esc(S.store.whatsapp)}</p></div><div><h3>Delivery</h3>${S.store.zones.map(z => `<p>${esc(z.name)}, ${cedi(z.fee)}</p>`).join('')}</div><div><h3>Payment</h3><p>Mobile Money to ${esc(S.store.momoNumber)}</p><p>Cash on delivery</p></div><div><h3>Returns</h3><p>${esc(S.store.returns)}</p></div></footer>`;
const shopCats = () => [...new Set(S.products.filter(live).map(p => p.cat))];
const off = p => p.was > p.price ? Math.round((1 - p.price / p.was) * 100) : 0;
const price = p => off(p) ? `<s>${cedi(p.was)}</s> <span class="sale">${cedi(p.price)}</span>` : cedi(p.price);
const slugOf = c => c.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const link = (p, c) => `#item-${p.slug}--${slugOf(c)}`;
const swatches = p => colours(p).map(c => `<i class="dot" style="background:${hex(c)}"></i>`).join('');

function card(p, c) {
  const s = shots(p, c), left = sum(p.variants.filter(v => v.colour === c), v => v.stock), key = p.id + ':' + c, n = colours(p).length;
  const badge = !left ? 'Sold out' : off(p) ? 'Sale' : p.badge;
  return `<article class="card"><div class="pic"><a href="${link(p, c)}" aria-label="${esc(p.name)}, ${esc(c)}">${s[0] ? img(s[0], `${p.name}, ${c}`) : ''}${s[1] ? img(s[1], `${p.name}, back`, 'back') : ''}</a>
    <span class="badge ${badge === 'Sale' ? 'sale' : ''}">${badge || ''}</span><button class="mark" data-act="save" data-k="${esc(key)}" aria-pressed="${S.saved.includes(key)}" aria-label="Save ${esc(p.name)}, ${esc(c)}">${ico('save')}</button>
    ${off(p) ? `<span class="off sale">${off(p)}% off</span>` : ''}${left ? `<button class="quick" data-act="quick" data-p="${p.id}" data-c="${esc(c)}" aria-label="Quick add ${esc(p.name)}, ${esc(c)}">${ico('plus')}</button>` : ''}</div>
    <a class="cap" href="${link(p, c)}" tabindex="-1"><span class="line"><b>${esc(p.name)}</b><span class="num">${price(p)}</span></span><span class="mute">${esc(c)}</span><span class="sw">${swatches(p)}<span class="mute">${n} ${n > 1 ? 'colours' : 'colour'}</span></span></a></article>`;
}
// Like most fashion shops, each colour gets its own card.
const allCards = () => S.products.filter(live).flatMap(p => (p.photo ? colours(p).slice(0, 1) : colours(p)).map(c => [p, c]));
const cards = () => allCards().filter(([p, c]) => (cat === 'All' || p.cat === cat || (cat === 'Saved' && S.saved.includes(p.id + ':' + c))) && `${p.name} ${c} ${p.cat}`.toLowerCase().includes(query.toLowerCase().trim())).map(x => card(...x)).join('')
  || `<p class="empty">${cat === 'Saved' && !query ? 'Nothing saved yet. Tap the bookmark on anything you like.' : 'Nothing matches that. Try another word or category.'}</p>`;

function shop() {
  const has = c => shopCats().includes(c), other = shopCats().find(c => c !== 'Dresses');
  return shell(`<section class="hero"><img src="img/hero.jpg" alt="Two models in relaxed cotton sweats against a sunlit concrete wall"><div><p>${esc(S.store.name)}</p><h1>${esc(S.store.tagline)}</h1><button class="btn light" data-act="tocatalog">Shop now</button></div></section>
  <main><section id="catalog"><div class="bar"><div class="tabs">${['All', ...shopCats(), 'Saved'].map(c => `<button data-act="cat" data-v="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join('')}</div><input id="q" type="search" placeholder="Search" aria-label="Search this shop" value="${esc(query)}"></div>
  <div class="grid" id="grid">${cards()}</div></section>
  <section class="tiles">${has('Dresses') ? `<button data-act="cat" data-v="Dresses"><img src="img/tile-dresses.jpg" alt="Close view of a hand-dyed batik wrap dress"><span>Dresses</span></button>` : ''}${other ? `<button data-act="cat" data-v="${esc(other)}"><img src="img/tile-essentials.jpg" alt="Two models in a cream sweatshirt and a black tee"><span>${esc(other)}</span></button>` : ''}</section></main>`, true);
}

function item(id) {
  const [slug, cs] = id.split('--'), p = S.products.find(p => p.slug === slug);
  if (!p) return shell('<main class="page empty">This product is no longer available. <a href="#shop">Back to the shop</a></main>');
  const colour = colours(p).find(c => slugOf(c) === cs) || colours(p)[0];
  if (sel.pid !== p.id || sel.colour !== colour) sel = { pid: p.id, colour, size: '', qty: 1, shot: 0 };
  const s = shots(p, colour), left = variant(sel)?.stock, any = p.variants.some(v => v.colour === colour && v.stock), key = p.id + ':' + colour;
  return shell(`<main class="pdp"><div class="thumbs">${s.length > 1 ? s.map((x, i) => `<button data-act="shot" data-i="${i}" aria-pressed="${i === sel.shot}" aria-label="Photo ${i + 1}">${img(x, '')}</button>`).join('') : ''}</div><div class="big">${s[0] ? img(s[sel.shot] || s[0], `${p.name}, ${colour}`) : ''}</div>
  <div class="panel"><section><div class="line"><h1>${esc(p.name)}</h1><button class="mark" data-act="save" data-k="${esc(key)}" aria-pressed="${S.saved.includes(key)}" aria-label="Save this">${ico('save')}</button></div><p class="num">${price(p)}</p><p>${esc(p.desc)}</p></section>
    <section><p><b>Colour</b> <span class="mute">${esc(colour)}</span></p><div class="row">${colours(p).map(c => `<a class="cthumb" href="${link(p, c)}" ${c === colour ? 'aria-current="true"' : ''} aria-label="${esc(c)}">${thumb(p, c)}</a>`).join('')}</div></section>
    <section><p><b>Size</b> <span class="mute">${sel.size ? left <= 2 ? `Only ${left} left` : 'In stock' : ''}</span></p><div class="sizes">${sizesOf(p).map(z => { const n = p.variants.find(v => v.size === z && v.colour === colour)?.stock; return `<button data-act="size" data-v="${esc(z)}" aria-pressed="${z === sel.size}" ${n ? '' : 'disabled'} ${n ? '' : `aria-label="${esc(z)}, sold out"`}>${esc(z)}</button>`; }).join('')}</div><p class="err" id="err" role="alert"></p></section>
    <section class="acc"><details open><summary>Details</summary><p>${esc(p.detail || p.desc)}</p></details><details><summary>Delivery</summary>${S.store.zones.map(z => `<p class="line"><span>${esc(z.name)}</span><span>${cedi(z.fee)}</span></p>`).join('')}</details><details><summary>Returns</summary><p>${esc(S.store.returns)}</p></details><button class="textlink" data-act="ask">${ico('chat')} Ask about this on WhatsApp</button></section>
    <div class="buy"><button class="btn dark" data-act="add" ${any ? '' : 'disabled'}>${any ? 'Add to basket' : 'Sold out'}</button><button class="btn dark" data-act="buy" ${any ? '' : 'disabled'}>Buy it now</button></div></div></main>`);
}
const cartTotal = () => sum(S.cart, l => product(l.pid).price * l.qty);
const lines = (items, fee, zone) => `<ul class="lines">${items.map(i => `<li>${thumb(product(i.pid), i.colour)}<span><b>${esc(i.name)}</b><br><span class="mute">${esc(i.colour)}, ${esc(i.size)}, quantity ${i.qty}</span></span><span class="num">${cedi(i.price * i.qty)}</span></li>`).join('')}<li><span>Delivery${zone ? ', ' + esc(zone) : ''}</span><span class="num" id="fee">${cedi(fee)}</span></li><li class="tot"><span>Total</span><span class="num" id="tot">${cedi(sum(items, i => i.price * i.qty) + fee)}</span></li></ul>`;

function cart() {
  if (!S.cart.length) return shell('<main class="page"><h1>Your basket is empty</h1><p style="margin:12px 0 22px">Pick something you like and it will wait for you here.</p><a class="btn dark" href="#shop">Browse the shop</a></main>');
  return shell(`<main class="page split"><div><h1>Basket</h1>${S.cart.map((l, i) => { const p = product(l.pid); return `<div class="cline"><a href="${link(p, l.colour)}">${thumb(p, l.colour)}</a><div><b>${esc(p.name)}</b><p class="mute">${esc(l.colour)}, ${esc(l.size)}</p><span class="qty"><button data-act="line" data-i="${i}" data-n="-1" aria-label="One fewer">−</button><b>${l.qty}</b><button data-act="line" data-i="${i}" data-n="1" aria-label="One more">+</button></span></div><span class="num">${cedi(p.price * l.qty)}</span></div>`; }).join('')}</div>
    <aside class="sum"><p class="line"><b>Subtotal</b><b class="num">${cedi(cartTotal())}</b></p><p class="mute">Delivery is added next, based on your area.</p><a class="btn dark" href="#checkout">Checkout</a><a class="btn" href="#shop">Keep shopping</a></aside></main>`);
}
const copyLine = l => { const p = product(l.pid); return { pid: l.pid, size: l.size, colour: l.colour, qty: l.qty, name: p.name, price: p.price, cost: p.cost }; };
const zoneOptions = form => S.store.zones.map((z, i) => `<option value="${i}" ${val(form, 'zone', '0') === String(i) ? 'selected' : ''}>${esc(z.name)}, ${cedi(z.fee)}</option>`).join('');
function checkout() {
  if (!S.cart.length) return cart();
  const f = 'checkout', pay = val(f, 'method', 'momo');
  return shell(`<main class="page split"><form class="form" data-f="${f}"><h1>Checkout</h1>
    ${field(f, 'name', 'Your name', 'required autocomplete="name"')}${field(f, 'phone', 'Phone number', 'required type="tel" pattern="[0-9 +]{10,16}" title="A phone number with at least 10 digits" autocomplete="tel"')}
    <label>Delivery area<select id="${f}-zone" name="zone">${zoneOptions(f)}</select></label>${field(f, 'address', 'Address or landmark', 'required placeholder="House number, street, nearest landmark"')}
    <fieldset class="pick"><legend>Payment</legend><label><input type="radio" id="pay-momo" name="method" value="momo" ${pay === 'momo' ? 'checked' : ''}> Mobile Money</label><label><input type="radio" id="pay-cash" name="method" value="cash" ${pay === 'cash' ? 'checked' : ''}> Cash on delivery</label></fieldset>
    <p class="err" id="err" role="alert"></p><button class="btn dark">Place order</button></form><aside class="sum"><b>Your order</b>${lines(S.cart.map(copyLine), S.store.zones[+val(f, 'zone', '0')]?.fee || 0)}</aside></main>`);
}
const FLOW = ['New', 'Confirmed', 'Out for delivery', 'Completed'];
function track(num) {
  const o = S.orders.find(o => o.num === +num);
  if (!o) return shell('<main class="page empty">We could not find that order.</main>');
  const at = FLOW.indexOf(o.status), text = ['Order received', 'Confirmed by the shop', 'On its way to you', 'Delivered'];
  return shell(`<main class="page split"><div class="form"><h1>Thank you, ${esc(o.name.split(' ')[0])}</h1><p>Order ${o.num} is with ${esc(S.store.name)}. Keep this page to follow it.</p>
    ${o.status === 'Cancelled' ? '<p class="err">This order was cancelled.</p>' : `<ol class="steps">${text.map((t, i) => `<li class="${i <= at ? 'ok' : ''}">${t}</li>`).join('')}</ol>`}
    ${o.method === 'momo' && !o.paid && o.status !== 'Cancelled' ? `<div class="note"><b>Pay with Mobile Money</b><p>Send ${cedi(total(o))} to ${esc(S.store.momoNumber)} (${esc(S.store.momoName)}). Use ${o.num} as the reference.</p></div>` : ''}
    <button class="btn dark" data-act="sendorder" data-n="${o.num}">${ico('chat')} Send order on WhatsApp</button><a class="btn" href="#order-${o.num}">See it as the vendor</a></div><aside class="sum"><b>${o.paid ? 'Paid' : o.method === 'cash' ? 'Pay on delivery' : 'Waiting for payment'}</b>${lines(o.items, o.fee, o.zone)}</aside></main>`);
}

/* ---------- Vendor pages ---------- */
const MENU = [['home', 'Dashboard'], ['orders', 'Orders'], ['products', 'Products'], ['inventory', 'Inventory'], ['customers', 'Customers'], ['reports', 'Reports'], ['store', 'My store']];
const newCount = () => S.orders.filter(o => o.status === 'New').length;
const initials = n => n.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const mi = (k, t, at) => `<a href="#${k}" ${k === at ? 'aria-current="page"' : ''}>${ico(k)}<span>${t}</span>${k === 'orders' && newCount() ? `<b>${newCount()}</b>` : ''}</a>`;
const desk = (at, title, action, body, sub = '') => `<div class="dash"><aside class="side"><a class="logo" href="#home">${esc(S.store.name)}</a><p>General</p><nav aria-label="Dashboard">${MENU.slice(0, 6).map(([k, t]) => mi(k, t, at)).join('')}</nav><p>Account</p><nav aria-label="Account">${mi('store', 'My store', at)}<a href="#shop">${ico('eye')}<span>View shop</span></a></nav></aside>
  <div class="desk"><div class="dtop"><form data-f="find" role="search">${ico('search')}<input id="find" name="find" type="search" placeholder="Search orders, customers, products" aria-label="Search orders" value="${esc(find)}"></form><button class="bell" data-act="shownew" aria-label="${newCount()} new orders">${ico('bell')}${newCount() ? `<b>${newCount()}</b>` : ''}</button><a class="avatar" href="#store" aria-label="My store">${esc(initials(S.store.name))}</a></div>
  <main class="main"><header><div><h1>${title}</h1>${sub ? `<p class="mute">${sub}</p>` : ''}</div><div class="row">${action}</div></header>${body}</main></div>
  <nav class="tabbar" aria-label="Dashboard, mobile">${[['home', 'Home'], ['orders', 'Orders'], ['products', 'Products'], ['customers', 'Customers'], ['more', 'More']].map(([k, t]) => mi(k, t, ['inventory', 'reports', 'store'].includes(at) ? 'more' : at)).join('')}</nav></div>`;
const tag = s => `<span class="tag ${s.split(' ')[0]}">${s}</span>`;
const paidTag = o => o.status === 'Cancelled' ? '' : `<span class="tag ${o.paid ? 'paid' : 'unpaid'}">${o.paid ? 'Paid' : 'Not paid'}</span>`;
const what = o => esc(o.items[0].name) + (o.items.length > 1 ? ` and ${o.items.length - 1} more` : '');
const orderRow = o => `<a class="ord" href="#order-${o.num}">${thumb(product(o.items[0].pid), o.items[0].colour)}<span class="a"><b>${what(o)}</b><span class="mute">${esc(o.name)}</span></span><span class="b mute">${o.num}<br>${when(o.time)}</span><span class="c">${tag(o.status)}${paidTag(o)}</span><b class="num">${cedi(total(o))}</b></a>`;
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

function home() {
  const n = newCount(), low = S.products.flatMap(p => p.variants.filter(v => v.stock <= 2).map(v => ({ p, v }))).sort((a, b) => a.v.stock - b.v.stock);
  return desk('home', 'Welcome back', `${periodPick()}<a class="btn dark" href="#new-order">Add an order</a>`, `${figures()}<div class="cols"><section class="box"><h2>Summary</h2>${chart()}</section>
  <section class="box"><div class="line"><h2>Best sellers</h2><a href="#reports">Report</a></div>${best().slice(0, 4).map(([p, q]) => `<a class="mini" href="#edit-${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><span class="mute">${cedi(p.price)}</span></span><span class="pill">${q} sold</span></a>`).join('') || '<p class="mute">No sales in this period yet.</p>'}</section>
  <section class="box"><div class="line"><h2>Recent orders</h2><a href="#orders">View all</a></div>${byNew().slice(0, 6).map(orderRow).join('')}</section>
  <div class="stackx"><section class="box"><h2>Running low</h2>${low.slice(0, 5).map(({ p, v }) => `<a class="mini" href="#inventory">${thumb(p, v.colour)}<span><b>${esc(p.name)}</b><span class="mute">${esc(v.colour)}, ${esc(v.size)}</span></span><span class="tag ${v.stock ? 'unpaid' : 'Cancelled'}">${v.stock ? v.stock + ' left' : 'Sold out'}</span></a>`).join('') || '<p class="mute">Everything is well stocked.</p>'}</section>
  <section class="box"><h2>Top customers</h2>${people(between(period - 1, -1)).slice(0, 3).map(c => `<a class="mini" href="#customers"><span class="avatar">${esc(initials(c.name))}</span><span><b>${esc(c.name)}</b><span class="mute">${c.os.length} ${c.os.length === 1 ? 'order' : 'orders'}</span></span><b class="num">${cedi(c.spent)}</b></a>`).join('')}</section></div></div>`, n ? `${n} new ${n === 1 ? 'order is' : 'orders are'} waiting for you to confirm` : 'You are up to date with every order');
}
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
  const f = 'manual', opts = S.products.flatMap(p => p.variants.map((v, i) => v.stock ? `<option value="${p.id}:${i}" ${val(f, 'item') === p.id + ':' + i ? 'selected' : ''}>${esc(p.name)}, ${esc(v.size)}, ${esc(v.colour)} (${v.stock} left)</option>` : '')).join('');
  return desk('orders', 'Add an order', '', `<p style="margin-bottom:20px">For orders that came through a DM, a call or in person. Stock goes down just like a shop order.</p><form class="form box" data-f="${f}" style="max-width:640px">
    <label>Item<select id="${f}-item" name="item">${opts}</select></label><div class="pair">${field(f, 'qty', 'Quantity', 'type="number" min="1" required inputmode="numeric"', 1)}<label>Came from<select id="${f}-source" name="source">${['WhatsApp', 'Instagram', 'TikTok', 'In person'].map(s => `<option ${val(f, 'source') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
    <div class="pair">${field(f, 'name', 'Customer name', 'required')}${field(f, 'phone', 'Phone number', 'required type="tel" pattern="[0-9 +]{10,16}" title="A phone number with at least 10 digits"')}</div><label>Delivery area<select id="${f}-zone" name="zone">${zoneOptions(f)}</select></label>${field(f, 'address', 'Address or landmark')}
    <label>Payment<select id="${f}-pay" name="pay"><option value="paid">Already paid by Mobile Money</option><option value="momo" ${val(f, 'pay') === 'momo' ? 'selected' : ''}>Mobile Money, not paid yet</option><option value="cash" ${val(f, 'pay') === 'cash' ? 'selected' : ''}>Cash on delivery</option></select></label>
    <p class="err" id="err" role="alert"></p><button class="btn dark">Save order</button></form>`);
}
function products() {
  return desk('products', 'Products', '<a class="btn dark" href="#new-product">Add a product</a>', `<section class="box">${S.products.map(p => { const n = stock(p); return `<a class="ord prod" href="#edit-${p.id}">${thumb(p)}<span class="a"><b>${esc(p.name)}</b><span class="mute">${esc(p.cat)}${live(p) ? '' : ', hidden'}</span></span><span class="b mute">Costs ${cedi(p.cost)}<br>Earns ${cedi(p.price - p.cost)}</span><span class="c"><span class="tag ${n ? 'paid' : 'Cancelled'}">${n ? n + ' in stock' : 'Sold out'}</span></span><b class="num">${cedi(p.price)}</b></a>`; }).join('')}</section>`);
}
function inventory() {
  return desk('inventory', 'Inventory', '', `<div class="invs">${S.products.map(p => `<section class="box"><div class="row">${thumb(p)}<div><b>${esc(p.name)}</b><p class="mute">${stock(p)} in stock</p></div></div>${p.variants.map((v, i) => `<div class="line inv"><span>${esc(v.colour)}, ${esc(v.size)} ${v.stock <= 2 ? `<span class="tag ${v.stock ? 'unpaid' : 'Cancelled'}">${v.stock ? 'Low' : 'Sold out'}</span>` : ''}</span><span class="qty"><button data-act="stock" data-p="${p.id}" data-i="${i}" data-n="-1" aria-label="Remove one ${esc(p.name)}, ${esc(v.colour)}, ${esc(v.size)}">−</button><b>${v.stock}</b><button data-act="stock" data-p="${p.id}" data-i="${i}" data-n="1" aria-label="Add one ${esc(p.name)}, ${esc(v.colour)}, ${esc(v.size)}">+</button></span></div>`).join('')}</section>`).join('')}</div>`, 'Orders lower these numbers for you. Change them here when new stock arrives.');
}
function more() { return desk('more', 'More', '', `<section class="box">${[['inventory', 'Inventory'], ['reports', 'Reports'], ['store', 'My store']].map(([k, t]) => `<a class="mini" href="#${k}">${ico(k)}<b>${t}</b></a>`).join('')}<a class="mini" href="#shop">${ico('eye')}<b>View shop</b></a></section>`); }
const words = s => [...new Set(String(s).split(',').map(x => x.trim()).filter(Boolean))];
function variantInputs(f, p) {
  const d = S.draft[f] || {}, sizes = words(d.sizes ?? (p ? p.variants.map(v => v.size).join() : 'S, M, L')), cols = words(d.colours ?? (p ? colours(p).join() : 'Black'));
  return cols.flatMap(c => sizes.map(s => { const k = `stock:${s}:${c}`; return `<label><span>${esc(s)}, ${esc(c)}</span><input id="${f}-${esc(k)}" name="${esc(k)}" type="number" min="0" inputmode="numeric" value="${val(f, k, p?.variants.find(v => v.size === s && v.colour === c)?.stock ?? 0)}"></label>`; })).join('');
}
function edit(id) {
  const p = product(+id), f = p ? 'edit' + p.id : 'newproduct';
  if (id && !p) return products();
  const photo = S.draft[f]?.photo;
  return desk('products', p ? esc(p.name) : 'Add a product', p ? `<a class="btn" href="#item-${p.slug}">View in shop</a>` : '', `<form data-f="${f}" data-id="${p?.id || ''}" class="cols"><div class="form box">${field(f, 'name', 'Product name', 'required', p?.name)}<label>Description<textarea id="${f}-desc" name="desc">${val(f, 'desc', p?.desc)}</textarea></label>
    <div class="pair">${field(f, 'price', 'Selling price (GH₵)', 'type="number" min="0.01" step="0.01" required', p?.price)}${field(f, 'cost', 'What it costs you (GH₵)', 'type="number" min="0" step="0.01" required', p?.cost)}</div>${field(f, 'was', 'Old price, if this is on sale (GH₵)', 'type="number" min="0" step="0.01"', p?.was || '')}${field(f, 'cat', 'Category', 'required list="cats"', p?.cat)}<datalist id="cats">${[...new Set(S.products.map(p => p.cat))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="pair">${field(f, 'sizes', 'Sizes, with commas', 'required', p ? [...new Set(p.variants.map(v => v.size))].join(', ') : 'S, M, L')}${field(f, 'colours', 'Colours, with commas', 'required', p ? colours(p).join(', ') : 'Black')}</div>
    <label>Show in shop<select id="${f}-pub" name="pub"><option value="yes">Yes, customers can see it</option><option value="no" ${val(f, 'pub', p && !live(p) ? 'no' : 'yes') === 'no' ? 'selected' : ''}>No, keep it hidden</option></select></label><button class="btn dark">${p ? 'Save changes' : 'Add to my shop'}</button></div>
    <div class="stackx box"><div id="preview">${thumb(photo ? { name: 'Photo', photo } : p)}</div><label>Photo<input type="file" id="${f}-file" accept="image/*"></label><div><h2 style="margin-bottom:10px">How many do you have?</h2><div class="vgrid" id="vgrid">${variantInputs(f, p)}</div></div></div></form>`);
}
function customers() {
  const list = people(byNew());
  return desk('customers', 'Customers', '', `<section class="box">${list.map(({ os, name, spent }) => `<details class="cust"><summary><span class="avatar">${esc(initials(name))}</span><span><b>${esc(name)}</b><span class="mute">${esc(os[0].phone)}</span></span><span class="mute">${os.length} ${os.length === 1 ? 'order' : 'orders'}</span><b class="num">${cedi(spent)}</b></summary>${os.slice(0, 10).map(orderRow).join('')}</details>`).join('')}</section>`, `${list.length} people have ordered from you. Tap a name to see their latest orders.`);
}
const bars = rows => { const m = Math.max(1, ...rows.map(r => r[1])); return `<div class="bars">${rows.map(([n, v, t]) => `<div><p class="line"><span>${esc(n)}</span><b class="num">${t}</b></p><div class="t" style="width:${v / m * 100}%"></div></div>`).join('') || '<p class="mute">No sales in this period yet.</p>'}</div>`; };
function reports() {
  const src = {}; for (const o of between(period - 1, -1).filter(o => o.paid)) src[o.source] = (src[o.source] || 0) + goods(o);
  return desk('reports', 'Reports', periodPick(), `${figures()}<div class="stackx"><section class="box"><h2>Sales and profit by day</h2>${chart()}</section><div class="cols even"><section class="box"><h2>Items sold</h2>${bars(best().map(([p, n]) => [p.name, n, n + ' sold']))}</section><section class="box"><h2>Where paid sales come from</h2>${bars(Object.entries(src).sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, v, cedi(v)]))}</section></div><p class="mute">Sales and profit count paid orders, without delivery fees. Profit is the selling price minus what each item cost you. It leaves out rent, transport and other costs.</p></div>`);
}
function store() {
  const f = 'store', s = S.store;
  return desk('store', 'My store', '<a class="btn" href="#shop">View my shop</a><button class="btn" data-act="share">Share my shop</button>', `<form data-f="${f}" class="cols"><div class="form box">${field(f, 'name', 'Store name', 'required', s.name)}${field(f, 'tagline', 'Headline on your shop page', '', s.tagline)}${field(f, 'whatsapp', 'WhatsApp number', 'required type="tel"', s.whatsapp)}<div class="pair">${field(f, 'momoName', 'Mobile Money name', '', s.momoName)}${field(f, 'momoNumber', 'Mobile Money number', 'type="tel"', s.momoNumber)}</div><label>Returns policy<textarea id="${f}-returns" name="returns">${val(f, 'returns', s.returns)}</textarea></label><button class="btn dark">Save store</button></div>
    <div class="box"><h2>Delivery fees (GH₵)</h2><div class="vgrid">${s.zones.map((z, i) => `<label><span>${esc(z.name)}</span><input id="${f}-z${i}" name="z${i}" type="number" min="0" required value="${val(f, 'z' + i, z.fee)}"></label>`).join('')}</div></div></form>`);
}

/* ---------- Router: the #name in the address picks the page ---------- */
const PAGES = { shop, cart, checkout, home, orders, products, inventory, more, customers, reports, store, 'new-order': newOrder, 'new-product': () => edit() };
const PREFIX = { item, track, order, edit };
const VENDOR = ['inventory', 'more', 'home', 'orders', 'order', 'products', 'customers', 'reports', 'store', 'new', 'edit'];
const ro = new ResizeObserver(([e]) => { const s = e.target.querySelector('svg'); if (s && +s.getAttribute('width') !== e.target.clientWidth) draw(); });
const solid = () => $('.top.over')?.classList.toggle('solid', scrollY > 90);
addEventListener('scroll', solid, { passive: true });
function render(top) {
  const h = location.hash.slice(1) || 'shop', cut = h.indexOf('-'), head = cut < 0 ? h : h.slice(0, cut);
  $('#app').innerHTML = PAGES[h] ? PAGES[h]() : PREFIX[head] && cut > 0 ? PREFIX[head](h.slice(cut + 1)) : shop();
  const v = VENDOR.includes(head);
  $('#to-shop').toggleAttribute('aria-current', !v); $('#to-dash').toggleAttribute('aria-current', v);
  document.body.classList.toggle('vendor', v);
  if (top) scrollTo(0, 0);
  draw(); if ($('#line')) ro.observe($('#line'));
  if (searching && $('#q')) { searching = false; $('#catalog').scrollIntoView(); $('#q').focus(); }
}
addEventListener('hashchange', () => { sel = {}; if ($('#dlg').open) $('#dlg').close(); render(!keep); keep = false; });
let keep = false; // true when the next page should not jump to the top
const go = h => { if (location.hash === '#' + h) render(true); else location.hash = h; };

/* ---------- Dialogs ---------- */
const dialog = html => { $('#dlg').innerHTML = html; if (!$('#dlg').open) $('#dlg').showModal(); };
const message = (title, note, text, button = 'Copy message') => dialog(`<h2>${title}</h2><p class="mute sm" style="margin-top:6px">${note}</p><div class="bubble" id="msg">${esc(text)}</div><div class="row"><button class="btn dark" data-act="copy">${button}</button><button class="btn" data-act="close">Close</button></div>`);
const listItems = o => o.items.map(i => `${i.qty} x ${i.name} (${i.size}, ${i.colour})`).join('\n');
const WA = 'In the real app this opens WhatsApp with the message already written.';

/* ---------- Orders and stock ---------- */
function place(o) { // The server will do this inside a database transaction, so the last item can't sell twice.
  const short = o.items.find(i => (variant(i)?.stock || 0) < i.qty);
  if (short) { $('#err').textContent = `Only ${variant(short)?.stock || 0} left of ${short.name} (${short.size}, ${short.colour}).`; return; }
  o.items.forEach(i => variant(i).stock -= i.qty);
  o.num = Math.max(1000, ...S.orders.map(x => x.num)) + 1; o.time = Date.now(); o.status ||= 'New';
  S.orders.push(o); return o.num;
}

const stay = () => { const y = scrollY, f = document.activeElement?.dataset, open = f?.act && Object.entries(f); render(); scrollTo(0, y); solid(); // keep the scroll position and the focused button
  if (open) [...document.querySelectorAll('[data-act]')].find(b => open.every(([k, v]) => b.dataset[k] === v))?.focus({ preventScroll: true }); };
const chosen = () => { if (sel.size) return true; $('#err').textContent = 'Choose a size first.'; return false; };
function put(n) { // Never let a basket hold more than there is in stock.
  const l = S.cart.find(l => l.pid === n.pid && l.size === n.size && l.colour === n.colour), have = variant(n)?.stock || 0;
  if ((l?.qty || 0) + n.qty > have) { toast(l ? `You already have all ${have} in your basket` : 'Sold out in this size'); return false; }
  l ? l.qty += n.qty : S.cart.push(n); return true;
}
const ACTIONS = {
  reset() { dialog('<h2>Start again?</h2><p style="margin:10px 0 18px">This clears the orders and products you added and brings back the sample data.</p><div class="row"><button class="btn dark" data-act="doreset">Reset everything</button><button class="btn" data-act="close">Keep it</button></div>'); },
  doreset() { S = fresh(); sel = {}; cat = 'All'; query = find = ''; status = 'All'; save(); $('#dlg').close(); go('shop'); },
  close() { $('#dlg').close(); },
  async copy() { try { await navigator.clipboard.writeText($('#msg').textContent); toast('Copied'); $('#dlg').close(); } catch { getSelection().selectAllChildren($('#msg')); } },
  tocatalog() { $('#catalog').scrollIntoView(); },
  search() { searching = true; cat = 'All'; if (location.hash === '#shop' || !location.hash) render(); else location.hash = 'shop'; },
  cat(d) { cat = d.v; query = ''; const at = () => { const c = $('#catalog'); if (c.getBoundingClientRect().top < 0 || c.getBoundingClientRect().top > innerHeight * .4) c.scrollIntoView(); }; if (location.hash === '#shop' || !location.hash) { const y = scrollY; render(); scrollTo(0, y); } else { keep = true; location.hash = 'shop'; } setTimeout(at, 60); },
  save(d) { const i = S.saved.indexOf(d.k); i < 0 ? S.saved.push(d.k) : S.saved.splice(i, 1); stay(); toast(i < 0 ? 'Saved' : 'Removed from saved'); },
  quick(d) { const p = product(+d.p); dialog(`<div class="row" style="flex-wrap:nowrap">${thumb(p, d.c)}<div><h2 style="margin:0">${esc(p.name)}</h2><p class="mute">${esc(d.c)}, ${cedi(p.price)}</p></div></div><p style="margin:18px 0 10px"><b>Choose a size</b></p><div class="sizes">${sizesOf(p).map(z => { const n = variant({ pid: p.id, colour: d.c, size: z })?.stock; return `<button data-act="quickadd" data-p="${p.id}" data-c="${esc(d.c)}" data-v="${esc(z)}" ${n ? '' : 'disabled'}>${esc(z)}</button>`; }).join('')}</div><button class="btn" style="margin-top:18px" data-act="close">Close</button>`); },
  quickadd(d) { if (put({ pid: +d.p, colour: d.c, size: d.v, qty: 1 })) { $('#dlg').close(); stay(); toast('Added to your basket'); } },
  shot(d) { sel.shot = +d.i; stay(); },
  size(d) { sel.size = d.v; stay(); },
  add() { if (chosen() && put({ pid: sel.pid, size: sel.size, colour: sel.colour, qty: 1 })) { stay(); toast('Added to your basket'); } },
  buy() { if (!chosen()) return; const l = S.cart.find(l => l.pid === sel.pid && l.size === sel.size && l.colour === sel.colour); if (l || put({ pid: sel.pid, size: sel.size, colour: sel.colour, qty: 1 })) go('checkout'); },
  stock(d) { const v = product(+d.p).variants[d.i]; v.stock = Math.max(0, v.stock + +d.n); stay(); },
  showmore() { shown += 25; stay(); },
  line(d) { const l = S.cart[d.i], n = l.qty + +d.n; if (n > (variant(l)?.stock || 0)) return toast('That is all we have in this size'); if (n < 1) S.cart.splice(d.i, 1); else l.qty = n; render(); },
  ask() { const p = product(sel.pid); message('Ask on WhatsApp', WA, `Hello ${S.store.name}, I have a question about the ${p.name} (${[sel.size, sel.colour].filter(Boolean).join(', ')}), ${cedi(p.price)}.`); },
  sendorder(d) { const o = S.orders.find(o => o.num === +d.n); message('Send your order', WA, `Hello ${S.store.name}, I just placed order ${o.num}.\n\n${listItems(o)}\n\nTotal with delivery: ${cedi(total(o))}\nDeliver to: ${o.address}, ${o.zone}\nName: ${o.name}`); },
  tellcustomer(d) { const o = S.orders.find(o => o.num === +d.n), t = { New: 'we have received your order', Confirmed: 'your order is confirmed', 'Out for delivery': 'your order is on its way', Completed: 'thank you for shopping with us', Cancelled: 'your order has been cancelled' }; message(`Message ${esc(o.name)}`, WA, `Hello ${o.name.split(' ')[0]}, ${t[o.status]}.\n\nOrder ${o.num}\n${listItems(o)}\nTotal: ${cedi(total(o))}\n\n${S.store.name}`); },
  share() { const slug = S.store.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'); message('Share your shop', 'Paste this in your Instagram bio, TikTok bio or WhatsApp status.', `Shop ${S.store.name} here: yourplatform.example/${slug}`); },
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
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) { if (b.matches('a')) e.preventDefault(); ACTIONS[b.dataset.act](b.dataset); save(); } });

/* ---------- Forms ---------- */
const SUBMIT = {
  find(d) { find = d.find; status = 'All'; shown = 25; return 'orders'; },
  checkout(d) {
    const z = S.store.zones[d.zone], num = place({ name: d.name.trim(), phone: d.phone.trim(), address: d.address.trim(), zone: z.name, fee: z.fee, method: d.method, paid: false, source: 'Shop link', items: S.cart.map(copyLine) });
    if (num) { S.cart = []; return 'track-' + num; }
  },
  manual(d) {
    const [pid, i] = d.item.split(':').map(Number), v = product(pid).variants[i], z = S.store.zones[d.zone];
    const num = place({ name: d.name.trim(), phone: d.phone.trim(), address: d.address.trim() || 'Not given', zone: z.name, fee: z.fee, method: d.pay === 'cash' ? 'cash' : 'momo', paid: d.pay === 'paid', status: 'Confirmed', source: d.source, items: [copyLine({ pid, size: v.size, colour: v.colour, qty: +d.qty })] });
    if (num) return 'order-' + num;
  },
  store(d) { S.store.zones.forEach((z, i) => z.fee = +d['z' + i]); for (const k of ['name', 'tagline', 'whatsapp', 'momoName', 'momoNumber', 'returns']) S.store[k] = d[k].trim(); toast('Store saved'); return 'store'; },
  product(d, form) {
    let p = product(+form.dataset.id);
    if (!p) {
      const id = Math.max(...S.products.map(p => p.id)) + 1, base = d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
      p = { id, slug: S.products.some(x => x.slug === base) ? base + '-' + id : base, badge: 'New' }; S.products.unshift(p);
    }
    Object.assign(p, { name: d.name.trim(), desc: d.desc, price: +d.price, cost: +d.cost, was: +d.was || 0, cat: d.cat.trim(), detail: p.detail && p.desc === d.desc ? p.detail : d.desc, published: d.pub === 'yes', photo: S.draft[form.dataset.f]?.photo || p.photo,
      variants: words(d.colours).flatMap(colour => words(d.sizes).map(size => ({ size, colour, stock: Math.max(0, Math.floor(+d[`stock:${size}:${colour}`] || 0)) }))) });
    S.cart = S.cart.filter(l => variant(l)); toast('Product saved'); return 'products';
  },
};
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.dataset.f, to = (SUBMIT[f] || SUBMIT.product)(Object.fromEntries(new FormData(e.target)), e.target);
  if (to) { delete S.draft[f]; save(); go(to); }
});
document.addEventListener('input', e => {
  const t = e.target, form = t.form?.dataset.f;
  if (t.id === 'q') { query = t.value; $('#grid').innerHTML = cards(); return; }
  if (!form || form === 'find' || t.type === 'file') return;
  (S.draft[form] ||= {})[t.name] = t.value;
  if (form === 'checkout' && t.name === 'zone') { const fee = S.store.zones[t.value].fee; $('#fee').textContent = cedi(fee); $('#tot').textContent = cedi(cartTotal() + fee); }
  if (t.name === 'sizes' || t.name === 'colours') $('#vgrid').innerHTML = variantInputs(form, product(+t.form.dataset.id));
  save();
});
document.addEventListener('change', async e => { // Shrink a phone photo before keeping it; the server will do the same.
  const t = e.target; if (t.type !== 'file' || !t.files[0]) return;
  const f = t.form.dataset.f;
  try {
    const img = await createImageBitmap(t.files[0]), k = Math.min(1, 700 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    (S.draft[f] ||= {}).photo = c.toDataURL('image/jpeg', .8); $('#preview').innerHTML = thumb({ name: 'Photo', photo: S.draft[f].photo }); save();
  } catch { toast('That file is not a photo we can read'); }
});
render(); solid();
}
