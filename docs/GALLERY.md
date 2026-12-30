# Gallery

Screenshots of the real output with illustrative numbers. `python3 -m plantsim.demo demo_out` writes all these pages. What each one does: [DETAILS](DETAILS.md).

| | |
|---|---|
| ![Editor](img/editor.png)<br>**Plant editor** on the 3D page | ![Report](img/report.png)<br>**Executive report** in Spanish, with the road map |
| ![Log](img/log.png)<br>**A plant from a production log**, on the 3D page | ![PDF](img/pdf.png)<br>**Report as a PDF**, from the 3D page |
| ![Orders](img/orders.png)<br>**Which orders will be late**, on the 3D page | ![Combination](img/combination.png)<br>**The best combination of improvements**, on the 3D page |
| ![Bicycles](img/view3d_assembly.png)<br>**Bicycle assembly**: people move between benches | ![People](img/people.png)<br>**People and shifts** in the plant editor |
| ![Gantt](img/gantt.png)<br>**What each machine does**, on the 3D page | ![Capacity](img/capacity.png)<br>**The limit of the plant**, on the 3D page |
| ![Live dashboard](img/m19_dashboard.png)<br>**Live dashboard**: animated plant + twin layer on one clock | ![Canonical event log](img/m11_events.png)<br>**Canonical event log** of one lot |
| ![State machines](img/m12_fsm.png)<br>**State machines** with state hashes | ![Signals](img/m13_signals.png)<br>**Machine signals** timeline |
| ![KPIs](img/m14_kpis.png)<br>**KPIs from the event log** | ![Handshakes](img/m15_handshakes.png)<br>**Interface handshakes**: retries, timeouts |
| ![Handling units](img/m16_handling.png)<br>**Handling units and pallets** | ![Fleet](img/m17_fleet.png)<br>**Forklift/AGV fleet** sizing |
| ![Quality](img/m18_quality.png)<br>**Quality holds and rejections** | ![Process value](img/m21_process.png)<br>**Process value with deadband** |
| ![Material](img/m10_material.png)<br>**Material shortages** | ![Faults](img/m22_faults.png)<br>**Injected sensor faults and excursions** |
| ![What-if](img/m23_whatif.png)<br>**What-if A vs B** with 95% confidence intervals | ![Replay export](img/m24_mqtt.png)<br>**Sparkplug-style messages** and OPC UA-style nodes |
| ![Energy](img/m25_energy.png)<br>**Energy per stage** (placeholder kW) | ![Flow views](img/m27_flow.png)<br>**Heat map, material flow, Gantt** |
| ![OEE](img/m28_oee.png)<br>**OEE decomposition** and loss waterfall | ![Bottleneck](img/m29_bottleneck.png)<br>**Shifting bottleneck** (active period method) |
| ![Calibration](img/m30_calibration.png)<br>**Calibration** against a synthetic reference | ![Dispatch](img/m31_dispatch.png)<br>**Dispatch rule what-if**: FIFO vs same product first |
| ![Guard](img/m32_guard.png)<br>**Starvation guard** sweep | ![PM](img/m33_pm.png)<br>**Preventive maintenance** what-if |
| ![Demo](img/m34_demo.png)<br>**Demo index**: every page in one run | ![Pareto](img/m35_pareto.png)<br>**Pareto** of lost resource-hours |
| ![Due dates](img/m37_due.png)<br>**Due dates**: tardiness under FIFO vs EDD | ![Rules](img/m38_rules.png)<br>**Dispatch rules** FIFO/EDD/SPT/CR |
| ![Welch](img/m41_welch.png)<br>**Warm-up check** (Welch) | ![Replications](img/m42_reps.png)<br>**How many replications** |
| ![Need](img/m43_need.png)<br>**Seeds needed** to see a difference | ![Tornado](img/m44_tornado.png)<br>**Sensitivity** (tornado) |
| ![CONWIP](img/m45_conwip.png)<br>**CONWIP** card sweep | ![CRN](img/m46_crn.png)<br>**Same seeds or not** (common random numbers) |
| ![PM sweep](img/m47_pmsweep.png)<br>**PM interval sweep** | ![Little](img/m51_little.png)<br>**Little's law check** |
| ![Calib2](img/m54_calib2.png)<br>**Two-parameter calibration**: identifiability | ![Rework](img/m55_rework.png)<br>**Repeat (rework) sweep** |
| ![Yield](img/m56_yield.png)<br>**FME-022** yield below threshold | ![Expiry](img/m57_expiry.png)<br>**FME-006** expired-lot (hold-time) guard |
| ![Entry](img/m58_entry.png)<br>**FME-024** manual entry error, second check | ![Printer](img/m59_printer.png)<br>**FME-026** label printer downtime |
| ![Caldue](img/m60_caldue.png)<br>**FME-019** calibration overdue | ![Label](img/m61_label.png)<br>**FME-027** wrong label association, verification scan |
| ![Scan](img/m62_scan.png)<br>**FME-001** wrong HU scanned: rejects, rescans, escapes | ![Stock](img/m63_stock.png)<br>**FME-003** logical stock vs physical, cycle count |
| ![Neg](img/m64_negstock.png)<br>**FME-004** negative available quantity, race | ![Dup](img/m65_dupid.png)<br>**FME-002** duplicate HU identifier, id length |
| ![Audit](img/m66_audit.png)<br>**FME-029** audit write failure, fail closed | ![Auth](img/m67_auth.png)<br>**FME-023** unauthorized operation, authority check |
| ![Qual](img/m68_qual.png)<br>**FME-025** task by unqualified person, qualified pool | ![Gantt](img/m69_gantt.png)<br>finite-capacity Gantt by resource |
| ![Scale](img/m70_scale.png)<br>**FME-018** scale unstable, stability criterion | ![Seq](img/m71_seq.png)<br>**FME-012** out-of-order messages, sequence buffer |
| ![Clock](img/m72_clock.png)<br>**FME-015** clock skew, sync interval | ![Presence](img/m73_presence.png)<br>**FME-007** source presence missing, retry or reconcile |
| ![Interlock](img/m74_interlock.png)<br>**FME-021** phase interlock trip, hold or abort | ![Backup](img/m75_backup.png)<br>**FME-030** backup and restore test interval |
