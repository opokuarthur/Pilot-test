// Shared by the three prototypes: the icons, and how money is written.
document.body.insertAdjacentHTML("afterbegin", `<div hidden><svg xmlns="http://www.w3.org/2000/svg">
<symbol id="home" viewBox="0 0 24 24"><path d="M4 11 12 4l8 7v9h-5.5v-6h-5v6H4z"/></symbol>
<symbol id="items" viewBox="0 0 24 24"><path d="M12.5 3.5H20V11l-9 9-7.5-7.5z"/><path d="M16 8h.01"/></symbol>
<symbol id="orders" viewBox="0 0 24 24"><path d="M5 8.5h14l1 12H4z"/><path d="M8.5 11V7a3.5 3.5 0 0 1 7 0v4"/></symbol>
<symbol id="requests" viewBox="0 0 24 24"><path d="M4 5h16v11.5h-8.5L7 20v-3.5H4z"/><path d="M8.5 10.7h7"/></symbol>
<symbol id="sales" viewBox="0 0 24 24"><path d="M4 4v16h16"/><path d="m8 14.5 3.5-4 3 2.5L20 7"/></symbol>
<symbol id="store" viewBox="0 0 24 24"><path d="M4.5 10.5V20h15v-9.5M3.5 9 5.5 4h13l2 5a2.8 2.8 0 0 1-5.6 0 2.8 2.8 0 0 1-5.7 0 2.8 2.8 0 0 1-5.7 0z"/></symbol>
<symbol id="search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></symbol>
<symbol id="menu" viewBox="0 0 24 24"><path d="M4 8h16M4 16h16"/></symbol>
<symbol id="plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
<symbol id="link" viewBox="0 0 24 24"><path d="m10 14 4-4M8.5 11 6 13.5a3.2 3.2 0 0 0 4.5 4.5L13 15.5M11 8.5 13.5 6a3.2 3.2 0 0 1 4.5 4.5L15.5 13"/></symbol>
<symbol id="delivery" viewBox="0 0 24 24"><path d="M3 6h11v11H3zM14 10h4l3 3.5V17h-7z"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/></symbol>
<symbol id="pay" viewBox="0 0 24 24"><rect x="6.5" y="3" width="11" height="18" rx="2"/><path d="M10.5 17.5h3M9.5 10l2 2 3.5-4"/></symbol>
<symbol id="chat" viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8.3 19z"/><path d="M9 12h.01M12 12h.01M15 12h.01"/></symbol>
<symbol id="photo" viewBox="0 0 24 24"><path d="M3.5 7.5H8L9.5 5h5L16 7.5h4.5v12h-17z"/><circle cx="12" cy="13" r="3.5"/></symbol>
<symbol id="done" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></symbol>
<symbol id="close" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></symbol>
<symbol id="next" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></symbol>
<symbol id="whatsapp" viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8.3 19z"/><path d="M9 8.8c0 3.4 2.8 6.2 6.2 6.2l.6-1.7-2-1-1 .9a5 5 0 0 1-2-2l.9-1-1-2z"/></symbol>
<symbol id="instagram" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><path d="M16.6 7.4h.01"/></symbol>
<symbol id="facebook" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12.4 20.3V11c0-1.6.8-2.5 2.6-2.5M10 13h4.6"/></symbol>
<symbol id="tiktok" viewBox="0 0 24 24"><path d="M13.5 4v11.2a3.6 3.6 0 1 1-3.6-3.6M13.5 4c.3 2.8 2.1 4.6 5 4.8"/></symbol>
<symbol id="snapchat" viewBox="0 0 24 24"><path d="M12 4c-2.7 0-4.3 1.9-4.3 4.4v2.1c-.7.3-1.3.1-1.9.1.2 1 .9 1.3 1.7 1.7-.5 1.7-1.9 3-3.5 3.5.5 1 1.6 1 2.6 1.2.2.5.2 1 .6 1.2.9.2 1.7-.4 2.5 0 .7.5 1.2 1.3 2.3 1.3s1.6-.8 2.3-1.3c.8-.4 1.6.2 2.5 0 .4-.2.4-.7.6-1.2 1-.2 2.1-.2 2.6-1.2-1.6-.5-3-1.8-3.5-3.5.8-.4 1.5-.7 1.7-1.7-.6 0-1.2.2-1.9-.1V8.4C16.300 5.900 14.700 4 12 4z"/></symbol>
<symbol id="x" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></symbol>
</svg></div>`);
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
const cedis = (amount) => `GH₵${Math.round(amount).toLocaleString("en")}`;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
