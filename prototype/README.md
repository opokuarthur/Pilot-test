# Clickable prototype

Open `index.html` in a browser. There is no backend: sample data lives in `data.js`, and changes stay in this browser and are shared between its tabs.

The flow: the vendor posts a photo and price, gets a link for each app, and shares it. The customer opens the link, then orders or asks for a better price. The vendor accepts, suggests another price or declines. An agreed price works once, for that customer only.

- `styles.css`: the look of the shop and the vendor dashboard
- `data.js`: sample products, store, customers and orders
- `app.js`: pages, links, price requests, orders and stock logic (to be rewritten in Django)

## Photos in `img/`

For the prototype only. Replace them with real vendor photos before launch.

- `hero`, `maxi`, `wrap`, `tee*`, `hoodie`: AI-generated with Canva; the people are not real
- `sweat*`, `joggers*`, `shorts*`: public demo product photos from Medusa's sample store, with the demo logo removed. Their licence has not been confirmed.
