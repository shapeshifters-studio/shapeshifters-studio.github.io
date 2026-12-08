# Les Shapeshifters: shapeshifters.studio

The landing page: logo, three films with text, "Enter the void" email signup, then the flower film with the visitor's number.

Plain HTML, CSS and JavaScript. No framework, build step or dependencies.

> **This repository is public.** Never put passwords, API keys, tokens, private SSH keys or subscriber data in it, including in this file.

## Contents

- [Passwords and access](#passwords-and-access)
- [The tools and how they connect](#the-tools-and-how-they-connect)
- [What to change, and where](#what-to-change-and-where)
- [Set up your computer (SSH key)](#set-up-your-computer-ssh-key)
- [Edit, preview and publish](#edit-preview-and-publish)
- [Brevo: contacts, form and emails](#brevo-contacts-form-and-emails)
- [Cloudflare: the member counter](#cloudflare-the-member-counter)
- [GoDaddy: the domain](#godaddy-the-domain)
- [Troubleshooting](#troubleshooting)
- [Open items](#open-items)

## Passwords and access

**All passwords are in the team's Bitwarden vault.** Ask a team member who manages it to invite you.

- Get logins from the vault. Don't copy them into notes, chats, emails or this repo.
- If you create or change a password or API key, update the vault straight away.
- Turn on two-factor authentication where the service offers it, and keep the recovery codes in the vault.
- Use your own GitHub account and your own SSH key. Don't share private keys.
- When someone leaves the team, remove their access and change the shared passwords they knew.

## The tools and how they connect

| Tool | What it does here | Where |
|---|---|---|
| **GitHub** | Stores the code | [shapeshifters-studio/shapeshifters-studio.github.io](https://github.com/shapeshifters-studio/shapeshifters-studio.github.io) |
| **GitHub Pages** | Hosts the website | Repo → Settings → Pages |
| **GoDaddy** | Owns the domain and its DNS. It does **not** host the site | [godaddy.com](https://www.godaddy.com) |
| **Brevo** | Receives signups, stores contacts, sends emails | [app.brevo.com](https://app.brevo.com) |
| **Cloudflare Worker** | Asks Brevo how many subscribers there are, without exposing the API key | [dash.cloudflare.com](https://dash.cloudflare.com), Worker `member-counter` |
| **Bitwarden** | Shared password vault | [vault.bitwarden.com](https://vault.bitwarden.com) (use `vault.bitwarden.eu` if the account is in the EU) |

```mermaid
flowchart LR
    Dev[Your computer] -- git push --> GH[GitHub repo]
    GH -- publishes --> Pages[GitHub Pages]
    DNS[GoDaddy DNS] -- points the domain to --> Pages
    Visitor -- opens shapeshifters.studio --> Pages
    Visitor -- submits email --> Form[Brevo form]
    Form --> List[Brevo contact list 2]
    Visitor -- asks for the count --> Worker[Cloudflare Worker]
    Worker -- reads list size with API key --> List
```

**What happens on a visit**

1. GitHub Pages serves `index.html`, `styles.css`, `main.js` and the assets.
2. `main.js` downloads the five films and plays the sequence.
3. When the email field appears, `main.js` asks the Worker for the subscriber count.
4. The visitor submits their email, which goes directly to the Brevo form.
5. If Brevo reports success, the flower film plays and shows "You are shapeshifter nr.(count + 1)".

The number is an estimate, not a permanent ID. Two people visiting at once can see the same one, someone signing up again still sees count + 1, and test contacts are counted. If the Worker fails, no number is shown.

## What to change, and where

| You want to change | Edit | Then |
|---|---|---|
| Text on screen | `index.html` | Push |
| The "You are shapeshifter nr." wording | `writeNumber()` in `main.js` | Bump `?v=`, push |
| Colours, fonts, sizes, layout | `styles.css` (colours are at the top, in `:root`) | Bump `?v=`, push |
| Timing of the sequence | Constants at the top of `main.js` | Bump `?v=`, push |
| Films | `assets/web/` (see below) | Push |
| Contact and About links | The `<a>` tags in `index.html`, which have no destination yet. Add `href="..."` | Push |
| Which Brevo form receives signups | The form `action` in `index.html` | Push, then test a signup |
| Which list is counted | `BREVO_LIST_ID` in Cloudflare | Deploy the Worker |
| Brevo API key (rotation or leak) | `BREVO_API_KEY` in Cloudflare, and the vault | Deploy, open the Worker URL to test |
| Counter logic | `worker/count.js` | Paste into Cloudflare and deploy. **A git push does not update the Worker** |
| Worker address | `COUNT_URL` in `main.js` | Bump `?v=`, push |
| Emails people receive | Brevo (no code change) | Send yourself a test |
| Domain | GoDaddy DNS, GitHub Pages settings, `CNAME` file | See [GoDaddy](#godaddy-the-domain) |

**Bump `?v=`:** `index.html` loads `styles.css?v=5` and `main.js?v=5`. When you edit either file, raise the number (to `?v=6`, and so on) so visitors don't get an old cached copy.

**Films:** each of the five (`video1`, `video2`, `video3`, `video_enter_the_void`, `video_flor`) exists in four versions:

| Folder in `assets/web/` | Used for |
|---|---|
| `wide/` | Landscape screens |
| `tall/` | Upright screens (3:4 or narrower), centre crop |
| `wide-lite/`, `tall-lite/` | The same, for slow connections |

Replace all four and keep the file names. The full-size originals (`assets/video*.mp4`, `assets/logo_chrome.png`, `assets/aspekta-main/`) are excluded by `.gitignore`, so **they are not in this repo**. Keep a backup somewhere the team can reach.

## Set up your computer (SSH key)

These steps are for macOS. You need your own GitHub account with **write access** to this repo. Ask an owner of the `shapeshifters-studio` organisation to add you.

**1. Check for an existing key**

```bash
ls ~/.ssh/*.pub
```

If you already have `id_ed25519_shapeshifters.pub`, skip to step 3.

**2. Generate a key** (use your GitHub email)

```bash
mkdir -p ~/.ssh
ssh-keygen -t ed25519 -C "you@example.com" -f ~/.ssh/id_ed25519_shapeshifters
```

Choose a passphrase when asked. This creates two files:

- `id_ed25519_shapeshifters`: the **private** key. Never share it or commit it.
- `id_ed25519_shapeshifters.pub`: the **public** key. This is the one GitHub gets.

**3. Load the key and save the passphrase in your Keychain**

```bash
ssh-add --apple-use-keychain ~/.ssh/id_ed25519_shapeshifters
```

**4. Add the public key to GitHub**

```bash
pbcopy < ~/.ssh/id_ed25519_shapeshifters.pub
```

1. On GitHub, click your profile picture → **Settings**.
2. Open **SSH and GPG keys** → **New SSH key**.
3. Title: something like "Maria's MacBook". Key type: **Authentication key**.
4. Paste into **Key** and click **Add SSH key**.

**5. Test it**

```bash
ssh -i ~/.ssh/id_ed25519_shapeshifters -o IdentitiesOnly=yes -T git@github.com
```

The first time, check the fingerprint against [GitHub's published fingerprints](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints) before typing `yes`. Success looks like `Hi <your-username>! You've successfully authenticated`.

**6. Clone the repo, telling it to use this key**

```bash
cd ~/Documents
git clone -c core.sshCommand="ssh -i ~/.ssh/id_ed25519_shapeshifters -o IdentitiesOnly=yes" git@github.com:shapeshifters-studio/shapeshifters-studio.github.io.git
```

Already cloned? Run this inside the folder instead:

```bash
git config core.sshCommand "ssh -i ~/.ssh/id_ed25519_shapeshifters -o IdentitiesOnly=yes"
```

More detail: [GitHub's SSH guide](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent).

## Edit, preview and publish

**Preview locally**

```bash
cd ~/Documents/shapeshifters-studio.github.io
python3 -m http.server 8000
```

Open <http://localhost:8000>. Stop with `Ctrl+C`. The form and counter are the **live** ones, so a test signup creates a real contact. Delete it in Brevo afterwards.

**Publish**

```bash
git pull
git status                      # check what changed
git add index.html styles.css main.js   # list the files you changed
git commit -m "Describe the change"
git push
```

Pushing to `main` publishes the site. Allow a few minutes (GitHub Pages also caches files for 10 minutes), then check <https://shapeshifters.studio>.

To undo a published change: `git revert <commit-id>`, then `git push`.

## Brevo: contacts, form and emails

**Log in:** go to app.brevo.com in your normal web browser and click **Sign in with Google**. If you don't know which Google account to use, check the vault. (Google may refuse the sign-in inside an app's built-in browser.)

Menu names can differ slightly between accounts and over time.

### See who signed up

1. Open **Contacts → Lists** (sometimes **CRM → Lists**).
2. Open the list with ID **#2** ([direct link](https://app.brevo.com/contact/list-listing/id/2)).
3. Click a contact to see their details and history.

Contact data is personal data. Export it only when needed, never commit it, and handle deletion requests promptly.

### Find which email people get after signing up

Check these in order. There may be more than one.

1. **Marketing → Forms** (sometimes **Contacts → Forms**) → open the signup form → **Settings** step. Look for a confirmation or double opt-in email, and note the template selected.
2. **Automations** → open any active automation that starts when someone submits the form or joins list #2. Its email steps are what gets sent.

If neither has an email, nothing is sent automatically.

### Edit the text or design of an email

1. Open **Marketing → Templates** (some may be under **Transactional**).
2. Find the template named in the form or automation.
3. Duplicate it first, so you keep the old version.
4. Edit the subject, sender and content, then save.
5. **Send a test** to yourself and check it on a phone and a computer.
6. Activate the template.
7. If you edited the copy, go back to the form or automation and **select the new template**. Otherwise people keep getting the old one.

With double opt-in, the email must keep its confirmation link. People join the list, and the counter rises, only after clicking it. See [Brevo's guide](https://help.brevo.com/hc/en-us/articles/360019540880).

### Change the signup form

1. For the list, messages or confirmation email: **Marketing → Forms** → open the form → **Settings** step → save.
2. For how it looks on the website: edit `index.html` and `styles.css`. **Design changes made in Brevo don't appear on the site.**
3. If you add or rename fields, or create a new form: copy the `action` URL and field names from the form's **Simple HTML** embed into `index.html`, then push.
4. Keep the hidden `email_address_check` field. It is the spam trap.
5. Test a signup on the live site, then delete the test contact.

If the form starts adding people to a different list, also change `BREVO_LIST_ID` in [Cloudflare](#cloudflare-the-member-counter).

### Send an announcement to everyone

1. Open **Marketing → Campaigns** and create an email campaign.
2. Choose list #2 as the recipients.
3. Write the email, or start from a template. Keep the unsubscribe link.
4. Send a test to yourself.
5. Schedule or send. A sent email can't be recalled.

## Cloudflare: the member counter

- Address: <https://member-counter.dev-shapeshifters.workers.dev>
- Healthy response: `{"count":247}` (the number will differ)
- Source: [`worker/count.js`](worker/count.js)

**Settings** (Workers & Pages → `member-counter` → Settings → Variables and Secrets)

| Name | Value |
|---|---|
| `BREVO_API_KEY` | A Brevo API key, stored as a **Secret**. It only needs **Contacts → Read** |
| `BREVO_LIST_ID` | `2` |

**Update the code:** edit `worker/count.js` and commit it, then in Cloudflare open the Worker → **Edit code**, paste the whole file and **Deploy**.

**Replace the API key:** create a new one in Brevo (**SMTP & API → API Keys**), put it in the Cloudflare secret and the vault, deploy, check the address above, then delete the old key.

**Brevo IP blocking:** under **Security → Authorized IPs**, blocking is turned **off for API keys**, because the Worker's IP address varies. If it is turned back on, the counter can stop working. Since a leaked key would work from anywhere, keep it limited to reading contacts.

The Worker caches the count for about 15 seconds. Its address is public, so anyone can read the total (not the contacts).

## GoDaddy: the domain

GoDaddy is only for `shapeshifters.studio`. Editing GoDaddy's website builder does not change this site.

**Reasons to go there:** renewing the domain (check that auto-renew and the payment card are current), changing DNS, or adding the records Brevo asks for to send email from `@shapeshifters.studio`.

**DNS records GitHub Pages expects** (My Products → the domain → DNS)

| Type | Name | Value |
|---|---|---|
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `shapeshifters-studio.github.io` |

These come from [GitHub's documentation](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site). Compare with what is there before changing anything, and leave email records (MX, TXT, DKIM, DMARC) alone unless you mean to change them.

The `CNAME` file in this repo holds the domain name. GitHub manages it from **Settings → Pages → Custom domain**. Don't delete it. Keep **Enforce HTTPS** on.

## Troubleshooting

| Problem | Check |
|---|---|
| `Permission denied (publickey)` on push | Run the SSH test (step 5). Is the key added to **your** GitHub account, and is `core.sshCommand` set (step 6)? |
| `Permission to ... denied` | Your GitHub account lacks write access |
| Push rejected, remote has new work | `git pull --rebase`, then `git push` |
| Change not showing on the site | Wait 10 minutes, hard refresh, check you bumped `?v=`, check the repo's **Actions** tab |
| No number after signing up | Open the Worker URL |
| Worker shows `{"count":null}` | Secret and list ID, the API key still active, Brevo IP blocking |
| Signup shows an error | Is the Brevo form still active, and does its URL match `action` in `index.html`? |
| Emails not arriving | Spam folder, Brevo's email logs, sender and domain verification |
| Site down at the domain | Domain renewal, DNS records, GitHub Pages settings |
| "Tap to enter" appears | Expected when the browser blocks autoplay, such as iPhone Low Power Mode |

## Open items

- [ ] Replace the placeholder "Thank you message + DATE of realese" in `index.html`.
- [ ] Add destinations for **Contact** and **About**.
- [ ] Record here which emails are sent after signup, and each template's name.
- [ ] Record who owns each account (GitHub organisation, Brevo, Cloudflare, GoDaddy, Bitwarden) and who pays for it.
- [ ] Back up the original video, logo and font files somewhere shared.
