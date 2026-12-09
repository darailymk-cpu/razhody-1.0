(() => {
  'use strict';

  const STORAGE_KEY = 'rashody.expenses.v1';
  const EXPENSE_KEY_PREFIX = 'rashody.expense.v1.';
  const BUDGET_KEY = 'rashody.budgets.v1';
  const categories = {
    'Еда': { icon: '♧' },
    'Транспорт': { icon: '↗' },
    'Дом': { icon: '⌂' },
    'Другое': { icon: '◇' },
  };
  const form = document.getElementById('expense-form');
  const amountInput = document.getElementById('amount');
  const dateInput = document.getElementById('date');
  const error = document.getElementById('form-error');
  const expenseStatus = document.getElementById('status');
  const wholeNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
  const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' });
  const money = { format: value => `${wholeNumber.format(value)} ₸` };
  const copyStatus = document.getElementById('copy-report-status');
  const manualCopy = document.getElementById('manual-report-copy');
  const reportText = document.getElementById('report-text');
  let copyingReport = false;
  let expenses = [];
  let budgets = {};
  let renderedBudgetMonth = '';
  const budgetStatistics = new Map();

  function parseTenge(value) {
    const raw = value.trim();
    if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(raw)) return null;
    const amount = Number(raw.replace(/[ \u00a0\u202f]/g, ''));
    return Number.isSafeInteger(amount) && amount <= 999999999 ? amount : null;
  }

  function readBudgets() {
    const saved = JSON.parse(localStorage.getItem(BUDGET_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved) ||
      !Object.entries(saved).every(([month, limits]) => validDate(`${month}-01`) &&
        limits && typeof limits === 'object' && !Array.isArray(limits) &&
        Object.entries(limits).every(([name, limit]) => Object.hasOwn(categories, name) &&
          Number.isSafeInteger(limit) && limit >= 0 && limit <= 999999999))) {
      throw new Error('Invalid saved budgets');
    }
    return saved;
  }

  function localDate(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
    const date = new Date(`${value}T12:00:00`);
    return !Number.isNaN(date.getTime()) && localDate(date) === value;
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  const expenseReadError = 'Не удалось прочитать сохранённые траты. Обновите страницу или проверьте доступ к хранилищу браузера.';

  function readExpenses() {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(saved)) throw new Error('Invalid saved expenses');
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(EXPENSE_KEY_PREFIX)) continue;
      const value = localStorage.getItem(key);
      if (value !== null) saved.push(JSON.parse(value));
    }
    if (!saved.every(item => item &&
      Number.isSafeInteger(item.cents) && item.cents > 0 && item.cents <= 99999999999 &&
      Object.hasOwn(categories, item.category) && validDate(item.date) &&
      typeof item.comment === 'string' && item.comment.length <= 200 && Number.isFinite(item.createdAt))) {
      throw new Error('Invalid saved expenses');
    }
    return saved;
  }

  try {
    expenses = readExpenses();
  } catch {
    showError(expenseReadError);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const budgetError = document.getElementById('budget-error');
  const budgetReadError = 'Не удалось прочитать лимиты. Проверьте доступ к хранилищу браузера.';
  try {
    budgets = readBudgets();
  } catch {
    budgetError.textContent = budgetReadError;
    budgetError.hidden = false;
  }

  function renderLimits(month) {
    if (month === renderedBudgetMonth) return;
    renderedBudgetMonth = month;
    const list = document.getElementById('budget-limits');
    list.replaceChildren();
    budgetStatistics.clear();
    document.getElementById('budget-month').textContent = monthLabel.format(new Date(`${month}-01T12:00:00`));
    Object.keys(categories).forEach((name, index) => {
      const limitForm = element('form', 'min-w-0 rounded-md border border-outline-variant bg-surface p-4');
      limitForm.noValidate = true;
      const heading = element('h3', 'm-0 mb-2 text-title-compact', name);
      const current = element('p', 'm-0 mb-4 text-body-large [overflow-wrap:anywhere]');
      current.setAttribute('aria-live', 'polite');
      const statistics = element('div', 'mb-4 text-body-large [overflow-wrap:anywhere]');
      statistics.setAttribute('aria-live', 'polite');
      const spent = element('p', 'm-0 mb-2');
      const remaining = element('p', 'm-0 mb-2');
      const warning = element('p', 'm-0 mb-2 font-bold text-error');
      warning.hidden = true;
      statistics.append(spent, remaining, warning);
      budgetStatistics.set(name, { spent, remaining, warning, updateLimit });
      const label = element('label', 'mb-2 block text-label text-on-surface-variant', 'Лимит, ₸');
      const input = element('input', 'h-[45px] w-full min-w-11 rounded-sm border border-outline bg-surface-container-lowest px-[13px] font-app text-body font-medium text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-2 focus:outline-offset-1 focus:outline-primary');
      input.id = `limit-${index}`;
      input.type = 'text';
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.placeholder = 'Например, 15 000';
      label.htmlFor = input.id;
      const actions = element('div', 'mt-4 flex flex-wrap gap-2');
      const save = element('button', 'flex min-h-11 min-w-11 max-w-full cursor-pointer items-center rounded-sm border-0 bg-primary px-4 py-2 font-app text-label font-bold text-on-primary motion-safe:transition-colors enabled:hover:bg-primary-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-primary', 'Сохранить');
      save.type = 'submit';
      save.setAttribute('aria-label', `Сохранить лимит: ${name}`);
      const remove = element('button', 'flex min-h-11 min-w-11 max-w-full cursor-pointer items-center rounded-sm border-0 bg-primary-container px-4 py-2 font-app text-label font-bold text-on-primary-container motion-safe:transition-colors enabled:hover:bg-surface-container focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-primary disabled:cursor-default disabled:bg-surface-container disabled:text-on-surface-variant', 'Убрать лимит');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Убрать лимит: ${name}`);
      const message = element('p', 'm-0 mt-4 text-label text-error');
      message.id = `limit-error-${index}`;
      message.setAttribute('role', 'alert');
      message.hidden = true;
      input.setAttribute('aria-describedby', message.id);

      function updateLimit() {
        const value = budgets[month]?.[name];
        current.textContent = value === undefined ? 'Лимит не задан' : `Лимит: ${money.format(value)}`;
        input.value = value === undefined ? '' : wholeNumber.format(value);
        remove.disabled = value === undefined;
      }

      function persistLimit(removing = false) {
        message.hidden = true;
        input.removeAttribute('aria-invalid');
        if (localDate().slice(0, 7) !== month) {
          render();
          budgetError.textContent = 'Начался новый месяц. Задайте лимит для него.';
          budgetError.hidden = false;
          return;
        }
        const amount = removing ? null : parseTenge(input.value);
        if (!removing && amount === null) {
          message.textContent = 'Введите целое число от 0 до 999 999 999 ₸.';
          message.hidden = false;
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        try {
          const next = readBudgets();
          const limits = { ...next[month] };
          if (removing) delete limits[name];
          else limits[name] = amount;
          next[month] = limits;
          localStorage.setItem(BUDGET_KEY, JSON.stringify(next));
          budgets = next;
        } catch {
          message.textContent = 'Не удалось сохранить лимит. Проверьте хранилище браузера. Прежний лимит не изменён.';
          message.hidden = false;
          return;
        }
        budgetError.hidden = true;
        updateLimit();
        render();
        if (removing) input.focus();
      }

      limitForm.addEventListener('submit', event => {
        event.preventDefault();
        persistLimit();
      });
      remove.addEventListener('click', () => persistLimit(true));
      actions.append(save, remove);
      limitForm.append(heading, current, statistics, label, input, actions, message);
      updateLimit();
      list.append(limitForm);
    });
  }

  function renderCategoryTotals(list, totals) {
    const groups = totals.map(([name, cents]) => {
      const group = element('div', 'min-w-0');
      group.append(
        element('dt', 'mb-2 text-label [overflow-wrap:anywhere]', name),
        element('dd', 'm-0 text-body-large font-extrabold [overflow-wrap:anywhere] sm:text-body-amount', money.format(cents / 100))
      );
      return group;
    });
    list.replaceChildren(...groups);
  }

  function renderMonthComparison(now, monthlyCents) {
    const previousDate = new Date(now);
    previousDate.setMonth(previousDate.getMonth() - 1, 1);
    const previousMonth = localDate(previousDate).slice(0, 7);
    const previousCents = expenses.reduce((sum, item) =>
      item.date.startsWith(previousMonth) ? sum + item.cents : sum, 0);
    const difference = monthlyCents - previousCents;
    const roundedDifference = Math.round(Math.abs(difference) / 100);

    document.getElementById('previous-month').textContent = monthLabel.format(previousDate);
    document.getElementById('previous-month-total').textContent = money.format(previousCents / 100);
    document.getElementById('previous-month-empty').hidden = previousCents > 0;
    document.getElementById('month-difference').textContent = roundedDifference === 0
      ? 'Столько же'
      : `На ${money.format(roundedDifference)} ${difference > 0 ? 'больше' : 'меньше'}`;
    return previousDate;
  }

  function formatReportMonth(date) {
    return monthLabel.formatToParts(date)
      .filter(part => part.type === 'month' || part.type === 'year')
      .map(part => part.value)
      .join(' ');
  }

  function updateReportText(now, previousDate, topCategories) {
    const previousMonth = formatReportMonth(previousDate);
    const previousMonthTitle = previousMonth[0].toUpperCase() + previousMonth.slice(1);
    const lines = [
      `Расходы за ${formatReportMonth(now)}`,
      `Итого: ${document.getElementById('monthly-total').textContent}`,
      document.getElementById('top-categories-heading').textContent,
      ...topCategories.map(([name, cents]) => `${name}: ${money.format(cents / 100)}`),
    ];
    if (!topCategories.length) {
      lines.push(document.getElementById('top-categories-empty').textContent);
    }
    lines.push(`${previousMonthTitle}: ${document.getElementById('previous-month-total').textContent}`);
    const previousMonthEmpty = document.getElementById('previous-month-empty');
    if (!previousMonthEmpty.hidden) lines.push(previousMonthEmpty.textContent);
    lines.push(document.getElementById('month-difference').textContent);

    const text = lines.join('\n');
    if (reportText.value !== text) {
      reportText.value = text;
      if (manualCopy.hidden) copyStatus.textContent = '';
    }
  }

  function render() {
    const now = new Date();
    const month = localDate(now).slice(0, 7);
    renderLimits(month);
    const monthly = expenses.filter(item => item.date.startsWith(month));
    const monthlyCents = monthly.reduce((sum, item) => sum + item.cents, 0);
    const reportMonth = monthLabel.format(now);
    document.getElementById('current-month').textContent = reportMonth;
    document.getElementById('summary-heading').textContent = `Отчёт за ${reportMonth}`;
    document.getElementById('monthly-total').textContent = money.format(monthlyCents / 100);
    const categoryTotals = Object.fromEntries(Object.keys(categories).map(name => [name, 0]));
    for (const item of monthly) categoryTotals[item.category] += item.cents;
    for (const [name, nodes] of budgetStatistics) {
      const spent = categoryTotals[name];
      const limit = budgets[month]?.[name];
      const remaining = limit === undefined ? null : limit * 100 - spent;
      // Match the displayed whole-tenge rounding, including negative half-tenge values.
      const displayedRemaining = remaining === null ? null : Math.sign(remaining) * Math.round(Math.abs(remaining) / 100);
      nodes.spent.textContent = `Потрачено: ${money.format(spent / 100)}`;
      nodes.remaining.textContent = `Осталось: ${displayedRemaining === null ? '—' : money.format(displayedRemaining || 0)}`;
      const overspent = displayedRemaining !== null && displayedRemaining < 0;
      nodes.warning.hidden = !overspent;
      nodes.warning.textContent = overspent ? `Перерасход: ${money.format(-displayedRemaining)}` : '';
    }
    const totals = Object.entries(categoryTotals);
    const topCategories = totals.filter(([, cents]) => cents > 0)
      .sort(([, first], [, second]) => second - first)
      .slice(0, 3);
    const topCategoriesList = document.getElementById('top-categories-list');
    topCategoriesList.hidden = topCategories.length === 0;
    document.getElementById('top-categories-empty').hidden = topCategories.length > 0;
    renderCategoryTotals(topCategoriesList, topCategories);
    const previousDate = renderMonthComparison(now, monthlyCents);
    updateReportText(now, previousDate, topCategories);
    renderCategoryTotals(document.getElementById('category-totals'), totals);
    const count = monthly.length;
    const plural = new Intl.PluralRules('ru').select(count);
    const word = { one: 'трата', few: 'траты', many: 'трат', other: 'траты' }[plural];
    document.getElementById('monthly-count').textContent = count ? `${count} ${word} в этом месяце` : 'Пока без трат — хорошее начало';
    document.getElementById('expense-count').textContent = expenses.length;
    const list = document.getElementById('expense-list');
    list.replaceChildren();
    if (!expenses.length) {
      const empty = element('div', 'px-5 pt-[34px] pb-[37px] text-center');
      const icon = element('div', 'mx-auto mb-3.5 grid size-[45px] place-items-center rounded-lg bg-surface-container text-title-empty-icon text-on-surface-variant', '≡');
      icon.setAttribute('aria-hidden', 'true');
      empty.append(
        icon,
        element('h3', 'm-0 mb-[7px] text-body', 'Здесь начнётся ваша история'),
        element('p', 'm-0 text-label leading-[1.7] text-on-surface-variant', 'Добавьте первую трату — и она появится здесь.')
      );
      list.append(empty);
      return;
    }
    const sorted = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const fragment = document.createDocumentFragment();
    for (const item of sorted) {
      const category = categories[item.category];
      const row = element('article', 'grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 border-outline-variant p-4 not-first:border-t sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,auto)] sm:items-center sm:px-6');
      const icon = element('span', 'row-span-2 grid size-10 place-items-center rounded-md bg-primary-container text-title-category-icon text-on-primary-container sm:row-span-1', category.icon);
      icon.setAttribute('aria-hidden', 'true');
      const details = element('div', 'min-w-0 [overflow-wrap:anywhere]');
      details.append(element('h3', 'm-0 text-label font-[750]', item.category));
      if (item.comment) details.append(element('p', 'm-0 mt-1 text-label text-on-surface-variant', item.comment));
      const amount = element('div', 'col-start-2 min-w-0 [overflow-wrap:anywhere] sm:col-start-auto sm:text-right');
      const date = element('time', 'mt-[5px] block text-label text-on-surface-variant', new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${item.date}T12:00:00`)));
      date.dateTime = item.date;
      amount.append(element('strong', 'text-body font-extrabold sm:text-body-large', money.format(item.cents / 100)), date);
      row.append(icon, details, amount);
      fragment.append(row);
    }
    list.append(fragment);
  }

  document.getElementById('copy-report').addEventListener('click', async () => {
    if (copyingReport) return;
    copyingReport = true;
    copyStatus.textContent = '';
    try {
      await navigator.clipboard.writeText(reportText.value);
      manualCopy.hidden = true;
      copyStatus.textContent = 'Отчёт скопирован';
    } catch {
      copyStatus.textContent = 'Выделите и скопируйте текст вручную.';
      manualCopy.hidden = false;
      reportText.focus();
      reportText.select();
    } finally {
      copyingReport = false;
    }
  });

  dateInput.value = localDate();
  form.addEventListener('submit', event => {
    event.preventDefault();
    expenseStatus.textContent = '';
    let savedExpenses;
    try {
      savedExpenses = readExpenses();
    } catch {
      showError(expenseReadError);
      return;
    }
    error.hidden = true;
    amountInput.removeAttribute('aria-invalid');
    const amount = parseTenge(amountInput.value);
    if (amount === null || amount === 0) {
      showError('Введите целую сумму от 1 до 999 999 999 ₸.');
      amountInput.setAttribute('aria-invalid', 'true');
      amountInput.focus();
      return;
    }
    const cents = amount * 100;
    if (!validDate(dateInput.value)) {
      showError('Укажите корректную дату.');
      dateInput.focus();
      return;
    }
    const category = form.elements.category.value;
    if (!Object.hasOwn(categories, category)) return;
    const expense = { cents, category, date: dateInput.value, comment: form.elements.comment.value.trim(), createdAt: Date.now() };
    try {
      // Give each write its own key so another tab cannot overwrite the history.
      const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
      localStorage.setItem(`${EXPENSE_KEY_PREFIX}${id}`, JSON.stringify(expense));
    } catch {
      showError('Не удалось сохранить трату. Проверьте, разрешено ли хранение данных и есть ли свободное место в браузере.');
      return;
    }
    expenses = [...savedExpenses, expense];
    form.reset();
    dateInput.value = localDate();
    render();
    expenseStatus.textContent = 'Трата добавлена';
    amountInput.focus();
  });

  window.addEventListener('storage', event => {
    if (event.key === BUDGET_KEY) {
      const previousLimits = budgets[renderedBudgetMonth];
      try {
        budgets = readBudgets();
      } catch {
        budgetError.textContent = budgetReadError;
        budgetError.hidden = false;
        return;
      }
      if (budgetError.textContent === budgetReadError) budgetError.hidden = true;
      const currentLimits = budgets[renderedBudgetMonth];
      for (const [name, { updateLimit }] of budgetStatistics) {
        if (previousLimits?.[name] !== currentLimits?.[name]) updateLimit();
      }
      render();
      return;
    }
    if (event.key === null) {
      window.location.reload();
      return;
    }
    if (event.key !== STORAGE_KEY && !event.key.startsWith(EXPENSE_KEY_PREFIX)) return;
    try {
      expenses = readExpenses();
    } catch {
      showError(expenseReadError);
      return;
    }
    if (error.textContent === expenseReadError) error.hidden = true;
    render();
  });
  window.addEventListener('focus', render);
  render();
})();
