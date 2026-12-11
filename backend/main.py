from contextlib import asynccontextmanager
from datetime import datetime
import hashlib
import json
import re
from pathlib import Path
from uuid import UUID

import anyio
from fastapi import FastAPI, HTTPException, Query, Request
from typing import Literal
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from backend.config import Settings
from backend.contracts import (ActionDecisionInput, ActionType, CorrectPerson,
                               ExistingPersonRecord, IdentifyPerson, LocationInput, MapAnchorBatch, MapAnchorInput,
                               OperatorCreate, PersonActionInput, SituationCode, SubmissionKey, SupplyInput,
                               parse_submission_payload, submission_fingerprint, submission_payload)
from backend import attachments, base_dataset, chat, demo_store, graph_queries, interaction, person_match, repository, school_demo
from backend.storage import Storage


ROOT = Path(__file__).resolve().parent.parent
ASSETS = {
    "/index_v119.html": "index_v119.html",
    "/app_v119.js": "app_v119.js",
    "/interaction_v119.js": "interaction_v119.js",
    "/match/operational_v119.js": "match/operational_v119.js",
    "/i18n/relife-i18n_v16.js": "i18n/relife-i18n_v16.js",
    "/landing/index_v16.html": "landing/index_v16.html",
    "/index_v120.html": "index_v120.html",
    "/i18n/relife-i18n_v15.js": "i18n/relife-i18n_v15.js",
    "/landing/index_v15.html": "landing/index_v15.html",
    "/index_v118.html": "index_v118.html",
    "/app_v118.js": "app_v118.js",
    "/index_v117.html": "index_v117.html",
    "/maps/demo_v117.js": "maps/demo_v117.js",
    "/graph/graph_v117.js": "graph/graph_v117.js",
    "/app_v117.js": "app_v117.js",
    "/chat-sidebar/chat-sidebar_v117.js": "chat-sidebar/chat-sidebar_v117.js",
    "/i18n/relife-i18n.js": "i18n/relife-i18n.js",
    "/i18n/relife-dictionary.js": "i18n/relife-dictionary.js",
    "/index_v112.html": "index_v112.html",
    "/maps/demo_v112.js": "maps/demo_v112.js",
    "/index_v116.html": "index_v116.html",
    "/maps/demo_v116.js": "maps/demo_v116.js",
    "/index_v115.html": "index_v115.html",
    "/maps/demo_v115.js": "maps/demo_v115.js",
    "/index_v114.html": "index_v114.html",
    "/app_v114.js": "app_v114.js",
    "/index_v113.html": "index_v113.html",
    "/people-dashboard/overview_v113.js": "people-dashboard/overview_v113.js",
    "/index_v111.html": "index_v111.html",
    "/app_v111.js": "app_v111.js",
    "/match/operational_v111.js": "match/operational_v111.js",
    "/interaction_v111.js": "interaction_v111.js",
    "/tabular/tabular_v110.js": "tabular/tabular_v110.js",
    "/interaction_v110.js": "interaction_v110.js",
    "/people-dashboard/people_v110.js": "people-dashboard/people_v110.js",
    "/people-dashboard/overview_v110.js": "people-dashboard/overview_v110.js",
    "/export/export_v110.js": "export/export_v110.js",
    "/landing/index_v13.html": "landing/index_v13.html",
    "/landing/index_v14.html": "landing/index_v14.html",
    "/i18n/relife-dictionary_v13.js": "i18n/relife-dictionary_v13.js",
    "/i18n/relife-i18n_v13.js": "i18n/relife-i18n_v13.js",
    "/landing/index_v12.html": "landing/index_v12.html",
    "/landing2/index_v1.html": "landing2/index_v1.html",
    "/landing3/index_v1.html": "landing3/index_v1.html",
    "/landing3/index_v2.html": "landing3/index_v2.html",
    "/landing3/index_v3.html": "landing3/index_v3.html",
    "/landing3/index_v4.html": "landing3/index_v4.html",
    "/landing3/index_v5.html": "landing3/index_v5.html",
    "/landing3/index_v6.html": "landing3/index_v6.html",
    "/landing3/index_v7.html": "landing3/index_v7.html",
    "/landing3/index_v10.html": "landing3/index_v10.html",
    "/landing3/index_v11.html": "landing3/index_v11.html",
    "/landing3/index_v12.html": "landing3/index_v12.html",
    "/landing3/index_v13.html": "landing3/index_v13.html",
    "/landing3/index_v14.html": "landing3/index_v14.html",
    "/landing3/index_v16.html": "landing3/index_v16.html",
    "/landing3/index_v15.html": "landing3/index_v15.html",
    "/landing3/middle-network-v13.svg": "landing3/middle-network-v13.svg",
    "/landing3/middle-network-v15.svg": "landing3/middle-network-v15.svg",
    "/landing3/index_v9.html": "landing3/index_v9.html",
    "/landing3/index_v8.html": "landing3/index_v8.html",
    "/index_v110.html": "index_v110.html",
    "/app_v110.js": "app_v110.js",
    "/match/operational_v110.js": "match/operational_v110.js",
    "/maps/demo_v106.js": "maps/demo_v106.js",
    "/graph/graph_v105.js": "graph/graph_v105.js",
    "/maps/details_v105.css": "maps/details_v105.css",
    "/interaction_v105.js": "interaction_v105.js",
    "/import-assets/quick-v13.js": "import-page/quick-v13.js",
    "/index_v109.html": "index_v109.html",
    "/app_v109.js": "app_v109.js",
    "/index_v108.html": "index_v108.html",
    "/app_v108.js": "app_v108.js",
    "/index_v107.html": "index_v107.html",
    "/index_v106.html": "index_v106.html",
    "/index_v105.html": "index_v105.html",
    "/app_v105.js": "app_v105.js",
    "/match/operational_v105.js": "match/operational_v105.js",
    "/index_v104.html": "index_v104.html",
    "/app_v104.js": "app_v104.js",
    "/interaction_v104.js": "interaction_v104.js",
    "/interaction_v104.css": "interaction_v104.css",
    "/maps/demo_v104.js": "maps/demo_v104.js",
    "/graph/graph_v104.js": "graph/graph_v104.js",
    "/match/operational_v104.js": "match/operational_v104.js",
    "/import-assets/quick-v11.js": "import-page/quick-v11.js",
    "/import-assets/quick-v12.js": "import-page/quick-v12.js",

    "/index_v102.html": "index_v102.html",
    "/index_v103.html": "index_v103.html",
    "/app_v102.js": "app_v102.js",
    "/match/operational_v102.js": "match/operational_v102.js",
    "/index_v101.html": "index_v101.html",
    "/app_v101.js": "app_v101.js",
    "/match/operational_v101.js": "match/operational_v101.js",
    "/index_v100.html": "index_v100.html",
    "/app_v100.js": "app_v100.js",
    "/match/operational_v100.js": "match/operational_v100.js",
    "/index_v99.html": "index_v99.html",
    "/app_v99.js": "app_v99.js",
    "/match/operational_v99.js": "match/operational_v99.js",
    "/index_v98.html": "index_v98.html",
    "/app_v98.js": "app_v98.js",
    "/match/operational_v98.js": "match/operational_v98.js",
    "/index_v97.html": "index_v97.html",
    "/tabular/tabular_v97.js": "tabular/tabular_v97.js",
    "/index_v96.html": "index_v96.html",
    "/maps/demo_v96.js": "maps/demo_v96.js",
    "/maps/demo_v96.css": "maps/demo_v96.css",
    "/index_v95.html": "index_v95.html",
    "/maps/demo_v95.js": "maps/demo_v95.js",
    "/index_v94.html": "index_v94.html",
    "/ontology/ontology_v94.js": "ontology/ontology_v94.js",
    "/ontology/ontology_v103.js": "ontology/ontology_v103.js",
    "/ontology/ontology_v104.js": "ontology/ontology_v104.js",
    "/ontology/ontology_v94.css": "ontology/ontology_v94.css",
    "/landing/index.html": "landing/index.html",
    "/landing/index_v1.html": "landing/index_v1.html",
    "/landing/index_v2.html": "landing/index_v2.html",
    "/landing/index_v3.html": "landing/index_v3.html",
    "/landing/index_v4.html": "landing/index_v4.html",
    "/landing/index_v5.html": "landing/index_v5.html",
    "/landing/index_v6.html": "landing/index_v6.html",
    "/landing/index_v7.html": "landing/index_v7.html",
    "/landing/index_v8.html": "landing/index_v8.html",
    "/landing/index_v9.html": "landing/index_v9.html",
    "/landing/index_v10.html": "landing/index_v10.html",
    "/landing/index_v11.html": "landing/index_v11.html",
    "/landing/flags/flag-brazil.svg": "landing/flags/flag-brazil.svg",
    "/landing/flags/flag-usa.svg": "landing/flags/flag-usa.svg",
    "/people-dashboard/overview_v92.css": "people-dashboard/overview_v92.css",
    "/people-dashboard/overview_v92.js": "people-dashboard/overview_v92.js",
    "/index_v93.html": "index_v93.html",
    "/graph/graph_v93.js": "graph/graph_v93.js",
    "/index_v92.html": "index_v92.html",
    "/people-dashboard/overview_v91.css": "people-dashboard/overview_v91.css",
    "/people-dashboard/overview_v91.js": "people-dashboard/overview_v91.js",
    "/index_v91.html": "index_v91.html",
    "/people-dashboard/people_v90.js": "people-dashboard/people_v90.js",
    "/people-dashboard/overview_v90.css": "people-dashboard/overview_v90.css",
    "/people-dashboard/overview_v90.js": "people-dashboard/overview_v90.js",
    "/app_v90.js": "app_v90.js",
    "/index_v90.html": "index_v90.html",
    "/index_v89.html": "index_v89.html",
    "/chat-sidebar/chat-sidebar_v89.js": "chat-sidebar/chat-sidebar_v89.js",
    "/index_v88.html": "index_v88.html",
    "/index_v87.html": "index_v87.html",
    "/index_v86.html": "index_v86.html",
    "/index_v85.html": "index_v85.html",
    "/app_v85.js": "app_v85.js",
    "/people-dashboard/overview_v85.css": "people-dashboard/overview_v85.css",
    "/people-dashboard/overview_v85.js": "people-dashboard/overview_v85.js",
    "/people-dashboard/stats_v84.js": "people-dashboard/stats_v84.js",
    "/ontology/ontology_v84.js": "ontology/ontology_v84.js",
    "/app_v84.js": "app_v84.js",
    "/index_v84.html": "index_v84.html",
    "/index_v83.html": "index_v83.html",
    "/app_v83.js": "app_v83.js",
    "/match/operational_v83.js": "match/operational_v83.js",
    "/people-dashboard/people_v83.js": "people-dashboard/people_v83.js",
    "/maps/demo_v82.js": "maps/demo_v82.js",
    "/index_v82.html": "index_v82.html",
    "/app_v82.js": "app_v82.js",
    "/index_v81.html": "index_v81.html",
    "/app_v81.js": "app_v81.js",
    "/match/operational_v81.js": "match/operational_v81.js",
    "/index_v80.html": "index_v80.html",
    "/app_v80.js": "app_v80.js",
    "/chat-sidebar/context_v80.js": "chat-sidebar/context_v80.js",
    "/chat-sidebar/chat-sidebar_v80.js": "chat-sidebar/chat-sidebar_v80.js",
    "/match/operational_v80.js": "match/operational_v80.js",
    "/index_v79.html": "index_v79.html",
    "/app_v79.js": "app_v79.js",
    "/maps/demo_v79.js": "maps/demo_v79.js",
    "/index_v78.html": "index_v78.html",
    "/app_v78.js": "app_v78.js",
    "/index_v77.html": "index_v77.html",
    "/app_v77.js": "app_v77.js",
    "/export/export.js": "export/export.js",
    "/export/export.css": "export/export.css",
    "/ontology/ontology.js": "ontology/ontology.js",
    "/ontology/ontology.css": "ontology/ontology.css",
    "/relife-intro-v60.js": "relife-intro-v60.js",
    "/relife-intro-v60.css": "relife-intro-v60.css",
    "/index_v76.html": "index_v76.html",
    "/index_v75.html": "index_v75.html",
    "/index_v74.html": "index_v74.html",
    "/index_v73.html": "index_v73.html",
    "/index_v72.html": "index_v72.html",
    "/index_v71.html": "index_v71.html",
    "/index_v70.html": "index_v70.html",
    "/index_v69.html": "index_v69.html",
    "/index_v68.html": "index_v68.html",
    "/index_v67.html": "index_v67.html",
    "/index_v66.html": "index_v66.html",
    "/people-dashboard/people_v75.js": "people-dashboard/people_v75.js",
    "/people-dashboard/people_v65.js": "people-dashboard/people_v65.js",
    "/people-dashboard/stats_v65.js": "people-dashboard/stats_v65.js",
    "/people-dashboard/stats_v65.css": "people-dashboard/stats_v65.css",
    "/people-dashboard/stats_v66.js": "people-dashboard/stats_v66.js",
    "/people-dashboard/stats_v66.css": "people-dashboard/stats_v66.css",
    "/people-dashboard/stats_v68.js": "people-dashboard/stats_v68.js",
    "/people-dashboard/stats_v74.js": "people-dashboard/stats_v74.js",
    "/people-dashboard/stats_v69.js": "people-dashboard/stats_v69.js",
    "/people-dashboard/stats_v74.css": "people-dashboard/stats_v74.css",
    "/people-dashboard/stats_v68.css": "people-dashboard/stats_v68.css",
    "/chat-sidebar/chat-sidebar_v71.js": "chat-sidebar/chat-sidebar_v71.js",
    "/app_v67.js": "app_v67.js",
    "/app_v76.js": "app_v76.js",
    "/app_v71.js": "app_v71.js",
    "/target-mode/target-mode_v62.js": "target-mode/target-mode_v62.js",
    "/index_v50.html": "index_v50.html",
    "/index_v51.html": "index_v51.html",
    "/index_v52.html": "index_v52.html",
    "/index_v53.html": "index_v53.html",
    "/index_v54.html": "index_v54.html",
    "/index_v55.html": "index_v55.html",
    "/index_v56.html": "index_v56.html",
    "/index_v57.html": "index_v57.html",
    "/index_v58.html": "index_v58.html",
    "/index_v59.html": "index_v59.html",
    "/index_v65.html": "index_v65.html",
    "/app_v65.js": "app_v65.js",
    "/chat-sidebar/context_v65.js": "chat-sidebar/context_v65.js",
    "/match/operational.js": "match/operational.js",
    "/import-assets/app_v10.js": "import-page/app_v10.js",
    "/index_v64.html": "index_v64.html",
    "/app_v64.js": "app_v64.js",
    "/index_v63.html": "index_v63.html",
    "/app_v63.js": "app_v63.js",
    "/tabular/tabular_v63.js": "tabular/tabular_v63.js",
    "/import-assets/school-demo.js": "import-page/school-demo.js",
    "/index_v62.html": "index_v62.html",
    "/graph/graph_v62.js": "graph/graph_v62.js",
    "/index_v61.html": "index_v61.html",
    "/app_v61.js": "app_v61.js",
    "/graph/graph_v61.js": "graph/graph_v61.js",
    "/index_v60.html": "index_v60.html",
    "/app_v60.js": "app_v60.js",
    "/index_v49.html": "index_v49.html",
    "/operators/operators_v49.js": "operators/operators_v49.js",
    "/people-dashboard/people_v49.js": "people-dashboard/people_v49.js",
    "/people-dashboard/people_v50.js": "people-dashboard/people_v50.js",
    "/people-dashboard/people_v51.js": "people-dashboard/people_v51.js",
    "/people-dashboard/people_v52.js": "people-dashboard/people_v52.js",
    "/people-dashboard/people_v50.css": "people-dashboard/people_v50.css",
    "/people-dashboard/people_v51.css": "people-dashboard/people_v51.css",
    "/chat-sidebar/context_v49.js": "chat-sidebar/context_v49.js",
    "/index_v48.html": "index_v48.html",
    "/chat-sidebar/context_v48.js": "chat-sidebar/context_v48.js",
    "/chat-sidebar/chat-sidebar_v48.js": "chat-sidebar/chat-sidebar_v48.js",
    "/graph/graph_v48.js": "graph/graph_v48.js",
    "/graph/graph_v50.js": "graph/graph_v50.js",
    "/graph/graph_v51.js": "graph/graph_v51.js",
    "/graph/graph_v52.js": "graph/graph_v52.js",
    "/graph/graph_v15.css": "graph/graph_v15.css",
    "/chat-sidebar/chat-sidebar_v49.js": "chat-sidebar/chat-sidebar_v49.js",
    "/chat-sidebar/chat-sidebar_v50.js": "chat-sidebar/chat-sidebar_v50.js",
    "/chat-sidebar/chat-sidebar_v51.js": "chat-sidebar/chat-sidebar_v51.js",
    "/maps/demo_v48.js": "maps/demo_v48.js",
    "/maps/demo_v50.js": "maps/demo_v50.js",
    "/maps/demo_v51.js": "maps/demo_v51.js",
    "/people-dashboard/people_v45.js": "people-dashboard/people_v45.js",
    "/people-dashboard/people_v44.js": "people-dashboard/people_v44.js",
    "/people-dashboard/portraits/women-42.jpg": "people-dashboard/portraits/women-42.jpg",
    "/people-dashboard/portraits/women-78.jpg": "people-dashboard/portraits/women-78.jpg",
    "/people-dashboard/portraits/men-26.jpg": "people-dashboard/portraits/men-26.jpg",
    "/people-dashboard/portraits/women-37.jpg": "people-dashboard/portraits/women-37.jpg",
    "/people-dashboard/portraits/women-49.jpg": "people-dashboard/portraits/women-49.jpg",
    "/people-dashboard/portraits/women-31.jpg": "people-dashboard/portraits/women-31.jpg",
    "/people-dashboard/portraits/women-30.jpg": "people-dashboard/portraits/women-30.jpg",
    "/people-dashboard/portraits/men-89.jpg": "people-dashboard/portraits/men-89.jpg",
    "/people-dashboard/portraits/women-76.jpg": "people-dashboard/portraits/women-76.jpg",
    "/people-dashboard/portraits/women-74.jpg": "people-dashboard/portraits/women-74.jpg",
    "/people-dashboard/portraits/men-73.jpg": "people-dashboard/portraits/men-73.jpg",
    "/people-dashboard/portraits/men-51.jpg": "people-dashboard/portraits/men-51.jpg",
    "/people-dashboard/portraits/men-78.jpg": "people-dashboard/portraits/men-78.jpg",
    "/people-dashboard/portraits/men-38.jpg": "people-dashboard/portraits/men-38.jpg",
    "/people-dashboard/portraits/women-47.jpg": "people-dashboard/portraits/women-47.jpg",
    "/people-dashboard/portraits/women-62.jpg": "people-dashboard/portraits/women-62.jpg",
    "/people-dashboard/portraits/men-31.jpg": "people-dashboard/portraits/men-31.jpg",
    "/people-dashboard/portraits/men-57.jpg": "people-dashboard/portraits/men-57.jpg",
    "/people-dashboard/portraits/men-12.jpg": "people-dashboard/portraits/men-12.jpg",
    "/people-dashboard/portraits/men-40.jpg": "people-dashboard/portraits/men-40.jpg",
    "/people-dashboard/portraits/men-96.jpg": "people-dashboard/portraits/men-96.jpg",
    "/people-dashboard/portraits/men-21.jpg": "people-dashboard/portraits/men-21.jpg",
    "/people-dashboard/portraits/men-27.jpg": "people-dashboard/portraits/men-27.jpg",
    "/people-dashboard/portraits/women-10.jpg": "people-dashboard/portraits/women-10.jpg",
    "/people-dashboard/portraits/women-85.jpg": "people-dashboard/portraits/women-85.jpg",
    "/people-dashboard/portraits/women-41.jpg": "people-dashboard/portraits/women-41.jpg",
    "/people-dashboard/portraits/women-65.jpg": "people-dashboard/portraits/women-65.jpg",
    "/people-dashboard/portraits/men-18.jpg": "people-dashboard/portraits/men-18.jpg",
    "/people-dashboard/portraits/women-93.jpg": "people-dashboard/portraits/women-93.jpg",
    "/people-dashboard/portraits/women-29.jpg": "people-dashboard/portraits/women-29.jpg",
    "/people-dashboard/portraits/women-58.jpg": "people-dashboard/portraits/women-58.jpg",
    "/people-dashboard/portraits/women-44.jpg": "people-dashboard/portraits/women-44.jpg",
    "/people-dashboard/portraits/men-64.jpg": "people-dashboard/portraits/men-64.jpg",
    "/people-dashboard/people_v43.css": "people-dashboard/people_v43.css",
    "/people-dashboard/people_v42.js": "people-dashboard/people_v42.js",
    "/people-dashboard/people_v42.css": "people-dashboard/people_v42.css",
    "/people-dashboard/people_v41.js": "people-dashboard/people_v41.js",
    "/people-dashboard/people_v41.css": "people-dashboard/people_v41.css",
    "/people-dashboard/people_v40.js": "people-dashboard/people_v40.js",
    "/people-dashboard/people_v40.css": "people-dashboard/people_v40.css",
    "/app_v39.js": "app_v39.js",
    "/app_v40.js": "app_v40.js",
    "/app_v41.js": "app_v41.js",
    "/app_v42.js": "app_v42.js",
    "/app_v43.js": "app_v43.js",
    "/app_v44.js": "app_v44.js",
    "/people-dashboard/people.js": "people-dashboard/people.js",
    "/people-dashboard/people.css": "people-dashboard/people.css",
    "/app_v38.js": "app_v38.js",
    "/app_v37.js": "app_v37.js",
    "/chat-sidebar/chat-sidebar_v36.js": "chat-sidebar/chat-sidebar_v36.js",
    "/app_v35.js": "app_v35.js",
    "/operators/operators_v34.js": "operators/operators_v34.js",
    "/operators/operators_v34.css": "operators/operators_v34.css",
    "/operators/operators_v33.js": "operators/operators_v33.js",
    "/operators/operators_v33.css": "operators/operators_v33.css",
    "/operators/operators_v32.js": "operators/operators_v32.js",
    "/operators/operators_v32.css": "operators/operators_v32.css",
    "/operators/operators_v31.js": "operators/operators_v31.js",
    "/operators/operators_v31.css": "operators/operators_v31.css",
    "/operators/doctor.png": "operators/doctor.png",
    "/operators/nurse.png": "operators/nurse.png",
    "/app_v30.js": "app_v30.js",
    "/chat-sidebar/chat-sidebar_v30.js": "chat-sidebar/chat-sidebar_v30.js",
    "/app_v29.js": "app_v29.js",
    "/operators/operators.js": "operators/operators.js",
    "/operators/operators.css": "operators/operators.css",
    "/chat-sidebar/chat-sidebar.css": "chat-sidebar/chat-sidebar.css",
    "/chat-sidebar/chat-sidebar.js": "chat-sidebar/chat-sidebar.js",
    "/styles_v2.css": "styles_v2.css",
    "/assistant.css": "assistant.css",
    "/app_v5.js": "app_v5.js",
    "/app_v7.js": "app_v7.js",
    "/app_v8.js": "app_v8.js",
    "/app_v9.js": "app_v9.js",
    "/app_v10.js": "app_v10.js",
    "/app_v22.js": "app_v22.js",
    "/app_v23.js": "app_v23.js",
    "/relife-intro.js": "relife-intro.js",
    "/relife-intro.css": "relife-intro.css",
    "/maps/maps.js": "maps/maps.js",
    "/maps/maps_v2.js": "maps/maps_v2.js",
    "/maps/maps_v3.js": "maps/maps_v3.js",
    "/maps/view.js": "maps/view.js",
    "/maps/demo_v18.js": "maps/demo_v18.js",
    "/maps/demo_v18.css": "maps/demo_v18.css",
    "/maps/satelite_demo_v18.jpg": "maps/satelite_demo_v18.jpg",
    "/maps/demo_v20.js": "maps/demo_v20.js",
    "/maps/demo_v24.js": "maps/demo_v24.js",
    "/maps/demo_v25.js": "maps/demo_v25.js",
    "/maps/demo_v26.js": "maps/demo_v26.js",
    "/maps/demo_v27.js": "maps/demo_v27.js",
    "/assets/planet_earth.jpg": "assets/planet_earth.jpg",
    "/assets/planet_earth_relife.png": "assets/planet_earth_relife.png",
    "/assets/landing3-hero-disaster.png": "assets/Imagem do ChatGPT 11 de dez. de 2026, 06_42_47.png",
    "/assets/relife_emergency_rescue_aid_ai_kit.jpg": "assets/relife_emergency_rescue_aid_ai_kit.jpg",
    "/assets/img_match_relife.jpg": "assets/img_match_relife.jpg",
    "/assets/img_mapa_relife.jpg": "assets/img_mapa_relife.jpg",
    "/assets/img_graph_relife.jpg": "assets/img_graph_relife.jpg",
    "/assets/img_dash_relife.jpg": "assets/img_dash_relife.jpg",
    "/assets/degradacao1.png": "assets/degradacao1.png",
    "/assets/degradacao2.png": "assets/degradacao2.png",
    "/maps/demo_v25.css": "maps/demo_v25.css",
    "/maps/inundacao_simulada_v25.png": "maps/inundacao_simulada_v25.png",
    "/maps/demo_v20.css": "maps/demo_v20.css",
    "/maps/satelite_demo_v20.jpg": "maps/satelite_demo_v20.jpg",
    "/maps/satelite_expandida_v20.png": "maps/satelite_expandida_v20.png",
    "/maps/mapa_expandido_v20.png": "maps/mapa_expandido_v20.png",
    "/maps/mapa_simples_v20.png": "maps/mapa_simples_v20.png",
    "/maps/satelite_vertical_v20.png": "maps/satelite_vertical_v20.png",
    "/maps/mapa_vertical_v20.png": "maps/mapa_vertical_v20.png",
    "/maps/picker.js": "maps/picker.js",
    "/maps/picker_v2.js": "maps/picker_v2.js",
    "/maps/maps.css": "maps/maps.css",
    "/graph/graph.js": "graph/graph.js",
    "/graph/graph.css": "graph/graph.css",
    "/graph/graph_v13.js": "graph/graph_v13.js",
    "/graph/graph_v14.js": "graph/graph_v14.js",
    "/graph/graph_v15.js": "graph/graph_v15.js",
    "/graph/graph_v16.js": "graph/graph_v16.js",
    "/graph/graph_v17.js": "graph/graph_v17.js",
    "/graph/graph_v19.js": "graph/graph_v19.js",
    "/graph/graph_v14.css": "graph/graph_v14.css",
    "/graph/g6-5.1.1.min.js": "graph/g6-5.1.1.min.js",
    "/graph/cytoscape-3.34.3.min.js": "graph/cytoscape-3.34.3.min.js",
    "/tabular/tabular.js": "tabular/tabular.js",
    "/tabular/tabular.css": "tabular/tabular.css",
    "/tabular/tabular_v50.js": "tabular/tabular_v50.js",
    "/tabular/tabular_v51.js": "tabular/tabular_v51.js",
    "/tabular/tabular_v52.js": "tabular/tabular_v52.js",
    "/tabular/tabular_v50.css": "tabular/tabular_v50.css",
    "/relife-intro-v50.js": "relife-intro-v50.js",
    "/target-mode/target-mode.css": "target-mode/target-mode.css",
    "/target-mode/target-mode.js": "target-mode/target-mode.js",
    "/style-guide/": "style-guide/index_v2.html",
    "/style-guide/index_v2.html": "style-guide/index_v2.html",
    "/style-guide/index.html": "style-guide/index.html",
    "/style-guide/index_v1.html": "style-guide/index_v1.html",
    "/styles.css": "styles.css",
    "/app.js": "app.js",
    "/import-assets/styles.css": "import-page/styles.css",
    "/import-assets/app.js": "import-page/app.js",
    "/import-assets/app_v1.js": "import-page/app_v1.js",
    "/import-assets/app_v6.js": "import-page/app_v6.js",
    "/import-assets/app_v7.js": "import-page/app_v7.js",
    "/import-assets/app_v8.js": "import-page/app_v8.js",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = Settings()
    storage = Storage(settings.database_path)
    await storage.start()
    app.state.storage = storage
    app.state.match_alerts = interaction.MatchAlertCache()
    app.state.school_demo_enabled = settings.school_demo_enabled
    app.state.google_maps_api_key = settings.google_maps_api_key.strip()
    chat_service = None
    try:
        chat_service = chat.ChatService(settings)
        app.state.chat = chat_service
        await storage.run(repository.ensure_schema)
        await storage.run(demo_store.migration)
        if settings.base_dataset_enabled:
            await storage.run(lambda conn: base_dataset.seed(conn, json.loads(base_dataset.DATASET.read_text(encoding="utf-8"))))
        directory = settings.attachments_path or settings.database_path.parent / "attachments"
        directory.mkdir(parents=True, exist_ok=True)
        (directory / ".pending").mkdir(exist_ok=True)
        app.state.attachments_directory = directory
        def recover(conn):
            for submission in repository.pending_submissions(conn):
                try:
                    attachments.finalize(conn, directory, submission)
                except Exception:
                    # A pendência permanece recuperável ou é marcada como falha;
                    # nenhuma confirmação é retornada ao cliente nesta etapa.
                    continue
            for item in repository.completed_attachments(conn):
                try:
                    attachments.clean_completed_stage(directory, item)
                except OSError:
                    continue
        await storage.run(recover)
        yield
    finally:
        try:
            if chat_service is not None:
                await chat_service.close()
        finally:
            await storage.close()


app = FastAPI(lifespan=lifespan)
app.add_api_route("/api/chat", chat.endpoint, methods=["POST"])


async def execute(request, operation):
    try:
        return await request.app.state.storage.run(operation)
    except repository.DomainError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code}) from None
    except Exception:
        raise HTTPException(status_code=503, detail={"code": "storage_unavailable"}) from None


