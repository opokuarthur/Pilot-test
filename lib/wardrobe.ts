// The clothes. Images live in public/garments/<slug>-<view>.webp: square, transparent,
// every view of a piece at the same scale and starting at the same height.
// They are cut out of the brand's Instagram photos; to improve one, replace the file.

export type View = "front" | "back" | "left" | "right";
export type Piece = { slug: string; name: string; colour: string; category: string; views?: View[] };

export const CATEGORIES = [
  { slug: "jackets", label: "Jackets", face: "black-eagle-jacket" },
  { slug: "jerseys", label: "Jerseys", face: "burgundy-jersey" },
  { slug: "tops", label: "Tops", face: "gorgon-long-sleeve" },
  { slug: "sets", label: "Sets", face: "sculpt-flare-set" },
  { slug: "caps", label: "Caps", face: "black-eagle-cap" },
  { slug: "socks", label: "Socks", face: "eagle-crew-socks" },
];

const ALL_ROUND: View[] = ["front", "left", "back", "right"];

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
  { category: "caps", slug: "two-tone-trucker", name: "Eagle Trucker", colour: "White and black", views: ALL_ROUND },
  { category: "caps", slug: "white-trucker", name: "Eagle Trucker", colour: "White", views: ALL_ROUND },
  { category: "caps", slug: "camo-script-cap", name: "Script Cap", colour: "Camo and gold", views: ALL_ROUND },
  { category: "caps", slug: "burgundy-script-cap", name: "Script Cap", colour: "Burgundy and gold", views: ALL_ROUND },
  { category: "caps", slug: "black-script-cap", name: "Script Cap", colour: "Black and gold", views: ALL_ROUND },
  { category: "socks", slug: "eagle-crew-socks", name: "Eagle Crew Socks", colour: "Cream", views: ["front"] },
];

export const imageOf = (slug: string, view: View) =>
  `${process.env.NEXT_PUBLIC_ASSET_BASE ?? ""}/garments/${slug}-${view}.webp`;

export const viewsOf = (slug: string): View[] =>
  PIECES.find((p) => p.slug === slug)?.views ?? ["front", "back"];
