# TenCheck card-price data sources

**Research date:** 2026-11-27 (America/Detroit)  
**Scope:** Public pricing pages, developer docs, and terms of use only. No sign-ups, API-key requests, trials, payments, or outreach were made. Sites whose terms forbid scraping were not scraped; Cloudflare-blocked pages are marked unverified.

**What TenCheck needs:** current **raw**, **PSA 9**, and **PSA 10** values for **Pokémon and sports** cards, preferably from sold comps; a license that allows **redisplay in a customer-facing app**; and **PSA grading fees** for the submit-or-don't verdict.

**How to read this memo:** “Commercial use allowed?” in the table means *published, self-serve permission to show that provider’s prices to TenCheck users*. A “No — needs a written/Enterprise license” is not a hard no forever; it means the published plan does not grant that right.

---

## 1. Comparison table

| Source | Coverage | Cost (published) | Commercial redisplay in an app? | Notes |
| --- | --- | --- | --- | --- |
| **Card Hedge API** | Sports + TCG (Pokémon and others). Documented responses include Raw, PSA 9, PSA 10. Sold comps + derived values. | Self-service API “from $49/mo”; 7-day trial. Enterprise price **unpublished**. Collector app from $14.99/mo (not the API license). | **No on self-service.** Yes only with a separate **Enterprise** agreement before launch. | Only self-serve API found that covers both hobbies, raw + PSA 9/10, and documents a commercial-license path. |
| **PriceCharting API** | Pokémon and other TCG (plus games, comics, coins). Ungraded + grades 1–10, with separate PSA/BGS/CGC/SGC/TAG/ACE 10 fields. Current algorithmic values from eBay sold data; **no historic sales in the API/CSV**. | Legendary **$49/mo** (API + CSV). Collector $6/mo has no API. Commercial-license price **unpublished**. | **No** on Legendary. Internal use only unless PriceCharting grants a written commercial license (contact on file: brady@vgpc.com). | Best documented grade-by-grade TCG guide API. Caching required/encouraged; purge when the sub ends. 1 call/sec. |
| **SportsCardsPro API** (same company as PriceCharting) | Sports cards. Same grade field model (ungraded, 1–10, PSA 10, BGS 10, etc.). Current values from eBay sold data; no historic sales in the API/CSV. | Legendary **$49/mo**. Collector $6/mo has no API. Commercial-license price **unpublished**. | **No** on Legendary. Same written-permission rule; same contact (brady@vgpc.com). | Treat as the sports counterpart to PriceCharting. Whether one Legendary sub covers both sites is **unverified**. |
| **eBay Browse API** | Any eBay category, including cards. **Active listings (asking prices) only**, not sold comps, not a grade-level price guide. | Developer Program access itself has no published per-call fee. Buy APIs need partner approval / Application Growth Check. | Only to **facilitate use of eBay Services**, with strict display/caching rules. Deriving average selling prices needs eBay’s prior written permission. Not a general price-guide license. | Default Browse call limit is **not listed** on eBay’s public default-limits table (Buy APIs are footnoted as needing an additional license). |
| **eBay Marketplace Insights API** | eBay **sold history, last 90 days**. Cards included if sold on eBay. Not a pre-built PSA 9 / PSA 10 guide. | No published API fee. **Limited Release**; production access is by eBay partner approval, not self-serve. | Restricted API. No bulk/API redistribution of Insights data. Building pricing tools with it requires eBay’s **express prior written consent**. | Right *data type* (sold prices), hard *access and license* path. |
| **130point** | Sports and TCG/collectibles. Sold + live listings from eBay, Fanatics Collect, Goldin, MySlabs, Pristine, Heritage, and more. Manual lookup. | Pricing/search tools are **free**. Paid collection-management exists; official dollar prices were **not listed** on the About page. | **No.** Commercial use needs 130 Point management approval. **Automated use is prohibited.** No official public API. | Useful for manual research only. Do not scrape or wrap unofficial “130point APIs.” |
| **Card Ladder** | Sports-card price guide, sales history, pops (consumer app). Pokémon/TCG breadth **unverified** from official pages. | Pro **$20/mo or $200/yr** (page still cites the 2025-02-01 increase). 7-day trial. | **No.** Personal, non-commercial use only. Scraping and systematic downloads prohibited. **No public API.** | Consumer subscription is not a data license. |
| **Market Movers (Sports Card Investor)** | Sports and TCG. Sold comps “dating back to 2001,” raw and graded (consumer app). No official API. | Starter **$9.99/mo**, Premium **$24.99/mo**, Unlimited **$49.99/mo**. Free trial offered. | **No** without prior written permission. Automated access/harvesting prohibited. Screenshots of data: non-commercial, max 3 per 24h, with attribution. | Strong manual tool; not a redistributable feed. |
| **PSA Auction Prices Realized (APR)** | PSA-graded cards (and some other PSA-graded items). Auction results / realized prices. | Website lookup; no public APR API or published APR data-feed price. | **No** under the Collectors User Agreement: personal, non-commercial license; scraping and commercial reuse of Content prohibited without written permission. | PSA Public API is for **certification / related PSA data**, not APR prices. |
| **TCGplayer API** | TCG (Pokémon etc.), not sports. Marketplace asking / market prices, not a PSA grade guide. | **Unpublished** (and currently irrelevant for new apps). | Existing keys: use only for the pre-approved purpose; redistribution and competing products restricted; required attribution. | Official docs (checked 2026-11-27): **“We are no longer granting new API access at this time.”** |
| **Pokémon TCG API (pokemontcg.io)** | Pokémon cards only. `tcgplayer` asking/market fields; **no PSA 9/10**. Not sports. | **Free.** No paid plan published. Optional donations (Patreon/Ko-fi). | **Not expressly licensed.** Terms allow a company/team key and treat prices as informational only. They do not grant a right to redisplay third-party TCGPlayer/Cardmarket prices in a product. | Fine for catalog/metadata. Insufficient, and legally thin, as TenCheck’s price engine. |
| **Collectr API** | Official pages describe collectibles / product + pricing data. Full Pokémon vs sports matrix not published on pages retrieved (API portal returned 403). | API plan prices **unpublished**. Consumer Collectr PRO is a separate membership. | Narrow: API is for **personal use** or **promoting Collectr**. Commercializing pricing data is barred except as allowed, or with prior written consent. Attribution: “Powered by Collectr.” | Access is by registration and Collectr approval. Do not use third-party Collectr scrapers. |
| **Alt** | Graded sports (and other) cards; marketplace + “Alt Value.” | Consumer/marketplace fees exist; no public developer API or data-license price found. | **Unverified.** Official terms page is a JavaScript app shell; terms text could not be retrieved. No public API found. Do not scrape. | Not a starting data source until a license is confirmed in writing. |
| **Goldin auction results** | High-end sports/TCG auction results (sold lots). | No official data API or feed price found. | **No** without prior express permission. Scrapers and commercializing Goldin data/apps are prohibited. | Manual or licensed-partner use only. |
| **Fanatics Collect (formerly PWCC)** | Sports/TCG auctions and sold lots. | No official data API or feed price found. | **No.** Scraping, systematic retrieval into a database, and building a competing service are prohibited. | Same conclusion as Goldin: not a self-serve feed. |
| **Cardmarket (EU)** | EU TCG marketplace (Pokémon and other TCG), not sports. Asking / marketplace prices. | API described as an additional platform feature (no published fee). **Not accepting new API applications** (official help page). | 3rd-party apps: commercial account + manual approval. Dedicated apps may not be used as a public price pump. GTC clause on displaying prices was **not independently re-read** (site blocked this research fetch). | Closed door for new developers as of this check. |