def key_from_request(request):
    try:
        return SubmissionKey(key=request.headers.get("Idempotency-Key")).key
    except ValidationError:
        raise HTTPException(status_code=422, detail={"code": "invalid_idempotency_key"}) from None


def present_person(person):
    return {**person.model_dump(mode="json"), "reference": person.reference}


@app.post("/api/operators", status_code=201)
async def create_operator(request: Request, body: OperatorCreate):
    return await execute(request, lambda conn: repository.create_operator(conn, body))


@app.get("/api/operators")
async def list_operators(request: Request):
    return await execute(request, repository.list_operators)


@app.get("/api/maps/config")
async def maps_config(request: Request):
    # A chave de navegador é pública por natureza; configure restrições no Google Cloud.
    return JSONResponse({"browser_key": request.app.state.google_maps_api_key}, headers={"Cache-Control": "no-store"})


@app.get("/api/map-records")
async def map_records(request: Request, record_id: UUID | None = None):
    return await execute(request, lambda conn: repository.map_records(conn, record_id))


@app.get("/api/locations")
async def locations(request: Request):
    return await execute(request, repository.list_locations)


@app.post("/api/locations", status_code=201)
async def add_location(request: Request, body: LocationInput):
    location, created = await execute(request, lambda conn: repository.create_location(conn, body))
    return JSONResponse(location.model_dump(mode="json"), status_code=201 if created else 200)


