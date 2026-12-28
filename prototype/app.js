// A small single-page prototype. State lives in S; each page is a function that returns HTML.
{
const $ = s => document.querySelector(s);
// Escape anything a person typed before it joins HTML. Django templates do this automatically.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cedi = n => 'GH₵' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);

/* ---------- State ---------- */
const KEY = 'seller-prototype-1';
const fresh = () => { const products = seedProducts(), store = seedStore(); return { products, store, orders: seedOrders(products, store.zones), cart: [], draft: {} }; };
let S;
try { S = JSON.parse(sessionStorage.getItem(KEY)) } catch {}
S ||= fresh();
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S)) } catch {} };
// What is being looked at right now; not worth saving.
let cat = 'All', query = '', status = 'All', period = 7, sel = {};

const product = id => S.products.find(p => p.id === id);
const variant = l => product(l.pid)?.variants.find(v => v.size === l.size && v.colour === l.colour);
const stock = p => sum(p.variants, v => v.stock);
const goods = o => sum(o.items, i => i.price * i.qty);
const profit = o => sum(o.items, i => (i.price - i.cost) * i.qty);
const total = o => goods(o) + o.fee;
const live = p => p.published !== false;
const colours = p => [...new Set(p.variants.map(v => v.colour))];
const hex = c => COLOURS[c.toLowerCase()] || '#8a8aa0';
const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const val = (form, name, start = '') => esc(S.draft[form]?.[name] ?? start);
const toast = m => { $('#toast').textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 2600); };

