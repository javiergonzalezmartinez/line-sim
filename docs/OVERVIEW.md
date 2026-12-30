# line-sim overview (synthetic, learning project)

What this is: a discrete-event simulation of five fictitious factories (pharma, automotive, food, home care, bicycle assembly), with analysis pages. All data is invented, parameters the spec leaves TBD stay TBD, the "SAP-style" events are simulated and not a real SAP integration.

## Run it

    python3 -m plantsim.demo demo_out        # every page below, plus demo_out/index.html

Python standard library only, no network, no paid services. One page alone: `python3 -m plantsim examples/pharma_flow.json --backup-view backuptest.html --seeds 3`.

## Pages

### Plant views

- `dashboard.html`: Animated plant dashboard (`--dashboard`)
- `plant.html`: Layout view (`--view`)
- `plant3d.html`: 3D view of five factories: pharma, automotive, food, home care, bicycles (in Spanish) (`--view3d`)
- `automotive.html`: Automotive structural parts: dashboard (`--dashboard`)
- `food.html`: Food (yoghurt): dashboard (`--dashboard`)
- `home_care.html`: Home care (liquid detergents): dashboard (`--dashboard`)
- `assembly.html`: Bicycle assembly: dashboard (`--dashboard`)

### Analysis of one run

- `kpis.html`: KPIs from events (`--kpis`)
- `handling.html`: Handling-unit state machine (`--handling-view`)
- `transport.html`: Transport tasks / fleet (`--transport-view`)
- `quality.html`: Quality status (`--quality-view`)
- `process.html`: Analog process values (`--process-view`)
- `mqtt.html`: MQTT / OPC UA replay (`--mqtt-view`)
- `energy.html`: Energy (placeholder kW) (`--energy`)
- `flow.html`: Flow heat map, Sankey, Gantt (`--flow-view`)
- `oee.html`: OEE (`--oee-view`)
- `bottleneck.html`: Bottleneck (active period) (`--bottleneck-view`)
- `ganttcap.html`: Finite-capacity Gantt by resource (`--gantt-res-view`)
- `pareto.html`: Pareto of lost hours (`--pareto-view`)

### Experiments over several seeds

- `whatif.html`: What-if A vs B (20 seeds) (`--whatif-view`)
- `calibrate.html`: Calibration vs synthetic truth (`--calibrate-view`)
- `dispatch.html`: Dispatch rule: FIFO vs same-product (`--whatif-view`)
- `guard.html`: Dispatch wait-guard sweep (`--dispatch-sweep`)
- `due.html`: Due dates: FIFO vs earliest-due-date-first (`--whatif-view`)
- `rules.html`: Queue rules: FIFO, EDD, SPT, critical ratio (`--rules-sweep`)
- `warmup.html`: Warm-up check (Welch) (`--warmup-view`)
- `reps.html`: How many replications (`--reps-view`)
- `rework.html`: Repeat probability sweep (rework) (`--rework-view`)
- `calib2.html`: Two-parameter calibration (identifiability) (`--calib2-view`)
- `little.html`: Little's law check (`--little-view`)
- `pmsweep.html`: Preventive-maintenance interval sweep (`--pm-sweep`)
- `crn.html`: Same seeds or not (common random numbers check) (`--crn-view`)
- `conwip.html`: CONWIP card sweep (`--conwip-sweep`)
- `levers.html`: What to improve first (pharma) (`--levers-view`)
- `levers_automotive.html`: What to improve first (automotive) (`--levers-view`)
- `levers_food.html`: What to improve first (food) (`--levers-view`)
- `levers_home_care.html`: What to improve first (home care) (`--levers-view`)
- `roadmap_automotive.html`: Road map of improvements (automotive) (`--roadmap-view`)
- `informe_farmaceutica.html`: Executive report in Spanish (pharma) (`--report`)
- `capacity_automotive.html`: How much the plant can take (automotive) (`--capacity-view`)
- `stops_automotive.html`: What if a resource stops (automotive) (`--stop-view`)
- `levers_assembly.html`: What to improve first (bicycles, where people are the limit) (`--levers-view`)
- `combination_automotive.html`: The best combination of improvements (automotive) (`--combine-view`)
- `orders_automotive.html`: Which orders will be late (automotive) (`--orders-view`)
- `sensitivity.html`: One-at-a-time sensitivity (tornado) (`--sens-view`)
- `pm.html`: Preventive maintenance what-if (`--whatif-view`)

### Failure modes (FME)

- `yield.html`: FME-022 yield threshold sweep (`--yield-view`)
- `expiry.html`: FME-006 hold-time guard (`--expiry-view`)
- `entry.html`: FME-024 manual entry error (`--entry-view`)
- `printer.html`: FME-026 label printer downtime (`--printer-view`)
- `backuptest.html`: FME-030 backup and restore test interval (`--backup-view`)
- `interlock.html`: FME-021 phase interlock trip (hold or abort) (`--interlock-view`)
- `presence.html`: FME-007 source presence missing (retry or reconcile) (`--presence-view`)
- `clockskew.html`: FME-015 clock skew (sync interval) (`--clock-view`)
- `seqbuffer.html`: FME-012 out-of-order messages (sequence buffer) (`--seq-view`)
- `scalesettle.html`: FME-018 scale unstable (stability criterion) (`--scale-view`)
- `qualpool.html`: FME-025 task by unqualified person (qualified pool) (`--qual-view`)
- `authcheck.html`: FME-023 unauthorized operation (authority check) (`--auth-view`)
- `auditfail.html`: FME-029 audit write failure (fail closed) (`--audit-view`)
- `dupid.html`: FME-002 duplicate HU identifier (`--dupid-view`)
- `negstock.html`: FME-004 negative available quantity (race) (`--negstock-view`)
- `stockcount.html`: FME-003 stock mismatch (cycle count) (`--stock-view`)
- `hushscan.html`: FME-001 wrong HU scanned (`--scan-view`)
- `labelmis.html`: FME-027 wrong label association (`--label-view`)
- `caldue.html`: FME-019 calibration overdue (`--caldue-view`)

Pages named FMEnnn each take one failure mode of the spec (`spec/failures.json`, 30 records) and compare a simulated detection or safe response with a closed form where one exists. Where simulation and formula disagree (for example FME-030 with tests every 90 or 180 days), the page says so.

## How to read a page

1. The amber box states what is synthetic and what is a placeholder.
2. The chart and table show simulation results with confidence intervals over several seeds.
3. A line "not modelled" lists what the layer leaves out.

## Limits

Every number in the examples is illustrative. Nothing here is validated against a real plant, so do not quote results as plant performance.