@app.get("/api/map-anchors")
async def map_anchors(request: Request):
    return await execute(request, repository.list_map_anchors)


@app.put("/api/map-anchors")
async def save_map_anchors(request: Request, body: MapAnchorBatch):
    return await execute(request, lambda conn: repository.save_map_anchors(conn, body))


@app.put("/api/map-anchors/{site_id}")
async def save_map_anchor(request: Request, site_id: UUID, body: MapAnchorInput):
    return await execute(request, lambda conn: repository.save_map_anchor(conn, site_id, body))


@app.post("/api/people/{person_id}/actions", status_code=201)
async def add_action(request: Request, person_id: UUID, body: PersonActionInput):
    if body.action.type == "IDENTIFIED":
        raise HTTPException(status_code=422, detail={"code": "use_person_identification"})
    key = key_from_request(request)
    canonical = json.dumps(
        {"person_id": str(person_id), "operator_id": str(body.operator_id),
         "payload": body.action.model_dump(mode="json")},
        sort_keys=True, separators=(",", ":"), ensure_ascii=False,
    ).encode("utf-8")
    fingerprint = hashlib.sha256(canonical).hexdigest()
    return await execute(
        request, lambda conn: repository.create_action(
            conn, person_id, body.operator_id, body.action, key, fingerprint
        )
    )


