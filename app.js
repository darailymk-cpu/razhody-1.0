(() => {
  'use strict';

  const STORAGE_KEY = 'rashody.expenses.v1';
  const categories = {
    'Еда': { icon: '♧', className: 'food' },
    'Транспорт': { icon: '↗', className: 'transport' },
    'Дом': { icon: '⌂', className: 'home' },
    'Другое': { icon: '◇', className: 'other' },
  };
  const form = document.getElementById('expense-form');
  const amountInput = document.getElementById('amount');
  const dateInput = document.getElementById('date');
  const error = document.getElementById('form-error');
  const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 });
  let expenses = [];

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

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(saved) || !saved.every(item => item &&
      Number.isSafeInteger(item.cents) && item.cents > 0 && item.cents <= 99999999999 &&
      Object.hasOwn(categories, item.category) && validDate(item.date) &&
      typeof item.comment === 'string' && item.comment.length <= 200 && Number.isFinite(item.createdAt))) {
      throw new Error('Invalid saved expenses');
    }
    expenses = saved;
  } catch {
    showError('Не удалось прочитать сохранённые траты. Обновите страницу или проверьте доступ к хранилищу браузера.');
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render() {
    const now = new Date();
    const month = localDate(now).slice(0, 7);
    const monthly = expenses.filter(item => item.date.startsWith(month));
    document.getElementById('current-month').textContent = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(now);
    document.getElementById('monthly-total').textContent = money.format(monthly.reduce((sum, item) => sum + item.cents, 0) / 100);
    const categoryTotals = Object.fromEntries(Object.keys(categories).map(name => [name, 0]));
    for (const item of monthly) categoryTotals[item.category] += item.cents;
    const breakdown = document.getElementById('category-totals');
    breakdown.replaceChildren();
    for (const [name, cents] of Object.entries(categoryTotals)) {
      const group = element('div', 'category-total');
      group.append(element('dt', '', name), element('dd', '', money.format(cents / 100)));
      breakdown.append(group);
    }
    const count = monthly.length;
    const plural = new Intl.PluralRules('ru').select(count);
    const word = { one: 'трата', few: 'траты', many: 'трат', other: 'траты' }[plural];
    document.getElementById('monthly-count').textContent = count ? `${count} ${word} в этом месяце` : 'Пока без трат — хорошее начало';
    document.getElementById('expense-count').textContent = expenses.length;
    const list = document.getElementById('expense-list');
    list.replaceChildren();
    if (!expenses.length) {
      const empty = element('div', 'empty-state');
      const icon = element('div', 'empty-icon', '≡');
      icon.setAttribute('aria-hidden', 'true');
      empty.append(icon, element('h3', '', 'Здесь начнётся ваша история'), element('p', '', 'Добавьте первую трату — и она появится здесь.'));
      list.append(empty);
      return;
    }
    const sorted = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const fragment = document.createDocumentFragment();
    for (const item of sorted) {
      const category = categories[item.category];
      const row = element('article', 'expense-row');
      const icon = element('span', `category-icon ${category.className}`, category.icon);
      icon.setAttribute('aria-hidden', 'true');
      const details = element('div', 'expense-details');
      details.append(element('h3', 'expense-title', item.category));
      if (item.comment) details.append(element('p', 'expense-comment', item.comment));
      const amount = element('div', 'expense-amount');
      const date = element('time', '', new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${item.date}T12:00:00`)));
      date.dateTime = item.date;
      amount.append(element('strong', '', money.format(item.cents / 100)), date);
      row.append(icon, details, amount);
      fragment.append(row);
    }
    list.append(fragment);
  }

  dateInput.value = localDate();
  form.addEventListener('submit', event => {
    event.preventDefault();
    error.hidden = true;
    amountInput.removeAttribute('aria-invalid');
    const rawAmount = amountInput.value.trim().replace(',', '.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(rawAmount)) {
      showError('Введите сумму числом, не более двух знаков после запятой.');
      amountInput.setAttribute('aria-invalid', 'true');
      amountInput.focus();
      return;
    }
    const cents = Math.round(Number(rawAmount) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 99999999999) {
      showError('Сумма должна быть от 0,01 до 999 999 999,99 ₽.');
      amountInput.setAttribute('aria-invalid', 'true');
      amountInput.focus();
      return;
    }
    if (!validDate(dateInput.value)) {
      showError('Укажите корректную дату.');
      dateInput.focus();
      return;
    }
    const category = form.elements.category.value;
    if (!Object.hasOwn(categories, category)) return;
    const next = [...expenses, { cents, category, date: dateInput.value, comment: form.elements.comment.value.trim(), createdAt: Date.now() }];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      showError('Не удалось сохранить трату. Проверьте, разрешено ли хранение данных и есть ли свободное место в браузере.');
      return;
    }
    expenses = next;
    form.reset();
    dateInput.value = localDate();
    render();
    document.getElementById('status').textContent = 'Трата добавлена';
    amountInput.focus();
  });

  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEY) window.location.reload();
  });
  window.addEventListener('focus', render);
  render();
})();
