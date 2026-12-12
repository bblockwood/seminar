# SETUP.md: one-time setup for Ben

Do this once, about 30 minutes total. Fable handles everything else. Dashboard menus move around occasionally; if a label doesn't match, search the dashboard for the bolded term.

---

## 1. GitHub

1. **Create the repo.** Create a repository named `seminar`. The site is served at a domain of its own, `seminar.show` (step 2a); the app is built for the top of a domain.
   - Public is fine, because decks are encrypted.
   - It can be private only if you have GitHub Pro, since Pages on private repos needs a paid plan. Either way, the published site itself is public.
2. **Pages source.** In **Settings → Pages**, set **Source** to **GitHub Actions**.
   - **2a. The domain.** At the domain's DNS (Cloudflare, for seminar.show) add four **A** records for the name `@`, to `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and `185.199.111.153`, and a **CNAME** for `www` to `<your-github-name>.github.io`, each with **Proxy status: DNS only**. Then, in **Settings → Pages**, type the domain under **Custom domain** and **Save**. When the DNS check passes, tick **Enforce HTTPS**: full screen and the other browser features require HTTPS.
   - The relay must accept the site's address: `ALLOWED_ORIGINS` in `relay/wrangler.toml` lists it, and the relay is redeployed after a change (section 2).
3. **GitHub CLI.** The publish tool uses it to trigger deploys. On the Mac:
   ```
   brew install gh
   gh auth login        # choose GitHub.com → HTTPS → "Login with a web browser"
   ```
   Over SSH it prints a one-time code. Open the URL it shows on any device and enter the code.

## 2. Cloudflare (the phone-remote relay)

1. **Account.** Sign up at cloudflare.com on the free plan. You don't need to move your domain or DNS to Cloudflare.
2. **Workers subdomain.** Open **Workers & Pages** in the dashboard. The first visit asks you to pick a `workers.dev` subdomain, e.g. `ben-econ`. Your relay will live at `https://lectern-relay.<subdomain>.workers.dev`.
3. **API token.** This avoids `wrangler login`, which opens a browser on the Mac and is awkward over SSH.
   - Go to **My Profile → API Tokens → Create Token**.
   - Use the **Edit Cloudflare Workers** template, limited to your account. All zones is fine; you won't be using zones.
   - Create it and copy the token. It's shown only once.
4. **Account ID.** Find it on the **Workers & Pages** overview, in the right sidebar, or on your account home page.
5. **Environment variables.** Add both to the Mac's shell, e.g. in `~/.zshrc`, or in a `.envrc` that is never committed:
   ```
   export CLOUDFLARE_API_TOKEN=…        # keep secret
   export CLOUDFLARE_ACCOUNT_ID=…       # not secret
   ```
   Open a new shell (or `source ~/.zshrc`).
6. **Deploy the relay.** Once Fable has built `relay/` (milestone W0):
   ```
   cd seminar/relay && npm ci && npx wrangler deploy
   ```
   It prints the relay URL. Fable puts that URL in the site config and sets `ALLOWED_ORIGINS` to `https://<your-domain>`. Neither is secret.
7. **Check it.**
   - `curl https://lectern-relay.<subdomain>.workers.dev/health` should print `ok`.
   - `npx wrangler tail` streams live logs while you test with your phone.
8. **Optional auto-deploy.** To have GitHub redeploy the relay on changes, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets under **Settings → Secrets and variables → Actions**. Tell Fable you've done it.

8a. **The relay's own address.** The relay also answers at `relay.seminar.show` (`routes` in `relay/wrangler.toml`), because some networks block `workers.dev` addresses. It needs the domain's DNS to be on Cloudflare; `npm --prefix relay run deploy` then adds the DNS record itself. If the deploy is refused for lack of permission, edit the API token (**My Profile → API Tokens → Edit**) and add **Zone → DNS → Edit** and **Zone → Workers Routes → Edit** for the zone `seminar.show`. The app tries `relay.seminar.show` first and the `workers.dev` address second (`.env.production`); both reach the same relay.
9. **Usage counts.** The relay writes one anonymous data point per connection to Cloudflare's Workers Analytics Engine (dataset `seminar_usage`), and `npm run usage` in the repository root prints talks and devices per day (`npm run usage -- 7` for the last week).
   - Counting starts once the relay is redeployed with this in it: `npm --prefix relay run deploy`.
   - Reading needs a token that may read analytics. The simplest way: **My Profile → API Tokens**, click the three dots beside your existing token, **Edit**, **Add more** under Permissions, and choose **Account → Account Analytics → Read**; then **Continue to summary → Update token**. The token's value does not change.
   - If `npm run usage` prints an error from Cloudflare, send Fable the text: the query was written without access to Cloudflare's documentation or a live account.

**Cost.** The free plan has hard daily limits, and exceeding them makes requests fail rather than billing you. A talk's relay traffic is a few thousand tiny messages, far below the limits.

## 3. Your Seminar codes

- **Where they live.** Codes are stored only on your Mac, in `~/.config/seminar/codes.json`.
  - Back that file up, e.g. into your password manager's secure notes.
  - Losing it isn't a disaster: republish with `--rotate-code` to get new codes.
- **Listing them.** `npm run codes` lists them.
- **On your phone.** Open `seminar.show`, enter a code once, and tick **Remember on this device**.

## 4. Before every external talk

1. `npm run publish -- talk.pdf --wait`, which keeps the same code on republish.
2. On your phone, open the remote and tap the talk. This also caches the slides on the phone.
3. Do a dry run on your laptop: open `seminar.show`, enter the code, choose **Console view**, and advance from the phone.
4. Pack:
   - A USB clicker.
   - The PDF on a USB stick.
   - Your iPad and an HDMI adapter as backup.
5. At the venue, use a private or InPrivate browser window on their PC.