---

## 2. Recommendation

**Start with Card Hedge, but only as an evaluation path; do not ship TenCheck prices until an Enterprise (commercial) agreement is signed.**

Reasoning: TenCheck has to *show* raw / PSA 9 / PSA 10 values to users and run a grading-fee verdict off those numbers. Almost every established guide forbids that on a ordinary subscription. Card Hedge is the only source reviewed that (a) publishes a developer API covering **both sports and Pokémon**, (b) returns **Raw, PSA 9, and PSA 10** in official example payloads, (c) is built on **sold comps** rather than asking prices, and (d) states plainly that public redisplay is allowed once an **Enterprise** license is in place. Self-service Starter/Pro/Plus plans are explicitly for building, testing, and internal use only.

**Fallback: a written commercial license from PriceCharting + SportsCardsPro** (same company; both ToS pages point commercial requests to brady@vgpc.com). That pair has the cleanest published field mapping for TenCheck’s three numbers (ungraded, grade 9, PSA 10), long-running methodology based on eBay sold listings, and a $49/mo Legendary API+CSV on each site. The same legal gap applies: Legendary is **internal use only**. The commercial-license price is unpublished, and it is unverified whether one subscription covers both Pokémon (PriceCharting) and sports (SportsCardsPro).

**Do not use as the production price engine (without a later, written exception):** 130point, Card Ladder, Market Movers, Alt, Goldin, Fanatics Collect, or PSA APR — no official feed, and their terms forbid automation and/or commercial reuse. Do not use unofficial scraper APIs that wrap those sites. TCGplayer and Cardmarket are closed to new API applicants. pokemontcg.io and eBay Browse do not provide graded sold values. eBay Marketplace Insights is the right *kind* of data (90-day sold listings) but is Limited Release and contractually hostile to a standalone price guide.

