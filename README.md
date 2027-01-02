# line-sim: digital twins of fictitious factories

[![Tests](https://github.com/javiergonzalezmartinez/line-sim/actions/workflows/tests.yml/badge.svg)](https://github.com/javiergonzalezmartinez/line-sim/actions/workflows/tests.yml)

Discrete-event simulation of five fictitious factories, from the goods dock to shipping: pharma, automotive, food, home care and bicycle assembly. One JSON file describes a plant; the simulator produces an animated plant in 2D and 3D, an event log, KPIs, and more than 50 analysis pages. Build your own plant on the page itself, or estimate one from a production log. Python standard library plus offline HTML files: nothing to install, no network, no paid services.

Everything is **synthetic**: no real plant, company or personal data, and every number in the examples is **illustrative**. The "SAP-style" events are simulated, **not a real SAP integration**. This is a learning project.

[En español](LEEME.md)

| | |
|---|---|
| ![Pharma](docs/img/view3d.png)<br>**Pharma**, oral solid dose: batches wait for the laboratories, not for the machines | ![Automotive](docs/img/view3d_automotive.png)<br>**Automotive**, structural parts: one press and its die changes |
| ![Food](docs/img/view3d_food.png)<br>**Food**, yoghurt: three fermentation tanks set the pace | ![Home care](docs/img/view3d_home_care.png)<br>**Home care**, liquid detergents: the mixers wait for the bottling lines |
| ![Bicycles](docs/img/view3d_assembly.png)<br>**Assembly**, bicycles: benches to spare, people missing | ![Orders](docs/img/orders.png)<br>**Your orders** on the 3D page: which ones will be late |

## Quick start

Python 3.9 or later. From the repository folder:

    python3 -m plantsim examples/pharma_flow.json                                # summary on screen
    python3 -m plantsim examples/automotive.json --view3d plant3d.html           # 3D plant, open it in a browser
    python3 -m plantsim examples/food.json --levers-view levers.html             # what to improve first
    python3 -m plantsim examples/pharma_flow.json --report informe.html          # executive report, in Spanish
    python3 -m plantsim examples/dashboard_demo.json --dashboard dashboard.html  # 2D plant with the digital-twin panel
    python3 -m plantsim.learn aprender.html                                      # the course: see, bet, try, understand (in Spanish)
    python3 -m plantsim.demo demo_out                                            # the whole site: cover with the course, and every page

`python3 -m plantsim --help` lists all the outputs with their options. Several can go in one command.

## What it answers

| Question | Command (after `python3 -m plantsim`) |
|---|---|
| What should I improve first? | `examples/home_care.json --levers-view levers.html` |
| And after that, what next? | `examples/automotive.json --roadmap-view roadmap.html` |
| Which two or three changes work best together? | `examples/automotive.json --combine-view combination.html` |
| Which of my orders will be late? | `examples/automotive.json --orders examples/orders.csv --orders-start "2027-01-11 06:00" --orders-view orders.html` |
| How much can the plant take? | `examples/automotive.json --capacity-view capacity.html` |
| What if a machine stops for a day? | `examples/automotive.json --stop-view stops.html --stop-hours 24` |
| Is scenario B really better than A, or is it noise? | `examples/whatif_a.json --whatif examples/whatif_b.json --whatif-view whatif.html` |
| Which resource limits the plant, and how does it move over time? | `examples/whatif_a.json --bottleneck-view b.html --pareto-view p.html` |
| Where do the machine hours go? | `examples/pharma_flow.json --kpis kpis.html --oee-view oee.html` |
| Does it pay to run the same product together? | `examples/dispatch_fifo.json --whatif examples/dispatch_same_product.json` |
| How many lots should be in the plant at once? | `examples/conwip.json --conwip-sweep conwip.html` |
| How often should preventive maintenance run? | `examples/pm_b.json --pm-sweep pm.html` |
| What does a failure mode cost, and what does its control buy? | `examples/pharma_flow.json --scan-view scan.html` (and 18 more, FME-001 to FME-030) |
| How many replications do I need? | `examples/pharma_flow.json --reps-view reps.html` |

![What to improve first](docs/img/levers.png)

The automotive plant: grouping the same part in the queues does almost as much as a second press. How each plant works and what it teaches: [the factories](docs/DETAILS.md#the-factories).

| | |
|---|---|
| ![What-if](docs/img/m23_whatif.png)<br>What-if A against B | ![KPIs](docs/img/m14_kpis.png)<br>KPIs |
| ![Live dashboard](docs/img/m19_dashboard.png)<br>Live dashboard | ![Flow views](docs/img/m27_flow.png)<br>Heat map, material flow, Gantt |
| ![OEE](docs/img/m28_oee.png)<br>OEE decomposition | ![Bottleneck](docs/img/m29_bottleneck.png)<br>Shifting bottleneck |
| ![State machines](docs/img/m12_fsm.png)<br>State machines behind the event log | ![Handshakes](docs/img/m15_handshakes.png)<br>Interface handshakes |
| ![CONWIP](docs/img/m45_conwip.png)<br>CONWIP sweep | ![Tornado](docs/img/m44_tornado.png)<br>Sensitivity |

All of them: [gallery](docs/GALLERY.md).

## Learn with it

`python3 -m plantsim.learn` writes the cover of the site with a course in Spanish, made for a phone and in one offline file. It has forty lessons in eight blocks: flow, capacity, people, lots, stock, breakdowns, quality and deciding with data. In each one you watch a plant or an experiment, bet on a change, run it in the browser and compare the result with the formula a consultant would use.

- 17 lessons run a whole plant with `engine.js`; 23 are small laboratories (OEE, kanban, bullwhip, Weibull, Cpk, control charts, Simpson's paradox...).
- 30 kinds of exercise with new numbers every time and the solution step by step, plus a problem of the day.
- 120 questions that come back later if you miss them, an exam per block, a glossary and a diploma.
- A final challenge: six months in charge of one of three plants with a budget, compared with doing nothing and with 60 random plans.

The numbers on the page come from the runs, not from the text; `tests/learn.test.js` checks that they still say what the lessons claim. To add a lesson, add it to `plants.js` or `labs.js` in `plantsim/learn/` and put its id in a block of `course.js`.

## Your own plant

Three ways, from the easiest:

1. **On the 3D page**, without touching a file: the button "+ Crear la mía" starts a plant from scratch or from a copy of a factory, with a card per step. It stays in the browser and can be saved as JSON for the commands above.
2. **From a production log**, also on the 3D page ("+ Desde un histórico": pick an Excel workbook or a CSV, or paste the rows) or with a command: `python3 -m plantsim.lotlog log.csv --out my_plant.json --check fit.html` estimates stages, hours, machines, changeovers, shifts and the hours when lots enter from a CSV or .xlsx with lot, stage, start and end (better with product and resource; when the columns have other names, choose them on the page or with `--columns`), adjusts the plant until it behaves like the log, and checks it on the last lots, which it has not used. From the page, that plant opens in the [3D twin](https://javiergonzalezmartinez.github.io/javiergonzalezmartinez/gemelo-digital/) and fills in the [ops-toolkit calculators](https://javiergonzalezmartinez.github.io/ops-toolkit/planta.html). To try it with a known answer, `--log-csv log.csv` writes the log of any example.
3. **By hand**, editing the JSON file described below.

| | |
|---|---|
| ![Editor](docs/img/editor.png)<br>The editor on the 3D page | ![Report](docs/img/report.png)<br>The report in Spanish |
| ![Log](docs/img/log.png)<br>A plant from a production log | ![PDF](docs/img/pdf.png)<br>The PDF that the 3D page saves |
| ![Gantt](docs/img/gantt.png)<br>What each machine does | ![Capacity](docs/img/capacity.png)<br>How much the plant can take |

Real production data stays on your computer or phone: nothing is sent anywhere. Do not commit it to a public repository.

The 3D page has a menu with five parts. **Planta**: use, Gantt, OEE of each machine, and energy with your own kW. **Probar**: move the sliders, keep scenarios, a challenge for each factory, the most the plant can take, and what a stopped machine costs. **Mejorar**: the ranking of improvements, the road map and the best combination. **Pedidos**: paste a list of orders and see which ones will be late. **Informe**: the report as a PDF.

## The plant file

`examples/pharma_flow.json`, `automotive.json`, `food.json`, `home_care.json` and `assembly.json` are the five factories. A stage looks like this:

    {"name": "Coating", "kind": "process", "loc": "coat", "servers": 1, "hours": 11, "cv": 0.15,
     "changeover": 6, "breakdown_p": 0.06, "repair": 4}

- **Kinds**: `process` (machines or people), `move` (forklifts, usually a shared `pool`), `wait` (time only, or rack positions with `capacity`), `hold` (a share `p` of the lots is held, some rejected), `wave` (leaves at fixed hours).
- **Calendar**: `window`, `workdays`, `breaks`. **Losses**: `changeover`, `breakdown_p` and `repair`, `retest_p`, `shortage_p`, `yield_min`, `pm_every_h`. **Space**: `buffer`. **Transport**: `vehicle` (`forklift`, `agv`, `pipe`, `conveyor`). **People**: `crew` (a group of `crews`) and `crew_n` (how many; 0.5 = one person for two machines).
- **Plant**: `release_every`, `release` (hours when lots enter), `arrivals` (a list of lots instead of a rhythm), `crews` (`{"Assemblers": {"shifts": [[6, 14, 6], [14, 22, 6]], "workdays": 5}}`), `products`, `horizon`, `warmup`, `seed`, `dispatch` (`fifo`, `same_product_first`, `edd`, `spt`, `cr`), `conwip`, `due_h`, `hours_factor`, `about` (title and names for the pages, target of the `challenge`), `economics` (`margin_per_lot`, `holding_per_lot_day`, `costs`; only for the road map and the report).
- **Drawing**: `machine` and `load` choose the shapes of the 3D view. Without them it guesses from the name.

Every field is described where it is defined, in [`plantsim/model.py`](plantsim/model.py). A misspelled key is reported, not ignored.

## What is real, illustrative, or not modelled

| | |
|---|---|
| Real (computed by the code) | the simulation, every event, state change, hash, KPI and count; the tests that check them |
| Illustrative (invented, labelled) | every duration, rate, failure probability and name in the examples |
| TBD in the specification, left TBD | simulation parameters; the defaults then invent nothing (ideal handshake, no extra holds, no shipment) |
| Not modelled | stock levels and purchase orders, vehicle traffic and charging, skills, absences and breaks of people, most of the 46 signals and 6 of the 26 KPIs. Each page lists what it leaves out; the full table is in [DETAILS](docs/DETAILS.md#what-the-twin-covers-of-the-spec-honest-list) |

Nothing here is validated against a real plant, so do not quote results as plant performance.

## How it is organised

| | |
|---|---|
| `plantsim/model.py` | the plant and its two engines (first-come first-served, and event-driven with buffers and queue rules) |
| `plantsim/engine.js` | the same model for the browser, checked lot by lot against Python |
| `plantsim/cli.py` | every output, registered in one place |
| `plantsim/view.py`, `plantsim/view3d/`, `plantsim/dashboard.py` | the animated plant |
| `plantsim/learn/` | the cover and the course |
| `plantsim/*.py` | one module per analysis; its docstring states the method, the source and the limits |
| `linesim/` | a smaller simulator of a line with buffers between stations: `python3 -m linesim examples/line.json` |
| `spec/`, `examples/` | tables of the specification and ready-to-run configs |
| `docs/` | [every feature in detail](docs/DETAILS.md), [one line per page](docs/OVERVIEW.md), [gallery](docs/GALLERY.md) |

## Tests

    python3 -m unittest discover -s tests -t .
    node --test tests/*.test.js

One of them drives the 3D page in Chrome or Chromium, without extra packages, and is skipped where there is none.

They run on every push and pull request. `pip install ruff && ruff check .` finds common mistakes.

To add an analysis: write a module with a function that computes and one that returns HTML, register it in `plantsim/cli.py` with `@page`, and add it to `PAGES` in `plantsim/demo.py`. The tests then run it on two different plants. To add a factory: copy one of the four, change its stages and check `--levers-view`, which also lists the nominal load of every resource.

## Rules and sources

Fictitious data only, no personal or employer data, no paid services. Public sources: ISA-88 / ISA-95 concepts, OPC UA, GS1 EPCIS, EU Annex 11, 21 CFR 11, public SAP Learning pages, and the methods cited in each module. MIT licence; three.js (MIT) is included in `plantsim/vendor`.
