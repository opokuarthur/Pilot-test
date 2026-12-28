// Sample data. In the real app, every one of these lists becomes a database table.

const COLOURS = {
  black: '#1d1d1f', charcoal: '#55565a', indigo: '#27457f', sand: '#cdbda5', navy: '#30333f', sage: '#7c8783', white: '#ffffff', cream: '#efe8da',
  brown: '#7b4a2d', red: '#b3262d', blue: '#3c78c8', green: '#2f6b4a', pink: '#e2a1b0', grey: '#9a9a9d', beige: '#d8cab2', orange: '#d9742b',
};
const SIZES = ['S', 'M', 'L', 'XL'];

// Builds one variant for every size and colour pair, e.g. "M / Black".
const variants = (sizes, colours, stock) => colours.flatMap((colour, c) => sizes.map((size, s) => ({ size, colour, stock: stock[c * sizes.length + s] ?? 0 })));

const seedProducts = () => [
  { id: 1, slug: 'linen-maxi-dress', name: 'Linen Maxi Dress', cat: 'Dresses', price: 420, cost: 230, badge: 'New', desc: 'Sleeveless linen dress with a clean, floor-length line',
    detail: 'Mid-weight linen blend. Hidden back zip, side pockets and a straight, easy fit.', photos: { Black: ['maxi'] }, variants: variants(SIZES, ['Black'], [4, 6, 2, 0]) },
  { id: 2, slug: 'batik-wrap-dress', name: 'Batik Wrap Dress', cat: 'Dresses', price: 480, cost: 265, badge: 'New', desc: 'Hand-dyed cotton wrap dress with a tie waist',
    detail: 'Hand-dyed cotton, so every piece is slightly different. Wash cold and separately the first time.', photos: { Indigo: ['wrap'] }, variants: variants(SIZES, ['Indigo'], [3, 5, 4, 1]) },
  { id: 3, slug: 'heavyweight-tee', name: 'Heavyweight Tee', cat: 'Tops', price: 160, cost: 78, badge: '', desc: 'Boxy everyday tee in thick, soft cotton',
    detail: 'Heavy cotton jersey with a ribbed neck. Boxy fit: take your usual size.', photos: { Black: ['teeblack'], Sand: ['teesand'] }, variants: variants(SIZES, ['Black', 'Sand'], [12, 15, 9, 6, 8, 2, 7, 0]) },
  { id: 4, slug: 'washed-hoodie', name: 'Washed Hoodie', cat: 'Tops', price: 280, was: 350, cost: 165, badge: '', desc: 'Relaxed hoodie with a faded, lived-in finish',
    detail: 'Brushed cotton fleece, double-lined hood and a front pocket.', photos: { Charcoal: ['hoodie'] }, variants: variants(SIZES, ['Charcoal'], [3, 8, 5, 2]) },
  { id: 5, slug: 'vintage-sweatshirt', name: 'Vintage Sweatshirt', cat: 'Tops', price: 240, cost: 130, badge: 'Restocked', desc: 'Raglan crew neck with a cropped, roomy shape',
    detail: 'Garment-dyed cotton. Raglan sleeves and ribbed cuffs.', photos: { Navy: ['sweat', 'sweat-back'] }, variants: variants(SIZES, ['Navy'], [6, 7, 7, 3]) },
  { id: 6, slug: 'washed-joggers', name: 'Washed Joggers', cat: 'Bottoms', price: 230, cost: 120, badge: '', desc: 'Tapered joggers in washed cotton fleece',
    detail: 'Elastic waist, side pockets and one back pocket. Tapered leg.', photos: { Sage: ['joggers', 'joggers-back'] }, variants: variants(SIZES, ['Sage'], [5, 9, 4, 2]) },
  { id: 7, slug: 'everyday-shorts', name: 'Everyday Shorts', cat: 'Bottoms', price: 135, was: 180, cost: 72, badge: '', desc: 'Sweat shorts that sit just above the knee',
    detail: 'Midweight cotton fleece. Elastic waist and deep pockets.', photos: { Navy: ['shorts', 'shorts-back'] }, variants: variants(SIZES, ['Navy'], [0, 4, 11, 6]) },
];

const seedStore = () => ({
  name: 'Ama Fashion', tagline: 'New season essentials', whatsapp: '055 555 0142', momoName: 'Ama Fashion', momoNumber: '055 555 0142',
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
      const p = products[[0, 1, 2, 2, 2, 3, 4, 5, 6][pick(9)]], v = p.variants[pick(p.variants.length)];
      // Name, price and cost are copied, so later product edits never change old orders.
      if (!items.some(i => i.pid === p.id)) items.push({ pid: p.id, name: p.name, size: v.size, colour: v.colour, qty: pick(5) ? 1 : 2, price: p.price, cost: p.cost });
    }
    const status = day > 3 ? (pick(14) ? 'Completed' : 'Cancelled') : ['New', 'Confirmed', 'Out for delivery', 'Completed'][day], method = pick(3) ? 'momo' : 'cash';
    orders.push({ num: 1000 + orders.length, time: when.getTime(), name, phone: '055 555 01' + (11 + who), address, zone: zones[z].name, fee: zones[z].fee, method,
      paid: status === 'Completed' || (status !== 'New' && status !== 'Cancelled' && method === 'momo'), status, source: ['Instagram', 'Instagram', 'WhatsApp', 'TikTok', 'Shop link'][pick(5)], items });
  }
  return orders;
}