@app.get("/api/actions/{action_id}")
async def get_action(request: Request, action_id: UUID):
    return await execute(request, lambda conn: repository.action_details(conn, action_id))


@app.post("/api/actions/{action_id}/decisions", status_code=201)
async def add_action_decision(request: Request, action_id: UUID, body: ActionDecisionInput):
    return await execute(request, lambda conn: repository.decide_action(conn, action_id, body))


@app.post("/api/demo/rescue-exercise")
async def rescue_exercise(request: Request):
    if not request.app.state.school_demo_enabled:
        raise HTTPException(status_code=404, detail={"code": "school_demo_unavailable"})
    return await execute(request, interaction.rescue_exercise)


@app.get("/api/notifications")
async def notifications(request: Request):
    return await execute(request, lambda conn: interaction.notifications(conn, request.app.state.match_alerts))


@app.post("/api/demo/supply-requests")
async def import_supply_demo(request: Request):
    if not request.app.state.school_demo_enabled:
        raise HTTPException(status_code=404, detail={"code": "school_demo_unavailable"})
    return await execute(request, interaction.import_supply_demo)


@app.get("/api/supplies")
async def supplies(request: Request):
    return await execute(request, repository.list_supplies)


@app.post("/api/supplies", status_code=201)
async def create_supply(request: Request, body: SupplyInput):
    return await execute(request, lambda conn: repository.create_supply(conn, body))


