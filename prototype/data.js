// Sample data. In the real app, every one of these lists becomes a database table.

const COLOURS = {
  black: '#23212b', indigo: '#2f3f9e', coral: '#f0623c', wine: '#8c1f4b', mustard: '#e0a21b',
  teal: '#137a7f', white: '#f4f1ea', pink: '#e87a9c', brown: '#7b4a2d', red: '#c92f35', blue: '#3c78c8', green: '#2f8052',
};

const SIZES = ['S', 'M', 'L', 'XL'];

// Builds one variant for every size and colour pair, e.g. "M / Wine".
const variants = (sizes, colours, stock) =>
  colours.flatMap((colour, c) => sizes.map((size, s) => ({ size, colour, stock: stock[c * sizes.length + s] ?? 0 })));

const seedProducts = () => [
  { id: 1, slug: 'adwoa-maxi-dress', name: 'Adwoa maxi dress', art: 'dress', print: 'wax', bg: '#ffd9a8', cat: 'Dresses', price: 380, cost: 210,
    desc: 'Floor-length wax print dress with a tie waist and side pockets. Lined to the knee.', variants: variants(SIZES, ['Wine', 'Indigo'], [4, 6, 2, 0, 3, 5, 5, 1]) },
  { id: 2, slug: 'black-shift-dress', name: 'Black shift dress', art: 'shift', print: 'plain', bg: '#f8c5cf', cat: 'Dresses', price: 260, cost: 140,
    desc: 'A clean knee-length dress for work or church. Short sleeves, hidden back zip.', variants: variants(SIZES, ['Black', 'Red'], [5, 8, 6, 3, 2, 0, 4, 2]) },
  { id: 3, slug: 'esi-two-piece', name: 'Esi two-piece', art: 'two', print: 'dots', bg: '#bfe0f2', cat: 'Two-pieces', price: 420, cost: 245,
    desc: 'Boxy top and flared skirt in matching print. Wear them together or apart.', variants: variants(['S', 'M', 'L'], ['Coral', 'Teal'], [3, 2, 4, 1, 3, 0]) },
  { id: 4, slug: 'kwame-print-shirt', name: 'Kwame print shirt', art: 'shirt', print: 'stripe', bg: '#ffe48a', cat: 'Shirts', price: 180, cost: 95,
    desc: 'Relaxed short-sleeve shirt in soft cotton with a woven stripe.', variants: variants(SIZES, ['Indigo', 'Green'], [7, 9, 8, 4, 3, 6, 5, 2]) },
  { id: 5, slug: 'pleated-midi-skirt', name: 'Pleated midi skirt', art: 'skirt', print: 'plain', bg: '#d9cdf3', cat: 'Skirts', price: 210, cost: 115,
    desc: 'Swishy pleats and a comfortable elastic back. Falls just below the knee.', variants: variants(['S', 'M', 'L'], ['Mustard', 'Teal'], [4, 1, 3, 2, 5, 4]) },
  { id: 6, slug: 'market-day-tote', name: 'Market day tote', art: 'bag', print: 'wax', bg: '#ffcbb8', cat: 'Bags', price: 120, cost: 58,
    desc: 'Big enough for a laptop and lunch. Cotton lining and one inner pocket.', variants: variants(['One size'], ['Teal', 'Wine'], [11, 2]) },
  { id: 7, slug: 'wide-leg-trousers', name: 'Wide-leg trousers', art: 'trousers', print: 'plain', bg: '#cfe5c8', cat: 'Trousers', price: 240, cost: 130,
    desc: 'High waist, wide leg, real pockets. Easy to shorten if you need to.', variants: variants(SIZES, ['Brown', 'Black'], [3, 4, 4, 2, 5, 6, 3, 0]) },
  { id: 8, slug: 'abena-party-dress', name: 'Abena party dress', art: 'dress', print: 'dots', bg: '#c9d3fb', cat: 'Dresses', price: 450, cost: 260,
    desc: 'Fitted top and a full skirt that moves. Made for weddings and outdoorings.', variants: variants(['S', 'M', 'L'], ['Pink'], [0, 0, 0]) },
];

const seedStore = () => ({
  name: 'Ama Fashion', tagline: 'Print dresses and everyday pieces, sewn in Accra.', whatsapp: '055 555 0142',
  momoName: 'Ama Fashion', momoNumber: '055 555 0142',
  returns: 'Exchange within 3 days if the size is wrong. Keep the tags on.',
  zones: [{ name: 'Osu and Labone', fee: 20 }, { name: 'East Legon', fee: 30 }, { name: 'Tema', fee: 45 }, { name: 'Kumasi (by bus)', fee: 60 }],
});