---

## 3. Steps that need Alex’s approval

Nothing below was started. All of it is paid, a signup, a trial, or outreach.

1. **Card Hedge self-service API** — paid plan starting at $49/mo; official page says a 7-day free trial requires a credit card. Needed only to evaluate internally.
2. **Card Hedge Enterprise commercial license** — required before any user-facing TenCheck price or verdict. Price unpublished; requires contacting Card Hedge (support@cardhedger.com / Enterprise form). Do not launch on a self-service key.
3. **PriceCharting Legendary ($49/mo) and/or SportsCardsPro Legendary ($49/mo)** — if used as the fallback evaluation path. Still internal-only.
4. **PriceCharting / SportsCardsPro commercial license** — written permission from brady@vgpc.com (or another authorized representative). Price unpublished. Required to show those values in the app.
5. **Any eBay path** — eBay Developer account, Application Growth Check, and a formal request for Buy API / Marketplace Insights access. Insights approval is not self-serve and may be denied. Creating a developer account is a signup.
6. **Collectr API registration** or any other “contact us for access” program, if pursued later.
7. **Do not approve** scraping or third-party unofficial APIs for 130point, Card Ladder, Market Movers, Alt, Goldin, Fanatics Collect, or PSA.

---

## 4. PSA grading fee tiers (for verdict math)