@app.post("/api/submissions", status_code=201)
async def create_submission(request: Request):
    key = key_from_request(request)
    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        raise HTTPException(status_code=415, detail={"code": "multipart_required"})
    directory = request.app.state.attachments_directory
    received = await attachments.receive(request, directory / ".pending")
    try:
        body = parse_submission_payload(received.payload)
    except (ValueError, ValidationError):
        received.cleanup()
        raise HTTPException(status_code=422, detail={"code": "invalid_payload"}) from None
    fingerprint = submission_fingerprint(body, attachments.fingerprints(received.files))
    def save(conn):
        submission = repository.create_submission(conn, body, key, fingerprint, attachments=received.files)
        if submission.status == "pending":
            submission = attachments.finalize(conn, directory, submission)
        elif received.files:
            attachments.verify_completed(conn, directory, submission)
        return submission
    try:
        result = await execute(request, save)
    except HTTPException as exc:
        if exc.status_code in (404, 409, 422):
            received.cleanup()
        raise
    received.cleanup()
    return result


@app.get("/api/attachments/{attachment_id}")
async def get_attachment(request: Request, attachment_id: UUID, inline: bool = False):
    item = await execute(request, lambda conn: repository.get_attachment(conn, attachment_id))
    if item.status != "completed":
        raise HTTPException(status_code=409, detail={"code": "attachment_unavailable"})
    try:
        path = attachments.internal_path(request.app.state.attachments_directory, item)
        if not await anyio.to_thread.run_sync(attachments.matches, path, item):
            raise OSError("Anexo indisponível")
    except Exception:
        raise HTTPException(status_code=503, detail={"code": "attachment_unavailable"}) from None
    preview = inline and item.content_type in {"image/png", "image/jpeg"}
    return FileResponse(path, media_type=item.content_type if preview else "application/octet-stream",
                        filename=item.original_name, content_disposition_type="inline" if preview else "attachment",
                        headers={"X-Content-Type-Options": "nosniff"})


