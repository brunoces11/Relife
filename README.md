# RELIFE · Match review build

This local review build extends the original RELIFE dashboard from commit `7cac26c`. Open **Match** to review operational searches. The [demonstration](http://127.0.0.1:18878/dashboard#conform?demo=1) uses sample records and keeps its review history in the current browser.

## Start the integrated application

The application initializes the synthetic school base from `datasets/school-match.json` once per database, preserving existing records. A persistent completion marker prevents repeated imports; interrupted imports can resume without duplicating records. The base contains fictional people, reports, georeferenced locations, actions and review decisions. Disable automatic initialization with `RELIFE_BASE_DATASET_ENABLED=false` when a database must not contain demonstration data. A database containing the older school demonstration load is rejected until it is migrated, to prevent duplicates.

Place synthetic PNG portraits in the root `images/` directory using the `image_filename` from each school dataset person, for example `p01_maria.png`. The Match and person profile display the portrait when available and use initials otherwise. Include the images in version control and rebuild the container when distributing new portraits.

The shared database at `data/base-compartilhada/graph/relife.rl` is versioned with the project and used by default when `RELIFE_DATABASE_PATH` is not set. New branches based on a commit containing this file receive its saved records and identifiers. Commit and push database changes to share them; existing branches need to merge or update from that commit. A configured `RELIFE_DATABASE_PATH` overrides this default. The server's persistent database remains separate and is not overwritten on deploy.


Use Python 3.14 from the repository root. The review archive includes the built Match assets. To rebuild them, run the commands under [Develop Match](#develop-match).

The integrated local application uses **http://127.0.0.1:18878/** by default. Before starting it, identify any existing process associated with this checkout and its listening port; reuse that instance. For a new instance only, if another service occupies port 18878, use **http://127.0.0.1:18879/** by changing `--port` below to `18879`. If both ports are occupied, resolve the conflict instead of silently selecting another port. Bind only to `127.0.0.1` locally. Existing instances keep their actual port when updated. See [AGENTS.md](AGENTS.md) for process discovery and the required sequence: validate, commit and push, then update and verify the running application.

```bash
python -m pip install -r requirements.txt
```

On macOS or Linux:

```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 18878
```

In PowerShell:

```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 18878
```

Open [RELIFE → Match](http://127.0.0.1:18878/dashboard#conform) for operational searches or [RELIFE → Demonstration](http://127.0.0.1:18878/dashboard#conform?demo=1) for sample records. For a quick offline walkthrough, serve the bundled exercise directly with `python -m http.server 4173 --directory conform/dist` and open [the standalone exercise](http://localhost:4173/#conform).

The application imports its dashboard examples, Match demonstration, statistics and school exercise definitions into the configured Relate file. School packages apply in Field Data and persist exercise-only updates. Set `RELIFE_SCHOOL_DEMO_ENABLED=false` to hide that exercise. Browser reviews migrate to the server under a key retained by the same browser. Reviews requiring manual repair stay in browser storage.

The runtime no longer seeds the operational graph on a fresh start. Installations that explicitly use the legacy operational simulation can opt in with `RELIFE_BASE_DATASET_ENABLED=true`. Existing records and revisions are preserved. Before upgrading an existing database, back it up together with its attachments using the offline maintenance procedure and verify a restore in a new directory.

The seed command accepts `--dataset conform` (the default) or `--dataset graph-operations`. The latter loads five fictional people, explicit sourced actions, a confirmed arrival, an open transfer, and reviewed closures for the operational Graph queries. Both datasets are marked synthetic and are seeded only into the dedicated `relife-demo.rl` database. For example, in PowerShell:

```powershell
python -m scripts.seed_demo --database data\relife-demo.rl --dataset graph-operations
$env:RELIFE_DATABASE_PATH = Join-Path (Get-Location) 'data\relife-demo.rl'
python -m uvicorn backend.main:app --host 127.0.0.1 --port 18878
```

Never point the seed command at a live operational database. It refuses database filenames other than `relife-demo.rl`.

## Introduction

Open [How it works](http://127.0.0.1:18878/dashboard#intro) from the left menu for the suggested team roles, the workflow from report to decision, and the graph terminology. The guide is available in English and Portuguese. Its example opens RL-1055 directly in Match.

## Operational Match

Open the Match tab to choose an active missing-person report. The [demonstration](http://127.0.0.1:18878/dashboard#conform?demo=1) remains available as a separate exercise. The operational search excludes the selected person and people loaded by the built-in demo seeders. The filters also work with Auto Mode off. Auto Mode uses comparison points, showing which observations agree, differ or are absent. Two categories of supporting evidence or a previously confirmed link qualify a lead for automatic inclusion. The locations are reported observations, and do not indicate where a person is now.

| Data | Storage |
| --- | --- |
| Name, name revisions and stated or estimated age | Person and revision records in Relate |
| Sex, gender, hair, eyes, glasses, measurements, build and clothing | Timestamped field records in Relate, with their source and correction links. Height uses centimetres and weight uses kilograms. |
| Location | Related field record and place in Relate |
| Apply Match, contestation and reversal | PersonMatch, search closure and decision history in Relate. The operator identity follows the application's existing declared-operator model. |
| Operational filters, candidate selection and the Ask AI tag | Page memory. The tag includes information from the current results page when sending a message. Chat history uses the existing browser storage. |
| Demonstration reviews | Separate browser-based exercise and local review history |

**Missing Persons** counts distinct people with an active search. **People Located** counts distinct searched people with a currently confirmed Match. Review the relevant searches and their link history on the Match tab. Reversing the decision can reopen the associated search, and both person records retain their identifiers.

## Two-minute hackathon walkthrough

The **Dashboard** includes a data assistant with suggested questions about missing-person reports, field records, registered locations, and forensic referrals. It computes answers from the local exercise records and explicitly does not use a generative AI model. The **Local map** overlays selectable report locations and record summaries on the schematic map; markers represent locations stated in reports, not confirmed current positions.

The operational **Graph** tab also provides ten read-only, parameterized Cypher questions for counts, unidentified people, active situations, reports and sources, actions awaiting review, transfer arrival, person timelines, and review decisions. The backend executes only this allowlisted catalog against the local Relate database, applies the same deterministic situation rules as the API, and caps list results at 50. It does not accept model-generated or user-supplied Cypher. Graph-tab chat requests are rejected and graph data stays local. On other tabs, chat sends the current screen context—including visible records, filters, and indicators—to OpenAI so the assistant can answer questions about the displayed data. The 22 static Dashboard examples are served from JSON and are not written into the operational graph.

**ADD → Supply** opens a lightweight inventory form for recording an item, quantity, unit, and storage location. Entries are stored in the local Relate database and can be viewed in the same dialog; this MVP records stock entries but does not yet track receipts, distributions, or stock movements. Supply stays within the existing navigation and does not add a top-level tab.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:20 | Match, case RL-1042 | “A family knows who is missing. A shelter knows who arrived. Their records each hold part of the picture.” |
| 0:20–0:45 | Evidence graph and operations map | “Relate connects the family report, a green backpack, an age range, and a recorded transfer from rescue to shelter.” |
| 0:45–1:10 | NI-028 and the Cypher query | “Here are the two sources and their photographs. The query returns the shared evidence behind the lead, and the team can inspect each signal.” |
| 1:10–1:35 | NI-031, then Record decision | “This case also has an apparent match, but the wristband is inconsistent. Match blocks referral and asks the reviewer to obtain the original record.” |
| 1:35–2:00 | Review history | “The team leaves an auditable decision and a concrete next check.” |

The seeded exercise has 20 missing-person reports, 24 field records (including 3 forensic records), 8 georeferenced sites and 3 transfer routes. The original **Tabular data** and **Graph** views read the seeded local database. The **Match** exercise uses the same scenario data and a separate in-browser graph. The seed can be run again against the demo database without duplicating submissions.

- **RL-1046** shows how a shared scarf can lead to two records, one blocked by a conflicting intake time.
- **RL-1048** shows evidence connecting a rescue post to a second shelter.
- **RL-1049** shows a transfer-destination conflict, and **RL-1052** shows the forensic pathway.
- **RL-1045** and **RL-1056** show cases without leads. RL-1056 retains an uncorroborated clue about a helmet.
- **RL-1054** has two plausible leads. A distinctive sleeve repair gives one more support than the shared raincoat alone.
- **RL-1055** contrasts a stronger lead supported by the evacuation manifest with a blocked lead whose equipment serial number differs.
- **RL-1057** shows why a field sighting and a forensic referral need review through different channels.

## Developer handoff

- `index_v23.html` and `app_v23.js` connect the guide and exercise to the existing dashboard. The original logo, tagline, dashboard, graph, import page, and tabular views remain in place.
- The dashboard assistant and interactive local map read `/api/map-records`; assistant answers are deterministic counts from the exercise data, and map markers are reported locations rather than live tracking.
- `conform/src/engine.js` builds the graph and queries shared signals through Relate by Neo4j 1.5.0, embedded as WebAssembly. `conform/src/demo-data.json` supplies the same exercise records to the browser and local database seeder.
- `conform/src/engine_v59.js` adds versioned synthetic `Person` and `Action` nodes, uses the domain's supported action types, and links discharge actions to care episodes with `DISCHARGES_FROM`; `operations_v59.js` supplies 100 profiles and the action records queried by the STATS table and its drill-down.
- `datasets/graph-operations.json` supplies an additional explicitly synthetic offline dataset with structured action/decision history; `scripts.seed_demo` imports it idempotently into the dedicated demo database.
- The main Graph query catalog is local and deterministic. It is not an LLM-generated Cypher agent; the separate Match exercise performs synthetic evidence ranking in its browser-local graph.
- The Match exercise uses AntV G6 to display relationships and Leaflet to draw a search-area polygon, markers, and a transfer route. Geographic coordinates use WGS 84. The basemap and operational points are schematic exercise data.
- `index_v58.html` presents Match as a selected search profile beside a filterable candidate-record gallery. Its filters use the available synthetic graph results; evidence comparison and review decisions remain available for the selected record.
- `index_v59.html` adds Maria Julia's synthetic profile and reference portrait, plus STATS KPIs whose counts and drill-down records are queried from the browser-local Relate graph. The generated totals are explicit exercise data; death reports are unverified, and location reports do not establish identity.
- The deterministic triage rules rank and explain leads, flag contradictions, and suggest what to verify next. Review events are written as `REVIEWED` relations in Relate and reconstructed from browser storage when the page reloads.
- The exercise contains synthetic records and two synthetic images of a personal item. The Maria Julia example uses the portrait supplied in the visual reference and labels the case and exercise data as synthetic. The forensic track keeps post-mortem imagery out of the demonstration and models referral to specialists. Formal identification belongs to the responsible authority. Field deployment would require protected records, institutional audit, and validation on authorized exercises.

### Develop Match

```bash
cd conform
npm ci
npm run build
npm test
```

Use Node.js 22 or later. Rebuild before restarting the integrated application if the output folder was absent at startup.

### Method references

- [Relate in the browser](https://relatedb.ai/docs/guides/embed/browser/)
- [AntV G6 examples](https://g6.antv.antgroup.com/en/examples/)
- [Leaflet](https://leafletjs.com/reference.html)
- [Disaster victim identification and reconciliation](https://www.interpol.int/How-we-work/Forensics/Disaster-Victim-Identification-DVI)

## Relife operational graph

The operational API keeps reports (`Record`), structured actions (`Action`), and review decisions (`ActionDecision`) as distinct graph nodes. Actions retain their source, event and receipt times, recording operator, and any known performer, companions, person, records, or locations. Decisions are appended with an expected revision, so a later review does not erase the decision history.

Person situations are deterministic projections of structured actions and identification data; free-text reports are not parsed to infer events. Only a confirmed closing action closes its related situation. Location mentions entered with a report remain contextual, while explicitly catalogued locations can be reused by later reports and actions. A recorded location is not presented as a person's current position.

The schema upgrade is additive and does not reinterpret legacy reports as actions. Focused API and graph tests run with `python -m pytest tests/test_actions.py tests/test_backend.py tests/test_phase09.py`.