const seedCustomers = [
  ['Akosua Mensah', '055 555 0111', '12 Ringway Lane, blue gate'], ['Yaw Boateng', '055 555 0112', 'Near the school junction'],
  ['Efua Owusu', '055 555 0113', 'Block C, flat 4'], ['Naa Lamptey', '055 555 0114', 'Community 8, opposite the pharmacy'],
  ['Kofi Asante', '055 555 0115', 'Call when you reach the station'], ['Maame Serwaa', '055 555 0116', 'House 27, second floor'],
  ['Selorm Agbeko', '055 555 0117', 'Behind the filling station'],
];

// [days ago, hour, customer, [[product id, variant index, quantity]], zone, payment method, paid?, status, source]
const seedOrderRows = [
  [13, 10, 0, [[1, 1, 1]], 0, 'momo', 1, 'Completed', 'Instagram'], [12, 14, 1, [[4, 1, 2]], 1, 'momo', 1, 'Completed', 'WhatsApp'],
  [12, 18, 2, [[2, 1, 1], [6, 0, 1]], 1, 'cash', 1, 'Completed', 'Instagram'], [11, 12, 3, [[3, 0, 1]], 2, 'momo', 1, 'Completed', 'TikTok'],
  [10, 9, 4, [[7, 5, 1]], 3, 'momo', 1, 'Completed', 'WhatsApp'], [9, 16, 5, [[5, 0, 1], [2, 0, 1]], 0, 'cash', 1, 'Completed', 'Instagram'],
  [9, 19, 6, [[4, 2, 1]], 1, 'momo', 0, 'Cancelled', 'TikTok'], [8, 11, 0, [[8, 1, 1]], 0, 'momo', 1, 'Completed', 'Instagram'],
  [7, 15, 1, [[1, 5, 1]], 1, 'momo', 1, 'Completed', 'WhatsApp'], [6, 10, 2, [[3, 4, 1]], 1, 'cash', 1, 'Completed', 'Instagram'],
  [6, 17, 6, [[6, 1, 2]], 2, 'momo', 1, 'Completed', 'TikTok'], [5, 13, 3, [[1, 2, 1], [6, 0, 1]], 2, 'momo', 1, 'Completed', 'Instagram'],
  [4, 12, 5, [[2, 2, 1]], 0, 'cash', 1, 'Completed', 'WhatsApp'], [3, 9, 4, [[4, 0, 1], [7, 1, 1]], 3, 'momo', 1, 'Completed', 'Instagram'],
  [3, 18, 0, [[5, 4, 1]], 0, 'momo', 1, 'Out for delivery', 'Instagram'], [2, 11, 6, [[1, 1, 2]], 2, 'momo', 1, 'Out for delivery', 'TikTok'],
  [2, 16, 1, [[2, 4, 1]], 1, 'cash', 0, 'Out for delivery', 'WhatsApp'], [1, 10, 2, [[3, 2, 1]], 1, 'momo', 1, 'Confirmed', 'Instagram'],
  [1, 15, 5, [[4, 5, 1], [6, 0, 1]], 0, 'cash', 0, 'Confirmed', 'Instagram'], [0, 3, 3, [[1, 0, 1]], 2, 'momo', 0, 'New', 'TikTok'],
  [0, 1, 4, [[7, 2, 1], [4, 2, 1]], 3, 'momo', 0, 'New', 'Instagram'],
];

function seedOrders(products, zones) {
  return seedOrderRows.map(([days, hour, c, items, z, method, paid, status, source], i) => {
    const when = new Date();
    if (days) { when.setDate(when.getDate() - days); when.setHours(hour, 20, 0, 0); } else when.setMinutes(when.getMinutes() - hour * 12);
    const [name, phone, address] = seedCustomers[c];
    return {
      num: 1021 + i, time: when.getTime(), name, phone, address, zone: zones[z].name, fee: zones[z].fee, method, paid: !!paid, status, source,
      // Name, price and cost are copied, so later product edits never change old orders.
      items: items.map(([pid, v, qty]) => {
        const p = products.find(p => p.id === pid), x = p.variants[v];
        return { pid, name: p.name, size: x.size, colour: x.colour, qty, price: p.price, cost: p.cost };
      }),
    };
  });
}