@app.get("/api/dashboard/people")
async def dashboard_people(request: Request):
    return await execute(request, demo_store.dashboard)


@app.get("/api/dashboard/situations")
async def dashboard_situations(request: Request):
    return await execute(request, repository.situation_dashboard)


@app.get("/api/changes")
async def changes(request: Request):
    revision = await execute(request, repository.data_revision)
    return JSONResponse({"revision": revision}, headers={"Cache-Control": "no-store"})


@app.get("/api/people")
async def people(request: Request):
    items = await execute(request, repository.list_people)
    return [present_person(item) for item in items]


@app.get("/api/graph")
async def graph(request: Request):
    result = await execute(request, repository.graph_projection)
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


@app.get("/api/graph/queries")
async def graph_query_catalog():
    return JSONResponse(graph_queries.catalog(), headers={"Cache-Control": "no-store"})


@app.get("/api/graph/location/{location_id}")
async def graph_location(request: Request, location_id: UUID):
    result = await execute(request, lambda conn: repository.location_neighborhood(conn, location_id))
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


@app.post("/api/graph/queries/{query_id}")
async def run_graph_query(request: Request, query_id: str, body: graph_queries.GraphQueryInput):
    result = await execute(
        request, lambda conn: graph_queries.execute(conn, query_id, body.parameters)
    )
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


