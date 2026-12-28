// Sample data. In the real app, every one of these lists becomes a database table.

// Stock for S, M, L and XL.
const sizes = (...n) => ['S', 'M', 'L', 'XL'].map((size, i) => ({ size, stock: n[i] }));

// One posted photo is one item. taps counts how often each app's link was opened.
const seedProducts = () => [
  { id: 1, slug: 'linen-maxi-dress', name: 'Linen Maxi Dress', price: 420, was: 0, cost: 230, bargain: true, desc: 'Sleeveless linen dress with side pockets', photos: ['maxi'], variants: sizes(4, 6, 2, 0), taps: { instagram: 61, snapchat: 38, whatsapp: 22, tiktok: 9 } },
  { id: 2, slug: 'batik-wrap-dress', name: 'Batik Wrap Dress', price: 480, was: 0, cost: 265, bargain: true, desc: 'Hand-dyed cotton with a tie waist', photos: ['wrap'], variants: sizes(3, 5, 4, 1), taps: { instagram: 74, snapchat: 52, whatsapp: 18, tiktok: 12 } },
  { id: 3, slug: 'black-tee', name: 'Black Tee', price: 160, was: 0, cost: 78, bargain: true, desc: 'Boxy fit in thick, soft cotton', photos: ['teeblack'], variants: sizes(12, 15, 9, 6), taps: { instagram: 88, snapchat: 97, whatsapp: 31, tiktok: 20 } },
  { id: 4, slug: 'sand-tee', name: 'Sand Tee', price: 160, was: 0, cost: 78, bargain: true, desc: 'Boxy fit in thick, soft cotton', photos: ['teesand'], variants: sizes(8, 2, 7, 0), taps: { instagram: 47, snapchat: 40, whatsapp: 12, tiktok: 8 } },
  { id: 5, slug: 'washed-hoodie', name: 'Washed Hoodie', price: 280, was: 350, cost: 165, bargain: true, desc: 'Relaxed hoodie with a faded finish', photos: ['hoodie'], variants: sizes(3, 8, 5, 2), taps: { instagram: 59, snapchat: 63, whatsapp: 14, tiktok: 25 } },
  { id: 6, slug: 'vintage-sweatshirt', name: 'Vintage Sweatshirt', price: 240, was: 0, cost: 130, bargain: true, desc: 'Roomy crew neck with a cropped shape', photos: ['sweat', 'sweat-back'], variants: sizes(6, 7, 7, 3), taps: { instagram: 42, snapchat: 36, whatsapp: 17, tiktok: 11 } },
  { id: 7, slug: 'washed-joggers', name: 'Washed Joggers', price: 230, was: 0, cost: 120, bargain: true, desc: 'Tapered fit in washed cotton', photos: ['joggers', 'joggers-back'], variants: sizes(5, 9, 4, 2), taps: { instagram: 39, snapchat: 45, whatsapp: 10, tiktok: 14 } },
  { id: 8, slug: 'everyday-shorts', name: 'Everyday Shorts', price: 135, was: 180, cost: 72, bargain: false, desc: 'Sit just above the knee, with deep pockets', photos: ['shorts', 'shorts-back'], variants: sizes(0, 4, 11, 6), taps: { instagram: 51, snapchat: 49, whatsapp: 16, tiktok: 19 } },
];

const seedStore = () => ({
  name: 'Ama Fashion', cover: true, tagline: 'Everyday pieces, delivered in Accra and beyond', whatsapp: '055 555 0142', momoName: 'Ama Fashion', momoNumber: '055 555 0142',
  returns: 'Exchange within 3 days if the size is wrong. Keep the tags on.',
  zones: [{ name: 'Osu and Labone', fee: 20 }, { name: 'East Legon', fee: 30 }, { name: 'Tema', fee: 45 }, { name: 'Kumasi (by bus)', fee: 60 }],
});

const seedCustomers = [
  ['Akosua Mensah', '12 Ringway Lane, blue gate', 0], ['Yaw Boateng', 'Near the school junction', 1], ['Efua Owusu', 'Block C, flat 4', 1], ['Naa Lamptey', 'Community 8, opposite the pharmacy', 2],
  ['Kofi Asante', 'Call when you reach the station', 3], ['Maame Serwaa', 'House 27, second floor', 0], ['Selorm Agbeko', 'Behind the filling station', 2], ['Abena Darko', 'Third house after the chapel', 1],
  ['Kwesi Appiah', 'Office block, reception', 0], ['Adjoa Nkrumah', 'Community 11, white wall', 2], ['Fiifi Quaye', 'Beside the barber shop', 1], ['Esi Tetteh', 'Hostel B, room 14', 3],
];

// About 60 days of orders. The number recipe always gives the same "random" results, so everyone sees the same data.
function seedOrders(products, zones) {
  let seed = 11; const pick = n => (seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 65536) % n);
  const orders = [];
  for (let day = 59; day >= 0; day--) for (let k = day ? pick(3) + (day < 30 ? 1 : 0) : 2; k > 0; k--) {
    const who = pick(5) < 3 ? pick(5) : pick(12), [name, address, z] = seedCustomers[who], when = new Date();
    if (day) { when.setDate(when.getDate() - day); when.setHours(9 + pick(10), pick(60), 0, 0); } else when.setMinutes(when.getMinutes() - k * 9);
    const items = [];
    for (let n = pick(3) ? 1 : 2; n > 0; n--) {
      const p = products[[0, 1, 2, 2, 3, 4, 5, 6, 7][pick(9)]], v = p.variants[pick(p.variants.length)];
      // Name, price and cost are copied, so later product edits never change old orders.
      if (!items.some(i => i.pid === p.id)) items.push({ pid: p.id, name: p.name, size: v.size, qty: pick(5) ? 1 : 2, price: p.bargain && !pick(4) ? Math.round(p.price * .9 / 5) * 5 : p.price, listed: p.price, cost: p.cost });
    }
    const status = day > 3 ? (pick(14) ? 'Completed' : 'Cancelled') : ['New', 'Confirmed', 'Out for delivery', 'Completed'][day], method = pick(3) ? 'momo' : 'cash';
    orders.push({ num: 1000 + orders.length, time: when.getTime(), name, phone: '055 555 01' + (11 + who), address, zone: zones[z].name, fee: zones[z].fee, method,
      paid: status === 'Completed' || (status !== 'New' && status !== 'Cancelled' && method === 'momo'), status, source: ['Instagram', 'Instagram', 'Snapchat', 'WhatsApp', 'TikTok'][pick(5)], items });
  }
  return orders;
}

const seedOffers = () => [
  { id: 'sampleoffer2', pid: 5, size: 'L', name: 'Abena Darko', phone: '055 555 0118', note: 'Last price please, I am buying today', ask: 240, status: 'Waiting', time: Date.now() - 14 * 60000, app: 'snapchat' },
  { id: 'sampleoffer1', pid: 1, size: 'M', name: 'Kwesi Appiah', phone: '055 555 0119', note: 'It is a gift for my sister', ask: 200, status: 'Waiting', time: Date.now() - 41 * 60000, app: 'instagram' },
];
