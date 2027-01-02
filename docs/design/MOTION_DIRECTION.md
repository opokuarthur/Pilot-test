# Motion direction

Movement here has one job: to show how a photo becomes an order and then money the seller keeps.

## Kinds of movement on the site

| Kind | What we have |
| --- | --- |
| Filmed video | **None.** Briefs for three are at the end |
| Animated video | `static/video/how-it-works.mp4`, 72 seconds, made earlier. Plays only when tapped |
| Graphics made by code | The stitched thread, the sales chart |
| Interactive | The opening story, app ranking, last-price slider, sizes, looks, dashboard tabs |
| Still pictures that move | The dress photo shrinking into the phone, the dashboard picture growing |

## References

"Read" means the page itself was opened. "Summary" means only a search summary was seen, because the site was blocked here.

| Reference | Technique | Built with | What we took | Seen |
| --- | --- | --- | --- | --- |
| [Shopify](https://www.shopify.com/) | Colour chapters, sections that slide over each other | CSS, browser animations, video | The chapters and the round-cornered slide | Read |
| [Shopify Spring '26 Edition](https://tympanus.net/codrops/2026/06/26/engineering-the-web-experience-behind-shopifys-spring-26-edition-everywhere/) | Words stay real text, effects sit behind them. Scroll effects are dropped for reduced motion | WebGL, video, Rive | That rule, without WebGL | Summary |
| [QADRI](https://webflow.com/made-in-webflow/website/qadri-koji-global) | One thin thread joins 15 chapters | GSAP, WebGL | A stitched thread, used only where it joins a link to an order | Read |
| [Brandon Yasin's portfolio](https://tympanus.net/codrops/2026/11/04/brandon-yasin-portfolio/) | A card grows by changing its clip, size and place together | GSAP | Turned around: the full photo shrinks into the phone | Summary |
| [Déplacé Maison](https://www.awwwards.com/deplace-maison-a-case-study-by-niccolo-miranda.html) | Words and product scroll in separate halves | GSAP | Words on the left change while the phone stays still | Summary |
| [Apple-style picture sequence](https://css-tricks.com/?p=308477) | Hundreds of frames tied to scrolling | Canvas | Studied and refused: far too much data for a phone plan | Summary |
| [Accessible GSAP](https://blog.openreplay.com/accessible-animations-gsap/) | Content is readable first, and holding stops for reduced motion | GSAP | Used as written | Summary |
| [gsap.matchMedia](https://gsap.com/docs/v3/GSAP/gsap.matchMedia/) | Animations start and clean up by screen size | GSAP | Each screen shape has its own story | Summary |
| [React Bits](https://github.com/DavidHDev/react-bits) | Staggered words, counting numbers | React | The ideas only. Our pages don't use React | Read |
| [Lenis](https://github.com/darkroomengineering/lenis) | Smoothed scrolling | JavaScript | Refused: normal scrolling is already smooth, and Lenis limits Safari and snapping | Read |

## Language

| | |
| --- | --- |
| Personality | A tailor: exact, calm, a little showy once |
| Speed | 0.12 s for a press, 0.2 to 0.3 s for menus, 0.6 to 1.25 s for the opening |
| Slowing down | `cubic-bezier(.23, 1, .32, 1)` for arrivals, `cubic-bezier(.77, 0, .175, 1)` for things already on screen |
| Headlines | Rise from behind a straight edge, line by line, once |
| Pictures | Cut, shrink or grow. They don't spin or float |
| Scrolling | Only the opening is held, and it always moves with your finger or wheel |
| Under a mouse | Links are sewn with a dashed line |
| Feedback | Buttons give slightly. A size that runs out says "Sold out" |
| Backgrounds | Still |
| Loading | The bag and finger, after 0.4 s, so quick pages never flash |
| Between pages | Nothing extra. A fast page is better than a transition |

## The opening

1. **On arrival.** The headline rises, the dress stands up, the thread is sewn, and an order card lands.
2. **As you scroll.** The photo shrinks into a post with a link on it. Someone taps the link, and the post becomes a shop page. A size is chosen, the button pressed, and the order arrives. Then four apps appear, each with its own link, and the profit counts up to GH₵160.

The sums are real: GH₵420 paid, GH₵260 cost, GH₵160 kept.

### On arrival

| Element | Starting state | Animation | Starts | Duration | Ending state |
| --- | --- | --- | --- | --- | --- |
| Headline, three lines | Below its edge | Rises | 0, 0.07, 0.16 s | 0.95 s | In place |
| Dress | Slightly low | Stands up | 0 s | 1.25 s | In place |
| Text and buttons | Invisible | Fades | 0.42 s | 0.6 s | Visible, and can be pressed throughout |
| Thread | Not drawn | Sewn left to right | 0.75 s | 0.9 s | Drawn |
| Order card | Above, invisible | Lands | 1.35 s | Short | In place |

The card waits for the thread, because the thread "brings" it. Everything else overlaps. The header, background and logo don't move.

### While scrolling

Phones and computers both have it, each with its own layout. The numbers are parts of 100, along 4.2 screens of scrolling on a computer and 3.3 on a phone. It follows your scrolling in both directions.

| Element | Animation | From to |
| --- | --- | --- |
| Headline, text, card | Leave | 0 to 12 |
| Photo | Cut, shrunk and moved into the phone, as a post | 0 to 19 |
| "Put your link on what you post" | Shown, and the link lands on the post | 16 to 32 |
| The link | Tapped | 30 |
| The post | Becomes the shop page | 33 to 39 |
| "They tap it and order right there" | Size M, the button, then the order arrives | 36 to 59 |
| "A different link for each app" | Links arrive, are sewn to the phone, and Snapchat's is used | 62 to 79 |
| "Then you see what you kept" | The profit counts up | 82 to 92 |
| Everything | Held still, then the next section slides over | 92 to 100 |

On a phone the words stay at the top, the phone sits under them, and cards come up from below. For the links, the phone steps down to make room.

It is left out for screens under 520 px tall, phones turned sideways, data saver, reduced motion, and anyone who scrolled before it was ready. They get the same story as a normal page.

The story lies over the picture's buttons, so nothing in it may catch a tap (`pointer-events: none`). Press "Open a shop, free" after every change here.

### Elsewhere

| Element | Animation | Trigger |
| --- | --- | --- |
| Statement | Words darken in order | Scrolling |
| App ranking | Rows change places | Pressing Views, Orders or Sales |
| Dashboard picture | Grows to full width | Scrolling |
| The catalog | Items arrive one after another. Tapping one puts it in the basket | Coming into view, then a tap |
| Three looks | Open like a fan. On phones they slide in from the side, then you swipe | Arriving, then choosing |
| Last price | Profit follows the slider and turns to a loss below cost | Dragging |
| Menus | Unfold in 0.28 s. Small menus in the dashboard in 0.16 s | Pressing |
| Order bar on an item page (phones) | Slides up in 0.22 s | "Order now" is off the screen |

The dashboard has almost no movement. Sellers open it many times a day.

## Rules that keep it safe

- Without JavaScript, the whole page reads normally.
- With reduced motion, nothing is held and nothing slides.
- Data saver and reduced motion never download GSAP (46 KB). Phones get it after the page has loaded its words.
- Scrolling is never taken over, and no button waits for an animation.

## Films to make

These need a camera and written permission from everyone in them. None exists yet.

| | 1. Packing an order | 2. The post | 3. The dress moving |
| --- | --- | --- | --- |
| Goes | "Your money goes straight to you" | Opening, phones only | Top of a sample shop |
| Subject | A real seller folds a dress and seals the bag | Hands photograph a dress on a rail | A person turns once in a dress |
| Framing | Waist up, from the side | Over the shoulder, phone in view | Full length, centred |
| Camera | Slow push in, on a stand | Still | Still |
| Light | Window light, morning | Window light | Soft, from the left |
| Colours | Forest and white, one gold thing | White wall, one bright dress | Plain gold wall |
| Length | 8 s | 6 s | 5 s |
| Loop | Ends as the bag leaves the frame | Ends on the shutter press | Ends facing as it began |
| Shape | 16:9, and 4:5 for phones | 9:16 | 4:5 |
| File | MP4 (H.264), no sound, under 1.5 MB, with a still picture | The same, under 800 KB | The same, under 800 KB |

Places to look if filming isn't possible: [Pexels](https://www.pexels.com/videos/), [Pixabay](https://pixabay.com/videos/) and [Artlist](https://artlist.io/) (paid) for film, [LottieFiles](https://lottiefiles.com/) and [Rive](https://rive.app/) for drawn animation, [Mixamo](https://www.mixamo.com/) for 3D people. We used none of them, and their licences were not checked for this project. Check the licence of each file before using it.