@app.get("/api/people/table")
async def people_table(request: Request, q: str = Query(default="", max_length=100),
                       identity: Literal["", "unknown", "known", "identified_later"] = "",
                       location: str = Query(default="", max_length=100),
                       situation: SituationCode | Literal[""] = "",
                       action_type: ActionType | Literal[""] = "",
                       from_date: datetime | None = None,
                       to_date: datetime | None = None,
                       min_age: int | None = Query(default=None, ge=0, le=130),
                       max_age: int | None = Query(default=None, ge=0, le=130),
                       characteristic: str = Query(default="", max_length=100),
                       page: int = Query(default=1, ge=1, le=100000),
                       limit: int = Query(default=10, ge=1, le=50)):
    if from_date and to_date and from_date > to_date:
        raise HTTPException(status_code=422, detail={"code": "invalid_date_range"})
    if any(value is not None and value.utcoffset() is None for value in (from_date, to_date)):
        raise HTTPException(status_code=422, detail={"code": "timezone_required"})
    if min_age is not None and max_age is not None and min_age > max_age:
        raise HTTPException(status_code=422, detail={"code": "invalid_age_range"})
    result = await execute(request, lambda conn: repository.table_people(
        conn, q.strip(), identity, location.strip(), page, limit, situation, action_type,
        from_date, to_date, min_age, max_age, characteristic.strip()))
    for item in result["items"]:
        item["person"] = present_person(item["person"])
    return result


@app.get("/api/people/{person_id}")
async def person(request: Request, person_id: UUID):
    result = await execute(request, lambda conn: repository.person_details(conn, person_id))
    return {"person": present_person(result["person"]),
            "records": [item.model_dump(mode="json") for item in result["records"]],
            "previous_revisions": [present_person(item) for item in result["previous_revisions"]],
            "actions": [{"action": item["action"].model_dump(mode="json"),
                         "decisions": [decision.model_dump(mode="json") for decision in item["decisions"]]}
                        for item in result["actions"]],
            "situations": [item.model_dump(mode="json") for item in result["situations"]],
            "attachments": await execute(request, lambda conn: repository.person_attachments(conn, person_id))}


@app.patch("/api/people/{person_id}")
async def edit_person(request: Request, person_id: UUID, body: IdentifyPerson | CorrectPerson):
    updated = await execute(request, lambda conn: repository.update_person(conn, person_id, body))
    return present_person(updated)


