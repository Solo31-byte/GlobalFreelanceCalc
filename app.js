(function () {
  'use strict';

  const DEFAULT_HOURS_PER_DAY = 7;
  const NEGOTIATION_BAND_PCT = 10;

  const els = {
    form: document.getElementById('calc-form'),
    currencySelect: document.getElementById('currency'),
    countrySelect: document.getElementById('client-country'),
    hoursPerDay: document.getElementById('hours-per-day'),
    stepPanels: document.querySelectorAll('[data-step-panel]'),
    errBox: document.getElementById('form-errors'),
    multiplierNote: document.getElementById('out-multiplier-note'),
    copyBtn: document.getElementById('btn-copy-summary'),
    copyFeedback: document.getElementById('copy-feedback'),
    out: {
      annualRevenue: document.getElementById('out-annual-revenue'),
      effectiveDays: document.getElementById('out-effective-days'),
      baseTjm: document.getElementById('out-base-tjm'),
      adjTjm: document.getElementById('out-adj-tjm'),
      hourly: document.getElementById('out-hourly'),
      monthly: document.getElementById('out-monthly-equiv'),
      floor: document.getElementById('out-rate-floor'),
      ceiling: document.getElementById('out-rate-ceiling'),
    },
  };

  let countriesData = [];
  let countriesMeta = { baselineColIndex: 100, baselineCountry: 'Poland' };
  let currentStep = 1;
  let lastResult = null;

  function getCurrency() {
    return els.currencySelect?.value || 'USD';
  }

  function getHoursPerDay() {
    const h = parseFloat(String(els.hoursPerDay?.value).replace(',', '.'));
    return h > 0 && h <= 12 ? h : DEFAULT_HOURS_PER_DAY;
  }

  function parseNum(id) {
    const el = document.getElementById(id);
    if (!el) return NaN;
    return parseFloat(String(el.value).replace(',', '.'));
  }

  function formatMoney(value, opts = {}) {
    const currency = getCurrency();
    const { compact = false } = opts;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: compact ? 0 : 2,
      maximumFractionDigits: compact ? 0 : 2,
    }).format(value);
  }

  function colMultiplier(country) {
    if (!country) return 1;
    const baseline = countriesMeta.baselineColIndex || 100;
    return Number(country.colIndex) / baseline;
  }

  function readInputs() {
    return {
      netMonthly: parseNum('net-salary'),
      expensesMonthly: parseNum('expenses'),
      taxPct: parseNum('tax-pct'),
      billableDays: parseNum('work-days'),
      utilizationPct: parseNum('utilization-pct'),
      bufferPct: parseNum('buffer-pct'),
    };
  }

  function validateInputs() {
    const errors = [];
    const i = readInputs();

    if (!(i.netMonthly >= 0)) errors.push('Target net monthly income must be zero or greater.');
    if (!(i.expensesMonthly >= 0)) errors.push('Monthly business expenses must be zero or greater.');
    if (!(i.taxPct >= 0 && i.taxPct < 100)) errors.push('Tax & social charges must be between 0% and 99.9% of revenue.');
    if (!(i.billableDays > 0 && i.billableDays <= 366)) {
      errors.push('Billable days per year must be between 1 and 366.');
    }
    if (!(i.utilizationPct > 0 && i.utilizationPct <= 100)) {
      errors.push('Billable utilization must be between 1% and 100%.');
    }
    if (!(i.bufferPct >= 0 && i.bufferPct <= 50)) {
      errors.push('Business buffer must be between 0% and 50%.');
    }

    if (errors.length) {
      els.errBox.textContent = errors.join(' ');
      els.errBox.classList.remove('hidden');
      return false;
    }
    els.errBox.classList.add('hidden');
    els.errBox.textContent = '';
    return true;
  }

  /**
   * Professional freelance rate model:
   * 1. Annual net + annual operating costs → gross revenue (taxes on turnover).
   * 2. Apply business buffer (unpaid invoices, downtime, equipment).
   * 3. Divide by effective billable days (calendar days × utilization).
   * 4. Adjust for client location CoL vs baseline.
   */
  function computeRates() {
    const i = readInputs();
    const annualNet = i.netMonthly * 12;
    const annualExpenses = i.expensesMonthly * 12;
    const taxFactor = 1 - i.taxPct / 100;

    const grossRevenue = (annualNet + annualExpenses) / taxFactor;
    const grossWithBuffer = grossRevenue * (1 + i.bufferPct / 100);
    const effectiveBillableDays = i.billableDays * (i.utilizationPct / 100);
    const baseDayRate = grossWithBuffer / effectiveBillableDays;

    const country = getSelectedCountry();
    const mult = colMultiplier(country);
    const adjustedDayRate = baseDayRate * mult;
    const hours = getHoursPerDay();
    const hourlyRate = adjustedDayRate / hours;
    const monthlyRevenueEquiv = grossWithBuffer / 12;
    const band = NEGOTIATION_BAND_PCT / 100;

    return {
      inputs: i,
      annualNet,
      annualExpenses,
      grossRevenue,
      grossWithBuffer,
      effectiveBillableDays,
      baseDayRate,
      country,
      colMultiplier: mult,
      adjustedDayRate,
      hourlyRate,
      hoursPerDay: hours,
      monthlyRevenueEquiv,
      rateFloor: adjustedDayRate * (1 - band),
      rateCeiling: adjustedDayRate * (1 + band),
    };
  }

  function getSelectedCountry() {
    const id = els.countrySelect.value;
    return countriesData.find((c) => c.id === id) || null;
  }

  function showStep(stepNum) {
    currentStep = stepNum;
    els.stepPanels.forEach((panel) => {
      const n = Number(panel.getAttribute('data-step-panel'));
      panel.classList.toggle('hidden', n !== stepNum);
    });
    document.querySelectorAll('[data-step-indicator]').forEach((ind) => {
      const n = Number(ind.getAttribute('data-step-indicator'));
      ind.classList.toggle('step-indicator--active', n === stepNum);
    });
    if (stepNum === 3) updateResults();
  }

  function updateResults() {
    if (!validateInputs()) return;

    lastResult = computeRates();
    const r = lastResult;

    if (els.out.annualRevenue) els.out.annualRevenue.textContent = formatMoney(r.grossWithBuffer);
    if (els.out.effectiveDays) {
      els.out.effectiveDays.textContent = `${r.effectiveBillableDays.toFixed(1)} days`;
    }
    if (els.out.baseTjm) els.out.baseTjm.textContent = formatMoney(r.baseDayRate);
    if (els.out.adjTjm) els.out.adjTjm.textContent = formatMoney(r.adjustedDayRate);
    if (els.out.hourly) els.out.hourly.textContent = formatMoney(r.hourlyRate);
    if (els.out.monthly) els.out.monthly.textContent = formatMoney(r.monthlyRevenueEquiv);
    if (els.out.floor) els.out.floor.textContent = formatMoney(r.rateFloor);
    if (els.out.ceiling) els.out.ceiling.textContent = formatMoney(r.rateCeiling);

    if (els.multiplierNote && r.country) {
      const pct = ((r.colMultiplier - 1) * 100).toFixed(1);
      const sign = r.colMultiplier >= 1 ? '+' : '';
      const baseline = countriesMeta.baselineCountry || 'baseline';
      els.multiplierNote.textContent =
        `Client: ${r.country.name} (CoL index ${r.country.colIndex}, ${sign}${pct}% vs ${baseline}). ` +
        `Recommended rate reflects local cost of living and typical international freelance benchmarks. ` +
        `All figures use your selected currency (${getCurrency()}).`;
    }
  }

  function buildSummaryText() {
    if (!lastResult) lastResult = computeRates();
    const r = lastResult;
    const countryName = r.country ? r.country.name : 'Not selected';
    const date = new Date().toISOString().slice(0, 10);

    return [
      'GLOBAL FREELANCE CALC — RATE SUMMARY',
      `Generated: ${date}`,
      '',
      '── INPUTS ──',
      `Currency: ${getCurrency()}`,
      `Target net income (monthly): ${formatMoney(r.inputs.netMonthly)}`,
      `Business expenses (monthly): ${formatMoney(r.inputs.expensesMonthly)}`,
      `Tax & charges on revenue: ${r.inputs.taxPct}%`,
      `Billable calendar days / year: ${r.inputs.billableDays}`,
      `Billable utilization: ${r.inputs.utilizationPct}%`,
      `Business buffer: ${r.inputs.bufferPct}%`,
      `Billable hours per day: ${r.hoursPerDay}`,
      '',
      '── ANNUAL TARGETS ──',
      `Net income target: ${formatMoney(r.annualNet)}`,
      `Operating costs: ${formatMoney(r.annualExpenses)}`,
      `Gross revenue required (incl. buffer): ${formatMoney(r.grossWithBuffer)}`,
      `Effective billable days: ${r.effectiveBillableDays.toFixed(1)}`,
      '',
      '── RECOMMENDED RATES ──',
      `Base day rate (your market): ${formatMoney(r.baseDayRate)}`,
      `Client location: ${countryName}`,
      `Location-adjusted day rate: ${formatMoney(r.adjustedDayRate)}`,
      `Hourly equivalent: ${formatMoney(r.hourlyRate)}`,
      `Negotiation range (±${NEGOTIATION_BAND_PCT}%): ${formatMoney(r.rateFloor)} – ${formatMoney(r.rateCeiling)}`,
      '',
      '── METHODOLOGY ──',
      'Revenue = (annual net + expenses) ÷ (1 − tax%) × (1 + buffer%).',
      'Day rate = revenue ÷ (billable days × utilization%).',
      'Location rate = day rate × (client CoL index ÷ baseline index).',
      '',
      'Estimates for planning only. Confirm tax treatment and local rates with a qualified advisor.',
      'https://globalfreelancecalc.com',
    ].join('\n');
  }

  async function copySummary() {
    if (!validateInputs()) return;
    const text = buildSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      els.copyFeedback.textContent = 'Summary copied to clipboard.';
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        els.copyFeedback.textContent = 'Summary copied to clipboard.';
      } catch {
        els.copyFeedback.textContent = 'Unable to copy automatically. Please select and copy manually.';
      }
      document.body.removeChild(ta);
    }
    els.copyFeedback.classList.remove('hidden');
    setTimeout(() => els.copyFeedback.classList.add('hidden'), 4000);
  }

  function populateCountries(list) {
    countriesData = list;
    els.countrySelect.innerHTML = '';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select client country or region';
    els.countrySelect.appendChild(placeholder);

    const byRegion = {};
    list.forEach((c) => {
      const region = c.region || 'Other';
      if (!byRegion[region]) byRegion[region] = [];
      byRegion[region].push(c);
    });

    Object.keys(byRegion)
      .sort()
      .forEach((region) => {
        const group = document.createElement('optgroup');
        group.label = region;
        byRegion[region]
          .sort((a, b) => a.name.localeCompare(b.name))
          .forEach((c) => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = `${c.name} — ${c.currency}`;
            group.appendChild(opt);
          });
        els.countrySelect.appendChild(group);
      });

    const defaultCountry = list.find((c) => c.id === 'us') || list[0];
    if (defaultCountry) els.countrySelect.value = defaultCountry.id;
  }

  async function loadCountries() {
    try {
      const res = await fetch('countries.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load country data');
      const data = await res.json();
      if (data.meta) {
        countriesMeta = {
          baselineColIndex: data.meta.baselineColIndex ?? 100,
          baselineCountry: data.meta.baselineCountry ?? 'Poland',
        };
      }
      populateCountries(data.countries || []);
    } catch (e) {
      els.countrySelect.innerHTML = '';
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Country data unavailable';
      els.countrySelect.appendChild(opt);
      console.error(e);
    }
  }

  els.form?.addEventListener('input', () => {
    if (currentStep === 3) updateResults();
  });

  els.form?.addEventListener('change', () => {
    if (currentStep === 3) updateResults();
  });

  els.countrySelect?.addEventListener('change', () => {
    if (currentStep === 3) updateResults();
  });

  document.querySelectorAll('[data-step-go]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const to = Number(btn.getAttribute('data-step-go'));
      if (to >= 2 && !validateInputs()) return;
      if (to === 3) {
        if (!validateInputs()) return;
        if (!els.countrySelect.value) {
          els.errBox.textContent = 'Please select your client’s country or region to continue.';
          els.errBox.classList.remove('hidden');
          els.countrySelect.focus();
          return;
        }
      }
      showStep(to);
    });
  });

  els.copyBtn?.addEventListener('click', copySummary);

  loadCountries();
  showStep(1);
})();
