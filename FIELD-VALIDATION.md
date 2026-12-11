# Field validation checklist

Use fictional records and test images on an isolated demo instance. Record the reviewer, browser, device, build, and actual result for each scenario.

| Scenario | Steps | Expected result |
| --- | --- | --- |
| Clean browser | Open the demo in a private window. Repeat in a second private browser context. | The interface starts in English. Browser preferences and read indicators are independent. Both contexts can see server-side submissions. |
| Guided Tour | Open the tour and advance through all five steps. Switch to Portuguese, repeat, and switch back to English. | Titles, instructions, controls, feedback and accessibility labels follow the selected language. |
| Classic Match | Open [case RL-1042](http://127.0.0.1:18878/dashboard?lang=en#conform?case=RL-1042). Compare NI-028 and NI-031, inspect Cypher, save an Under review decision, and reload. | Evidence is visible, the conflicting lead is blocked from referral, and the decision survives a reload. |
| School and supplies | Load the school base in Field Data and apply each update package separately. Open Notifications and filter to Supply. | The initial school scenario has six candidates. Each update adds a new supply alert in a fresh database. Loading the same supplies separately does not duplicate them. |
| Rescue and Map | Load the fictional rescue via Guided Tour, then open a Map notice and inspect the location details. | The georeferenced report and search have notices. Opening the Map notice marks it read. |
| Manual photo upload | Register a fictional missing person with JPEG, repeat with PNG, then try without a photo and with an invalid file. Open the saved search in Match. | Valid attachments appear in the portrait. The profile shows initials without a photo. An invalid file shows a validation message. |
| Fresh round | Stop the isolated demo instance, then use a new database and attachment directory. | School packages can be applied again. The previous round's data is preserved. |

## Start a fresh round on Windows

From the repository root, after stopping the previous test instance:

```powershell
$round = Join-Path $env:TEMP ('relife-qa-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $round -ErrorAction Stop | Out-Null
$env:RELIFE_DATABASE_PATH = Join-Path $round 'relife-demo.rl'
$env:RELIFE_ATTACHMENTS_PATH = Join-Path $round 'attachments'
$env:RELIFE_BASE_DATASET_ENABLED = 'false'
$env:RELIFE_SCHOOL_DEMO_ENABLED = 'true'
python -m uvicorn backend.main:app --host 127.0.0.1 --port 18878
```

Open [Field Data](http://127.0.0.1:18878/import?lang=en). A new private window on the same server still sees the current database. Restarting with the paths above gives a new round.

For a field-team session, ask one participant to submit a report and a second participant to find its lead and explain the next action. Record where assistance was needed and whether they distinguished a lead from a confirmed identification.
