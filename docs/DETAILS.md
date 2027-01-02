# How each part works

Reference for every feature: the five factories first, then everything in the order it was built (M1 to M75): what it does, the command, where the method comes from, what the tests check and what is **not modelled**. All data is synthetic and every number in the examples is illustrative. For a short introduction see the [README](../README.md); for one line per page see [OVERVIEW](OVERVIEW.md).

<details><summary>Contents</summary>

- [The factories](#the-factories)
- [What to improve first](#what-to-improve-first)
- [The limit of the plant, and a stopped machine](#the-limit-of-the-plant-and-a-stopped-machine)
- [People and shifts](#people-and-shifts)
- [Which orders will be late](#which-orders-will-be-late)
- [A plant from a production log](#a-plant-from-a-production-log)
- [Whole-plant model (plantsim)](#whole-plant-model-plantsim)
- [Signal and transaction layer](#signal-and-transaction-layer)
- [Deeper model (stage 3)](#deeper-model-stage-3)
- [Milestone 6: finite buffers and blocking (illustrative)](#milestone-6-finite-buffers-and-blocking-illustrative)
- [Event log (milestone 11)](#event-log-milestone-11)
- [M15: interface handshakes and seed scenario (synthetic)](#m15-interface-handshakes-and-seed-scenario-synthetic)
- [M16: handling units and pallets (synthetic)](#m16-handling-units-and-pallets-synthetic)
- [M17: forklift / AGV transport tasks (synthetic)](#m17-forklift--agv-transport-tasks-synthetic)
- [M18: quality status, holds and rejections (synthetic)](#m18-quality-status-holds-and-rejections-synthetic)
- [What the twin covers of the spec (honest list)](#what-the-twin-covers-of-the-spec-honest-list)
- [M19: live dashboard (one HTML file)](#m19-live-dashboard-one-html-file)
- [M21: analog process values with report-by-exception (synthetic)](#m21-analog-process-values-with-report-by-exception-synthetic)
- [M22: fault injection on process values (synthetic)](#m22-fault-injection-on-process-values-synthetic)
- [M23: what-if comparator with confidence intervals (synthetic)](#m23-what-if-comparator-with-confidence-intervals-synthetic)
- [M24: MQTT replay and OPC UA-style node list (synthetic)](#m24-mqtt-replay-and-opc-ua-style-node-list-synthetic)
- [M25: energy per stage and per lot (synthetic, placeholder kW)](#m25-energy-per-stage-and-per-lot-synthetic-placeholder-kw)
- [M27: heat map, material flow and Gantt (synthetic)](#m27-heat-map-material-flow-and-gantt-synthetic)
- [M28: OEE decomposition per stage (synthetic)](#m28-oee-decomposition-per-stage-synthetic)
- [M29: shifting bottleneck detector (synthetic)](#m29-shifting-bottleneck-detector-synthetic)
- [M30: calibration against a synthetic reference (synthetic)](#m30-calibration-against-a-synthetic-reference-synthetic)
- [M31: dispatch rule what-if, FIFO vs same product first (synthetic)](#m31-dispatch-rule-what-if-fifo-vs-same-product-first-synthetic)
- [M32: starvation guard for same product first (synthetic)](#m32-starvation-guard-for-same-product-first-synthetic)
- [M33: preventive maintenance what-if (synthetic, placeholder values)](#m33-preventive-maintenance-what-if-synthetic-placeholder-values)
- [One-command offline demo (M34)](#one-command-offline-demo-m34)
- [Pareto of lost hours (M35)](#pareto-of-lost-hours-m35)
- [Due dates and EDD dispatch (M37)](#due-dates-and-edd-dispatch-m37)
- [Queue rules: SPT and critical ratio (M38)](#queue-rules-spt-and-critical-ratio-m38)
- [Warm-up check with Welch's moving average (M41)](#warm-up-check-with-welchs-moving-average-m41)
- [How many replications? (M42)](#how-many-replications-m42)
- [Seeds needed to see a difference (M43)](#seeds-needed-to-see-a-difference-m43)
- [One-at-a-time sensitivity (M44)](#one-at-a-time-sensitivity-m44)
- [CONWIP release control (M45)](#conwip-release-control-m45)
- [Same seeds or not? (M46)](#same-seeds-or-not-m46)
- [Preventive-maintenance interval sweep (M47)](#preventive-maintenance-interval-sweep-m47)
- [Little's law check (M51)](#littles-law-check-m51)
- [Synchronised random streams (M52)](#synchronised-random-streams-m52)
- [Two-parameter calibration: identifiability (M54)](#two-parameter-calibration-identifiability-m54)
- [Repeat (rework) sweep (M55)](#repeat-rework-sweep-m55)
- [FME-022 yield below threshold (M56)](#fme-022-yield-below-threshold-m56)
- [FME-006 expired lot guard (M57)](#fme-006-expired-lot-guard-m57)
- [FME-024 manual entry error (M58)](#fme-024-manual-entry-error-m58)
- [FME-026 printer unavailable (M59)](#fme-026-printer-unavailable-m59)
- [FME-019 calibration overdue (M60)](#fme-019-calibration-overdue-m60)
- [FME-027 wrong label association (M61)](#fme-027-wrong-label-association-m61)
- [FME-001 wrong HU scanned (M62)](#fme-001-wrong-hu-scanned-m62)
- [FME-003 logical stock differs from physical (M63)](#fme-003-logical-stock-differs-from-physical-m63)
- [FME-004 negative available quantity (M64)](#fme-004-negative-available-quantity-m64)
- [FME-002 duplicate HU identifier (M65)](#fme-002-duplicate-hu-identifier-m65)
- [FME-029 audit record write failure (M66)](#fme-029-audit-record-write-failure-m66)
- [FME-023 unauthorized operation (M67)](#fme-023-unauthorized-operation-m67)
- [FME-025 task executed by unqualified person (M68)](#fme-025-task-executed-by-unqualified-person-m68)
- [Finite-capacity Gantt by resource (M69)](#finite-capacity-gantt-by-resource-m69)
- [FME-018 scale unstable (M70)](#fme-018-scale-unstable-m70)
- [FME-012 out-of-order messages (M71)](#fme-012-out-of-order-messages-m71)
- [FME-015 clock skew (M72)](#fme-015-clock-skew-m72)
- [FME-007 source presence missing (M73)](#fme-007-source-presence-missing-m73)
- [FME-021 phase interlock trip (M74)](#fme-021-phase-interlock-trip-m74)
- [FME-030 backup and restore failure (M75)](#fme-030-backup-and-restore-failure-m75)

</details>

## The factories

| File | Lot | Flow | What limits it |
|---|---|---|---|
| `pharma_flow.json` | one batch | dock, quarantine and sampling, dispensing, granulation, compression, coating, packaging, laboratory release, dispatch | the opening hours of the laboratories and QA |
| `automotive.json` | one rack of 60 parts | coils, stamping, robot welding, geometry check, e-coat, assembly, end-of-line test, just-in-time delivery | one press line that changes dies |
| `food.json` | 5,000 litres of milk, about 40,000 cups | tanker, intake laboratory, silos, pasteuriser, fermentation tanks, fruit mixing, cup filling, cold store, microbiology release | three fermentation tanks of about 7 hours |
| `home_care.json` | 10,000 litres, about 8,000 bottles | raw materials, dosing, mixers, storage tanks, bottling lines, palletising, warehouse | changeovers of the bottling lines, four products |
| `assembly.json` | one rack of 20 bicycles | parts, wheels, frames, final assembly, road test, packing | the assemblers: the same people move between four kinds of bench |

![Automotive](img/view3d_automotive.png)

They are generic processes written for this project with invented names and **illustrative** numbers. They do not describe any company, brand or site, and no source was used for the times. The release interval of the four newer ones was chosen so that one resource is close to its limit; with more slack nothing queues and there is nothing to learn. `tests/test_plants.py` checks the claim made about each one (8 seeds):

- **Automotive**: a second press, half the die change time or `same_product_first` each cut about 0.9 of 2.6 days of lead time. The rule costs nothing to buy.
- **Food**: a fourth fermentation tank cuts about 0.4 of 3.8 days; a third filler does nothing clear. Half of the release time of microbiology would cut more, if the method allowed it.
- **Home care**: a fourth line or half the changeover each cut about 0.75 of 3.3 days, a third mixer about 0.1. The mixers wait because the storage tanks are full. Grouping products does not help here: the tanks hold too few lots to choose from.
- **Pharma**: laboratories and QA open day and night cut the lead time by a third.
- **Assembly** (12 seeds): one more person in every shift cuts about 1.0 of 3.3 days, half the changeover about 0.6, another assembly bench about 0.2. The most loaded machine is at 23%: looking only at machines, this plant has no problem.

A result worth looking at: in the automotive plant, **halving the wait in the coil store makes things worse** (lead time +0.8 days). The wait shuffles the coils, so by luck some lots of the same part follow each other: 75% of the lots need a die change. With half the wait the parts keep their strict rotation and 84% do. The press was living off the disorder; `same_product_first` does it on purpose.

Keys that these plants use: `vehicle` on move stages (pipes and conveyors keep their `hours`, forklifts and AGVs take the time from the layout), `about` (title, what a lot is, names in Spanish), `fefo` (which stock the FEFO/FIFO view follows; in the food plant, finished lots with 25 to 35 days of shelf life).

## What to improve first

`python3 -m plantsim examples/automotive.json --levers-view levers.html --seeds 20`

![What to improve first](img/levers.png)

Takes the plant and tries every single improvement on its own: one more machine, tank or vehicle where the nominal load is 50% or more; half the changeover or half the breakdowns where they weigh; closed calendars open day and night; same product first in the queues; one more place in the buffers; half of a long planned wait. Each candidate runs over the same seeds as the plant as it is, and the page ranks the paired differences with 95% intervals. The list of candidates and the nominal loads are computed twice, in `plantsim/levers.py` and in `engine.js`, and a test compares them on nine plants. Where people do the work, a changeover also counts by what it takes from them.

It is the first step of the theory of constraints with numbers attached: find what limits the flow, relieve it, look again. Read it with care: costs and feasibility are not modelled (a fermentation cannot be halved), with 15 candidates one can look clear by chance, and two improvements together are not the sum of both. Check the winner with `--whatif` and more seeds.

### Road map, money and report

`python3 -m plantsim examples/automotive.json --roadmap-view roadmap.html` repeats that search: it applies the best clear improvement, looks again with it in place, and stops after `--roadmap-steps` (5) or when nothing else is clear. An improvement without a new machine goes first if it gives at least 85% of the best effect; `--no-buy` leaves the purchases out. It is greedy, so it misses a pair that only helps together.

`--combine-view combination.html` looks for that: every improvement on its own, every pair of the best twelve, the best pairs with one more, up to `--combine-max` (3), with four seeds each, and the best of each size again with twelve. With two equal machines in a row, both short of capacity, the road map finds nothing (helping one only moves the queue) and this finds the pair. In the automotive plant, half the wait for coils makes things worse on its own, and helps with a second press. `--budget 20000` keeps the sets that cost that or less, among the improvements with a cost.

Nothing is said about money until the config has the amounts. They are yours, no example has them:

    "economics": {"margin_per_lot": 900, "holding_per_lot_day": 6, "costs": {"setup|Stamping": 8000, "rule|": 5000}}

Value per year = clear extra lots x 52 x margin + clear reduction of lots in the plant x 365 x holding cost (lots in the plant = throughput x lead time, Little's law). It assumes that every extra lot is sold. The keys of `costs` are kind and stage: `add`, `setup`, `repair`, `wait` with a stage or pool; `rule|`, `buffer|`, `hours24|` alone.

`--report informe.html` puts it on one printable page in Spanish: what limits the plant, the road map, where the hours of a lot go (work, queue, planned wait, transport, blocked; they add up to the lead time) and the load of each resource.

## The limit of the plant, and a stopped machine

`--capacity-view` doubles the entry of lots until the output no longer follows: that output is the most the plant can take. Then it draws the lead time at 50% to 110% of it. `--stop-view` stops each resource in turn for `--stop-hours` (24), on a Tuesday at 8:00, and measures the extra lots inside, the delay and the time to recover. The automotive plant takes about 102 good lots a week and 104 enter, so a day without the press is never recovered.

The stop is a field of the stage, `"stop": [from_hour, hours]`, and works in both engines: no lot starts, and a lot inside waits until it is over. The method is in the docstring of `plantsim/limits.py`.

## People and shifts

    "crews": {"Assemblers": {"shifts": [[6, 14, 6], [14, 22, 6]], "workdays": 5}},
    ... {"name": "Bicycle assembly", "kind": "process", "servers": 5, "hours": 5.5, "crew": "Assemblers", "crew_n": 2}

A stage with a `crew` needs `crew_n` people of that group from the start of a lot to its end, changeover and repair included. 0.5 means that one person looks after two machines. When people are free they go to the lot that has waited longest, in any of their stages. Off shift the work stops where it is and goes on when there are enough people again. A shift may cross midnight (`[22, 6, 2]`).

The summary and the pages name a group as the bottleneck when it is the busiest resource, `--levers-view` tries one more person in every shift, and the 3D page has a slider for each group, its use, and the groups in the editor. Tests: one person for two machines makes what one machine makes; with equal shifts nobody works more hours than they are there; both engines agree lot by lot. When the next shift is smaller, what is already started goes on, so a group can show a little over 100%. Not modelled: skills, breaks other than between shifts, absences, walking time, overtime.

`release` limits the hours when lots enter (`{"window": [6, 22], "workdays": 5, "breaks": [[13, 14]]}`); `release_every` then counts open hours. `arrivals` replaces the rhythm by a list of `[hour, product, due]`.

## Which orders will be late

    python3 -m plantsim examples/automotive.json --orders examples/orders.csv --orders-start "2027-01-11 06:00" --orders-view orders.html

![Orders](img/orders.png)

The list is a CSV or an .xlsx with one row per order: order and due date, and if possible product, lots or units, and the date from which it can start. English or Spanish names. The orders go through the plant 20 times with its breakdowns, changeovers and shifts, starting full (`--orders-empty` for an empty plant), and three plans are compared over the same seeds: as listed, earliest due date first, and grouping the same product. An order is on time when it is late in fewer than 10% of the runs, late over 50%, at risk in between.

Earliest due date first is not always the best: it keeps the worst delay small, but with more work than capacity it can make every order a little late. The page therefore shows both, how many are late and how late the worst one is. The method and its limits are in the docstring of `plantsim/orders.py`; "Pedidos" on the 3D page does the same (`orders.js`), and a test compares both order by order. It knows nothing about missing material or people on leave, and rejected lots are counted apart, not made again.

## A plant from a production log

    python3 -m plantsim examples/home_care.json --log-csv log.csv
    python3 -m plantsim.lotlog log.csv --out my_plant.json --check fit.html

The log is one row per lot and step: lot, stage, start and end, and if possible product and resource; English or Spanish column names, ISO or Spanish dates, date and time in two columns, or plain hours. Other names: `--columns "lot=Trace_ID,stage=Station_number"`, or choose them on the page. It can be a CSV or an .xlsx workbook (`plantsim/xlsx.py`, standard library only); the header may be under a title or in another sheet. The method and its limits are in the docstring of `plantsim/lotlog.py`. Tested against plants whose answer is known: from the logs of the automotive, home-care and pharma plants it gives back every number of machines and every changeover within 10%. Then `plantsim/logtune.py` replays the lots of the log, each entering when it did, and keeps the changes that bring the waits before each step closer to the log: the same people at several steps, two people per machine, a planned wait, or the rule that runs the same product first. It adjusts with the first two thirds of the lots and is checked on the last third. In 18 logs of the five example plants (three seeds, with and without that rule) the lead time of those last lots was within 30% in all of them, from 27% short to 20% long, most within 12%; before tuning, the automotive logs with that rule were more than double.

It also reads fast lines, where a piece takes minutes: consecutive small operations of a piece in the same station become one, people who take turns at a station count as the number that work at once, and lots that only enter in working hours get an entry calendar (`release`), with the machines closed at night when nothing ever starts then. Checked on the public log of a television assembly line (12 stations, 3,165 sets, not included here): 6.3 simulated minutes against 7.0, and 4,208 sets a week against 4,230.

What it cannot see: breakdowns inside the recorded time, priorities other than that rule, material, transport times. Shared people are a guess from when work stops and starts: the page lists everything it assumed. Over 30% of gap in lead time or throughput, it says that the fit is poor.

## Whole-plant model (plantsim)
Batch flow of a fictitious oral-solid-dose plant, warehouse receipt to dispatch: receipt and quarantine, QC sampling and release (day shift), dispensing, granulation, compression, coating, packaging, QC lab release (retests), QA record review, dispatch waves. Changeover and cleaning when the product changes, breakdowns, working calendars.

    python3 -m plantsim examples/pharma.json --view plant.html

`plant.html` is an offline interactive 2D view: floor-plan layout, lots as moving entities, forklifts as a shared resource pool, live charts (lots in the plant, cumulative finished, utilisation) and a parameter panel (release rate, servers per stage, forklifts, transport time, breakdowns, changeovers, 24/7 labs). Changing a parameter re-runs the simulation in the browser with `plantsim/engine.js`, a port of the Python model. The panel also sets the queue rule and the largest number of lots allowed in the plant (CONWIP).
Use `examples/pharma_flow.json` for the material flow (dock, warehouse quarantine, dispensing, intermediate store, production, finished-goods hold, shipping) with forklift transport. Deep links: `#t=381&s=0.5&fk=1&sp=3&q=same_product_first&cw=8` = start time, speed of the animation, forklifts, forklift speed (km/h), queue rule, lots allowed in the plant.

### 3D view

    python3 -m plantsim examples/pharma_flow.json --view3d plant3d.html

![3D view](img/view3d.png)

One offline HTML file (page text in Spanish) on the same `engine.js` as the 2D view: orbit and zoom, a 2D plan button, tap a lot to follow it, and live parameters compared with the base case. three.js r128 (MIT, in `plantsim/vendor`) is inlined. It draws any plant: rooms, aisles and doors come from the layout, the machines from the key `machine` of each stage (or a guess from its name), the look of the lots from `load`. `--view3d-with b.json,c.json` puts more plants in the same page.

The light of each machine comes from the simulation: working, changeover, breakdown, preventive maintenance, blocked or idle. Tanks take the colour of the product they hold. The section "Qué mejoro primero" runs the candidates of `--levers-view` in the browser with 12 seeds each, in the background; a result can be applied, or ruled out as impossible, and the search repeated. "Hacer la hoja de ruta" does it up to five times. With your own amounts it adds the yearly value and the payback.

The editor ("+ Crear la mía", or "Editar una copia" on any plant) builds a plant with a card per step; the floor plan is drawn automatically. It is kept in the browser (localStorage) and can be copied as JSON, which the Python commands accept, or loaded from a file.

The panels are in five groups, one at a time: Planta, Probar, Mejorar, Pedidos, Informe. Lead times are written in days, hours or minutes, whatever suits the plant. More panels (`plantsim/view3d/tools.js`, `limits.js`, `orders.js` and `usage.js`):

- **"+ Desde un histórico"**: the method of `plantsim.lotlog` in the browser (`lotlog.js`; a test feeds both the same files). It takes an .xlsx workbook, a CSV with `;`, `,` or tabs, in UTF-8 or as Excel saves it, or rows pasted from a spreadsheet. The plant can then be opened in the 3D twin and in the calculators of ops-toolkit: it travels inside the link, after the `#` (`share.js`), so it is not sent to a server, but whoever has the link can read it.
- **"Qué hace cada máquina"**: a Gantt chart with one row per machine, in step with the clock of the 3D view. The colour is the product; a thin line marks closed hours. A tap on a bar says what it is and follows that lot.
- **"Cuánto puede dar la planta"** and **"Y si se para una máquina"**: the method of `--capacity-view` and `--stop-view`, with 12 seeds.
- **"La mejor combinación"**: the method of `--combine-view`, with the best sixteen improvements and ten sets, up to four changes, and a budget if you give the costs.
- **"Qué pedidos llegarán tarde"**: see [orders](#which-orders-will-be-late).
- **"OEE de cada máquina"** and **"Energía"**: the definitions of [M28](#m28-oee-decomposition-per-stage-synthetic) and [M25](#m25-energy-per-stage-and-per-lot-synthetic-placeholder-kw). There is no kW value until you write yours: working, and switched on without working (also used for changeovers and repairs).
- **"Guardar escenario"**: up to eight per plant, kept in the browser, each simulated over the same 12 seeds as the base case. They are calculated again when the plant changes.
- **"Reto"**: the target and the points are in `about.challenge`. Costs: another person in every shift 4, another machine 3, open day and night 3, half a changeover, breakdowns or wait 2, queue rule 1. The seeds are fixed, so the same answer always gives the same result. A test checks that each challenge can be won, and not with a single change.
- **"Informe"**: the content of `--report`, with 12 seeds, for the plant as it is on screen, and saved as an A4 PDF by a small writer of our own (`pdf.js`, no library).

Drawing only, not modelled: machine shapes, enlarged lots and vehicles, trucks, empty trips, and the path of pipes and conveyors (their time is the `hours` of the stage).

Tests: `python3 -m unittest discover -s tests -t .` and `node --test tests/`. The JS engine is checked against Python: every lot finishes at the same time with randomness off, for the plain flow, finite buffers, each queue rule, CONWIP, maintenance, product times and all of them together; with randomness on, means over 20 to 30 seeds agree within a few percent. Only `sync_streams` is not in the JS engine (it pairs random draws between scenarios and does not change the plant).

Not modelled: stock-level based material shortages, campaign sizing (finite buffers, holds and material waits were added later, see below). All numbers are invented and illustrative.

## Signal and transaction layer
Every simulated lot generates PLC/sensor events (dock door, barcode scans, scales, conveyors, palletizer states, labelling, serialization, forklift RFID), WMS events (goods receipt, putaway and transfer orders, bin status), QA/LIMS events and ERP events (goods receipt, quarantine to unrestricted release, goods issue to production order, operation confirmations, backflush, outbound delivery and goods issue). The page shows a live log with filters per kind and lot, an events-per-6h chart, and CSV/JSON export.

The ERP events are **SAP-style, simulated, not a real SAP integration**. They use generic concepts and only movement types 101, 261 and 321, which are named on public SAP Learning pages (checked 1 Oct 2026):
- https://learning.sap.com/courses/inventory-management-and-physical-inventory-in-sap-s-4hana/posting-a-goods-receipt-with-reference (101)
- https://learning.sap.com/courses/implementing-sap-s-4hana-cloud-public-edition-manufacturing/executing-production-orders_eebd35c8-b7ed-4f36-bd4a-fb527dfa1322 (261)
- https://learning.sap.com/courses/inventory-management-and-physical-inventory-in-sap-s-4hana/performing-transfer-postings (321)

Document numbers are simulated sequence numbers. No SAP field names or transaction codes are used; a test restricts movement types to those three. Event texts live in the config (`events` per stage), so they can be changed without code.

## Deeper model (stage 3)
- **Transport from layout distance**: `m_per_px`, `speed_kmh`, `handling_min` in the config. A leg takes Manhattan distance between area centres divided by forklift speed, plus handling (load and unload). No traffic, turning or battery model.
- **QA holds and deviations**: stage kind `hold` (probability `p`, duration, QA calendar, `reject_p`). Rejected lots leave the plant and do not count as throughput; the page shows them and the log records the deviation, the hold and the rejection. The example rates are illustrative and set high enough to be visible.
- **FEFO vs FIFO**: raw-material lots get a simulated shelf life; each dispensing picks from released, unconsumed lots by earliest expiry (FEFO) or earliest release (FIFO). The page counts the picks where the two rules differ. Tested against an independent brute-force recomputation.
- **MQTT-style message view**: each signal can be shown as a topic and JSON payload (`fictitious-plant/<area>/<device>`, invented naming), exportable as JSON lines. No broker or real protocol is involved.
- **Palletizer detail**: pattern (5 layers x 12 cases), robot pick and place per layer, pallet complete with case count.
Still not modelled: stock-level based material shortages, AGV traffic, real OPC UA/MQTT/IDoc interfaces.

## Milestone 6: finite buffers and blocking (illustrative)

A process or move stage can have `buffer`: the maximum number of lots waiting in front of it (absent = unlimited). When any stage has a buffer, an event-driven engine runs (`simulate_des` in Python, `simulateDES` in `plantsim/engine.js`). Without buffers the old engine runs unchanged.

- Semantics: block-after-service. A finished lot stays on its resource (machine or forklift with the pallet) until the next stage has room. Blocked lots are released in FIFO order.
- Cross-checks: with no blocking the new engine gives the same times as the old one for every lot; lots are conserved; JS and Python match on times, blocked hours and max queue; buffer limits are never exceeded (see tests).
- Example `examples/pharma_buffers.json`: 7.9 batches/week and 8.83 days lead time, against 7.7 and 9.01 without buffers (single run, illustrative). Most blocked resource-hours are forklift moves holding a pallet.
- Learn: with finite buffers, forklifts blocked holding pallets become a hidden bottleneck.
- Limits: no AGV path conflicts, material availability is a simple chance of a wait per lot (`shortage_p`, `shortage_hours` on process stages: the resource waits idle), no stock levels or purchase orders; no shift-level staffing (a stage can have daily `breaks` gaps: `"breaks": [[6,6.5]]` = no new lot starts 06:00-06:30; a running lot is not interrupted), wave and hold stages have no capacity limit (a wait stage can have one: `"capacity": N`, modelled as N resources, shown as a process in the view), nothing validated against a real plant. A buffer of 0 means direct hand-off, in Python and in the view.

## Event log (milestone 11)

`python3 -m plantsim examples/pharma_flow.json --events events.jsonl` writes the simulated run as canonical events (EPCIS-style fields: class, type, action, event/record time, correlation and causation ids, sequence number, object ids, result, payload hash). `examples/canonical-event.schema.json` is the schema provided by Javi (synthetic / anonymised digital-twin spec); `plantsim/events.py` validates events against the subset of JSON Schema it uses, with no external library. Ids are pseudonyms (LOT-000001, EQ-STAGE-03) on a fixed synthetic start date. The tables of the spec (state machines, signals, KPIs, handshakes, failures, parameters) are in `spec/*.json`; parameters marked TBD there stay TBD. Not a real MES or historian, not validated against a real plant.

### State machines (milestone 12)

`plantsim/fsm.py` loads the transition tables from `spec/state_machines.json` (8 machines). An event is allowed only if the table has a row for that machine, state and event; otherwise `IllegalTransition` is raised, the state is kept and the attempt is logged. The event log now drives JOB_ORDER (one per lot) and PHASE_EXECUTION (one per lot and stage); each such event carries `state_before_hash`, `state_after_hash` and the transition in `reason_code`. Not yet driven: machine item/operation mode, handling unit, transport task, quality status and message machines (the tables are loaded and tested). Guards in the spec are text and are not evaluated.

### Machine telemetry (milestone 13)

`python3 -m plantsim examples/pharma_flow.json --telemetry tele.jsonl` writes sensor events (state-change sampling) for every process/move stage: item_state (SIG-0001), operation_mode (SIG-0002), cycle_counter (SIG-0003), operating_time in seconds (SIG-0004) and, for single-server stages, job_id (SIG-0010). They are driven by the MACHINERY_ITEM_STATE and MACHINERY_OPERATION_MODE machines from the spec and validate against the canonical schema. A stage with several servers is treated as one equipment (EXECUTING while at least one server works). Not produced because the simulation has no basis for them: power, safety, fault, alarm, speed, temperature and other process values; signal quality is always GOOD; the SETUP mode is not used (changeover is not traced per equipment). Synthetic, not a real historian or OPC UA.

### KPIs from the event log (milestone 14)

`python3 -m plantsim examples/pharma_flow.json --kpis kpis.html`. `plantsim/kpis.py` computes, from the events only: throughput (KPI-001), lead time (002), cycle time per stage (003), queue wait per stage (004), time-average WIP (005), utilisation per stage as time executing (006), sensor good-quality share (018, 100% by construction) and scrap rate on a lot basis (026). Tests compare them with the simulator's own numbers: throughput, lead time, scrap count and utilisation agree (timestamps are rounded to milliseconds); queue wait agrees for stages without changeover, and is larger by the changeover time where there is one, because the traced start is after the changeover. Not computed, no basis in the log: first-pass yield, inventory, messages and the GxP KPIs.

A second table on the page, `resource_kpis`, comes from the simulator's counters and says so: blocking (KPI-007), idle or starvation (008), setup (009), downtime as repair plus preventive maintenance (010) and rework as repeated runs over all runs (025), per process stage as shares of servers x window. The states add up to 100%. The window counts 24 hours a day, so idle includes the hours outside a stage's calendar.

## M15: interface handshakes and seed scenario (synthetic)

`python3 -m plantsim examples/seed_scenario.json --messages out.jsonl` emits HS-001 MOVE_REQUEST message events (sent, timeout/rejected, retry, acknowledged, reconciled, dead-lettered, duplicate discarded) on the MESSAGE state machine, validated against the canonical schema. KPI-015/016/017 are computed from them.

- Parameters (ack latency, timeout, loss, nack, duplicate, retries) come only from the `handshake` key of the config. The spec leaves them TBD, so with no config the handshake is ideal (100% success, zero latency). The values in `examples/seed_scenario.json` are illustrative.
- Failure catalogue: FME-009/013 (timeout), FME-011 (duplicate), FME-014 (rejection) are modelled; FME-016 is the existing `breakdown_p`. The other failure modes in `spec/failures.json` are NOT modelled.
- `examples/seed_scenario.json`: capacities and equipment ids from the synthetic seed; every time is an illustrative placeholder. 1 lot stands in for 1 handling unit.
- Not a real SAP or MES integration. Synthetic data only.

## M16: handling units and pallets (synthetic)

`python3 -m plantsim examples/seed_scenario.json --handling hu.jsonl --handling-view hu.html` emits HANDLING_UNIT state-machine events (state hashes, spec table) for every lot:

- input HUs: label, quarantine, release, reserve, pick, move, consume at the first process stage, empty, closed;
- finished pallets for lots that finish accepted: `pallet.built` (palletizing; an object event that is NOT a state change in the spec), label, quarantine, release, and load/dispatch only if `ship_delay_h` is given.

Parameters (`hu_per_lot`, `hu_per_pallet`, `release_delay_h`, `ship_delay_h`) come from the `handling` key; the spec has no values, so the defaults invent nothing (1 HU per lot, no shipment) and the ones in the seed scenario are illustrative placeholders. Not modelled: incoming-material QA, partial HUs/returns, HU moves after the first one, HOLD flows (next milestones).

## M17: forklift / AGV transport tasks (synthetic)

`python3 -m plantsim examples/transport_stress.json --transport tt.jsonl --transport-view fleet.html` emits TRANSPORT_TASK state-machine events (queued, assigned, accepted, picked, departed, route blocked/cleared, dropped, completed) for every move stage, with a finite fleet taking tasks FIFO. KPI-004 queue wait, KPI-006 fleet utilisation and KPI-014 task on time are computed; the page sweeps 1-4 vehicles.

- It is an overlay: the vehicle carries the load for the modelled move time, and a late vehicle does not delay the plant model. No travel time is invented. A task is requested when the plant model starts the move.
- Parameters (`fleet_size`, `accept_h`, `route_block_p/h`, `due_h`) come from the `transport` key. The spec has no values: defaults mean unlimited vehicles, no blocking, and KPI-006/014 not computed. `examples/transport_stress.json` is a stress variant with illustrative values so the fleet size matters.
- Not modelled: move.timeout and retry, cancelled tasks, travel to the pick-up point, charging, routes.

## M18: quality status, holds and rejections (synthetic)

`python3 -m plantsim examples/seed_scenario.json --quality q.jsonl --quality-view q.html` emits QUALITY_STATUS state-machine events for every finished lot (release after sample and lab, deviation hold then release, rejection, optional extra hold after release) and computes KPI-023 HoldExposure and KPI-011 FirstPassYield at lot level. Holds and rejections reuse the plant model's own QA hold stage, so the plant and the event log agree (a test checks the rejected lots match). Sample time, lab time and extra holds come from the `quality` key; the spec has no values, so the defaults add nothing (the seed scenario's values are illustrative). Not modelled: expiry (needs a shelf life, TBD), retests, partial release.

## What the twin covers of the spec (honest list)

| Spec item | Status |
|---|---|
| State machines (8) | all 8 used: JOB_ORDER, PHASE_EXECUTION, MESSAGE, HANDLING_UNIT, TRANSPORT_TASK, QUALITY_STATUS. MACHINERY_ITEM_STATE and MACHINERY_OPERATION_MODE through the signals |
| Signals (46) | 5 always produced (SIG-0001/0002/0003/0004/0010) plus any analog signal SIG-0013..0026 you configure per stage (M21; the demo config uses temperature, rpm, vibration_rms). The rest (temperature, pressure, mass, flow, barcode, RFID, ...) have no basis in the simulation and are NOT produced |
| Failure modes (30) | modelled: FME-005 (hold after release, `hold_p`), FME-008 (destination full, via finite buffers), FME-009/013 (ACK lost/timeout), FME-010 (route blocked, `route_block_p`), FME-011 (duplicate), FME-014 (rejection), FME-016 (breakdown), and with the M22 config FME-017 (sensor drift), FME-019 (calibration overdue), FME-020 (parameter excursion), FME-028 (stochastic excursion), and with `yield_min` set (M56) FME-022 (yield below threshold), FME-006 as a measured guard (M57, no feedback), FME-024 as an error layer on finished lots (M58), FME-026 as a printer layer (M59), FME-019 as a calibration calendar layer (M60), FME-027 as a wrong-label layer with a verification scan (M61), FME-001 as a wrong-scan layer with reject and rescan (M62), and FME-003 as a posting-error layer with cycle counts (M63), and FME-004 as a check-then-post race layer (M64), and FME-002 as a random-id birthday layer (M65), and FME-029 as a storage-outage layer with fail closed against fail open (M66), and FME-023 as a role-mismatch layer with an alert review queue (M67), and FME-025 as a qualified-pool queue (M68). and FME-018 as a weighing-stability layer (M70), and FME-012 as a sequence buffer with timeout (M71), and FME-015 as a clock-drift layer (M72), and FME-007 as a blind-retry against reconcile layer (M73), and FME-021 as an interlock-trip layer with safe hold against abort and rerun (M74), and FME-030 as a backup fault and restore-test layer (M75). All 30 records of `spec/failures.json` now have some layer (the older ones as config options, the rest as separate analysis pages); every layer is a simplified model with placeholder numbers (see each section for what it leaves out) |
| KPIs (26) | 20 computed: 001-006 (006 also for the vehicle fleet), 007-010 and 025 (resource states and rework, from the simulator's counters), 011 (lot level), 014 (only with `due_h`), 015-018, 023, 024 (with M22 limits), 026. Not computed: 012-013 inventory and FEFO, 019-022 data freshness, clock skew, audit and signatures |
| Parameters marked TBD | stay TBD: the examples use labelled illustrative values |

## M19: live dashboard (one HTML file)

`python3 -m plantsim examples/dashboard_demo.json --dashboard dashboard.html` writes a single self-contained page (no network): the animated plant (forklifts, lots, buffers, live parameter panel, charts, signal stream) plus a **digital twin layer** synchronised with the animation clock. The layer shows, for the current time, cumulative counts (canonical events, lots dispatched/rejected, active quality holds, transport tasks done, messages reconciled and retried, pallets in quarantine and shipped) and the latest events from the transport, message, quality, pallet and plant streams, with their state changes. Open it with `#t=700` to jump to a time.

- The twin layer is precomputed in Python for the loaded config (same seed and plant model). If you change a parameter in the animation panel, the animation re-runs but the layer does not, and the page says so. Counts run from hour 0 (include warm-up), so they differ from the steady-state cards.
- `examples/dashboard_demo.json` = the fictitious pharma plant plus illustrative `handshake`, `handling`, `transport` and `quality` parameters (the spec has no values).

## M21: analog process values with report-by-exception (synthetic)

`python3 -m plantsim examples/dashboard_demo.json --process-values pv.jsonl --process-view pv.html` produces analog signals (spec SIG-0013..0026: temperature, pressure, rpm, mass, vibration, ...) for the stages named in the `process_values` config key, as sensor events with the spec's signal id and unit.

- Model: first-order response, `dx/dt = (setpoint - x)/tau`, setpoint = `run` while the equipment executes and `idle` otherwise (exact solution between samples), plus seeded Gaussian measurement noise. Textbook model, no plant physics.
- Sampling: every `sample_s` seconds, reported by exception with an **absolute deadband**, as in the OPC UA DataChangeFilter: "Generate a Notification if absolute value of (last cached value - current value) > AbsoluteDeadband" (OPC 10000-4, section 7.22.2, https://reference.opcfoundation.org/specs/OPC-10000-4/7.22.2, read 2 Oct 2026). The first sample is always reported. In the demo the deadband keeps 1 to 6% of the samples.
- Every number (idle, run, tau, noise, sample time, deadband) comes from the config and is illustrative; the spec has none. No config, no events. Not modelled: sensor drift, calibration, bad or stale quality (always GOOD), coupling between signals, percent deadband.

## M22: fault injection on process values (synthetic)

Each analog signal of the `process_values` config can carry `limits` (`low`/`high`, optional `hysteresis`) and a list of `faults`, with the injection types the spec names in `spec/failures.json` (column "Inyección simulación"):

| Fault | Spec id | Injection | What the code does |
|---|---|---|---|
| `drift` | FME-017 sensor drift | drift ramp | adds `rate_per_h` x hours since `start_h` to what the sensor reports (ground truth unchanged) |
| `step` | FME-020 parameter excursion | sensor step/outlier | adds `delta` between `start_h` and `start_h + dur_h` |
| `stochastic_excursion` | FME-028 temperature excursion | stochastic excursion | seeded exponential arrivals (`rate_per_100h`), each lasting `dur_h` with `delta` |
| `calibration_overdue` | FME-019 calibration overdue | calendar event | from `valid_until_h` the signal quality is UNCERTAIN |

A limit evaluator opens and closes `excursion.opened` / `excursion.closed` events (KPI-024 ExcursionDuration). `hysteresis` closes an excursion only when the value is back inside the limit by that margin, so measurement noise does not chatter an excursion open and closed. Note what the picture shows: a slow **drift is not an excursion until it crosses the limit, then it looks exactly like one** (false excursions at the end of the run), which is why the spec detects drift by calibration/analytics, not by limits.

- Sources: injection types and detection from the provided spec (`spec/failures.json`); UNCERTAIN as "the operation was partially successful and results might not be suitable for some purposes" in OPC 10000-4 section 7.38.1 (https://reference.opcfoundation.org/specs/OPC-10000-4/7.38.1, read 2 Oct 2026); absolute deadband as in M21.
- All rates, deltas, dates and limits come from the config and are illustrative. Not modelled: FME-018 scale unstable (needs a weighing capture flow), FME-026 printer unavailable (a separate layer since M59), the safe responses (holding the batch, quarantining material, removing the instrument from eligible resources), detection by analytics, drift correction.

## M23: what-if comparator with confidence intervals (synthetic)

`python3 -m plantsim examples/whatif_a.json --whatif examples/whatif_b.json --seeds 20 --whatif-view whatif.html`

Runs scenario A (the main config) and scenario B (another config file) over N replications with consecutive seeds. For each metric it prints the mean and 95% confidence interval of each scenario, and the paired difference B - A per seed with its own interval. A difference is called "clear" only when that interval does not contain 0. Intervals use the Student t distribution (`mean +/- t * s / sqrt(N)`), following the NIST/SEMATECH e-Handbook, sections 7.2.2.1 and 7.3.1.1 (read 2 Oct 2026). The t quantile is computed in the code and tested against the published values for 1, 10 and 30 degrees of freedom.

The example pair is illustrative: B is A with a second coating unit. In one run of 20 seeds, throughput and lead time differ clearly, rejected lots do not. The numbers depend on the placeholder parameters and mean nothing about a real plant.

Not modelled: common random numbers across different structures (the paired difference is valid but the variance reduction is not guaranteed), correction for many comparisons, stopping rules. Busiest-stage utilisation saturates at 100% in this example, so it carries no information there.

## M24: MQTT replay and OPC UA-style node list (synthetic)

`python3 -m plantsim examples/pharma_flow.json --mqtt out.jsonl --opcua-nodes nodes.json --mqtt-view replay.html`

Turns the telemetry events into a file of MQTT messages whose topics follow the Eclipse Sparkplug namespace, `spBv1.0/<group>/<NBIRTH|DBIRTH|DDATA|NDEATH>/<edge node>/<device>` (Sparkplug specification 2.2 and the 3.x asciidoc, read 2 Oct 2026). `seq` runs 0-255 and wraps; each device gets a DBIRTH at its first event and DDATA afterwards. Group, node, device and signal ids are synthetic.

Not real Sparkplug on the wire: payloads are JSON, real Sparkplug B uses Protocol Buffers. DBIRTH here carries only the first metric seen, while the specification expects the full metric set of the device. No broker, QoS, retained flags, NCMD/DCMD or primary-host STATE. The node list (76 variable nodes in the example) is flat: NodeId in a string namespace, BrowseName, DataType. It is not an OPC UA NodeSet and no server exists. Tests check topic shape, continuous seq with wrap, birth before data per device, unique node ids and matching change counts.

## M25: energy per stage and per lot (synthetic, placeholder kW)

`python3 -m plantsim examples/energy_demo.json --energy energy.html`

Energy is power times time: 1 kWh is 1 kW for 1 hour, 3.6 MJ (Wikipedia, kilowatt-hour, read 2 Oct 2026). The calculator takes the hours each machine spends in process, setup, repair and idle from the simulation and multiplies them by the kW you put under the config key `energy` (`default` for process stages, `stages` per stage name). It reports kWh per stage and state, per week, and per finished lot (window energy divided by lots finished in the window, a plant average).

Every kW value in `examples/energy_demo.json` is an illustrative placeholder, not a measurement of any machine. Stages without a power entry are listed as "no kW configured". The ISO 50001 page was only seen as a listing, the standard was not read, so there is no claim of conformity. Not modelled: part-load curves, start-up peaks, HVAC, cleanroom and compressed-air base load, cost, CO2, vehicle energy unless given as a stage, per-lot tracing. Tests check kWh = kW x hours, hours add up to capacity, doubling kW doubles energy, defaults apply only to machines.

## M27: heat map, material flow and Gantt (synthetic)

`python3 -m plantsim examples/pharma_flow.json --flow-view flow.html`

Three views from the simulated batch traces (stage, arrive, start, end): a utilisation heat map (occupied share of each process stage per 7-day bucket), a Sankey-style material flow between process stages with the rejected branch, and a Gantt of the first finished lots (grey = waiting before a stage, colour = stage kind). The page is one HTML file with inline SVG.

Limits: the heat map shows occupied time, which can include repair or setup inside a stage, not value-adding time. The flow diagram skips transport and wait stages and counts a lot at a stage if its trace reaches it; it is a drawn diagram with simple curves, not a layout-optimised Sankey. The Gantt axis is in simulated days, not calendar dates, and does not show shifts. Tests check heat values stay in 0-100%, occupied hours match the traces, lot counts are conserved along the flow, and each Gantt lot is sequential.

## M28: OEE decomposition per stage (synthetic)

`python3 -m plantsim examples/pharma_flow.json --oee-view oee.html`

Availability, performance and quality per process stage, their product, and a loss waterfall for the most loaded stage (planned time, no lot waiting, setup, repair, run time, speed loss, rejected lots). The three-factor structure is the one at oee.com/oee-factors (read 2 Oct 2026). The formulas are choices made in `plantsim/oee.py` and written at its top: availability is busy / (busy + setup + repair); performance is the nominal process time of the stage times the lots finished, divided by busy time; quality is one minus the rejected share, attributed to the last process stage a lot reached; OEE x loading puts it back on planned time.

Read the numbers carefully: performance here only reflects the variability and repeated steps drawn by the simulation around the configured nominal time, so values near 100% do not say anything about a real line, and it can go above 100% (not clamped). Not modelled: minor stops, shift calendar removed from planned time, rework, per-product ideal times. Tests check A x P x Q = OEE, bounds, that time adds up to planned, that a plant without losses gives availability 1 and performance about 1, and that rejected lots add up to the simulation's count.

## M29: shifting bottleneck detector (synthetic)

`python3 -m plantsim examples/whatif_a.json --bottleneck-view bottleneck.html`

Applies the active period method of Roser, Nakano and Tanaka (Winter Simulation Conference 2002, preprint read 2 Oct 2026): the stage with the longest uninterrupted active period at a given moment is the momentary bottleneck. Sampled every hour in the window; a strip timeline shows who it was, a table gives the share of time and the number of shifts.

Choices and limits, all in `plantsim/bottleneck.py`: a stage is active while any of its servers works (union of busy intervals), which makes multi-server stages look longer-active than a single machine, so a 3-server stage such as QC lab can dominate even though the utilisation heat map points at Coating; the two views answer different questions and should be read together. Setup time is not in the traces. Moments where the two longest periods differ by less than 5% are "unclear" and do not count as shifts. In the example (illustrative parameters) the bottleneck changes 152 times in 12 weeks, which says the line has several near-equal constraints, not that a real plant behaves this way. Not modelled: a real-time variant, tool changes, a significance test. Tests check disjoint periods, shares sum to 1, the margin effect, shift counting, and a one-machine line.

## M30: calibration against a synthetic reference (synthetic)

`python3 -m plantsim examples/whatif_a.json --calibrate-view cal.html --calibrate-truth 10`

A hidden "truth" (a mean process time for one stage, here Coating = 10 h while the model starts at 11 h) generates a reference summary: mean throughput and mean lead time over 12 seeds. The model is then calibrated by changing only that parameter: a coarse grid over the model value +/- 3 h, then a finer grid around the best point, each point averaged over 8 other seeds. Loss is the sum of squared relative errors of throughput and lead time. The idea (compare model behaviour with the system, adjust, repeat) is the operational validity step described by Sargent, WSC 2011 (read 2 Oct 2026).

What it shows: the search recovers a known value in a controlled case (fitted 10.2 h against a truth of 10.0 h in the example). The loss curve is nearly flat between about 9.7 and 10.5 h, so the error of 0.2 h is within the noise of a few seeds, and more seeds would narrow it. What it does not show: that the model is valid for a real plant, that several parameters can be fitted together, or what a wrong model structure does. The truth is never inside the search, only used to generate the reference; a test checks the fit stops at the edge when the truth is outside the range.

## M31: dispatch rule what-if, FIFO vs same product first (synthetic)

`python3 -m plantsim examples/dispatch_fifo.json --whatif examples/dispatch_same_product.json --seeds 20 --whatif-view dispatch.html`

The event-driven engine gets a queue rule, config key `dispatch`: `fifo` (default, unchanged) or `same_product_first`: when a resource frees up and a changeover would cost time, it takes the oldest waiting lot of the product it last made, otherwise the oldest lot. The idea of setup-oriented rules for sequence-dependent setups comes from the abstract of "Dynamic job-shop scheduling with sequence-dependent setup times: simulation modeling and analysis" (Int. J. Adv. Manuf. Technol., 2007, abstract read 2 Oct 2026; the paper itself was not read and its rules are not implemented here).

In the example (illustrative changeover times, three products, 20 seeds), the rule cuts setup hours by about 775 h in the window and raises throughput by about 3 batches a week, both clearly outside the confidence interval of zero. The example is chosen with heavy changeovers, so the size of the gain says nothing about a real line. Rejected lots go up because more lots finish in the window, not because the rejection probability changed. The rule runs in the event-driven engine, which is chosen automatically; the example configs also give every process and move stage a very large `buffer` that never blocks, so both scenarios use the same engine. Not modelled: a starvation limit for lots of the less frequent products (the longest queue wait fell in this example, but that is not guaranteed), due dates, other rules (shortest process time needs per-product times, which the model does not have). Tests check the field, bad values, that a single product or zero changeover gives identical results to FIFO, fewer setup hours, and that existing suites still pass.

## M32: starvation guard for same product first (synthetic)

`python3 -m plantsim examples/dispatch_same_product.json --dispatch-sweep guard.html --guards 24,72,168 --seeds 10`

Config key `dispatch_max_wait_h`: with `same_product_first`, a lot that has waited longer than this goes first even if it needs a changeover. The idea is aging, the standard way to stop low-priority tasks waiting forever in a scheduler (Wikipedia, "Aging (scheduling)", read 2 Oct 2026; an operating-systems description used here as an analogy, not a published factory rule). The sweep runs FIFO, no guard and several guard values over the same seeds and shows setup hours and the longest queue wait with 95% intervals.

What the example shows (illustrative changeovers): there was no visible starvation problem. Without a guard the longest wait was already well below FIFO's, because the rule finishes more lots and the queues shrink. A tight guard (24 h) gives most of the benefit back (setup hours and throughput move toward FIFO); a loose guard (168 h) behaves like no guard. So here the guard only costs; it would matter in a plant where one product is rare, which this example does not test. The guard is a hard threshold, not a smooth ageing score, and does not bound the longest wait when every resource is busy (it only changes the order). Tests: a huge guard equals no guard, a tiny guard reproduces FIFO exactly, bad values are rejected, setup hours rise with a tight guard.

## M33: preventive maintenance what-if (synthetic, placeholder values)

`python3 -m plantsim examples/pm_a.json --whatif examples/pm_b.json --seeds 20 --whatif-view pm.html`

Three new stage keys, event-driven engine only (a stage with `pm_every_h` switches to it, like `buffer` does): `pm_every_h` (run-hours between preventive maintenance), `pm_hours` (its duration) and `wear_per_100h` (relative rise of `breakdown_p` per 100 run-hours since the last maintenance). With the defaults nothing changes (a test compares against the old output). The vocabulary of corrective versus preventive maintenance is the one in the introduction of "Maintenance Optimization for Repairable Deteriorating Systems under Imperfect Preventive Maintenance" (Mathematics 2019, introduction read 2 Oct 2026); the paper's models are not implemented.

The wear rule is this code's own assumption, not taken from any source, and all values in the examples (50% per 100 h, maintenance every 150 h taking 4 h on four stages) are illustrative placeholders. Within that assumption, 20 seeds show about 280 fewer repair hours for 104 maintenance hours and a small throughput gain (+0.35 batches a week, interval clearly above zero). That is a statement about this toy model, not about any real plant or maintenance interval. Not modelled: imperfect maintenance, condition-based triggers, spare parts, maintenance crews, a search for the best interval. The preventive hours are a separate counter (`pm`); the OEE page does not subtract them from planned time. The JS animation engine ignores these keys.


## One-command offline demo (M34)

`python3 -m plantsim.demo demo_out` runs the CLI on the bundled synthetic examples and writes every HTML page, several at a time, plus a grouped `demo_out/index.html` (no network, no dependencies). Fictitious plant; example values are illustrative placeholders. `tests/test_demo.py` checks that every flag used in the README exists in `cli.py` and that all pages are produced.

## Pareto of lost hours (M35)

`python3 -m plantsim examples/pm_b.json --pareto-view pareto.html` ranks loss causes per stage (repair, setup, PM, blocked, material wait) in resource-hours, with the cumulative line and an 80% marker. Concept as read at https://pmc.ncbi.nlm.nih.gov/articles/PMC10228985/ (2 Oct 2026). Hours, not money; queue waiting and idle time are not counted as losses. Example values are illustrative placeholders: in this example setup dominates only because of the placeholder changeover times.

## Due dates and EDD dispatch (M37)

Plant keys `due_h` (hours after release, a number or `{product: hours}`) and `dispatch: "edd"` (earliest due date first, event-driven engine). `python3 -m plantsim examples/due_fifo.json --whatif examples/due_edd.json --seeds 20 --whatif-view due.html` compares FIFO with EDD and adds tardy share, mean tardiness and maximum lateness (lateness = completion minus due date, as defined in the UCSB scheduling notes, https://sites.cs.ucsb.edu/~suri/ccs130a/Scheduling.pdf, read 2 Oct 2026; those notes state that EDD minimises the maximum lateness on a single machine). In this plant, with several stages, queues that fill up and changeovers, that result is not guaranteed: only the simulation shows it. Due dates in the examples are placeholders and the plant is overloaded by them (most lots tardy). Not modelled: customer priorities, due-date setting rules, expediting, partial deliveries.

## Queue rules: SPT and critical ratio (M38)

`dispatch` also accepts `spt` (shortest process time at the stage first) and `cr` (smallest critical ratio, time left to the due date over remaining process work, first). Plant key `hours_factor` ({product: factor}) scales process times per product in the event-driven engine; without different factors SPT equals FIFO and CR equals EDD (tests check the SPT case). `python3 -m plantsim examples/rules.json --rules-sweep rules.html --seeds 10` compares FIFO, EDD, SPT and CR on the same seeds with 95% CI. Definitions as read at https://www.uky.edu/~dsianita/300/schedule.html and https://metricgate.com/docs/critical-ratio-dispatch-rule/ (2 Oct 2026). Remaining work counts nominal process hours only (no queues, changeovers, moves). Factors and due dates are placeholders. Not modelled: setup-aware variants, release control, due-date setting rules.

## Warm-up check with Welch's moving average (M41)

`python3 -m plantsim examples/pharma_flow.json --warmup-view warmup.html --seeds 10 --welch-window 7` simulates the plant with warm-up 0 over several replications, averages work in progress and lots finished per day (trailing 7-day mean) across them and smooths with a symmetric moving average (window 2w+1, shrinking at the start). Procedure as read at https://hsma-tools.github.io/vidigi/reference/analysis.welch_moving_average.html (cites Law) and https://pythonhealthdatascience.github.io/des_rap_book/pages/guide/output_analysis/length_warmup.html (2 Oct 2026; at least 5 replications). The "settles" marker is a rule of this code (smoothed curve stays within 5% of the mean of its last quarter), not from the sources. In the pharma_flow example WIP settles around day 14, which matches the configured warm-up, but the output rate only settles around day 23: the configured warm-up is a little short for throughput-based results. Not modelled: per-product series, a statistical end-of-transient test.

## How many replications? (M42)

`python3 -m plantsim examples/pharma_flow.json --reps-view reps.html --max-reps 40 --precision 0.05` runs replications one after another and shows, per measure, the 95% CI half-width relative to the mean, the first number of replications under the target and the number from which it stays under it (this last one is an addition of this code). Method as read at https://pythonhealthdatascience.github.io/des_rap_book/pages/guide/output_analysis/n_reps.html (2 Oct 2026); that page cites Hoad, Robinson and Davies (2010), whose full text was not read and whose look-ahead rule is not implemented. In the example, throughput, lead time and setup hours reach 5% within about 5-6 replications, the longest queue wait needs about 13, and rare-event counts (rejected lots, repair hours) do not reach 5% within 40: the what-if pages use 20 seeds by default, enough for the first group but not for those. Not modelled: sequential stopping inside a running experiment, common random numbers.

## Seeds needed to see a difference (M43)

Every "not clear" row of a what-if page now shows a rough planning figure: if the observed mean difference were the true one, about n x (half-width / |difference|)^2 seeds would make the paired interval just exclude 0 (the half-width shrinks like 1/sqrt(n), NIST e-Handbook 7.2.2.1, read 2 Oct 2026; the change of the t quantile is ignored). It is not evidence that the difference exists: a difference near 0 may simply not be real. Not shown when the interval already excludes 0 or the difference is about 0.

## One-at-a-time sensitivity (M44)

`python3 -m plantsim examples/pharma_flow.json --sens-view tornado.html --sens-pct 0.2 --seeds 10` varies each non-zero input (per process stage: process time, changeover, breakdown probability, repair time; plus the plant release interval) to -20% and +20% with the rest at nominal, over the same seeds, and draws tornado bars for throughput and lead time, largest range on top. Method as read at https://docs.analytica.com/index.php/Tornado_charts and https://help.goldsim.com/Content/GS/sensitivityanalysistornadochart.htm (2 Oct 2026; same relative change for every input is one of the options listed there). Bars shorter than twice the 95% half-width of the nominal mean are faded as "within noise" (a rule of this code). In the pharma_flow example the release interval moves throughput about 10 times more than any machine parameter: with these placeholders the plant is limited by what is released, not by its machines. All parameters are placeholders, so the ranking says which placeholders matter, not what a real plant does. Interactions are not seen; several inputs together are not varied.

## CONWIP release control (M45)

`"conwip": N` in the config caps the number of lots inside the plant at N (event-driven engine). Orders that find no free card wait outside in arrival order; a card returns when a lot leaves (finished or rejected). Idea as read at https://en.wikipedia.org/wiki/CONWIP (2 Oct 2026: a card limit on total WIP, nothing enters without a card); the original paper (Spearman, Woodruff, Hopp 1990) was not read. `python3 -m plantsim examples/conwip.json --conwip-sweep conwip.html --cards 2,4,8,12 --seeds 8` sweeps the card count over the same seeds. What-if metrics add "Mean time inside the plant" and "Mean wait for a card". Lead time keeps counting from the order release, so the wait outside is in it. In the example (fast placeholder release, 8 h, so the plant is overloaded) the time inside the plant stays about 7.5 days with 2-8 cards while throughput rises with the cards; the queue just sits outside, so lead time from the order is not better, only the WIP inside is controlled. The wait outside grows with the horizon because orders arrive faster than the plant can finish. Not modelled: cards per product, card delays, order priority; all numbers are illustrative placeholders.

## Same seeds or not? (M46)

`python3 -m plantsim examples/whatif_a.json --whatif examples/whatif_b.json --crn-view crn.html --seeds 10` checks whether running A and B on the same seeds (what `--whatif` does) really makes the difference B-A less noisy. Idea as read at https://en.wikipedia.org/wiki/Variance_reduction (2 Oct 2026, section Common Random Numbers): positive correlation between A and B shrinks the variance of the difference, negative correlation can make it worse, and the random streams should be synchronised. This simulator has one stream per run, so they are not synchronised once the scenarios diverge; the page shows, per metric, the A-B correlation and the 95% CI half-width of B-A with the same seeds (paired) against B on other seeds (Welch). Result with the example pair and 10 seeds (illustrative, noisy): the same seeds help a little for lead time (ratio below 1), do nothing for throughput, and the longest queue wait is negatively correlated, so there the paired interval is wider. Synchronised streams per stage are not implemented.

## Preventive-maintenance interval sweep (M47)

`python3 -m plantsim examples/pm_b.json --pm-sweep pm.html --pm-intervals 25,50,100,150,300,600 --seeds 8` sets `pm_every_h` on every stage with `wear_per_100h > 0` (each keeps its own `pm_hours`) and shows throughput, lead time, repair hours, PM hours and their sum, with 95% CI over the same seeds; "never" is the no-PM reference. Frame: fixed-interval maintenance as at https://en.wikipedia.org/wiki/Preventive_maintenance (read 2 Oct 2026); that page gives no rule for the interval, so none is claimed. With the placeholders of pm_b (wear +50% breakdown probability per 100 run-hours, PM 4 h) the simulation shows a U shape: PM every 25 h loses throughput to PM time (8.75/week vs 9.09 with no PM), 150 h gives the highest mean (9.49), 600 h drifts back toward no PM. Repair hours fall from about 500 to 170-390 as PM gets more frequent while PM hours rise from 16 to 500. Differences between neighbouring intervals can be inside the CI. The optimum belongs to the placeholders, not to a real machine. Hours only, no cost; partial restoration and condition-based PM are not modelled.

## Little's law check (M51)

`python3 -m plantsim examples/pharma_flow.json --little-view little.html --seeds 8` compares, per seed, the time-average number of lots in the plant (L) with arrival rate x mean time in the plant (lambda W) over the measurement window. Law as read at https://en.wikipedia.org/wiki/Little%27s_law (2 Oct 2026): L = lambda W for a stationary system; the page also says an unstable system, where arrivals exceed exits, keeps growing. Result (illustrative placeholders): pharma_flow agrees within about 2.5% (from -1.3% to +2.3% over 5 seeds), which is the finite-window boundary effect. The deliberately overloaded examples do not: conwip.json shows about +105% and whatif_a.json about +40%, because lots that arrive in the window wait long beyond it (the queue grows), so the check is also a steady-state alarm. The 10% red threshold on the page is a rule of this code. Sub-systems, non-stationary phases and lots released after the horizon are not checked.

## Synchronised random streams (M52)

Follow-up of M46. `"sync_streams": true` in the config gives each (lot, stage, purpose) its own random stream, derived from the seed (event-driven engine; purposes: hold, reject, delay, shortage, process time, breakdown, repair, retest). The same lot then gets the same random numbers in scenario A and B, which is the synchronisation described at https://en.wikipedia.org/wiki/Variance_reduction (read 2 Oct 2026). `--crn-view` now shows both ways. With whatif_a vs whatif_b and 10 seeds (illustrative, noisy): repair hours correlation +0.96 (ratio of CI half-widths 0.20 against 1.18 before), setup hours 0.36, rejected lots 0.29, throughput 0.64; mean lead time does not gain (ratio 0.99, correlation -0.15). Longest queue wait is identical in A and B here (half-width 0), so it says nothing. Results with `sync_streams` differ from the same seed without it (other random numbers), so do not mix the two in one comparison. Not done: antithetic variates, streams per unit.

## Two-parameter calibration: identifiability (M54)

`python3 -m plantsim examples/pharma_flow.json --calib2-view calib2.html --calib2-stages "Coating,Granulation + drying" --seeds 5` takes the config values of two stages as a hidden truth, builds a reference summary from 10 seeds, and evaluates a 7x7 grid (+-40%) of process hours for the two stages with other seeds. Loss = sum of squared relative errors of the observables; set 1 = throughput and mean lead time (as in calibrate.py), set 2 = set 1 plus the mean queue wait per lot at both stages. Idea of comparing model and system behaviour: Sargent, WSC 2011 (https://www.informs-sim.org/wsc11papers/016.pdf, read 2 Oct 2026); no real data. Result with the pharma_flow placeholders and 5 seeds (illustrative): with set 1, 10 of 49 cells are within the minimum plus twice the noise (the loss of the truth cell, a rule of this code), and the lowest cell has Granulation at 7.8 h instead of 9, so throughput and lead time alone do not pin down both values (the plant is limited by the release interval, as M44 showed). With set 2 only 1 cell is near the minimum and it is the truth. Caveats: one stage pair and one plant, few seeds; with a 2-server stage the queue wait is close to 0 and its relative error is noisy, so the Coating/Compression pair is not a good demo.

## Repeat (rework) sweep (M55)

`python3 -m plantsim examples/pharma_flow.json --rework-view rework.html --rework-stage Coating --rework-probs 0,0.05,0.1,0.2,0.3,0.4 --seeds 8` sets `retest_p` of one stage to each value and shows the repeats started in the window, the resource-hours they used, their share of the stage's busy hours, throughput and lead time with 95% CI over the same seeds. New per-stage counters `reruns` and `rerun_hours` (inside the measurement window, both engines). A repeat takes a fresh draw of the process time and can repeat again (mean p/(1-p) per lot). No external source is used for the "hidden capacity" framing, so none is claimed. Result with the pharma_flow placeholders (illustrative): up to 10% repeat probability on Coating the throughput does not drop (7.9 to 8.0/week, inside noise), at 20% lead time starts to rise (8.8 to 10.3 days), at 30-40% throughput falls to 7.3 and 6.2/week and lead time to 12-16 days, while the repeat share of the stage's busy hours goes 4% to 42%. So a stage with slack hides rework until it does not. Not modelled: quality or hold effects downstream, money, shorter repeat times, a cap on repeats.

## FME-022 yield below threshold (M56)

Stage keys `yield_mean`, `yield_cv`, `yield_min` model failure mode FME-022 of the twin spec (spec/failures.json, "yield random tail"): each run draws a yield from a Beta distribution with that mean and cv (a choice of this code, no source claimed); a run below `yield_min` is repeated with a fresh time and a fresh draw and counted in the new per-stage counter `low_yield` (window only; both engines; repeats also add to `reruns`). `python3 -m plantsim examples/pharma_flow.json --yield-view yield.html --yield-stage Coating --yield-mean 0.97 --yield-cv 0.02 --seeds 8` sweeps the threshold. Result with placeholders (illustrative): thresholds up to 95% give 0.5 to 13 low-yield runs and almost no change in throughput (8.0/week), at 96% lead time goes 8.8 to 11.3 days and throughput to 7.6, at 97% (the mean) about half of the runs repeat and throughput falls to 6.3 with lead time 17 days. The yield does not change the quantity produced, only the repeat costs time; no scrap, hold or money. Validation: `0 < yield_mean < 1` and `0 < yield_min < 1`.

## FME-006 expired lot guard (M57)

`python3 -m plantsim examples/pharma_flow.json --expiry-view expiry.html --expiry-limits 12,24,48,72,120 --seeds 8`. Spec record FME-006 "Expired lot selected" (detection: expiry guard, effect: candidate rejected). A lot "expires" if it waits in front of a stage longer than a limit; the page shows the share of lots finished in the window that a guard with that limit would reject, with 95% CI over the same seeds, and the stage that causes most of them. Limits are placeholders: the spec gives no hold time or shelf life (TBD) and none is claimed. Result with pharma_flow (illustrative): 12 h rejects 99% of lots, 24 h 74%, 48 h 27%, 72 h 0.2%, 120 h none, so the guard limit has to sit past the plant's natural queue-wait tail, and which stage causes the rejections tells where to look. Not modelled: the rejection does not feed back into the flow (waits of later lots are not relieved, lost value not counted), no FEFO ordering, no per-material shelf life, no money.

## FME-024 manual entry error (M58)

`python3 -m plantsim examples/pharma_flow.json --entry-view entry.html --entry-probs 0.001,0.003,0.01,0.03 --entry-detect 0.9 --entry-count 6 --entry-fix-min 5 --seeds 8`. Spec record FME-024 "Critical manual entry error" (detection: second check, safe response: independent check). A separate simulated layer on the lots the plant finished in the window: each lot has N critical manual entries, each wrong with probability p, an independent second check catches a wrong one with probability d and corrects it (operator minutes). The page shows wrong entries per 1000 lots without and with the check next to the closed forms N p and N p (1-d), so the simulation is checked against the formula. All values (p, d, N, correction minutes) are placeholders: the spec gives no error rate (TBD) and none is claimed. Example (illustrative): at 1% per entry, 6 entries and d = 90%, about 60 wrong entries per 1000 lots drop to about 6; the residual is only as good as the independence of the second check. Not modelled: common-cause errors (the same mistake twice), checker fatigue, the cost of a wrong entry, errors that change the process, money. At low p the simulated values are noisy (few lots per window), see the CI columns.

## FME-026 printer unavailable (M59)

`python3 -m plantsim examples/pharma_flow.json --printer-view printer.html --printer-mttr 0.5,1,2,4,8 --printer-mtbf 100 --seeds 8`. Spec record FME-026 "Printer unavailable" (injection: downtime). One label printer with exponential up times (mean MTBF) and exponential repairs (mean MTTR); each lot finished in the window needs a label when it is done, and if the printer is down it waits for the end of the repair. The page shows the share of delayed lots, mean and 95th percentile delay, next to the closed form (P(down) = MTTR/(MTBF+MTTR), mean delay = MTTR^2/(MTBF+MTTR), by the memoryless repair time). Simulation and formula agree within a few tenths of a percentage point (illustrative, placeholders: no printer data in the spec, TBD). Result: delays are rare and short until repairs are long; at 8 h repairs the 95th percentile delay is about 4 h while the mean is 0.6 h, so the mean hides the tail. Not modelled: the delay holding the lot in the plant, a spare printer or manual fallback, print queues, wrong label association (FME-027), money.

## FME-019 calibration overdue (M60)

`python3 -m plantsim examples/pharma_flow.json --caldue-view caldue.html --caldue-late 0,2,5,10,20 --caldue-interval 90 --seeds 8`. Spec record FME-019 "Calibration overdue" (injection: calendar event). One instrument is due every `interval` days counted from the previous actual calibration; the actual calibration is late by an exponential time with the given mean. A lot finished in the window while the instrument is overdue is "at risk" (its result would need review; not claimed wrong). The page shows the share of lots at risk (8 seeds x 25 calendars each, 95% CI) next to the renewal-reward closed form lateness/(interval+lateness). Placeholders only (interval, lateness: TBD in the spec). Illustrative result: 2 d mean lateness on a 90-day interval puts 2.2% of lots at risk, 20 d puts 18%. Note: the first version used a fixed calendar phase and showed ~0%, which the formula comparison exposed; the calendar now starts 20 cycles before time 0 with a random phase. Not modelled: wrong or held lots (at risk only), grace periods, several instruments, risk-based intervals, money.

## FME-027 wrong label association (M61)

`python3 -m plantsim examples/pharma_flow.json --label-view label.html --label-detect 0,0.5,0.9,0.99 --label-p 0.05 --label-scans 1 --seeds 30`. Spec record FME-027 "Wrong label association" (detection: verification scan; safe response: block the HU, destroy and reissue the label). Each lot finished in the window gets one label; with probability p it is associated with the wrong handling unit; each of `--label-scans` independent verification scans catches it with probability d; a caught one blocks the HU for `--label-reissue-h` hours, an uncaught one is an escaped wrong label. The page compares simulation with the closed forms 1000 p (1-d)^scans escaped and 1000 p (1-(1-d)^scans) blocked per 1000 lots; at p = 5% they agree within the Monte Carlo interval (illustrative, placeholders: no mismatch rate in the spec, TBD). Result: the scan does not reduce the number of wrong associations, it moves them from silent (escaped) to visible (blocked): at d = 90% about 5 escaped and 49 blocked per 1000 lots, against 54 escaped and 0 blocked with no scan, and a second independent scan would cut the escaped ones by a further factor (1-d). Not modelled: common-cause misses (a scan that always misses the same defect), the mismatch depending on printer state (FME-026), the hold delaying the plant (no feedback), the cost of an escaped label, money.


## FME-001 wrong HU scanned (M62)

`python3 -m plantsim examples/pharma_flow.json --scan-view scan.html --scan-probs 0.005,0.01,0.03,0.1 --scan-detect 0.95 --scan-moves 4 --scan-rescan-min 2 --seeds 30`. Spec record FME-001 "Wrong HU scanned" (detection: scan mismatch; effect: reject the action; safe response: block, rescan, audit; injection: Bernoulli on the scan). Each finished lot needs `--scan-moves` scans; each attempt picks the wrong handling unit with probability s; the system detects the mismatch with probability d (the spec says it rejects, so d = 1 is the default; the screenshot uses 95% to show the escapes); a detected one is blocked, audited and rescanned after `--scan-rescan-min` minutes, an undetected one lets the wrong move through. Per move the closed forms are rejects s d/(1-s d) and escapes s (1-d)/(1-s d); the page shows both next to the simulation and they agree within the Monte Carlo interval (illustrative, placeholders: no wrong-scan rate in the spec, TBD). Result: with these numbers the rescan time is tiny (about 1 operator hour in the window at 10% wrong scans); what matters is the audit load (about 410 entries per 1000 lots at 10%) and, if detection is not perfect, the escapes (about 23 per 1000 lots), so the quality of the mismatch check matters far more than the rescan time. Not modelled: a repeated mistake by the same operator, scanner faults, the rescan delay holding the lot in the plant (no feedback), the cost of an escape, money.


## FME-003 logical stock differs from physical (M63)

`python3 -m plantsim examples/pharma_flow.json --stock-view stock.html --stock-days 1,3,7,14,30 --stock-e 0.1 --stock-postings 6 --stock-delta 5 --seeds 40`. Spec record FME-003 "Logical stock != physical" (detection: count; safe response: hold, count, reconcile; injection: inject delta). Each finished lot makes `--stock-postings` postings; each is wrong with probability e and moves the book by +delta or -delta units; a cycle count every T days finds the accumulated difference and reconciles (book := physical; the book is right at the start of the window, only full intervals are used). The page shows, per T, the share of time with at least one undetected error, the root-mean-square difference found at a count and the mean age of an error when found, next to closed forms. The RMS difference follows delta x sqrt(lambda T) within the Monte Carlo interval (4.1 against 4.15 units at T = 1 day, 11.0 against 11.0 at 7 days). The time share and the mean age do NOT match the Poisson closed form exactly: in the example plant lots finish only on the first six days of each week (few on the sixth) and between hours 6 and 18 of the day (measured over 10 seeds), so the time share differs by up to about 6 points and the mean age by about one day at T = 7 (4.5 d against 3.5 d), and the page says so. Result: counting weekly leaves an undetected error about 80% of the time, daily about 19%, but the size of the difference found grows only with the square root of the interval (about 4 units daily, 11 weekly, 21 monthly). Illustrative; placeholders (no error rate or delta in the spec, TBD). Not modelled: errors that are not independent, the mismatch stopping production before the count, the cost of counting, money.


## FME-004 negative available quantity (M64)

`python3 -m plantsim examples/pharma_flow.json --negstock-view negstock.html --negstock-gaps 0,1,5,15,60 --negstock-q 10 --negstock-cover 0.9 --seeds 40`. Spec record FME-004 (detection: transaction invariant; safe response: reject the transaction and raise an incident; injection: race-condition scenario). One stock bucket; each finished lot consumes q units; a weekly delivery covers `cover` of the mean weekly use (placeholders, TBD in the spec). Atomic path (gap 0): check and post in one step, the level never goes negative and the shortage shows as rejections (3.7 per 30 days in the example). Check-then-post path (gap w): the check reads the level from w minutes earlier, so two close lots can pass on the same units: about 0.5 negative postings per 30 days, mean depth 5.4 units. Finding that the closed-form check did not predict: the share of exposed lots (another lot within w before) is 20.5% for every gap from 1 to 60 minutes, while the Poisson formula 1 - exp(-lam w) gives 0.1% to 4.7%. Reason: in the example plant some lots finish at exactly the same instant (17 of 77 in one seed, batch release). Lesson: the race comes from simultaneous postings, so shortening the gap does not remove it; only the atomic check does. Illustrative; not modelled: several buckets, partial postings, retries, queues of rejected postings, cost of incidents, money.


## FME-002 duplicate HU identifier (M65)

`python3 -m plantsim examples/pharma_flow.json --dupid-view dupid.html --dupid-digits 4,5,6,7,8 --dupid-hu 4 --seeds 40`. Spec record FME-002 (detection: uniqueness constraint; safe response: hard reject plus incident; injection: scenario fault; GxP CRITICAL). The plant simulation sets the volume (1.15 lots per day, 4 HUs per lot = 1674 HUs a year in the example); each HU gets a random id of d digits (a stand-in for an offline range; the spec sets no format, TBD). Without the constraint a repeat is an undetected duplicate; with it the create is rejected and counted (rejected creates = duplicates). Simulated years against the birthday formulas: the probability of at least one duplicate agrees (74.4% vs 75.3% at 6 digits, 13.8% vs 13.1% at 7, 1.4% vs 1.4% at 8), and the count formula n(n-1)/(2N) is first order and overshoots when the range is nearly used up (140 vs 132 simulated at 4 digits). Lesson: with random ids, 6 digits still gives a 3 in 4 chance of a duplicate in a year at this volume, so the uniqueness constraint is not optional. Not modelled: sequential or check-digit ids (they cannot repeat by design), several sites, incident cost, money.


## FME-029 audit record write failure (M66)

`python3 -m plantsim examples/pharma_flow.json --audit-view auditfail.html --audit-minutes 30,60,240,480,1440 --audit-mutations 3 --seeds 40`. Spec record FME-029 (detection: transactional persistence; effect: the business mutation must not commit; safe response: fail closed; injection: storage fault; GxP CRITICAL). One storage outage of D minutes starts at a random moment of the window; each finished lot makes m mutations that need an audit record in the same transaction (outage length and m are placeholders, TBD in the spec). Fail closed: mutations in the outage wait for recovery, zero integrity gap. Fail open (unsafe, for contrast): the same mutations commit with no audit record. Results for the example plant: a 4 h outage blocks about 0.6 mutations, a 24 h outage about 3.5 (1.5% of the year's lots), mean wait of a blocked mutation 122 min for D = 240 (D/2 = 120) and 718 for D = 1440 (720). Honest note: with a uniformly random start the mean blocked count equals rate x D whatever the burstiness, so that match is expected and not a finding; the mean wait against D/2 is the real check. Lesson: for this plant the cost of failing closed is small and bounded by the outage length, the cost of failing open is the same count of mutations with no trace, so fail closed is cheap here. Illustrative. Not modelled: several stores, a limited queue, partial writes, single write failures, outage cost, money.


## FME-023 unauthorized operation (M67)

`python3 -m plantsim examples/pharma_flow.json --auth-view authcheck.html --auth-probs 0.005,0.02,0.05,0.1,0.2 --auth-cover 0.95 --auth-ops 6 --auth-review-min 60 --seeds 40`. Spec record FME-023 (detection: authority check; effect: action denied; safe response: audit plus alert; injection: role mismatch; GxP CRITICAL). Each finished lot has 6 operations; a share q is attempted with the wrong role; the check guards 95% of operations (placeholders, TBD in the spec). Guarded mismatches are denied and alerted into one FIFO review queue (one reviewer, 60 min per alert, always available); unguarded ones are executed. Results: alerts per day match rate x ops x q x cover (0.64 vs 0.65 at q = 10%); executed unauthorized operations per 1000 lots are 25.9 [20.5, 31.2] against the formula 30 (the simulated values are a bit below the formula in every row, but the same random draws are reused in every row, so the rows are not independent and the intervals still contain the formula). The mean review wait is the real finding: 21 min simulated against 0.8 min from the M/D/1 formula at q = 10% (42 against 1.7 at 20%), because the alerts arrive together when lots finish at the same instant, not as a Poisson stream. Lesson: size the review capacity for the simultaneous burst, not for the average rate. Illustrative. Not modelled: several reviewers, shifts, alert fatigue, real emergencies, cost of an unauthorized operation, money.


## FME-025 task executed by unqualified person (M68)

`python3 -m plantsim examples/pharma_flow.json --qual-view qualpool.html --qual-pool 1,2,3,4 --qual-hours 16 --seeds 40`. Spec record FME-025 (detection: qualification guard; effect: task denied; downstream: capacity impact; safe response: reassign a qualified resource; injection: qualification unavailable; GxP CRITICAL). Each finished lot creates one task of 16 h (placeholder, TBD in the spec) that only a qualified person may do; if every qualified person is busy the task is denied for now and goes to the first one who is free. The pool size c stands for "qualification unavailable". Results against Erlang C (M/M/c, Wikipedia "M/M/c queue"): one qualified person is loaded 76% and the share of tasks denied first is 73% (Erlang C 76%); with two it falls to 18% (21%), with three to 1% (5%), with four to 0% (1%). Mean wait: 18.5 h simulated, against 51.9 h from Erlang C and 25.9 h from half of it (fixed task length, about M/D/1); 1.59 h against 2.74 and 1.37 for two; 0.15 against 0.33 and 0.17 for three. So the formula overstates the wait at high load: lots leave the pipeline with more regular spacing than a Poisson stream, which outweighs the lots that finish at the same instant. Lesson: going from one to two qualified people removes nearly all of the denial; the third mainly insures against bad weeks. Illustrative. Not modelled: shifts and absences beyond the pool size, qualification per task type, training time, overtime, money.


## Finite-capacity Gantt by resource (M69)

`python3 -m plantsim examples/pharma_flow.json --gantt-res-view ganttcap.html --gantt-days 14`. The existing Gantt (M-flow views) draws the first lots; this one draws the resources: one lane per server of every process stage over the first 14 days of the measurement window, bars placed by first-free-lane interval partitioning, and lots waiting in front of each stage hatched above it (stacked, up to 4 shown). Check on every stage: bar-hours divided by servers x window against the utilisation the simulation reports. Result: all nine process stages need no more lanes than they have servers (so the trace is consistent with the finite capacity). Against `busy` alone the bars were up to 2.5 points higher (Granulation 47.7% against 45.2%, Coating 55.1% against 54.4%); cause traced and verified: a bar runs from the start of a run to its end, and a breakdown repair in the middle of a run lies inside that span, so the bars equal busy + repair exactly (Granulation 45.2% + 2.5% repair = 47.7%; difference 0 on every stage; a regression test asserts this and that the gap to busy equals the repair share). Setup and preventive maintenance are not in the trace, so they are not drawn: with them added the reported use is up to 78% for Granulation and 85% for Coating, which the bars alone (48%, 55%) understate. Lesson: a Gantt of only the process bars makes the bottleneck look half-used; the lanes full of hatched waiting above Granulation and Coating show the real constraint. Illustrative. Not modelled: shift calendar drawn on the lanes, vehicles, people, dates.


## FME-018 scale unstable (M70)

`python3 -m plantsim examples/pharma_flow.json --scale-view scalesettle.html --scale-tols 0.25,0.5,1,2,5 --scale-offset 20 --scale-tau 4 --scale-sigma 0.5 --scale-dt 0.5 --scale-weighings 6 --seeds 20`. Spec record FME-018 (detection: stability criterion; safe response: do not capture until stable; injection: noise model). Model: reading = A exp(-t/tau) + noise, one reading every dt seconds; capture when two consecutive readings differ by at most tol (all numbers placeholders, TBD in the spec). Checked against a closed form: a fresh pair of pure-noise readings is accepted with p = 2 Phi(tol/(sigma sqrt 2)) - 1; simulated 27.4%, 52.1%, 84.4%, 99.5%, 100% against 27.6%, 52.0%, 84.3%, 99.5%, 100%. The finding is about the rule, not the scale: with a tolerance on two readings the captured value is still far from the final one (mean error 6.2 g at tol 0.25 g, 17.7 g at 5 g, for a true value of 0), because a tolerance bounds the STEP between readings, not the distance to the end. Without noise the leftover is at most tol/(1 - exp(-dt/tau)) (2.1 g at tol 0.25); with noise the error is larger than that bound because two readings can agree by chance while the scale is still falling. Lesson: a stability criterion needs more than one pair (or a slope limit), and the added capture time is small (under a minute a day here), so a stricter rule costs almost nothing. Illustrative. Not modelled: drift, vibration bursts, calibration error (FME-019), operator pressing capture early, money.


## FME-012 out-of-order messages (M71)

`python3 -m plantsim examples/pharma_flow.json --seq-view seqbuffer.html --seq-timeouts 0,1,2,5,10 --seq-messages 8 --seq-gap 2 --seq-delay 1.5 --seeds 20`. Spec record FME-012 (detection: sequence gap; safe response: sequence buffer plus timeout; injection: reorder stream). Each finished lot sends 8 numbered messages 2 s apart, each with an independent exponential delay of mean 1.5 s (placeholders, TBD in the spec), so later messages overtake earlier ones. The receiver delivers in order and, when a later message arrives while one is missing, waits T seconds from that arrival and then skips the missing one (a gap is flagged); a skipped message that arrives later is discarded. Checks against closed forms: a raw pair arrives swapped with probability 1/2 exp(-g/d) = 13.2%, simulated 13.3% [13.0, 13.6]; the skipped share against the estimate 1/2 exp(-(g+T)/d) (it ignores the other successors, so it is an approximation, and the simulation is below it in every row): 11.9% against 13.2% at T = 0, 6.0% against 6.8% at 1 s, 3.0% against 3.5% at 2 s, 0.45% against 0.47% at 5 s. Mean added latency of delivered messages 0.09 s (T = 1) to 0.22 s (T = 10). Lesson: in this setting a timeout of 5 s already cuts the skipped share from 12% to under half a percent and costs about 0.2 s of delay per message, so waiting longer than a few multiples of the mean delay buys almost nothing. Illustrative. Not modelled: lost messages (FME-009/013), duplicates (FME-011), several senders, retransmission requests, clock skew (FME-015), money.


## FME-015 clock skew (M72)

`python3 -m plantsim examples/pharma_flow.json --clock-view clockskew.html --clock-sync 1,4,12,24,168 --clock-ppm 50 --clock-theta 1 --clock-gap 1 --seeds 20`. Spec record FME-015 (detection: timestamp monitor; safe response: flag quality plus sync correction; injection: clock drift). Each device clock has a constant rate error drawn from +/-50 ppm (placeholder; ppm as in Wikipedia "Parts-per_notation"); a sync resets the offset every S hours. At each lot completion device A stamps the end of a step and device B the start of the next one 1 s later; a stamp is flagged when its offset exceeds 1 s; the order is wrong when A's offset minus B's is larger than 1 s. Closed forms (uniform time since sync): mean |offset| = (R/2)(S/2)k, k = 0.0036 s per hour per ppm; flagged share and wrong-order share by numerical integration. Results: mean offset 0.04, 0.18, 0.53, 1.10, 7.48 s for sync every 1, 4, 12, 24, 168 h (formula 0.04, 0.18, 0.54, 1.08, 7.56); flagged 0, 0, 17.7, 43.6, 85.1% (0, 0, 18.1, 43.0, 85.4); pairs in the wrong order 0.0, 0.7, 13.9, 25.4, 46.9% (0.0, 0.6, 13.4, 24.4, 43.2; the last row is above its formula and its interval [43.7, 50.0] does not contain it. Cause traced: sampling noise, not the model. One estimate from 60 random clock pairs has an SD of 5.9 points (measured over 300 batches), so 8 seeds x 60 pairs give a standard error near 2 points and 46.9 against 43.2 is under 2 SE; with 200,000 pairs and the real lot times the simulation gives 43.20% and the formula 43.20% (a 4-million-draw Monte Carlo of the closed-form distribution 43.22% +/- 0.03). My earlier guess, that irregular lot times cause it, is wrong: uniform times give the same 43.18%. A regression test checks this at 1500 pairs). A mistake caught on the way: my first closed form for the wrong order was double the simulation (density of |d| normalised wrongly); the simulation exposed it and the formula is fixed. Lesson: syncing every 4 h keeps the order of events 1 s apart correct in 99% of cases; a weekly sync leaves half of them in the wrong order. Illustrative. Not modelled: temperature-dependent drift, step corrections, network delay in the sync, several time sources, money.


## FME-007 source presence missing (M73)

`python3 -m plantsim examples/pharma_flow.json --presence-view presence.html --presence-probs 0.005,0.01,0.03,0.1 --presence-absent 0.3 --presence-retries 3 --presence-trip 6 --presence-rec 15 --seeds 20`. Spec record FME-007 (detection: sensor/scan timeout; safe response: no blind retry, reconcile physical and logical; injection: presence=false). The plant simulation has about 10.7 move tasks per day; a share q finds the source empty; 30% of those are a real absence (the unit is not there although the system says so), the rest a transient sensor miss (all placeholders, TBD in the spec). Blind retry (unsafe, for contrast): up to 3 more trips of 6 min. Stop and reconcile (the spec): 15 min of a person, every case resolved. Results: wasted trips per day agree with the closed form (1.10 against 1.05 at q = 10%; at q = 0.5% there are only 0.06 events a day and the simulated numbers are noisy: unresolved 38% against 30% is sample noise, not a model gap). Blind retry costs fewer minutes (6.6 vehicle minutes a day at q = 10%) than reconciling (16.5 person minutes), but leaves the real absences unresolved (31%, formula 30%) and hides them from the stock records. Lesson: the saving of the blind retry is small and it buys a silent mismatch between the physical and the logical stock, which is the very thing FME-003 then has to find by counting. Illustrative. Not modelled: vehicles queueing behind a blocked trip, the cost of a lot waiting, money.


## FME-021 phase interlock trip (M74)

`python3 -m plantsim examples/pharma_flow.json --interlock-view interlock.html --interlock-rates 0.001,0.003,0.01,0.03,0.1 --interlock-hold 2 --seeds 20`. Spec record FME-021 (detection: control system; effect: phase held, cycle delay; safe response: safe hold / abort rules; injection: interlock event; GxP CRITICAL). The runs of the process stages come from the plant simulation (322 runs per 30 days, mean 7.9 h). An interlock trips as a Poisson process with lam trips per run-hour (placeholder, TBD in the spec). Safe hold: a person clears it in 2 h and the run resumes. Abort and rerun: the run restarts from the beginning until an attempt finishes. Closed forms: runs affected 1 - exp(-lam h); hold extra lam h r; abort extra (exp(lam h) - 1)/lam - h per run (restart of a task under Poisson interruptions). Results agree: trips per 30 days 75.9 against 76.1 at lam = 0.03; runs affected 20.2% against 20.3%; hold extra 151.8 h against 152.3 h; abort extra 458.9 h against 461.2 h. At the highest rate (0.1) abort is 2515 h against the formula 2360 h, inside a wide interval because a run of 20 h must succeed with probability exp(-2). Finding: for small lam h the break-even hold time is about half of the mean run (4.0 h for runs of 7.9 h): a hold that takes longer than half a run to clear is worse than aborting and starting again, with the 2 h assumed here the hold wins at every rate. Scrapped batches are not in this comparison; if an abort can scrap the lot the break-even moves much lower. Illustrative. Not modelled: scrapped batches, yield loss, the cause of the trip, product-dependent trips, queueing from the extra time, money.


## FME-030 backup and restore failure (M75)

`python3 -m plantsim examples/pharma_flow.json --backup-view backuptest.html --backup-tests 1,7,30,90,180 --backup-every 24 --backup-fault-per-day 0.0111 --backup-remediation 12 --seeds 20`. Spec record FME-030 (detection: periodic test; effect: recovery degraded; safe response: incident plus remediation; injection: scenario only; GxP HIGH). Generic model, no real backup system named. A backup every 24 h; a fault that makes every following backup unusable starts at 1 in 90 days (placeholder, TBD in the spec); a restore test every Tt days finds it at the next test; remediation takes 12 h. A disaster at a random moment loses the time since the last usable backup. Closed form (renewal argument): fault length D = U + rem with U uniform on [0, Tt]; time in a fault P = mu E[D]/(1 + mu E[D]); mean loss = B/2 + P E[D^2]/(2 E[D]). Results: tests every 1, 7, 30 days agree (mean loss 12.2, 14.6, 48.6 h against 12.1, 14.6, 47.9 h; time in a fault 1.12, 4.25, 14.55% against 1.10, 4.26, 14.69%). For tests every 90 and 180 days the simulation is clearly above the formula (307 against 255 h and 966 against 736 h), because the formula assumes the onset falls at a uniform phase of the test period, which fails when a test period is as long as the time between faults; I kept the simulation, which has the real test clock, and the page says so. Follow-up (M75, verified by an independent computation): the cause is exactly that assumption. After a fault is cleared at a test + remediation, the next healthy time is exponential, so the onset phase is (rem + H) mod Tt and the fault length is (Tt - phase) + rem. A phase-corrected closed form (`closed_exact`, same renewal argument) gives 50.1, 298.8 and 946.2 h of mean loss at 30, 90 and 180 days against the simulation's 51.1, 300.8 and 924.4 (8 seeds, my own run; 180 d was 2.4% off, and a larger run settles it as sampling noise: 40 seeds x 600 simulated years give 951.1 +/- 3.9 h against 946.2 h, 5 h apart, about 1.2 standard errors), time in a fault 36.9% against 37.0% at 90 d; the old form gave 255 h and 736 h. The page table now compares the simulation with the phase-corrected form (the first, uniform-phase form stays in an extra column for comparison); regression tests check the corrected form against the simulation at 90 days and check both table columns. Lesson: with a fault every 90 days, testing the restore weekly keeps the mean loss near 15 h (about 0.7 lots) and a 90-day test interval multiplies it by 20. Illustrative. Not modelled: partial faults, independent bad backups, the restore time itself, finding the fault by other means, money.

