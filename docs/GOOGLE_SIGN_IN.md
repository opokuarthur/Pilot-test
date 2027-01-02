# Turning on "Sign up with Google"

The code is ready. The button stays hidden until two values from Google are typed into Render.
It costs nothing. Names on Google's pages change sometimes, so look for the closest match.

## 1. Tell Google about TapnBuy

1. Open https://console.cloud.google.com and log in with the Google account that will own TapnBuy. Turn on two-step login for it.
2. Create a project called `TapnBuy`.
3. Search for **Google Auth Platform** and press **Get started**.
   - App name: `TapnBuy`. Sellers see this.
   - Support email: one you read. Sellers can see it.
   - Audience: **External**.
4. Under **Data access**, add nothing. We only ask for the email address.

## 2. Get the two values

1. Under **Clients**, press **Create client** and choose **Web application**.
2. Under **Authorised redirect URIs**, add these. They must match exactly, with the `/` at the end:
   - `https://tapbuy-test.onrender.com/google/back/`
   - `http://localhost:8000/google/back/` (only to try it on your computer)
   - Later, the same for your own domain: `https://your-domain/google/back/`
3. Press **Create**. Copy the **Client ID** and the **Client secret** straight away, as Google may not show the secret again.

The secret is a password. Never send it to anyone, put it in a chat, or write it in a file on GitHub.

## 3. Type them into Render

On **tapbuy-test**, open **Environment** and add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Save, then deploy.

## 4. Open it to everyone

Under **Audience**, press **Publish app**. Before that, Google may only let in people you list as testers.

## 5. Try it

- Sign up with a Gmail address that has no account. You should go straight to "Open your shop".
- Log out, then log in with Google.
- Open the page from a link inside Instagram. The Google button is replaced by a note, because Google doesn't allow it there.

If Google says `redirect_uri_mismatch`, the address in step 2 isn't exactly the same as the site's.

## How it decides who someone is

- We remember Google's number for the person, not their email address, because an address can change hands.
- For Gmail and company addresses run by Google, the email counts as confirmed. For any other address we send our own code.
- If someone had already opened an account with that address and never confirmed it, their password stops working. It may have been a stranger.
- Someone with only Google has no TapnBuy password. They choose one (Store, then Your login) before changing their Mobile Money details or deleting their shop.
