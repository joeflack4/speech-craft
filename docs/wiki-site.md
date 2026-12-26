# The wiki's own site

The player wiki also has its own website, on Google Cloud Run as `speech-craft-wiki`, at `https://speech-craft-wiki-<project number>.<region>.run.app`. The code is in [`wiki-site/`](../wiki-site). It is separate from the game: its own `package.json`, its own container, not one of the game's workspaces. It is hidden from search engines (`robots.txt` disallows everything).

## How it works

- **Content:** the [GitHub wiki](https://github.com/joeflack4/speech-craft/wiki), which is copied from `docs/wiki`. Never edit the site's pages by themselves.
- **Build** (`build.mjs`): one page for each wiki page, under the same name (`/Farming`; `/` is Home; `/wiki/Farming` redirects), with GitHub's heading anchors, the sidebar, the footer, "On this page", previous and next. Raw HTML in a page is shown as text. A link, heading or image that leads nowhere fails the build. It also writes `pages.json` (what the help assistant reads; `revision` is the wiki's commit id) and `search-index.json` (titles and headings).
- **Server** (`server.mjs`): plain Node, no packages. `GET /api/health` answers `{ ok, revision, help, docs }`; `docs` says whether the help service has this revision (`off`, `pending`, `synced`, `failed`).
- **Search:** the header's box asks the help service; when it is away, or there is none, it searches titles and headings.
- **Help assistant:** the robot at the bottom right. It is a separate service that this server calls; its scripts are passed on under `/api/help/static/`. The server lets through only the requests it lists, adds the app key, and makes the user id itself from a random cookie.
- **Help desk:** `/help-desk`, linked in the footer, for the wiki's keepers. It needs the owner code; the cookie (30 days) holds a mark made from the code. Five wrong tries and that address waits a minute.
- **Limits:** for each address, 10 questions a minute, 60 an hour, 120 searches a minute; 300 questions a day in all. They are kept in memory, so they start again when the server wakes from sleep.

## Run it here

```sh
git clone https://github.com/joeflack4/speech-craft.wiki.git ../speech-craft.wiki
cd wiki-site
npm ci
npm test
npm run build -- ../../speech-craft.wiki
npm start                      # http://localhost:8080
```

With a stand-in help service (its robot is a placeholder):

```sh
node test/fake-help.mjs 8799 &
HELP_URL=http://127.0.0.1:8799 HELP_APP_KEY=made-up-app-key WIKI_OWNER_CODE=made-up-owner-code npm start
```

As a container:

```sh
npm run prepare-wiki -- ../../speech-craft.wiki    # copies the wiki into wiki-site/wiki/
docker build -t speech-craft-wiki .
docker run --rm -p 8080:8080 speech-craft-wiki
```

| Variable | Means |
|---|---|
| `HELP_URL` | the help service. Without it or the key there is no robot, and everything else works |
| `HELP_APP_KEY` | the key the service knows this app by; a secret |
| `WIKI_OWNER_CODE` | what a keeper types at `/help-desk`; at least 8 characters; a secret. Without it nobody can sign in |
| `PORT` | 8080 |

## Deploys

`.github/workflows/wiki-site.yml`. The game's deploy (`gh workflow run deploy.yml`) calls it once the game is live; if it fails, the game's deploy stands, though the run shows red. It publishes `docs/wiki` to the GitHub wiki, then compares the wiki's commit id and the hash of `wiki-site/` with the labels `wiki-revision` and `site-revision` on the live service, and deploys only if one differs. A push alone never deploys it.

- **By hand:** `gh workflow run wiki-site.yml`. After changing a variable or a secret, which the comparison doesn't see: `gh workflow run wiki-site.yml -f force=true`.
- **To undo:** revert the commit, push, and deploy again.

## Switch the assistant off

- **For one reader:** the gear in the header, "Help assistant". Hiding the robot from its own menu does the same. It is kept in that browser.
- **For everybody:** `gh variable delete WIKI_HELP_URL`, then `gh workflow run wiki-site.yml -f force=true`. Pages and the simple search stay.

## One-time setup

In the project the game is in, signed in as its owner:

```sh
P=portfolio-demos-517703
RUNTIME=speech-craft-wiki-runtime@$P.iam.gserviceaccount.com
gcloud iam service-accounts create speech-craft-wiki-runtime --project $P
gcloud iam service-accounts add-iam-policy-binding $RUNTIME --project $P \
  --member="serviceAccount:demo-deployer@$P.iam.gserviceaccount.com" --role=roles/iam.serviceAccountUser
# The app key is the one the help service is given for this app. Paste it, then Ctrl-D.
gcloud secrets create speechcraft-agents-app-key --replication-policy=automatic --data-file=- --project $P
openssl rand -hex 16 | tr -d '\n' | gcloud secrets create speech-craft-wiki-owner-code --replication-policy=automatic --data-file=- --project $P
for s in speechcraft-agents-app-key speech-craft-wiki-owner-code; do
  gcloud secrets add-iam-policy-binding $s --project $P --member="serviceAccount:$RUNTIME" --role=roles/secretmanager.secretAccessor
done
gh variable set WIKI_RUNTIME_SA --body "$RUNTIME"
gh variable set WIKI_HELP_URL --body "https://<the help service>"
```

To read the owner code: `gcloud secrets versions access latest --secret speech-craft-wiki-owner-code --project portfolio-demos-517703`.
