/* ============================================================
   HVAC Energy Efficiency Calculator
   Estimates heavy-season operating cost for the current system,
   cost with a modern high-efficiency system, savings, and payback.

   The math is intentionally conservative and clearly labeled as
   an estimate. Assumptions are tuned for the Ohio Valley
   (Weirton / Wheeling / Steubenville) climate:
   ~ 4 heavy cooling months, ~ 5 heavy heating months.
   ============================================================ */

(function () {
  "use strict";

  // ---------- Model constants ----------
  var SQFT_PER_TON = 600;          // rough cooling sizing rule of thumb
  var BTU_PER_TON = 12000;
  var HEAT_BTU_PER_SQFT = 30;      // design heating load, Ohio Valley climate
  var BTU_PER_KWH = 3412;
  var BTU_PER_THERM = 100000;
  var COOL_MONTHS = 4;             // heavy cooling season
  var HEAT_MONTHS = 5;             // heavy heating season

  // Typical efficiency by system age when the homeowner doesn't know
  var SEER_BY_AGE = { "0-5": 14.5, "6-10": 13, "11-15": 11, "16-20": 10, "20+": 9 };
  var AFUE_BY_AGE = { "0-5": 95, "6-10": 90, "11-15": 82, "16-20": 78, "20+": 70 };
  var HP_COP_BY_AGE = { "0-5": 3.2, "6-10": 2.8, "11-15": 2.4, "16-20": 2.1, "20+": 1.9 };

  // Upgrade targets (modern equipment)
  var UPGRADE_SEER2 = 16.5;        // 15–18 SEER2 range midpoint
  var UPGRADE_SEER2_MINISPLIT = 21; // modern mini-splits run 20+ SEER2
  var UPGRADE_AFUE = 96;
  var UPGRADE_HP_COP = 3.4;

  // Waste multipliers
  var DUCT_FACTOR = { sealed: 1.0, unknown: 1.10, some_leaks: 1.20, leaky: 1.35 };
  var FILTER_FACTOR = { clean: 1.0, unknown: 1.05, dirty: 1.12 };

  // Installed cost ranges for payback math (typical regional pricing)
  var UPGRADE_COST = {
    ac_furnace: [7500, 12000],
    heat_pump: [8500, 13500],
    dual_fuel: [9500, 15000],
    mini_split: [4000, 9000]
  };

  // ---------- Core estimate ----------
  // inputs: { sqft, systemType, systemAge, seer, afue, elecRate, gasRate,
  //           elecBill, heatBill, hoursPerDay, ducts, filter, problems[] }
  function computeEstimate(inputs) {
    var sqft = clamp(num(inputs.sqft), 300, 10000);
    var hours = clamp(num(inputs.hoursPerDay), 1, 24);
    var elecRate = num(inputs.elecRate) || 0.14;
    var gasRate = num(inputs.gasRate) || 1.30;
    var type = inputs.systemType || "ac_furnace";
    var age = inputs.systemAge || "11-15";
    var ductF = DUCT_FACTOR[inputs.ducts] || DUCT_FACTOR.unknown;
    var filterF = FILTER_FACTOR[inputs.filter] || FILTER_FACTOR.unknown;
    var waste = ductF * filterF;

    // Current efficiencies (user-supplied wins, else age-based typical)
    var seer = num(inputs.seer) || SEER_BY_AGE[age] || 11;
    var afue = clamp(num(inputs.afue) || AFUE_BY_AGE[age] || 82, 50, 99);
    var cop = HP_COP_BY_AGE[age] || 2.4;

    // Loads
    var coolBTUh = (sqft / SQFT_PER_TON) * BTU_PER_TON; // cooling load Btu/h
    var heatBTUh = sqft * HEAT_BTU_PER_SQFT;            // heating load Btu/h
    // Equipment doesn't run at full load every hour it's "on";
    // apply a 65% average-load duty factor to stated run hours.
    var duty = 0.65;
    var coolBTUmo = coolBTUh * hours * duty * 30;
    var heatBTUmo = heatBTUh * hours * duty * 30;

    // ----- Current monthly cost, heavy season -----
    var coolNow = (coolBTUmo / (seer * 1000)) * elecRate * waste;
    var heatNow;
    if (type === "ac_furnace") {
      heatNow = (heatBTUmo / (BTU_PER_THERM * (afue / 100))) * gasRate * waste;
    } else if (type === "heat_pump" || type === "mini_split") {
      heatNow = (heatBTUmo / (cop * BTU_PER_KWH)) * elecRate * waste;
    } else { // dual_fuel: heat pump handles ~60% of season, furnace 40%
      var hpPart = (heatBTUmo * 0.6) / (cop * BTU_PER_KWH) * elecRate;
      var gasPart = (heatBTUmo * 0.4) / (BTU_PER_THERM * (afue / 100)) * gasRate;
      heatNow = (hpPart + gasPart) * waste;
    }

    // ----- Upgraded monthly cost (new equipment, sealed ducts, clean filter) -----
    var upgradeSeer = (type === "mini_split") ? UPGRADE_SEER2_MINISPLIT : UPGRADE_SEER2;
    var coolNew = coolBTUmo / (upgradeSeer * 1000) * elecRate;
    var heatNew;
    if (type === "ac_furnace") {
      heatNew = heatBTUmo / (BTU_PER_THERM * (UPGRADE_AFUE / 100)) * gasRate;
    } else if (type === "heat_pump" || type === "mini_split") {
      heatNew = heatBTUmo / (UPGRADE_HP_COP * BTU_PER_KWH) * elecRate;
    } else {
      var hpNew = (heatBTUmo * 0.6) / (UPGRADE_HP_COP * BTU_PER_KWH) * elecRate;
      var gasNew = (heatBTUmo * 0.4) / (BTU_PER_THERM * (UPGRADE_AFUE / 100)) * gasRate;
      heatNew = hpNew + gasNew;
    }

    // Sanity-check against the homeowner's actual bills when provided:
    // modeled HVAC cost shouldn't exceed ~85% of the whole bill.
    // Scale BOTH scenarios by the same ratio so relative savings survive.
    var billNote = null;
    var elecBill = num(inputs.elecBill);
    if (elecBill > 0 && coolNow > elecBill * 0.85) {
      var coolRatio = (elecBill * 0.85) / coolNow;
      coolNow *= coolRatio;
      coolNew *= coolRatio;
      billNote = "Cooling estimate was calibrated to your reported electric bill.";
    }
    var heatBill = num(inputs.heatBill);
    if (heatBill > 0 && heatNow > heatBill * 0.9) {
      var heatRatio = (heatBill * 0.9) / heatNow;
      heatNow *= heatRatio;
      heatNew *= heatRatio;
      billNote = (billNote ? billNote + " " : "") +
        "Heating estimate was calibrated to your reported heating bill.";
    }
    coolNew = Math.min(coolNew, coolNow);
    heatNew = Math.min(heatNew, heatNow);

    // ----- Savings & payback -----
    var monthlyNowPeak = Math.max(coolNow, heatNow);   // worst heavy-use month
    var monthlyNewPeak = Math.max(coolNew, heatNew);
    var yearlySavings = (coolNow - coolNew) * COOL_MONTHS + (heatNow - heatNew) * HEAT_MONTHS;
    var monthlySavingsPeak = monthlyNowPeak - monthlyNewPeak;

    var costRange = UPGRADE_COST[type] || UPGRADE_COST.ac_furnace;
    var paybackLow = yearlySavings > 0 ? costRange[0] / yearlySavings : null;
    var paybackHigh = yearlySavings > 0 ? costRange[1] / yearlySavings : null;

    var coolPct = coolNow > 0 ? Math.round((1 - coolNew / coolNow) * 100) : 0;

    return {
      coolNow: coolNow, heatNow: heatNow,
      coolNew: coolNew, heatNew: heatNew,
      monthlyNowPeak: monthlyNowPeak,
      monthlyNewPeak: monthlyNewPeak,
      monthlySavingsPeak: monthlySavingsPeak,
      yearlySavings: yearlySavings,
      paybackLow: paybackLow, paybackHigh: paybackHigh,
      coolPct: coolPct,
      seerUsed: seer, afueUsed: afue,
      billNote: billNote,
      nextSteps: buildNextSteps(inputs, { age: age, seer: seer, yearlySavings: yearlySavings })
    };
  }

  // Rule-based "smartest next move" — cheapest fixes first.
  function buildNextSteps(inputs, ctx) {
    var steps = [];
    var problems = inputs.problems || [];

    if (inputs.filter === "dirty" || inputs.filter === "unknown") {
      steps.push("Replace or check your air filter first — it's the cheapest fix and a dirty filter alone can add 5–15% to operating cost.");
    }
    if (inputs.ducts === "leaky" || inputs.ducts === "some_leaks") {
      steps.push("Have your ducts inspected and sealed. Leaky ducts can waste 20–30% of the air you've already paid to heat or cool.");
    } else if (inputs.ducts === "unknown") {
      steps.push("Get a duct leakage check — most homes we test lose some conditioned air before it reaches the rooms.");
    }
    if (problems.indexOf("weak_airflow") !== -1 || problems.indexOf("hot_cold_rooms") !== -1) {
      steps.push("Ask for a static pressure and airflow test. Hot/cold rooms and weak airflow usually point to duct restriction, not failing equipment.");
    }
    if (problems.indexOf("freezing_lines") !== -1) {
      steps.push("Freezing refrigerant lines need prompt service — this is usually low refrigerant, airflow restriction, or a dirty coil, and it damages compressors over time.");
    }
    if (problems.indexOf("humidity") !== -1) {
      steps.push("Humidity problems often mean an oversized or short-cycling system. Proper sizing matters more than raw capacity.");
    }
    if (ctx.age === "16-20" || ctx.age === "20+" || ctx.seer <= 10) {
      steps.push("Your system's age puts it in the range where replacement usually beats repair. Get a Good / Better / Best replacement quote so you can compare real numbers.");
    } else if (ctx.age === "11-15") {
      steps.push("Your system is mid-life. A tune-up, coil cleaning, and airflow check may buy years of efficient service before replacement makes sense.");
    }
    if (problems.indexOf("high_bills") !== -1 && steps.length < 4) {
      steps.push("Schedule an energy efficiency check — we'll review your utility bills, equipment, and ductwork together and show you where the money is going.");
    }
    if (steps.length === 0) {
      steps.push("Your setup looks reasonably healthy. An annual tune-up and coil cleaning is the best way to keep it that way.");
    }
    steps.push("Request a free estimate and we'll confirm these numbers with real measurements — no obligation, no pressure.");
    return steps.slice(0, 5);
  }

  // ---------- Helpers ----------
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function money(v) {
    return "$" + Math.round(v).toLocaleString("en-US");
  }

  // ---------- DOM wiring ----------
  function initCalculatorUI() {
    var form = document.getElementById("calc-form");
    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }

      var problems = [];
      form.querySelectorAll("input[name='problems']:checked").forEach(function (c) {
        problems.push(c.value);
      });

      var r = computeEstimate({
        sqft: val("sqft"),
        systemType: val("system-type"),
        systemAge: val("system-age"),
        seer: val("seer"),
        afue: val("afue"),
        elecRate: val("elec-rate"),
        gasRate: val("gas-rate"),
        elecBill: val("elec-bill"),
        heatBill: val("heat-bill"),
        hoursPerDay: val("hours"),
        ducts: val("ducts"),
        filter: val("filter"),
        problems: problems
      });

      render(r);
    });

    function val(id) {
      var el = document.getElementById(id);
      return el ? el.value : "";
    }

    function render(r) {
      document.getElementById("results-empty").style.display = "none";
      document.getElementById("results-body").style.display = "block";

      set("r-now", money(r.monthlyNowPeak) + "/mo");
      set("r-new", money(r.monthlyNewPeak) + "/mo");
      set("r-save-mo", money(r.monthlySavingsPeak) + "/mo");
      set("r-save-yr", money(r.yearlySavings) + "/yr");

      var paybackText;
      if (!r.paybackLow) {
        paybackText = "—";
      } else if (r.paybackLow > 25) {
        paybackText = "25+ years"; // system already efficient — upgrade isn't the money move
      } else {
        paybackText = Math.max(1, Math.round(r.paybackLow)) + "–" +
          Math.max(1, Math.round(Math.min(r.paybackHigh, 30))) + " years";
      }
      set("r-payback", paybackText);

      // Bars scaled to current cost
      var maxCost = Math.max(r.monthlyNowPeak, 1);
      document.getElementById("bar-now").style.width = "100%";
      document.getElementById("bar-new").style.width =
        Math.max(4, Math.round((r.monthlyNewPeak / maxCost) * 100)) + "%";
      set("bar-now-label", money(r.monthlyNowPeak));
      set("bar-new-label", money(r.monthlyNewPeak));

      // Narrative
      var narrative = "Based on your current system and rates, your HVAC may be costing around " +
        money(r.monthlyNowPeak) + " per month during heavy-use seasons. " +
        "Upgrading from a ~" + r.seerUsed + " SEER system to a 15–18 SEER2 system may reduce cooling energy use by roughly " +
        r.coolPct + "%. Duct sealing, coil cleaning, and airflow improvements may also help before replacing equipment.";
      if (r.billNote) narrative += " Note: " + r.billNote;
      set("r-narrative", narrative);

      // Next steps
      var ol = document.getElementById("r-steps");
      ol.innerHTML = "";
      r.nextSteps.forEach(function (s) {
        var li = document.createElement("li");
        li.textContent = s;
        ol.appendChild(li);
      });

      document.getElementById("calc-results").scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function set(id, text) {
      var el = document.getElementById(id);
      if (el) el.textContent = text;
    }

    // Show/hide gas fields based on system type.
    // Hidden inputs are also DISABLED so stale out-of-range values in an
    // invisible field can never block form validation.
    var typeSel = document.getElementById("system-type");
    function toggleGasFields() {
      var usesGas = typeSel.value === "ac_furnace" || typeSel.value === "dual_fuel";
      document.querySelectorAll(".gas-only").forEach(function (el) {
        el.style.display = usesGas ? "" : "none";
        el.querySelectorAll("input, select").forEach(function (inp) {
          inp.disabled = !usesGas;
        });
      });
    }
    if (typeSel) {
      typeSel.addEventListener("change", toggleGasFields);
      toggleGasFields(); // run once on load (handles browser-restored selections)
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", initCalculatorUI);
  }

  // Expose for testing (Node) and debugging (browser console)
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { computeEstimate: computeEstimate };
  }
  if (typeof window !== "undefined") {
    window.HVACCalc = { computeEstimate: computeEstimate };
  }
})();
