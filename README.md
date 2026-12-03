# Arknights Story Tier List

**[Open the live tier list](https://xht8723.github.io/AK-tierlist/)**

The catalog importer builds the story metadata and card thumbnails for the static tier list. It uses the mainland Chinese game data to decide which entries are available. English titles come from the English client data when there is a matching record.

## Run the ranking editor

Use Node.js 24 and pnpm 11. The local editor can use the catalog already included in the project.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Drag a card or open its actions to choose a tier. On touchscreens, start a drag from the upper-right corner of the card. Use **Story scope** in the story pool to enable optional categories, switch between collections and individual stories, and show or hide CN dates in both the editor and JPG export. All stories in the selected scope are available in the list. Each placement belongs to its own story ID, so hidden rankings return when their view is active again.

The editor autosaves rankings and NEW marks in the current browser. Double-click a story or use **Mark as new** in its actions to toggle the mark. The trash button next to the ranked count clears placements across all categories after confirmation. It keeps tier settings and NEW marks. Choose **简体中文** or **English** in the header. The language choice belongs to that browser. In English, a story without an English title appears under its Chinese title. Either title remains searchable.

Use **Export JSON** in the masthead for a backup or to transfer a ranking to another browser. **Import JSON** validates the file and asks before replacing the current board. The file carries tier labels, colors, order, all placements, NEW marks, story scope, and the date display preference. A placement for an unavailable story remains in the backup, ready to reappear when the catalog contains its ID again.

Choose **Export JPG** to preview the current ranked view as one continuous image before downloading. The image uses the active language and includes empty tiers. CN dates are on by default. The export starts at 1,200 pixels wide and scales the whole image down when needed to fit the browser’s canvas limits. The browser can draw a title card when a thumbnail is unavailable.

The masthead and JPG use Hypergryph’s Arknights icon from the [official China App Store listing](https://apps.apple.com/cn/app/id1454663939).

Use `pnpm test` to verify the board model and file format. Use `pnpm build` to create the static site in `dist/`.

## GitHub Pages and daily updates

The [Pages workflow](.github/workflows/pages.yml) builds on changes to the default branch and runs every day at 00:19 UTC (08:19 China time). It checks out the latest CN catalog, refreshes English titles when available, and fetches cover artwork. After the build and tests pass, it commits artwork changes to the default branch and deploys the static files in the same run. The **Run workflow** button on the Actions tab also starts a refresh.

For a new copy of the repository, select **GitHub Actions** under **Settings → Pages → Source**. The deployment log reports the final Pages URL. The site uses relative asset paths, so the editor, thumbnails, and JPG export work from the repository subpath. [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

The workflow retains the previous English titles if the English source is unavailable. It stops publishing when the CN fetch fails or many known story IDs disappear from a category. It reuses verified WebPs, tries curated sources first, and looks up newly cataloged chapters or events by exact story key in Terra Log. Stories with no available image use generated title cards and are retried on the next update. Every run reports the source revisions and cover count in its Actions summary. Scheduled runs skip deployment when the resulting files are identical.

## Build the catalog

Use Node.js 24. The importer uses the built-in Node APIs and Git for the online revision lookups.

```sh
node scripts/build.mjs
node scripts/verify.mjs
```

The first command checks the public mirrors for current revisions. It caches the upstream tables in `.catalog-cache/` and writes the static output to `public/catalog/`. Use `--offline` with an existing cache, or `--locked` to fetch the source revisions recorded in the current manifest. Combine both flags to rebuild those revisions from the cache. If the local `event_cards/` folder is present, the build also checks that each example filename matches one catalog title. The local reference images stay outside the public files.

Start with `public/catalog/index.json`. Its `defaultCategories` identifies the starting views. The manifest links to one small JSON file per category, with counts for each ranking level. Resolve record image paths relative to the manifest. Use `title.en ?? title.zh` for the English view and `title.zh` for Chinese. A record with a `parentId` belongs to that collection. Use the permanent record ID when saving a placement.

Cards use an optimized local cover when one is available. Generated title cards cover the remaining stories and serve as a fallback if a cover fails to load. The editor and JPG export use the same local files.

### Event artwork sources

The [artwork source catalog](data/artwork-sources.json) maps all 96 default stories to existing online images by stable story ID. It includes 88 preferred Terra Log chapter covers, eight preferred Hypergryph CN banners, and verified alternate links for 83 stories. Each image entry records the source page, direct image URL, format, dimensions, size, and checksum. [Terra Log cover index](https://terra-log.org/) · [Hypergryph CN release notice example](https://ak.hypergryph.com/news/4913.html) · [Arkpedia poster archive](https://github.com/arkpedia/arkpedia-image-assets)

Local checkouts include the prepared covers. Run `pnpm artwork` to refresh the curated covers locally with Node.js and FFmpeg on PATH. The command verifies each download against its cataloged checksum and saves a proportional WebP up to 720 pixels per side. The editor and JPG export fit the covers to each card at render time. Valid prepared images are reused. Refresh the dev page to see new covers. Run `pnpm build` again when using the production preview.

The WebPs and their manifest are tracked in `public/catalog/artwork/`. Pages packages them with the editor. The manifest records the source page, URL, and checksum for each prepared cover. Public redistribution and use in shared JPGs remain unverified. For a source correction, add a verified entry in `data/artwork-sources.json`. Arkpedia provides alternate banners where an exact title match is available.

## What the importer catalogs

| Category | Collection and individual records | CN date source |
| --- | --- | --- |
| Main chapters | One card per chapter from the story review index | Mainline zone opening, corresponding chapter launch, or official historic notice |
| Side stories and vignettes | One card per event or vignette collection from the story review index | Playable activity period, with separately linked reruns |
| Operator Records | One collection per operator with one child per named record, including all scenes in that record | The handbook record’s release timestamp |
| Module stories | One collection per operator with one child per story-bearing advanced module | The module’s release timestamp |
| Integrated Strategies | One collection per theme, including the original limited event. Children cover named endings, archive scenarios, and monthly squad narratives. | Theme release or limited activity period, plus individual dates when present |
| Reclamation Algorithm | One collection per theme. Children cover named quest lines and first-edition encounters. | Theme release or limited activity period |
| Event archives | One collection per event with supplementary archive entries. Individual cards cover named scenarios, records, news, log chapters, and other narrative files. | The parent event’s playable period |
| Special events | April Fools editions and other released activities with non-tutorial scenarios outside the main story index | Activity period |

Periods use Unix seconds alongside their source and are intended for display in `Asia/Shanghai`. A missing date stays null or has no period entry. A child without a verified date can display the parent’s period with a label identifying it as the collection’s date. The importer distinguishes stage closure from the reward deadline. For early chapters and a few releases where the preloaded times differ, it uses publisher-confirmed openings. [First CN side story](https://ak.hypergryph.com/news/2019054881) · [CN rerun](https://ak.hypergryph.com/news/2020097786.html) · [Episode 17](https://ak.hypergryph.com/news/3046) · [星星不愿入睡](https://ak.hypergryph.com/news/4913.html)

The inventory counts structured narrative entries and groups their component cutscenes as one story. Unclassified narrative index entries and scenario folders appear in the build warnings. The manifest records the CN and English revisions. [CN source tables](https://github.com/Kengxxiao/ArknightsGameData/tree/master/zh_CN/gamedata/excel) · [English source tables](https://github.com/ArknightsAssets/ArknightsGamedata/tree/master/en/gamedata/excel)
