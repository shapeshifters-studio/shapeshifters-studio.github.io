# Landing prototype

An experimental version of the landing page built from the brainstorm. It lives apart from the live site: nothing in `index.html`, `styles.css` or `main.js` changed.

```bash
cd ~/Documents/shapeshifters-studio.github.io
python3 -m http.server 8000
```

Open <http://localhost:8000/prototype/>. It needs an internet connection, because three.js loads from a CDN.

## What it does

| Brainstorm idea | Where in `app.js` |
|---|---|
| Logo made of particles that fly in from the edges | `buildLogo()`, `logoMat` |
| Black and white films as particle silhouettes that dissolve and turn into the next film | `filmMat`, `updateFilms()` |
| Sound when the mouse moves | `sound.wind()`, `sound.sparkle()` in `frame()` |
| One sentence running from film to film with the scroll | `measureTrack()`, `trackX()` |
| ENTER THE VOID split into depth layers | `voidMat` |
| Each typed letter goes deeper, `@` drops, `.com` is all the way in | `emailDepth()` |
| Typing sounds | `sound.key()`, `sound.drop()`, `sound.whoosh()` |
| Chrome coin as the submit button, falling into the hole | `.coin`, `coinDive()` |
| Slot machine that rolls to the member number | `spin()`, `showReward()` |
| The number as a chrome charm | `.charm` in `style.css` |

All sounds are generated in code (Web Audio), so there are no audio files.

## Before it could replace the live page

- **The form sends nothing.** Signing up here creates no contact. The real Brevo submission in `../main.js` would have to be moved across.
- The member number is read from the live Worker (count + 1). If that fails it shows 31.
- "Thank you message + date of release" is still placeholder copy.
- It was checked in a desktop browser only, with sound off. It has not been tried on phones, Safari, or slow connections.
- Videos load straight from `../assets/web/`. The live site's slow-connection and retry handling is not included.