**Official pricing page:** [https://www.psacard.com/services/grading-prices](https://www.psacard.com/services/grading-prices) (same figures also appeared on [https://www.psacard.com/services](https://www.psacard.com/services))  
**Checked:** 2026-11-27  
**Service-level update:** [https://www.psacard.com/info/submission-updates](https://www.psacard.com/info/submission-updates) — Value reopened and some prices/ETAs changed for **new submissions as of Thursday, October 29, 2026**.

Per-card prices and caps below are from the official pricing page. **Tier names** for Value, Standard, and Priority are from the official submission-updates page, which also says “Prices and Estimated Turnaround Times for Express and higher service levels remain unchanged.” Names for the $199 and higher rows were **not visible in the text extracted from the official pricing page** (they may be images or client-rendered labels). Those names are therefore **unverified** here and are left blank rather than guessed.

| Published per-card price | Official name (if verified) | Max insured value (official page) | Estimated turnaround (official page) | Notes from official page |
| --- | --- | --- | --- | --- |
| $39.99 | Value | $500 | 90–100 business days | Standard front/back imaging |
| $59.99 | Standard | $1,000 | 70–80 business days | Standard imaging |
| $79.99 | Priority | $1,500 | 50–60 business days | Imaging + fitted sleeve |
| $199.00 | *Name not in extracted official pricing text* | $2,500 | 20–30 business days | Imaging + sleeve + Grader Notes |
| $349.00 | *Name not in extracted official pricing text* | $5,000 | *Not shown in extracted official text* | Premium imaging + sleeve + Grader Notes |
| $599.00 | *Name not in extracted official pricing text* | *Not shown in extracted official text* | *Not shown* | Premium imaging + sleeve + Grader Notes |
| $999.00 | *Name not in extracted official pricing text* | *Not shown* | *Not shown* | Premium imaging + sleeve + Grader Notes |
| $1,999.00 | *Name not in extracted official pricing text* | *Not shown* | *Not shown* | Same |
| $2,999.00 | *Name not in extracted official pricing text* | *Not shown* | *Not shown* | Same |
| $4,999.00 | *Name not in extracted official pricing text* | *Not shown* | *Not shown* | Same |
| $9,999.00+ | Premium 10 (named in the official footnote) | $250,001 or higher† | *Not shown in the extracted row* | Premium imaging + sleeve + Grader Notes |

† Official footnote: “Premium 10 pricing starts at $9,999 for any item with Max Insured Value of $350,000 or less, and increases by $399 for each $10,000 (or fraction thereof) of Max Insured Value over $350,000.” Example given: $425,000 declared value → $13,191.00.

**Verdict-math caveats (official):**

- “Estimated Turnaround Times are estimates only and not guaranteed.”
- “As the collectibles industry continues to expand… PSA may decide to adjust pricing, services offered, and processing time…”
- **Value Bulk** (Collectors Club bulk, including TCG) **remains paused** as of the October 29, 2026 update.
- The per-card prices above are grading service fees only. **Return shipping, insurance, and supplies were not itemized on the pricing page extraction** and must be treated as **unverified extras** until confirmed on PSA’s shipping/FAQ pages. Using only the grading fee will understate cost.
- Pick the cheapest *open* tier whose **max insured value is at least the card’s expected value after grading** (typically the predicted PSA 9 or 10 value used in the verdict). If the expected PSA 10 value exceeds a tier’s cap, the fee must step up.

---

## 5. Source details (quotes, URLs, date checked)

All quotes were read from the linked pages on **2026-11-27** unless a page date is given.

### 5.1 Card Hedge API (additional source)

- **URLs:** [API services](https://ai.cardhedger.com/api-services), [Signup / plans](https://ai.cardhedger.com/signup), [API Terms](https://ai.cardhedger.com/api-terms) (effective November 14, 2026), [API home](https://api.cardhedger.com/)
- **Coverage / data type:** Official API-services page: “4.8M+ cards and 400 M+ indexed sales across sports cards and TCG, from baseball to Pokémon”; “Sold listings from eBay, Fanatics, Heritage Auctions, Goldin and more.” Example payload includes prices for `"PSA 10"`, `"PSA 9"`, and `"Raw"`. Data type is sold-comp-based values / fair values, not live asking prices.
- **Access:** Self-service developer plans (Starter, Pro, Plus) via an account and API key (`X-API-Key`). Enterprise is a separate agreement. Signup: “Choose from our flexible API plans starting at $49/month. All plans include full app access and a 7-day free trial.” Individual Starter vs Pro vs Plus *dollar* prices (above the “from $49/mo” floor) were **not listed** on the pages retrieved.
- **Rate limits** (API Terms §6): Starter 10 req/min and 5,000/day; Pro 100/min and 50,000/day; Plus 500/min and 200,000/day. Enterprise: “No standard request cap; limits are sized to your traffic.”
- **Terms:**

> “Self-service plans do not include a commercial license. ‘Commercial Use’ means making the API, or data obtained from it, available to anyone outside your organization as part of a product or service, whether paid or free. Examples include: displaying Card Hedge prices, sales, valuations or indexes to the users of your app…”  
> “You may build and test a commercial product on a self-service plan, but you must have an Enterprise agreement in place before you launch it to users.”  
> “cache or store API responses beyond what is reasonably needed to operate your permitted use and improve performance” is listed as a restriction.  
> “When access ends… You must stop calling the API and delete data obtained from it, except data you are required by law to keep.”  
> “You may state factually that your project uses the Card Hedge API.”  
> “the data includes information that originates from third parties, such as marketplaces, auction houses and grading companies… your use of them is subject to those owners’ rights and terms”

### 5.2 PriceCharting API

- **URLs:** [API docs](https://www.pricecharting.com/api-documentation), [Terms](https://www.pricecharting.com/page/terms-of-service), [Premium plans](https://www.pricecharting.com/pricecharting-pro), [Methodology](https://www.pricecharting.com/page/methodology)
- **Coverage / data type:** Methodology: “we track prices for video games, sports cards, trading cards, and strategy guides. We collect sold listing data from eBay and our own video game Marketplace and run this info through our proprietary algorithms to calculate the current market price.” Website grade display: Ungraded, Grade 7, 8, 9, 9.5, PSA 10, BGS 10. The API/CSV also expose grades 1–6 and CGC/SGC/TAG/ACE 10s (field map in the docs). “The API and CSV only support current item values in various grades and conditions. Historic prices and historic sales are not supported.” For cards, `loose-price` = ungraded, `graded-price` = grade 9, `manual-only-price` = PSA 10.
- **Access / cost / limits:** “API’s are a premium tool. You must have a paid subscription to access the API.” Legendary Sub **$49/month** includes “API Access to Price Data” and CSV downloads. Auth: 40-character token as `t`. “The API is limited to 1 call every second.” “CSV calls are limited to one every 10 minutes.” CSVs regenerate every 24 hours.
- **Terms (ToS, “Price Data Acceptable Use”):**

> “All Price Data on the site is sole property of PriceCharting.”  
> “Price data may be referenced on external websites provided that: PriceCharting is clearly cited as the source, and a visible hyperlink to PriceCharting is included on the external site”  
> “Price Data can be used for your Internal Business Purposes if you maintain a valid and current Legendary subscription. ‘Internal business purposes’ refers to usage by the subscriber and their authorized employees or contractors, strictly within the organization, and not for external display or redistribution.”  
> “Price Data cannot be used in any software, application, or system that is accessible to third parties, including customers, clients, or the general public, without express written permission. To request permission, contact brady@vgpc.com.”

- **API docs, “Usage & Attribution”:**

> “The API and CSV data are licensed for internal use only. Sharing our price data with a third party, or making it available within an application or service used by others, requires a commercial license and express written permission from us.”  
> “If you have approval to share our price data in your application via a Commercial Agreement, we’d prefer attribution of either a logo or text linkback to our specific product page.”  
> “Data can and should be cached/stored on your servers.”  
> “All data gathered from the API or CSV must be purged after your subscription has ended.”

### 5.3 SportsCardsPro API (same family)

- **URLs:** [API/CSV docs](https://www.sportscardspro.com/api-documentation), [Terms](https://www.sportscardspro.com/page/terms-of-service), [Premium](https://www.sportscardspro.com/sportscardspro-premium), [Methodology](https://www.sportscardspro.com/page/methodology)
- **Coverage / data type:** Sports cards. Same sold-listing → current-value methodology; same “no historic sales in the API/CSV” rule; same grade key names (`loose-price` ungraded, `graded-price` grade 9, `manual-only-price` PSA 10, plus BGS/CGC/SGC/TAG/ACE 10 fields).
- **Access / cost / limits:** Legendary **$49/month** (confirmed in the official premium-page HTML on 2026-11-27). Same 1 call/sec and CSV-every-10-minutes limits. Docs examples use `https://www.sportscardspro.com/api/product`; one paragraph in the same docs also says the base URL is `https://www.pricecharting.com` — treat the correct host as **unverified without a live call** (no live call was made).
- **Terms:** Substantively the same “Price Data Acceptable Use” clause as PriceCharting, including internal-only Legendary use, citation+link for website references, and:

> “Price Data cannot be used in any software, application, or system that is accessible to third parties… without express written permission. To request permission, contact brady@vgpc.com.”

API attribution/caching/purge language matches PriceCharting’s API docs.

### 5.4 eBay Browse API

- **URLs:** [Browse API](https://developer.ebay.com/api-docs/buy/api-browse.html), [Get started on a buying application](https://developer.ebay.com/develop/get-started/get-started-on-a-buying-application), [API License Agreement](https://developer.ebay.com/support/api-license-agreement), [Default API call limits](https://developer.ebay.com/develop/api/sell/api_call_limits)
- **Coverage / data type:** Keyword/category/EPID/GTIN search of **purchasable / active listings**. Asking prices, not sold comps. No built-in PSA grade guide.
- **Access:** eBay Developer account. Buy APIs “are intended for certain approved eBay partners.” Production use of restricted Buy APIs requires an **Application Growth Check**. “The Buy APIs listed above are intended for certain approved eBay partners based on their application. Acceptance of applications is based on the proposed business model, as well as a formal agreement…”
- **Cost:** No public per-call price. Default call-limits table **does not list Browse**; it footnotes: “Buy APIs require an additional license. See the API documentation for details.” A specific Browse daily cap is therefore **unpublished / unverified** on that table.
- **Terms (API License Agreement):**

> License / Authorized Use: “solely for the purpose of facilitating your own or Your Users’ use of eBay Services.”  
> “eBay Content displayed within your Application must be kept reasonably up to date. Displayed item listing information may not be more than six (6) hours older than information displayed on the eBay Site, and other eBay Content must be no more than twenty-four (24) hours older than content displayed on the eBay Site.”  
> Public Display: “When the eBay Content is no longer publicly available, you must delete it from your Application.” eBay Content in a Public Display “may not be co-mingled or combined with non-eBay Content.”  
> “You must have eBay’s express prior written permission to use or display eBay Content in any way that enables derivation of… Average selling price or gross merchandise sold for any eBay category.”  
> Prohibited: “Sell, rent, trade, distribute, lease (or otherwise commercialize), copy, store or modify eBay Content, other than for the purposes allowed by this API License Agreement.”  
> “eBay reserves the right to limit the number of periodic API calls you are allowed to make.”

### 5.5 eBay Marketplace Insights API

- **URLs:** [Marketplace Insights overview](https://developer.ebay.com/api-docs/buy/api-insights.html) (this URL 404’d when fetched directly on 2026-11-27; it remains cited from eBay’s buying-application page and search index — treat live doc location as **partially unverified**), [Buying application guide](https://developer.ebay.com/develop/get-started/get-started-on-a-buying-application), [API License Agreement](https://developer.ebay.com/support/api-license-agreement), [Application Growth Check](https://developer.ebay.com/grow/application-growth-check)
- **Coverage / data type:** Official description on the buying-application page: “Retrieve the sales history of items sold on eBay. (This is a Limited Release.)” Secondary copies of the Insights overview (from earlier public documentation) describe a 90-day sold-history search by keyword, ePID, GTIN, or category. That 90-day window should be re-confirmed on a live Insights doc before design work; the canonical overview URL 404’d on this check.
- **Access:** Limited Release. Not self-serve. Growth Check / partner approval. An eBay Partner Network questionnaire also states that access to Marketplace Insights “cannot be granted upon request.”
- **Cost / rate limits:** **Unpublished** on the public pages reviewed.
- **Terms:** Insights falls under “Restricted APIs” (“APIs that provide information about market trends, pricing strategies, sales volumes…”). Restricted API rules include:

> “Sell, share, assign, or otherwise transfer, or license or sublicense… the information from Restricted APIs to any third party who is not a mutual customer of you and eBay”  
> “Electronically distribute via API the Restricted APIs data (either in raw or aggregated form) or allow the Restricted APIs data (either in raw or aggregated form) to be downloaded in bulk.”  
> “Developer is permitted to use, modify, create derivative works of, publicly display and host, and distribute data outputs of the Restricted APIs Data during the Term to develop pricing tools, only upon receiving eBay’s express prior written consent.”

### 5.6 130point

- **URLs:** [Terms](https://www.130point.com/terms) (last updated 23 September 2026), [About](https://www.130point.com/about)
- **Coverage / data type:** About: “Search sold and live listings across major marketplaces in one place — eBay, Fanatics Collect, Goldin, MySlabs, Pristine Auctions, Heritage and more.” Sold comps + asking/live listings, manual search. Sports and TCG/collectibles.
- **API / cost:** No official public developer API on the pages reviewed. “Our pricing and search tools are free on the web.” Paid collection management is offered; **no official dollar amounts on the About page**.
- **Terms (Member obligations):**

> “you will not use the Services or the Platform in connection with any commercial endeavours except those that are specifically endorsed or approved by the management of 130 Point Pty Ltd”  
> “you acknowledge and agree that any automated use of the Platform or its Services is prohibited.”

### 5.7 Card Ladder

- **URLs:** [Terms](https://www.cardladder.com/terms) (last updated December 30, 2024), [Pricing](https://www.cardladder.com/pricing)
- **Coverage / data type:** Consumer price guide, “all-time sales history,” CL Value, population reports (Pro). Official pages reviewed did not publish a public API or a Pokémon vs sports coverage matrix.
- **Cost:** “As of February 01, 2025, the price for Card Ladder Pro will be $20/month or $200/year.” That is still the figure on the pricing page as of this check. 7-day free trial. No API price, because no public API was found.
- **Terms:**

> “You are permitted to use your Account, the Site and Content for your personal, non-commercial use only.”  
> “Except as expressly authorized in advance by LSI in writing, you agree not to reproduce, modify or create derivative works based on, rent, lease, loan, sell, distribute, publish, publicly perform or display… all or any part of the Site or Content.”  
> Rules of Conduct prohibit: “Populate a database by systematically downloading and storing Content and/or Site data.” and use of any “robot, spider… or other manual or automatic device to retrieve, index, ‘scrape,’ ‘data mine’…” without “express prior written consent.”

### 5.8 Market Movers (Sports Card Investor)

- **URLs:** [Home / plans](https://www.marketmoversapp.com/), [Terms of Use](https://www.marketmoversapp.com/terms-of-use) (last updated February 10, 2020)
- **Coverage / data type:** “Sports and Trading Card Platform.” “tens of millions of sales comps dating back to 2001.” Comps from “the Hobby’s leading online marketplaces,” updated daily. Consumer app, not an API.
- **Cost (official homepage HTML, 2026-11-27):** Starter **$9.99/month**, Premium **$24.99/month**, Unlimited **$49.99/month**. “Start Your Free Trial” / “Save 17% with our annual plans!” — annual dollar amounts were **not extracted** from the homepage.
- **Terms:**

> “If you are using our Market Movers data tool, you may take a single screenshot of our charts or data and repost it for non-commercial use, but no more than three (3) times per twenty-four (24) hours period, and provided that each reference and screenshot lists Sports Card Investor as the source and copyright owner.”  
> “Any other copying, distribution, storing, or transmission of any kind, or any commercial use of our Content, is prohibited without Sports Card Investor’s prior written permission.”  
> Prohibited: “Use any automated means, including, without limitation, agents, robots, scripts, or spiders, to access, monitor, copy or harvest data from any part of our sites.”

### 5.9 PSA APR and PSA Public API

- **URLs:** [Auction Prices Realized](https://www.psacard.com/auctionprices), [PSA Public API](https://www.psacard.com/publicapi), [Collectors User Agreement](https://app.collectors.com/collectorsuseragreement?b=psa) (last updated September 29, 2026)
- **Coverage / data type:** APR: “auction results for cards, tickets, packs, coins, and pins graded by PSA. These realized prices serve as crucial references for assessing the market value of these collectibles.” Public API: “Display Certification Details in Your Application” — cert / common PSA data, OAuth 2 password grant, JSON or XML. **No statement on the Public API page that APR prices are included.**
- **Access / cost:** APR is a logged-in website tool. Public API requires a PSA account and sign-in at the API portal; developer.collectors.com is a login wall. No public APR feed price.
- **Terms (Collectors User Agreement, which lists PSA as a Collectors Entity):**

> “We grant you a limited, revocable, non-transferrable, non-sublicensable, non-exclusive license to access and make informational, personal and non-commercial use of the Services and Content…”  
> “It is strictly prohibited to modify, transmit, distribute, reuse, repost, ‘frame’ or use the Content for public or commercial purposes… without written permission from an authorized representative of Collectors…”  
> Prohibited to “use any ‘deep-link’, ‘page-scrape’, ‘robot’, ‘spider’, or other automatic device… to: (1) retrieve, scrape, access, acquire, copy, or monitor any portion of the Services or Content…”

### 5.10 TCGplayer API

- **URLs:** [Getting started](https://docs.tcgplayer.com/docs/getting-started), [API Terms](https://help.tcgplayer.com/hc/en-us/articles/360061115874-TCGplayer-API-Terms-Conditions) (updated June 8, 2022)
- **Coverage / data type:** TCG catalog and marketplace pricing (docs show categories including Pokémon). Asking / market prices, not sports, not a PSA grade ladder.
- **Access / cost:** Getting started, checked 2026-11-27:

> “We are no longer granting new API access at this time. Existing users must adhere to the terms of service that govern the use of our API, including, but not limited to important restrictions and attributions required by you.”

No published API fee (and no path for new developers).

- **Terms (still relevant if access is ever reopened):**

> License is “solely for the purpose explicitly pre-approved by TCGplayer in writing as part of your application.”  
> Restricted: “Distribute TCG Content or otherwise make it available to your end users or third parties… for commercial or competitive purposes.”  
> “Sell, rent, trade, distribute, lease (or otherwise commercialize), copy, store or modify content or information (including pricing information) from the Site, other than for the purposes allowed by these API Terms.”  
> Attribution: “This product uses TCGplayer data but is not endorsed or certified by TCGplayer.”

### 5.11 Pokémon TCG API (pokemontcg.io)

- **URLs:** [Docs](https://docs.pokemontcg.io/), [Rate limits](https://docs.pokemontcg.io/getting-started/rate-limits), [Get a card](https://docs.pokemontcg.io/api-reference/cards/get-card/), [Terms](https://dev.pokemontcg.io/terms)
- **Coverage / data type:** Pokémon card catalog. Official get-card sample includes a `tcgplayer` price object with `url`, `updatedAt`, and points including `mid`, `high`, `market`, and `directLow`. These are TCGPlayer-style listing/market figures, **not sold comps and not PSA grades**. A full official `cardmarket` field list was **not fully visible** in the retrieved sample (truncated page) and is marked **unverified** here.
- **Access / cost / limits:** Free; key optional. Without a key: 1,000 requests/day and a maximum of 30/minute. With a key: “By default, requests are limited to 20,000/day.” Higher limits by contacting the maintainer. No published paid tier. “By donating to this API via Patreon or Kofi, you can help ensure that the server performance will meet your application needs.”
- **Terms:**

> “One API Key per person and one API Key per team/company.”  
> “Price data is for informational purposes only. The Pokémon TCG API may include information about the price of third-party products or cards. Absolutely no guarantees are made for this information. See stores for final prices.”  
> Terms do **not** expressly grant (or deny) commercial redisplay of those third-party prices. Treat commercial redisplay as **not expressly licensed**.

### 5.12 Collectr

- **URLs:** [API Terms](https://getcollectr.com/api-terms-and-conditions.html) (last updated March 19, 2024), API portal [https://getcollectr.com/api](https://getcollectr.com/api) (403 at fetch time)
- **Coverage / cost / limits:** API Terms describe “retrieving product information on collectibles.” Official coverage (Pokémon vs sports, raw vs graded) and API prices / rate limits were **not published on the pages successfully retrieved**.
- **Access:** “please register for an account at http://getcollectr.com/api.” “Collectr has sole discretion to grant or deny any request for API access.”
- **Terms:**

> License: “solely for the purpose of retrieving product information on collectibles and integrating this information within your service or application, in accordance with the documentation provided by Collectr.”  
> “The API is provided solely for the purpose of (a) personal use or (b) promoting and facilitating access to and use of the Site or App.”  
> Restricted: “Sell, rent, trade, distribute, lease (or otherwise commercialize), copy, store or modify content or information (including pricing information) from the Site or App, other than for the purposes allowed by these API Terms.”  
> Also barred: competing products; scraping the site other than via the API.  
> Attribution: “All services which utilize or access the API shall display the following notice prominently… ‘Powered by Collectr.’”

### 5.13 Alt

- **URLs checked:** [https://alt.xyz/terms](https://alt.xyz/terms), [https://alt.xyz/terms-of-use](https://alt.xyz/terms-of-use) (help-center references also point at https://alt.xyz/terms)
- **Finding:** Both terms URLs returned a JavaScript app shell, not readable terms text. No official public developer API or data-license page was found. Marketplace positioning is graded sports cards. **Terms, API availability, rates, and commercial-use rules are unverified.** Do not scrape. A written license would be required before any use in TenCheck.

### 5.14 Goldin auction results

- **URL:** [User Agreement](https://goldin.co/useragreement)
- **Coverage / API / cost:** High-end collectibles auctions, including cards. No official public results API or feed price found.
- **Terms:** In connection with using the Services, you will not:

> “use any robot, spider, scraper, data mining tools, data gathering and extraction tools, or other automated means to access our Services for any purposes, except with the prior express permission of Goldin;”  
> “commercialize any Goldin application or any information, data, or software associated with such application, except with the prior express permission of Goldin.”

### 5.15 Fanatics Collect (formerly PWCC)

- **URL:** [Terms of Use](https://support.fanaticscollect.com/en_us/terms-of-use-r11C70QTge) (page heading: last updated September 4, 2026)
- **Coverage / API / cost:** Auction platform for trading cards (PWCC’s successor). No official public results API or feed price found.
- **Terms:**

> 3.5 “use any manual or automated software, devices or other processes (including but not limited to spiders, robots, scrapers, crawlers, avatars, data mining tools or the like) to ‘scrape’ or download data from any portion of the Platform and/or Services;”  
> 3.6 “access the Platform and/or Services to build a similar or competitive digital property, platform, application or service;”  
> 11.3.3 “systematically retrieve data or other content from the Platform to create or compile, directly or indirectly, a collection, compilation, database, or directory;”

Rights to use the platform are described as personal and non-assignable.

### 5.16 Cardmarket (EU)

- **URLs:** [API help](https://help.cardmarket.com/en/cardmarket-api), [Auth / app types](https://apiv2.cardmarket.com/ws/documentation/API:Auth_Overview), [Response codes / limits](https://apiv2.cardmarket.com/ws/documentation/API_2.0:Response_Codes)
- **Coverage / data type:** EU TCG marketplace (Pokémon and other TCGs). Seller asking / marketplace prices, not sports, not PSA grades.
- **Access (help page):** “Currently, we are not accepting applications for access to the Cardmarket API.” Existing users may not share credentials with third-party stock-sync software.
- **Docs, if access is later reopened:** “API applications and access are restricted to professional sellers and subject to a manual approval process at this moment.” Dedicated App = own account only; “We explicitely do not allow, that Dedicated App users constantly only request the public Marketplace resources (products, articles, prices, etc.) on consecutive days…” 3rd Party App: “Only users with a commercial account can apply… These apps needs to be verified by us.”
- **Rate limits** (official response-codes page; daily reset at midnight CET/CEST): Dedicated App private 5,000; commercial 100,000; powerseller 1,000,000. “Widget and 3rd-Party Apps don’t have any request limits.” 429 when exceeded.
- **Cost:** No public API fee found. The General Terms page (which third-party summaries say requires written agreement to *display* prices) **could not be retrieved** (Cloudflare block). That GTC clause is **unverified** in this memo.

---

## 6. Items left unverified

- Card Hedge Starter/Pro/Plus list prices above the “from $49/mo” floor; Enterprise commercial-license price.
- Whether a single PriceCharting or SportsCardsPro Legendary subscription (or token) covers both sites.
- PriceCharting / SportsCardsPro commercial-license pricing.
- eBay Browse and Marketplace Insights default call limits and any API fees.
- Live URL and 90-day window text for Marketplace Insights (overview URL 404’d on fetch).
- 130point collection-plan dollar prices (not on the About page).
- Market Movers annual plan dollar amounts.
- Official names, max insured values, and ETAs for PSA tiers priced $199 and above, except the Premium 10 footnote (names were not in the extracted official pricing-page text).
- PSA return-shipping / insurance / supply add-ons.
- Collectr official catalog scope, API price, and rate limits (API portal 403).
- Alt terms, API, and pricing (JS shell only).
- Full official `cardmarket` price-field list on pokemontcg.io.
- Cardmarket General Terms clause on displaying prices (page blocked).
- Whether Collectors/PSA would ever license APR as a feed (no public offer found).

Third-party blogs and unofficial “scraper APIs” were not used as sources for prices or legal rights.

---

## 7. Practical note for the verdict formula

Once a licensed price source is in place:

`expected_upside ≈ (predicted_grade_value − raw_value) − applicable_PSA_tier_fee − (unverified shipping/insurance)`

Use the cheapest **open** PSA tier whose max insured value is ≥ the expected graded value. Re-read [PSA grading prices](https://www.psacard.com/services/grading-prices) at implementation time; PSA states that prices and turnaround can change without a long notice period.
