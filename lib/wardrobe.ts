// The clothes. Images live in public/garments/<slug>-front.webp and -back.webp:
// square, transparent, front and back lined up. The current ones are drawn stand-ins;
// replace a file under the same name and the 3D piece updates by itself.

export type Piece = { slug: string; name: string; colour: string; category: string };

export const CATEGORIES = [
  { slug: "jackets", label: "Jackets", face: "black-eagle-jacket" },
  { slug: "jerseys", label: "Jerseys", face: "burgundy-jersey" },
  { slug: "tops", label: "Tops", face: "gorgon-long-sleeve" },
  { slug: "sets", label: "Sets", face: "sculpt-flare-set" },
  { slug: "caps", label: "Caps", face: "black-eagle-cap" },
  { slug: "socks", label: "Socks", face: "eagle-crew-socks" },
];

export const PIECES: Piece[] = [
  { category: "jackets", slug: "black-eagle-jacket", name: "Eagle Work Jacket", colour: "Black and gold" },
  { category: "jackets", slug: "navy-eagle-jacket", name: "Eagle Work Jacket", colour: "Navy and white" },
  { category: "jerseys", slug: "burgundy-jersey", name: "Flame Jersey", colour: "Cream and burgundy" },
  { category: "jerseys", slug: "serpent-jersey", name: "Serpent Jersey", colour: "Ice blue and navy" },
  { category: "tops", slug: "black-eagle-long-sleeve", name: "Wrapped Eagle Long Sleeve", colour: "Black and gold" },
  { category: "tops", slug: "arch-long-sleeve", name: "Arch Long Sleeve", colour: "Cream" },
  { category: "tops", slug: "camo-raglan", name: "Camo Raglan", colour: "White and camo" },
  { category: "tops", slug: "gorgon-long-sleeve", name: "Gorgon Long Sleeve", colour: "White" },
  { category: "tops", slug: "fear-eats-the-soul-polo", name: "Fear Eats the Soul Polo", colour: "Sand" },
  { category: "sets", slug: "sculpt-flare-set", name: "Long Sleeve and Flare Set", colour: "Grey" },
  { category: "sets", slug: "sculpt-short-set", name: "Tee and Short Set", colour: "Grey" },
  { category: "caps", slug: "black-eagle-cap", name: "Eagle Cap", colour: "Black" },
  { category: "caps", slug: "two-tone-trucker", name: "Eagle Trucker", colour: "White and black" },
  { category: "caps", slug: "white-trucker", name: "Eagle Trucker", colour: "White" },
  { category: "caps", slug: "camo-script-cap", name: "Script Cap", colour: "Camo and gold" },
  { category: "caps", slug: "burgundy-script-cap", name: "Script Cap", colour: "Burgundy and gold" },
  { category: "caps", slug: "black-script-cap", name: "Script Cap", colour: "Black and gold" },
  { category: "socks", slug: "eagle-crew-socks", name: "Eagle Crew Socks", colour: "Cream" },
];

export const imageOf = (slug: string, side: "front" | "back") =>
  `${process.env.NEXT_PUBLIC_ASSET_BASE ?? ""}/garments/${slug}-${side}.webp`;