/* ---------- Pictures ---------- */
const SHAPES = {
  dress: 'M112 62Q150 94 188 62L207 70Q201 118 190 150L252 316Q150 346 48 316L110 150Q99 118 93 70Z',
  shift: 'M110 60Q150 88 190 60L244 94L227 152L198 138L208 290Q150 304 92 290L102 138L73 152L56 94Z',
  shirt: 'M112 60L150 84L188 60L250 96L230 160L202 144L204 270Q150 280 96 270L98 144L70 160L50 96Z',
  two: 'M112 58Q150 84 188 58L236 88L221 134L194 122L196 164L104 164L106 122L79 134L64 88ZM112 178L188 178L234 318Q150 340 66 318Z',
  skirt: 'M108 82L192 82L248 296Q150 326 52 296Z',
  bag: 'M66 146L234 146L250 304Q150 322 50 304Z',
  trousers: 'M102 60L198 60L228 316L164 322L150 156L136 322L72 316Z',
};
const EXTRA = {
  dress: '<path d="M109 148Q150 162 191 148L195 164Q150 178 105 164Z" fill="#fff" opacity=".85"/><path d="M130 176Q116 250 104 324M168 176Q186 250 194 324"/>',
  shift: '<path d="M126 170Q122 230 118 292M178 170Q180 230 184 292"/>',
  shirt: '<path d="M112 60L150 84L132 108ZM188 60L150 84L168 108Z" fill="#fff" opacity=".8"/><path d="M150 86V276"/><g fill="#fff"><circle cx="150" cy="122" r="3.5"/><circle cx="150" cy="160" r="3.5"/><circle cx="150" cy="198" r="3.5"/><circle cx="150" cy="236" r="3.5"/></g>',
  two: '<path d="M112 178H188L191 190H109Z" fill="#fff" opacity=".8"/><path d="M130 194Q116 260 108 328M170 194Q184 260 192 328"/>',
  skirt: '<path d="M108 82H192L196 98H104Z" fill="#000" opacity=".22"/><path d="M118 100L82 304M134 100L114 310M150 100V312M166 100L186 310M182 100L218 304"/>',
  bag: '<path d="M66 146H234L236 164H64Z" fill="#000" opacity=".22"/><path d="M104 176C100 50 200 50 196 176" fill="none" stroke="#6b3a20" stroke-width="10" stroke-linecap="round"/>',
  trousers: '<path d="M102 60H198L200 76H100Z" fill="#000" opacity=".22"/><path d="M122 82L106 318M178 82L194 318"/>',
};
let uid = 0;
function art(p, colour) {
  if (p.photo) return `<img src="${esc(p.photo)}" alt="${esc(p.name)}">`;
  const id = 'a' + ++uid, base = hex(colour || colours(p)[0]), d = SHAPES[p.art] || SHAPES.shift;
  const prints = {
    wax: '<circle cx="20" cy="20" r="13" fill="#ffd35c"/><circle cx="20" cy="20" r="7" fill="BASE"/><circle cx="20" cy="20" r="2.5" fill="#fff"/><path d="M0 0L8 0L0 8ZM40 40L32 40L40 32Z" fill="#fff" opacity=".8"/>',
    dots: '<circle cx="10" cy="10" r="5" fill="#fff" opacity=".9"/><circle cx="30" cy="30" r="5" fill="#ffd35c"/>',
    stripe: '<path d="M6 0V40M26 0V40" stroke="#ffd35c" stroke-width="5"/><path d="M14 0V40" stroke="#fff" stroke-width="2"/>', plain: '',
  };
  return `<svg viewBox="30 14 240 336" role="img" aria-label="${esc(p.name)}"><defs>
  <pattern id="${id}p" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="${base}"/>${(prints[p.print] || '').replaceAll('BASE', base)}</pattern><clipPath id="${id}c"><path d="${d}"/></clipPath></defs>
  ${p.art === 'bag' ? '' : `<path d="M150 ${p.art === 'skirt' ? 82 : 58}V38Q164 34 158 24Q148 16 142 27M106 ${p.art === 'skirt' ? 84 : 66}L150 38L194 ${p.art === 'skirt' ? 84 : 66}" fill="none" stroke="#7a5236" stroke-width="5" stroke-linecap="round"/>`}
  <path d="${d}" transform="translate(9 7)" opacity=".16"/><path d="${d}" fill="url(#${id}p)"/>
  <g clip-path="url(#${id}c)"><path d="M172 0Q222 170 184 360H300V0Z" opacity=".17"/><path d="M60 60Q104 170 62 330" fill="none" stroke="#fff" stroke-width="9" opacity=".22"/><g fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5" class="folds">${EXTRA[p.art] || ''}</g></g></svg>`;
}
const pic = (p, colour, flag = '') => `<div class="pic" style="background:${p?.bg || '#d9cdf3'}">${p ? art(p, colour) : ''}${flag}</div>`;
const ICON = {
  home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', orders: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', products: 'M8 3l4 3 4-3 6 4-3 5-2-1v10H7V11l-2 1-3-5z',
  customers: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-9 16-9 16 0', reports: 'M4 20V10M10 20V4M16 20v-7M22 20H2', store: 'M3 9l2-6h14l2 6M4 9v12h16V9M3 9h18M9 21v-7h6v7',
  cart: 'M2 3h3l3 12h11l3-9H6M9 20h.01M18 20h.01', chat: 'M21 12a9 9 0 01-13 8l-5 1 1-5a9 9 0 1117-4z',
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

/* ---------- Storefront pages ---------- */
const shell = body => `<header class="shophead"><div class="wrap"><a class="brand" href="#shop">${esc(S.store.name)}</a>
  <a class="cartbtn" href="#cart">${ico('cart')} Cart <b>${sum(S.cart, l => l.qty)}</b></a></div></header>${body}
  <footer class="foot"><div class="wrap row between"><span>${esc(S.store.name)}, WhatsApp ${esc(S.store.whatsapp)}</span><span class="sm">Shop page by Your Platform</span></div></footer>`;

const cards = () => {
  const found = S.products.filter(p => live(p) && (cat === 'All' || p.cat === cat) && p.name.toLowerCase().includes(query.toLowerCase()));
  return found.map(p => `<a class="card" href="#item-${p.slug}">${pic(p, '', stock(p) ? '' : '<span class="flag">Sold out</span>')}<h3>${esc(p.name)}</h3><span class="num">${cedi(p.price)}</span></a>`).join('')
    || '<p class="empty">Nothing matches that. Try another word or category.</p>';
};
const zoneList = () => `<ul class="lines">${S.store.zones.map(z => `<li><span>${esc(z.name)}</span><span class="num">${cedi(z.fee)}</span></li>`).join('')}</ul>`;

function shop() {
  const cats = ['All', ...new Set(S.products.filter(live).map(p => p.cat))];
  const show = [[3, 'Teal'], [1, 'Wine'], [4, 'Green']].filter(([id]) => product(id));
  return shell(`<section class="hero"><div class="wrap"><div><h1>${esc(S.store.name)}</h1><p>${esc(S.store.tagline)}</p>
    <button class="btn go" data-act="tocatalog">See what's in stock</button></div><div class="rail">${show.map(([id, c]) => art({ ...product(id), photo: '' }, c)).join('')}</div></div></section>
  <main class="wrap" id="catalog"><div class="filters"><div class="chips">${cats.map(c => `<button class="chip" data-act="cat" data-v="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join('')}</div>
    <input id="q" type="search" placeholder="Search this shop" aria-label="Search this shop" value="${esc(query)}"></div><div class="grid" id="grid">${cards()}</div></main>
  <section class="info"><div class="wrap"><div><h2>Delivery</h2>${zoneList()}</div><div><h2>Payment</h2><p>Mobile Money to ${esc(S.store.momoNumber)} (${esc(S.store.momoName)}), or cash when your order arrives.</p></div>
    <div><h2>Returns</h2><p>${esc(S.store.returns)}</p></div></div></section>`);
}

function item(slug) {
  const p = S.products.find(p => p.slug === slug);
  if (!p) return shell('<main class="wrap empty">This product is no longer available. <a href="#shop">Back to the shop</a></main>');
  if (sel.pid !== p.id) { const v = p.variants.find(v => v.stock) || p.variants[0]; sel = { pid: p.id, size: v.size, colour: v.colour, qty: 1 }; }
  const v = variant(sel), sizes = [...new Set(p.variants.map(x => x.size))], left = v?.stock || 0;
  return shell(`<main class="wrap two">${pic(p, sel.colour)}<div class="stackx"><a href="#shop" class="sm">Back to the shop</a><h1>${esc(p.name)}</h1><p class="big num" style="font-size:28px">${cedi(p.price)}</p><p>${esc(p.desc)}</p>
    <div><h3>Colour: ${esc(sel.colour)}</h3><div class="chips" style="margin-top:8px">${colours(p).map(c => `<button class="chip" data-act="pick" data-k="colour" data-v="${esc(c)}" aria-pressed="${c === sel.colour}"><i class="dot" style="background:${hex(c)}"></i>${esc(c)}</button>`).join('')}</div></div>
    <div><h3>Size</h3><div class="chips" style="margin-top:8px">${sizes.map(s => { const n = variant({ ...sel, size: s })?.stock; return `<button class="chip" data-act="pick" data-k="size" data-v="${esc(s)}" aria-pressed="${s === sel.size}" ${n ? '' : 'disabled'}>${esc(s)}</button>`; }).join('')}</div></div>
    <p class="${left ? 'mute' : 'err'}">${left ? left <= 2 ? `Only ${left} left in this size` : 'In stock' : 'Sold out in this size and colour'}</p>
    <div class="row"><span class="qty"><button data-act="qty" data-n="-1" aria-label="One fewer">−</button><b>${sel.qty}</b><button data-act="qty" data-n="1" aria-label="One more">+</button></span>
    <button class="btn go" style="flex:1" data-act="add" ${left ? '' : 'disabled'}>Add to cart</button></div>
    <button class="btn" data-act="ask">${ico('chat')} Ask about this on WhatsApp</button></div></main>`);
}

function cart() {
  if (!S.cart.length) return shell('<main class="wrap" style="padding-block:50px 90px"><h1>Your cart is empty</h1><p style="margin:12px 0 20px">Pick something you like and it will wait for you here.</p><a class="btn go" href="#shop">Browse the shop</a></main>');
  return shell(`<main class="wrap two side"><div><h1>Your cart</h1>${S.cart.map((l, i) => { const p = product(l.pid); return `<div class="item">${pic(p, l.colour)}<div><h3>${esc(p.name)}</h3><p class="mute sm">${esc(l.size)}, ${esc(l.colour)}</p>
    <span class="qty" style="margin-top:8px"><button data-act="line" data-i="${i}" data-n="-1" aria-label="One fewer">−</button><b>${l.qty}</b><button data-act="line" data-i="${i}" data-n="1" aria-label="One more">+</button></span></div><b class="num">${cedi(p.price * l.qty)}</b></div>`; }).join('')}</div>
    <aside class="sum stackx"><div class="row between"><h2>Subtotal</h2><b class="num">${cedi(cartTotal())}</b></div><p class="mute sm">Delivery is added at the next step, based on your area.</p><a class="btn go" href="#checkout">Checkout</a><a class="btn" href="#shop">Keep shopping</a></aside></main>`);
}
const cartTotal = () => sum(S.cart, l => product(l.pid).price * l.qty);

const zoneOptions = form => S.store.zones.map((z, i) => `<option value="${i}" ${val(form, 'zone', '0') === String(i) ? 'selected' : ''}>${esc(z.name)}, ${cedi(z.fee)}</option>`).join('');
const field = (form, name, label, attrs = '', start = '') => `<label>${label}<input id="${form}-${name}" name="${name}" value="${val(form, name, start)}" ${attrs}></label>`;
function checkout() {
  if (!S.cart.length) return cart();
  const f = 'checkout', fee = S.store.zones[+val(f, 'zone', '0')]?.fee || 0, pay = val(f, 'method', 'momo');
  return shell(`<main class="wrap two side"><form class="form" data-f="${f}"><h1>Delivery details</h1>
    ${field(f, 'name', 'Your name', 'required autocomplete="name"')}${field(f, 'phone', 'Phone number', 'required type="tel" pattern="[0-9 +]{10,16}" title="A phone number with at least 10 digits" autocomplete="tel"')}
    <label>Delivery area<select id="${f}-zone" name="zone">${zoneOptions(f)}</select></label>${field(f, 'address', 'Address or landmark', 'required placeholder="House number, street, nearest landmark"')}
    <fieldset class="pick"><legend>How will you pay?</legend><label><input type="radio" id="pay-momo" name="method" value="momo" ${pay === 'momo' ? 'checked' : ''}> Mobile Money</label><label><input type="radio" id="pay-cash" name="method" value="cash" ${pay === 'cash' ? 'checked' : ''}> Cash on delivery</label></fieldset>
    <p class="err" id="err" role="alert"></p><button class="btn go">Place order</button></form>
    <aside class="sum"><h2>Your order</h2><ul class="lines">${S.cart.map(l => `<li><span>${l.qty} × ${esc(product(l.pid).name)} <span class="mute sm">(${esc(l.size)}, ${esc(l.colour)})</span></span><span class="num">${cedi(product(l.pid).price * l.qty)}</span></li>`).join('')}<li><span>Delivery</span><span class="num" id="fee">${cedi(fee)}</span></li><li class="tot"><span>Total</span><span class="num" id="tot">${cedi(cartTotal() + fee)}</span></li></ul></aside></main>`);
}

const FLOW = ['New', 'Confirmed', 'Out for delivery', 'Completed'];
const orderLines = o => `<ul class="lines">${o.items.map(i => `<li><span>${i.qty} × ${esc(i.name)} <span class="mute sm">(${esc(i.size)}, ${esc(i.colour)})</span></span><span class="num">${cedi(i.price * i.qty)}</span></li>`).join('')}<li><span>Delivery, ${esc(o.zone)}</span><span class="num">${cedi(o.fee)}</span></li><li class="tot"><span>Total</span><span class="num">${cedi(total(o))}</span></li></ul>`;
function track(num) {
  const o = S.orders.find(o => o.num === +num);
  if (!o) return shell('<main class="wrap empty">We could not find that order.</main>');
  const at = FLOW.indexOf(o.status), text = ['Order received', 'Confirmed by the shop', 'On its way to you', 'Delivered'];
  return shell(`<main class="wrap two"><div class="stackx"><h1>Thank you, ${esc(o.name.split(' ')[0])}</h1><p>Order ${o.num} is with ${esc(S.store.name)}. Keep this page to follow it.</p>
    ${o.status === 'Cancelled' ? '<p class="err">This order was cancelled.</p>' : `<ol class="steps">${text.map((t, i) => `<li class="${i <= at ? 'ok' : ''}">${t}</li>`).join('')}</ol>`}
    <button class="btn go" data-act="sendorder" data-n="${o.num}">${ico('chat')} Send order on WhatsApp</button><a class="btn" href="#order-${o.num}">See it as the vendor</a></div>
    <div class="stackx"><div class="sum"><h2>Your order</h2>${orderLines(o)}</div>${o.method === 'momo' && !o.paid && o.status !== 'Cancelled' ? `<div class="sum"><h2>Pay with Mobile Money</h2><p style="margin-top:8px">Send <b>${cedi(total(o))}</b> to <b>${esc(S.store.momoNumber)}</b> (${esc(S.store.momoName)}). Use <b>${o.num}</b> as the reference.</p></div>` : `<p><span class="tag ${o.paid ? 'paid' : 'unpaid'}">${o.paid ? 'Paid' : 'Pay on delivery'}</span></p>`}</div></main>`);
}

/* ---------- Vendor pages ---------- */
const MENU = [['home', 'Home'], ['orders', 'Orders'], ['products', 'Products'], ['customers', 'Customers'], ['reports', 'Reports']];
const newCount = () => S.orders.filter(o => o.status === 'New').length;
const desk = (at, title, action, body) => `<div class="dash"><aside class="sidebar"><a class="brand" href="#store">${esc(S.store.name)}</a><nav class="menu" aria-label="Dashboard">${MENU.map(([k, t]) => `<a href="#${k}" ${k === at ? 'aria-current="page"' : ''}>${ico(k)}${t}${k === 'orders' && newCount() ? `<b>${newCount()}</b>` : ''}</a>`).join('')}</nav>
  <a href="#store" class="cartbtn" style="padding:0 12px" ${at === 'store' ? 'aria-current="page"' : ''}>${ico('store')} My store</a></aside><main class="main"><header><h1>${title}</h1><div class="row">${action}</div></header>${body}</main></div>`;
const tag = s => `<span class="tag ${s.split(' ')[0]}">${s}</span>`;
const paidTag = o => o.status === 'Cancelled' ? '' : `<span class="tag ${o.paid ? 'paid' : 'unpaid'}">${o.paid ? 'Paid' : 'Not paid'}</span>`;
const orderRow = o => `<a class="ord" href="#order-${o.num}"><div><b>${esc(o.name)}</b><div class="mute sm">${o.num}, ${when(o.time)}</div></div><div class="row" style="gap:6px">${tag(o.status)}${paidTag(o)}</div><b class="num r">${cedi(total(o))}</b></a>`;
const byNew = () => [...S.orders].sort((a, b) => b.time - a.time);
const dayStart = back => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return d.getTime(); };
const inLast = days => S.orders.filter(o => o.time >= dayStart(days - 1) && o.status !== 'Cancelled');

function figures(days) {
  const all = inLast(days), paid = all.filter(o => o.paid);
  return `<div class="stats"><div><span class="mute">Sales</span><p class="big">${cedi(sum(paid, goods))}</p></div><div><span class="mute">Est. profit</span><p class="big">${cedi(sum(paid, profit))}</p></div><div><span class="mute">Orders</span><p class="big">${all.length}</p></div><div><span class="mute">Still to collect</span><p class="big">${cedi(sum(all.filter(o => !o.paid), total))}</p></div></div>`;
}
function chart(days) {
  const data = Array.from({ length: days }, (_, i) => { const a = dayStart(days - 1 - i), b = dayStart(days - 2 - i); return { d: new Date(a).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), v: sum(S.orders.filter(o => o.time >= a && o.time < b && o.paid && o.status !== 'Cancelled'), goods) }; });
  const max = Math.max(1, ...data.map(x => x.v));
  return `<div class="chart">${data.map(x => `<div tabindex="0" style="--h:${x.v / max * 100}%" aria-label="${x.d}: ${cedi(x.v)}"><i style="height:${x.v / max * 100}%"></i><span>${x.d}: ${cedi(x.v)}</span></div>`).join('')}</div><div class="days"><span>${data[0].d}</span><span>Today</span></div>
  <details><summary class="sm">Show as a table</summary><table><tr><th>Day</th><th>Paid sales</th></tr>${data.map(x => `<tr><td>${x.d}</td><td class="num">${cedi(x.v)}</td></tr>`).join('')}</table></details>`;
}
const bars = rows => { const m = Math.max(1, ...rows.map(r => r[1])); return `<div class="bars">${rows.map(([n, v, t]) => `<div><div class="row between"><span>${esc(n)}</span><b class="num">${t}</b></div><div class="t" style="width:${v / m * 100}%"></div></div>`).join('') || '<p class="mute">No sales in this period yet.</p>'}</div>`; };

function home() {
  const n = newCount(), low = S.products.flatMap(p => p.variants.filter(v => v.stock <= 2).map(v => ({ p, v }))).sort((a, b) => a.v.stock - b.v.stock);
  return desk('home', 'Today', '<a class="btn go" href="#new-order">Add an order</a><button class="btn" data-act="share">Share my shop</button>', `${n ? `<div class="call"><div><h2>${n} new ${n === 1 ? 'order needs' : 'orders need'} your reply</h2><p>Confirm ${n === 1 ? 'it' : 'them'} so your customers know you have seen their order.</p></div><button class="btn" data-act="shownew">Open new orders</button></div>` : ''}
  <p class="mute sm" style="margin-bottom:8px">Last 7 days. Sales and profit count paid orders, without delivery fees.</p>${figures(7)}
  <div class="cols"><div class="stackx"><div><h2>Paid sales, last 14 days</h2>${chart(14)}</div><div><div class="row between" style="margin-bottom:10px"><h2>Latest orders</h2><a href="#orders">All orders</a></div><div class="list">${byNew().slice(0, 5).map(orderRow).join('')}</div></div></div>
  <div><h2 style="margin-bottom:10px">Running low</h2><div class="list">${low.slice(0, 9).map(({ p, v }) => `<a class="ord" style="grid-template-columns:minmax(0,1fr) auto" href="#edit-${p.id}"><div>${esc(p.name)}<div class="mute sm">${esc(v.size)}, ${esc(v.colour)}</div></div><span class="tag ${v.stock ? 'low' : 'out'}">${v.stock ? v.stock + ' left' : 'Sold out'}</span></a>`).join('') || '<p class="empty">Everything is well stocked.</p>'}</div></div></div>`);
}
function orders() {
  const list = byNew().filter(o => status === 'All' || o.status === status);
  return desk('orders', 'Orders', '<a class="btn go" href="#new-order">Add an order</a><button class="btn" data-act="csv">Export</button>', `<div class="chips" style="margin-bottom:18px">${['All', ...FLOW, 'Cancelled'].map(s => `<button class="chip" data-act="status" data-v="${s}" aria-pressed="${s === status}">${s} <span class="sm">${s === 'All' ? S.orders.length : S.orders.filter(o => o.status === s).length}</span></button>`).join('')}</div><div class="list">${list.map(orderRow).join('') || '<p class="empty">No orders here.</p>'}</div>`);
}
function order(num) {
  const o = S.orders.find(o => o.num === +num);
  if (!o) return desk('orders', 'Order not found', '', '<a href="#orders">All orders</a>');
  const next = FLOW[FLOW.indexOf(o.status) + 1], open = o.status !== 'Cancelled' && o.status !== 'Completed';
  const verb = { Confirmed: 'Confirm order', 'Out for delivery': 'Send out for delivery', Completed: 'Mark as delivered' };
  return desk('orders', 'Order ' + o.num, tag(o.status) + paidTag(o), `<div class="cols"><div class="stackx"><div class="sum">${orderLines(o)}</div><p class="mute sm">Estimated profit on this order: ${cedi(profit(o))}</p>
    <div class="row">${open ? `<button class="btn go" data-act="next" data-n="${o.num}">${verb[next]}</button>` : ''}${o.status !== 'Cancelled' ? `<button class="btn" data-act="paid" data-n="${o.num}">${o.paid ? 'Mark as not paid' : 'Mark as paid'}</button>` : ''}${open ? `<button class="btn danger" data-act="cancel" data-n="${o.num}">Cancel order</button>` : ''}</div></div>
    <div class="stackx"><h2>${esc(o.name)}</h2><ul class="lines"><li><span class="mute">Phone</span><span>${esc(o.phone)}</span></li><li><span class="mute">Area</span><span>${esc(o.zone)}</span></li><li><span class="mute">Address</span><span style="text-align:right">${esc(o.address)}</span></li><li><span class="mute">Pays by</span><span>${o.method === 'momo' ? 'Mobile Money' : 'Cash on delivery'}</span></li><li><span class="mute">Came from</span><span>${esc(o.source)}</span></li><li><span class="mute">Ordered</span><span>${when(o.time)}</span></li></ul>
    <button class="btn" data-act="tellcustomer" data-n="${o.num}">${ico('chat')} Message on WhatsApp</button><a class="btn" href="#track-${o.num}">See what the customer sees</a></div></div>`);
}
function newOrder() {
  const f = 'manual', opts = S.products.flatMap(p => p.variants.map((v, i) => v.stock ? `<option value="${p.id}:${i}" ${val(f, 'item') === p.id + ':' + i ? 'selected' : ''}>${esc(p.name)}, ${esc(v.size)}, ${esc(v.colour)} (${v.stock} left)</option>` : '')).join('');
  return desk('orders', 'Add an order', '', `<p style="margin-bottom:20px">For orders that came through a DM, a call or in person. Stock goes down just like a shop order.</p><form class="form" data-f="${f}" style="max-width:620px">
    <label>Item<select id="${f}-item" name="item">${opts}</select></label><div class="pair">${field(f, 'qty', 'Quantity', 'type="number" min="1" required inputmode="numeric"', 1)}<label>Came from<select id="${f}-source" name="source">${['WhatsApp', 'Instagram', 'TikTok', 'In person'].map(s => `<option ${val(f, 'source') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
    <div class="pair">${field(f, 'name', 'Customer name', 'required')}${field(f, 'phone', 'Phone number', 'required type="tel" pattern="[0-9 +]{10,16}" title="A phone number with at least 10 digits"')}</div><label>Delivery area<select id="${f}-zone" name="zone">${zoneOptions(f)}</select></label>${field(f, 'address', 'Address or landmark')}
    <label>Payment<select id="${f}-pay" name="pay"><option value="paid">Already paid by Mobile Money</option><option value="momo" ${val(f, 'pay') === 'momo' ? 'selected' : ''}>Mobile Money, not paid yet</option><option value="cash" ${val(f, 'pay') === 'cash' ? 'selected' : ''}>Cash on delivery</option></select></label>
    <p class="err" id="err" role="alert"></p><button class="btn go">Save order</button></form>`);
}
function products() {
  return desk('products', 'Products', '<a class="btn go" href="#new-product">Add a product</a>', `<div class="list">${S.products.map(p => { const n = stock(p); return `<a class="prod" href="#edit-${p.id}">${pic(p)}<div><b>${esc(p.name)}</b><div class="mute sm">${esc(p.cat)}${live(p) ? '' : ', hidden'}</div></div><div class="c3 sm mute">Costs ${cedi(p.cost)}<br>Earns ${cedi(p.price - p.cost)}</div><div style="text-align:right"><b class="num">${cedi(p.price)}</b><div><span class="tag ${n ? n < 8 ? 'low' : '' : 'out'}">${n ? n + ' in stock' : 'Sold out'}</span></div></div></a>`; }).join('')}</div>`);
}
const words = s => [...new Set(String(s).split(',').map(x => x.trim()).filter(Boolean))];
function variantInputs(f, p) {
  const d = S.draft[f] || {}, sizes = words(d.sizes ?? (p ? p.variants.map(v => v.size).join() : 'S, M, L')), cols = words(d.colours ?? (p ? colours(p).join() : 'Black'));
  return cols.flatMap(c => sizes.map(s => { const k = `stock:${s}:${c}`; return `<label><span>${esc(s)}, ${esc(c)}</span><input id="${f}-${esc(k)}" name="${esc(k)}" type="number" min="0" inputmode="numeric" value="${val(f, k, p?.variants.find(v => v.size === s && v.colour === c)?.stock ?? 0)}"></label>`; })).join('');
}
function edit(id) {
  const p = product(+id), f = p ? 'edit' + p.id : 'newproduct';
  if (id && !p) return products();
  const photo = S.draft[f]?.photo;
  return desk('products', p ? esc(p.name) : 'Add a product', p ? `<a class="btn" href="#item-${p.slug}">View in shop</a>` : '', `<form data-f="${f}" data-id="${p?.id || ''}" class="cols"><div class="form">${field(f, 'name', 'Product name', 'required', p?.name)}<label>Description<textarea id="${f}-desc" name="desc">${val(f, 'desc', p?.desc)}</textarea></label>
    <div class="pair">${field(f, 'price', 'Selling price (GH₵)', 'type="number" min="0.01" step="0.01" required', p?.price)}${field(f, 'cost', 'What it costs you (GH₵)', 'type="number" min="0" step="0.01" required', p?.cost)}</div>${field(f, 'cat', 'Category', 'required list="cats"', p?.cat)}<datalist id="cats">${[...new Set(S.products.map(p => p.cat))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="pair">${field(f, 'sizes', 'Sizes, with commas', 'required', p ? [...new Set(p.variants.map(v => v.size))].join(', ') : 'S, M, L')}${field(f, 'colours', 'Colours, with commas', 'required', p ? colours(p).join(', ') : 'Black')}</div>
    <label>Show in shop<select id="${f}-pub" name="pub"><option value="yes">Yes, customers can see it</option><option value="no" ${val(f, 'pub', p && !live(p) ? 'no' : 'yes') === 'no' ? 'selected' : ''}>No, keep it hidden</option></select></label><button class="btn go">${p ? 'Save changes' : 'Add to my shop'}</button></div>
    <div class="stackx"><div style="max-width:230px" id="preview">${pic(photo ? { ...p, name: 'Photo', photo } : p)}</div><label>Photo<input type="file" id="${f}-file" accept="image/*"></label><div><h2 style="margin-bottom:10px">How many do you have?</h2><div class="vgrid" id="vgrid">${variantInputs(f, p)}</div></div></div></form>`);
}
function customers() {
  const by = {}; // Phone number identifies a customer, as in the planned database.
  for (const o of byNew()) (by[o.phone.replace(/\D/g, '')] ||= []).push(o);
  const list = Object.values(by).map(os => ({ os, spent: sum(os.filter(o => o.paid && o.status !== 'Cancelled'), goods) })).sort((a, b) => b.spent - a.spent);
  return desk('customers', 'Customers', '', `<p class="mute" style="margin-bottom:14px">${list.length} people have ordered from you. Tap a name to see their orders.</p><div class="list">${list.map(({ os, spent }) => `<details><summary><b>${esc(os[0].name)}</b> <span class="mute sm">${esc(os[0].phone)}</span><span class="num" style="float:right"><b>${cedi(spent)}</b> <span class="mute sm">${os.length} ${os.length === 1 ? 'order' : 'orders'}</span></span></summary>${os.map(orderRow).join('')}</details>`).join('')}</div>`);
}
function reports() {
  const paid = inLast(period).filter(o => o.paid), best = {}, src = {};
  for (const o of paid) { src[o.source] = (src[o.source] || 0) + goods(o); for (const i of o.items) best[i.name] = (best[i.name] || 0) + i.qty; }
  const rows = (o, t) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, v, t(v)]);
  return desk('reports', 'Reports', [7, 14].map(d => `<button class="chip" data-act="period" data-v="${d}" aria-pressed="${d === period}">Last ${d} days</button>`).join(''), `${figures(period)}<div class="stackx" style="gap:36px"><div><h2>Paid sales by day</h2>${chart(period)}</div><div class="cols" style="grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr))"><div><h2 style="margin-bottom:14px">Best sellers</h2>${bars(rows(best, v => v + ' sold'))}</div><div><h2 style="margin-bottom:14px">Where sales come from</h2>${bars(rows(src, cedi))}</div></div>
    <p class="mute sm">Profit is an estimate: selling price minus what each item cost you, on paid orders. It leaves out rent, transport and other costs.</p></div>`);
}
function store() {
  const f = 'store', s = S.store;
  return desk('store', 'My store', '<a class="btn" href="#shop">View my shop</a><button class="btn" data-act="share">Share my shop</button>', `<form data-f="${f}" class="cols"><div class="form">${field(f, 'name', 'Store name', 'required', s.name)}${field(f, 'tagline', 'One line about your shop', '', s.tagline)}${field(f, 'whatsapp', 'WhatsApp number', 'required type="tel"', s.whatsapp)}<div class="pair">${field(f, 'momoName', 'Mobile Money name', '', s.momoName)}${field(f, 'momoNumber', 'Mobile Money number', 'type="tel"', s.momoNumber)}</div><label>Returns policy<textarea id="${f}-returns" name="returns">${val(f, 'returns', s.returns)}</textarea></label><button class="btn go">Save store</button></div>
    <div><h2 style="margin-bottom:10px">Delivery fees (GH₵)</h2><div class="vgrid">${s.zones.map((z, i) => `<label><span>${esc(z.name)}</span><input id="${f}-z${i}" name="z${i}" type="number" min="0" required value="${val(f, 'z' + i, z.fee)}"></label>`).join('')}</div></div></form>`);
}

/* ---------- Router: the #name in the address picks the page ---------- */
const PAGES = { shop, cart, checkout, home, orders, products, customers, reports, store, 'new-order': newOrder, 'new-product': () => edit() };
const PREFIX = { item, track, order, edit };
const VENDOR = ['home', 'orders', 'order', 'products', 'customers', 'reports', 'store', 'new', 'edit'];
function render(top) {
  const h = location.hash.slice(1) || 'shop', cut = h.indexOf('-'), head = cut < 0 ? h : h.slice(0, cut);
  $('#app').innerHTML = PAGES[h] ? PAGES[h]() : PREFIX[head] && cut > 0 ? PREFIX[head](h.slice(cut + 1)) : shop();
  const v = VENDOR.includes(head);
  $('#to-shop').toggleAttribute('aria-current', !v); $('#to-dash').toggleAttribute('aria-current', v);
  if (top) scrollTo(0, 0);
}
addEventListener('hashchange', () => { sel = {}; render(true); });
const go = h => { if (location.hash === '#' + h) render(true); else location.hash = h; };

/* ---------- Dialogs ---------- */
const dialog = html => { $('#dlg').innerHTML = html; if (!$('#dlg').open) $('#dlg').showModal(); };
const message = (title, note, text, button = 'Copy message') => dialog(`<h2>${title}</h2><p class="mute sm" style="margin-top:6px">${note}</p><div class="bubble" id="msg">${esc(text)}</div><div class="row"><button class="btn go" data-act="copy">${button}</button><button class="btn" data-act="close">Close</button></div>`);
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
const copyLine = l => { const p = product(l.pid); return { ...l, name: p.name, price: p.price, cost: p.cost }; };

const ACTIONS = {
  reset() { dialog('<h2>Start again?</h2><p style="margin:10px 0 18px">This clears the orders and products you added and brings back the sample data.</p><div class="row"><button class="btn go" data-act="doreset">Reset everything</button><button class="btn" data-act="close">Keep it</button></div>'); },
  doreset() { S = fresh(); sel = {}; save(); $('#dlg').close(); go('shop'); },
  close() { $('#dlg').close(); },
  async copy() { try { await navigator.clipboard.writeText($('#msg').textContent); toast('Copied'); $('#dlg').close(); } catch { getSelection().selectAllChildren($('#msg')); } },
  tocatalog() { $('#catalog').scrollIntoView(); },
  cat(d) { cat = d.v; const y = scrollY; render(); scrollTo(0, y); },
  pick(d) { sel[d.k] = d.v; if (!variant(sel)?.stock) { const v = product(sel.pid).variants.find(v => v[d.k] === d.v && v.stock); if (v) sel.size = v.size; } sel.qty = 1; render(); },
  qty(d) { sel.qty = Math.max(1, Math.min(variant(sel)?.stock || 1, sel.qty + +d.n)); render(); },
  add() {
    const l = S.cart.find(l => l.pid === sel.pid && l.size === sel.size && l.colour === sel.colour), have = variant(sel).stock;
    if ((l?.qty || 0) + sel.qty > have) return toast(`Only ${have} available, and ${l?.qty || 0} already in your cart`);
    l ? l.qty += sel.qty : S.cart.push({ ...sel }); render(); toast('Added to your cart');
  },
  line(d) { const l = S.cart[d.i], n = l.qty + +d.n; if (n > (variant(l)?.stock || 0)) return toast('That is all we have in this size'); if (n < 1) S.cart.splice(d.i, 1); else l.qty = n; render(); },
  ask() { const p = product(sel.pid); message('Ask on WhatsApp', WA, `Hello ${S.store.name}, I have a question about the ${p.name} (${sel.size}, ${sel.colour}), ${cedi(p.price)}.`); },
  sendorder(d) { const o = S.orders.find(o => o.num === +d.n); message('Send your order', WA, `Hello ${S.store.name}, I just placed order ${o.num}.\n\n${listItems(o)}\n\nTotal with delivery: ${cedi(total(o))}\nDeliver to: ${o.address}, ${o.zone}\nName: ${o.name}`); },
  tellcustomer(d) { const o = S.orders.find(o => o.num === +d.n), t = { New: 'we have received your order', Confirmed: 'your order is confirmed', 'Out for delivery': 'your order is on its way', Completed: 'thank you for shopping with us', Cancelled: 'your order has been cancelled' }; message(`Message ${esc(o.name)}`, WA, `Hello ${o.name.split(' ')[0]}, ${t[o.status]}.\n\nOrder ${o.num}\n${listItems(o)}\nTotal: ${cedi(total(o))}\n\n${S.store.name}`); },
  share() { const slug = S.store.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'); message('Share your shop', 'Paste this in your Instagram bio, TikTok bio or WhatsApp status.', `Shop ${S.store.name} here: yourplatform.example/${slug}`); },
  shownew() { status = 'New'; go('orders'); },
  status(d) { status = d.v; render(); },
  period(d) { period = +d.v; render(); },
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
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) { ACTIONS[b.dataset.act](b.dataset); save(); } });

/* ---------- Forms ---------- */
const SUBMIT = {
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
      p = { id, slug: S.products.some(x => x.slug === base) ? base + '-' + id : base, art: 'shift', print: 'plain', bg: '#d9cdf3' }; S.products.unshift(p);
    }
    Object.assign(p, { name: d.name.trim(), desc: d.desc, price: +d.price, cost: +d.cost, cat: d.cat.trim(), published: d.pub === 'yes', photo: S.draft[form.dataset.f]?.photo || p.photo,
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
  if (!form || t.type === 'file') return;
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
    (S.draft[f] ||= {}).photo = c.toDataURL('image/jpeg', .8); $('#preview').innerHTML = pic({ name: 'Photo', photo: S.draft[f].photo }); save();
  } catch { toast('That file is not a photo we can read'); }
});
render();
}
