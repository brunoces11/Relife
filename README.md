# RELIFE

RELIFE helps search, rescue and shelter teams compare missing-person reports with field observations after a disaster. An intake worker may know who arrived at a shelter while a family knows what the missing person was wearing. RELIFE brings those records together, shows the supporting and conflicting evidence, and lets an operator record what to verify next.

## Start here

From the repository root, using Python 3.14:

```shell
python -m pip install -r requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 18878
```

Open [case RL-1042](http://127.0.0.1:18878/dashboard?lang=en#conform?case=RL-1042). The installed application opens its embedded **Relate** database and loads the versioned fictional exercise definitions. The dashboard uses the bundled database by default. This walkthrough works with the bundled database or a new writable `.rl` file configured through `RELIFE_DATABASE_PATH`. No API key, external graph server, JavaScript build or download of additional demo data is needed after installing the Python dependencies. Open [readiness](http://127.0.0.1:18878/ready) to check that the server and database are ready.

### Two-minute judging walkthrough

| Time | In the app | What to verify |
| --- | --- | --- |
| 0:00–0:25 | Open [RL-1042](http://127.0.0.1:18878/dashboard?lang=en#conform?case=RL-1042). Select **NI-028**. | Compare the family report with the field record. Inspect the evidence and the source of each observation. |
| 0:25–0:55 | Open **Cypher** in Match. | Follow the two relationships: the missing-person case reports a clue, and the candidate record observes the same clue. Both relationships are stored in Relate. |
| 0:55–1:25 | Compare **NI-031**. If hidden, choose **Any status** and turn off **Auto Mode**. | The conflicting evidence stays visible. The conflicting lead cannot be advanced for referral. |
| 1:25–2:00 | Select **NI-028**, open the review form, choose **Under review** (or its Portuguese equivalent), enter a reason and save. Reload the page in the same browser and select **NI-028** again. | The saved review appears on the record. The decision stays associated with the case and candidate. |

The exercise contains fictional people, reports and images. A candidate is a lead for human review. Formal identification belongs to the responsible authority. Use the demo to evaluate the workflow before any field trial.

### Optional paths

- **School exercise.** Open [Field Data](http://127.0.0.1:18878/import?lang=en), use the school base load button if the base has not yet been applied to this database, and open [Maria Julia, RL-2001](http://127.0.0.1:18878/dashboard?lang=en#conform?case=RL-2001). The initial school package returns six candidates. Additional packages add evidence or records and can change the ranking.
- **Operational graph.** With the bundled database, open [Graph](http://127.0.0.1:18878/dashboard?lang=en#grafo). Use **Which reports mention a specific location?**, **What is the history of a person?**, or **Which transfers have no confirmed arrival?** from the query catalog. For a fresh operational demonstration database, seed the separate graph scenario before starting the server, as shown below.
- **Operational Match.** Open [Match](http://127.0.0.1:18878/dashboard?lang=en#conform), choose an active search, and inspect the comparison. In [Field Data](http://127.0.0.1:18878/import?lang=en), a new missing-person report with fictional details creates an active search.

## How it uses Relate

- **Mode:** persistent single file.
- **Why:** the database ships with the repository, works with the embedded library, and preserves graph relationships and review history across restarts.
- **Where the data lives:** [`data/base-compartilhada/graph/relife.rl`](data/base-compartilhada/graph/relife.rl). Set `RELIFE_DATABASE_PATH` to an absolute writable `.rl` path to use a separate database.
- **What the graph models:** people, field reports, observations, locations, actions, evidence, and operator review decisions.

| Question | Connected context |
| --- | --- |
| Which records share a clue with the missing-person report? | The classic demo executes a parameterized Relate traversal from case to reported evidence to the records that observe it. The service sorts the resulting records by signed evidence weights and flags contradictions. |
| Where did a report come from, and what happened afterward? | Operational queries follow `HAS_RECORD`, `AT_LOCATION`, `CONCERNS`, and action relationships. A transfer has a planned destination. A linked arrival event records a separate confirmation. |
| What did an operator decide? | Operational Match links a candidate and an active search through a `PersonMatch` and keeps the associated closure and decision history. Contesting or reversing a match preserves both person records and the earlier decisions. |

The classic Match query in [backend/demo_store.py](backend/demo_store.py) uses the relationship path:

```cypher
MATCH (c:RelifeDemoCase)-[:DEMO_REPORTS]->(e:RelifeDemoEvidence)
      <-[:DEMO_OBSERVES]-(r:RelifeDemoRecord)
```

The running query scopes all three nodes to the exercise dataset and version. The school exercise projects the evidence graph from applied packages stored in Relate. Operational Match compares observations loaded from Relate using deterministic scoring rules. The score orders candidates for review. The Graph view offers a fixed catalog of read-only queries.

## Separate graph exercise database

Run the seed against the dedicated fictional database while the application is stopped. In macOS or Linux:

```sh
python -m scripts.seed_demo --database data/relife-demo.rl --dataset graph-operations
RELIFE_DATABASE_PATH="$(pwd)/data/relife-demo.rl" python -m uvicorn backend.main:app --host 127.0.0.1 --port 18878
```

In PowerShell:

```powershell
python -m scripts.seed_demo --database data\relife-demo.rl --dataset graph-operations
$env:RELIFE_DATABASE_PATH = Join-Path (Get-Location) 'data\relife-demo.rl'
python -m uvicorn backend.main:app --host 127.0.0.1 --port 18878
```

A fresh database has the classic Match demo after startup. Load the optional school packages in **Field Data**. The graph seed adds fictional operational reports and actions. Use the maintenance backup procedure for existing data and attachments before upgrading an operational installation.

## Development

Run the Python checks with `python -m pip install -r requirements-dev.txt` and `python -m pytest -q`. The repository includes the built Match assets. To rebuild with Node.js 22 or later, run `npm ci`, `npm run build` and `npm test` inside `conform/`.

The core workflow runs against the local database after dependencies are installed. Optional chat and external map services require their own configuration. Demo reviews are stored in Relate using a browser-held review key. Use the same browser to return to a saved review.

Para repetir os testes em dois contextos de navegador e com dados novos, consulte o [checklist de validação em campo](FIELD-VALIDATION.md).


## Tools and AI disclosure

- **Relate by Neo4j** is embedded through the Python library. The application uses stored nodes and relationships, parameterized Cypher and a persistent file.
- **FastAPI and Uvicorn** serve the application. **AntV G6** renders graph views and **Leaflet** supports map views.
- **AI-assisted development:** ChatGPT/Codex assisted with implementation, documentation, debugging and test preparation.
- **Optional AI assistant:** OpenAI Responses API, configured with `OPENAI_API_KEY` and `OPENAI_CHAT_MODEL` in the environment or local `.env`. The application defaults to `gpt-6-luna`. Use a model available to your OpenAI account. The Match shortlist and graph queries run with local data and rules.
- **Optional Google Maps:** configure `RELIFE_GOOGLE_MAPS_API_KEY` for Google Maps features. The local demo can be reviewed with the included map assets.