@app.post("/api/people/{person_id}/records", status_code=201)
async def add_record(request: Request, person_id: UUID, body: ExistingPersonRecord):
    key = key_from_request(request)
    canonical = json.dumps({"person_id": str(person_id), "payload": submission_payload(body)},
                           sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    fingerprint = hashlib.sha256(canonical).hexdigest()
    return await execute(request, lambda conn: repository.create_submission(conn, body, key, fingerprint, person_id))


@app.get("/api/match/searches")
async def match_searches(request: Request):
    return await execute(request, person_match.cases)


@app.get("/api/match/searches/{search_id}/candidates")
async def match_candidates(request: Request, search_id: UUID, auto: bool = True,
                           status: SituationCode | Literal[""] = "",
                           age_match: Literal["", "compatible", "different", "unknown"] = "",
                           evidence: Literal["", "name", "age", "appearance", "measurements", "location", "verified_match"] = "",
                           q: str = Query(default="", max_length=100),
                           locality: str = Query(default="", max_length=100),
                           trait: Literal["", "sex", "gender", "hair", "eyes", "glass", "build", "clothing", "height_cm", "weight_kg"] = "",
                           value: str = Query(default="", max_length=100),
                           min_age: int | None = Query(default=None, ge=0, le=130),
                           max_age: int | None = Query(default=None, ge=0, le=130),
                           page: int = Query(default=1, ge=1), limit: int = Query(default=10, ge=1, le=50)):
    if min_age is not None and max_age is not None and min_age > max_age:
        raise HTTPException(status_code=422, detail={"code": "invalid_age_range"})
    return await execute(request, lambda conn: person_match.candidates(
        conn, search_id, auto, status, q, locality, trait, value, min_age, max_age, page, limit, age_match, evidence
    ))


@app.post("/api/match/searches/{search_id}/confirm")
async def match_confirm(request: Request, search_id: UUID, body: person_match.ApplyMatchInput):
    key = key_from_request(request)
    return await execute(request, lambda conn: person_match.apply(conn, search_id, body, key))


@app.post("/api/match/decisions/{match_id}/{decision}")
async def match_reconsider(request: Request, match_id: UUID, decision: Literal["reverse", "contest"],
                           body: person_match.MatchDecisionInput):
    status = "retracted" if decision == "reverse" else "contested"
    return await execute(request, lambda conn: person_match.reconsider(conn, match_id, body, status))


@app.get("/api/demo/school/batches")
async def school_batches(request: Request):
    if not request.app.state.school_demo_enabled:
        return []
    return await execute(request, school_demo.batches)


@app.post("/api/demo/school/batches/{batch_id}")
async def school_batch_apply(request: Request, batch_id: str):
    if not request.app.state.school_demo_enabled:
        raise HTTPException(status_code=404, detail={"code": "school_demo_unavailable"})
    return await execute(request, lambda conn: school_demo.apply(conn, batch_id))


@app.get("/api/demo/school/match")
async def school_match(request: Request):
    if not request.app.state.school_demo_enabled:
        return {"case": None, "records": [], "signals": [], "links": []}
    result = await execute(request, school_demo.match_snapshot)
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


def conform_snapshot(conn, school_enabled):
    result = demo_store.snapshot(conn)
    if school_enabled:
        school = school_demo.match_snapshot(conn)
        if school["case"]:
            result["cases"].append(school["case"])
            for key in ("records", "signals", "links"):
                result[key].extend(school[key])
            result["schoolCaseId"] = school["case"]["id"]
    return result


@app.get("/api/demo/conform")
async def demo_conform(request: Request):
    return await execute(request, lambda conn: conform_snapshot(conn, request.app.state.school_demo_enabled))


@app.get("/api/demo/conform/rank/{case_id}")
async def demo_rank(request: Request, case_id: str):
    if case_id == school_demo.CASE_ID:
        return await execute(request, lambda conn: demo_store.ranks(
            conform_snapshot(conn, request.app.state.school_demo_enabled), case_id,
        ))
    return await execute(request, lambda conn: demo_store.rank_stored_case(conn, case_id))


def demo_review_owner(request):
    owner = request.headers.get("X-Relife-Demo-Review-Key", "")
    if not re.fullmatch(r"[a-f0-9]{64}", owner):
        raise HTTPException(status_code=422, detail={"code": "invalid_demo_review_key"})
    return hashlib.sha256(owner.encode()).hexdigest()


@app.get("/api/demo/conform/reviews")
async def demo_reviews(request: Request):
    owner = demo_review_owner(request)
    result = await execute(request, lambda conn: demo_store.review_history(conn, owner))
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


@app.post("/api/demo/conform/reviews")
async def demo_review_import(request: Request, entries: list[object]):
    if len(entries) > 100:
        raise HTTPException(status_code=422, detail={"code": "too_many_demo_reviews"})
    owner = demo_review_owner(request)
    return await execute(request, lambda conn: demo_store.save_reviews(
        conn, owner, entries, conform_snapshot(conn, request.app.state.school_demo_enabled),
    ))


@app.get("/api/demo/stats")
async def demo_stats(request: Request):
    return await execute(request, demo_store.statistics)


@app.get("/api/demo/stats/{metric_id}")
async def demo_stat_details(request: Request, metric_id: str):
    return await execute(request, lambda conn: demo_store.statistics(conn, metric_id))


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/ready")
async def ready(request: Request):
    try:
        if await request.app.state.storage.ready():
            return {"status": "ready"}
    except Exception:
        pass
    raise HTTPException(status_code=503, detail="Armazenamento indisponível")


@app.get("/dashboard", include_in_schema=False)
async def dashboard():
    return FileResponse(ROOT / "index_v120.html", headers={"Cache-Control": "no-store"})


@app.get("/", include_in_schema=False)
@app.get("/landing", include_in_schema=False)
async def landing_page():
    return FileResponse(ROOT / "landing3/index_v16.html", headers={"Cache-Control": "no-store"})


@app.get("/landing2/", include_in_schema=False)
@app.get("/landing2", include_in_schema=False)
async def landing2_page():
    return FileResponse(ROOT / "landing2/index_v1.html", headers={"Cache-Control": "no-store"})


@app.get("/landing3/", include_in_schema=False)
@app.get("/landing3", include_in_schema=False)
async def landing3_page():
    return FileResponse(ROOT / "landing3/index_v16.html", headers={"Cache-Control": "no-store"})


CREDITS_IMAGES = {"alessandra.jpg", "bruno-cesar.jpg", "ricardo.jpg"}


@app.get("/credits", include_in_schema=False)
async def credits_page():
    return FileResponse(ROOT / "credits/index_v5.html", headers={"Cache-Control": "no-store"})


@app.get("/credits/{filename}", include_in_schema=False)
async def credits_image(filename: str):
    if filename not in CREDITS_IMAGES:
        raise HTTPException(status_code=404, detail="Imagem não encontrada")
    return FileResponse(ROOT / "credits" / filename, media_type="image/jpeg", headers={"X-Content-Type-Options": "nosniff"})


@app.get("/images/{filename}", include_in_schema=False)
async def person_image(filename: str):
    if len(filename) > 100 or not re.fullmatch(r"[a-z0-9-]+_[a-z0-9_]+\.png", filename):
        raise HTTPException(status_code=404, detail="Imagem não encontrada")
    directory = (ROOT / "images").resolve()
    image = (directory / filename).resolve()
    if image.parent != directory or not image.is_file():
        raise HTTPException(status_code=404, detail="Imagem não encontrada")
    return FileResponse(image, media_type="image/png", headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@app.get("/import", include_in_schema=False)
async def import_page():
    return FileResponse(ROOT / "import-page/index_v14.html")


def asset_endpoint(file: str):
    async def serve_asset():
        return FileResponse(ROOT / file)
    return serve_asset


for route, file in ASSETS.items():
    app.add_api_route(route, asset_endpoint(file), methods=["GET"], include_in_schema=False)


conform_dist = ROOT / "conform" / "dist"
if (conform_dist / "index.html").is_file():
    app.mount("/conform-demo", StaticFiles(directory=conform_dist, html=True), name="conform-demo")
