// Laventi MVP — frontend logic
// Логика проста: 4 экрана, переключаются друг за другом.

const API = ''; // относительный путь (страница и API на одном домене)

let currentClient = null;
let lastWriteoff = 0;
let lastReceiptSum = 0;

// ---- Утилиты ----
function show(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  document.getElementById(screenId).classList.remove('hidden');
  hideError();
}

function focusQR() {
  const i = document.getElementById('qr-input');
  i.value = '';
  i.focus();
}

function showError(msg) {
  const el = document.getElementById('error');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(hideError, 4000);
}

function hideError() {
  document.getElementById('error').classList.add('hidden');
}

function recalcDefaultWriteoff() {
  if (!currentClient) return;
  const sum = parseInt(document.getElementById('receipt-sum').value) || 0;
  const max = Math.min(currentClient.max_writeoff, sum);
  document.getElementById('writeoff-amount').value = max > 0 ? max : 0;
}

// ---- 1. Скан QR ----
document.getElementById('qr-input').addEventListener('keypress', async (e) => {
  if (e.key !== 'Enter') return;
  const qr = e.target.value.trim();
  if (!qr) return;

  try {
    const res = await fetch(`${API}/api/client/${encodeURIComponent(qr)}`);
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Ошибка');
      focusQR();
      return;
    }

    currentClient = data;
    document.getElementById('client-name').textContent = data.name;
    document.getElementById('client-balance').textContent = data.balance;
    document.getElementById('client-level').textContent = `${data.level} (${data.level_percent}%)`;
    document.getElementById('client-max-writeoff').textContent = data.max_writeoff;
    document.getElementById('receipt-sum').value = 1000;
    recalcDefaultWriteoff();
    show('screen-client');
  } catch (err) {
    showError('Ошибка сети: ' + err.message);
    focusQR();
  }
});

// ---- 2. Изменение суммы чека → пересчёт списания ----
document.getElementById('receipt-sum').addEventListener('input', recalcDefaultWriteoff);

// ---- 3. Кнопка "Списать" ----
document.getElementById('btn-writeoff').addEventListener('click', async () => {
  const btn = document.getElementById('btn-writeoff');
  btn.disabled = true;
  try {
    const amount = parseInt(document.getElementById('writeoff-amount').value) || 0;
    const receipt_sum = parseInt(document.getElementById('receipt-sum').value) || 0;

    const res = await fetch(`${API}/api/writeoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr: currentClient.qr, amount, receipt_sum })
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Ошибка');
      return;
    }

    lastWriteoff = amount;
    lastReceiptSum = receipt_sum;
    document.getElementById('done-message').textContent = `Списано ${amount} баллов`;
    document.getElementById('done-balance').textContent = `Новый баланс: ${data.new_balance}`;
    show('screen-done');
  } catch (err) {
    showError('Ошибка сети: ' + err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---- 4. Кнопка "Без списания" ----
document.getElementById('btn-skip').addEventListener('click', () => {
  lastWriteoff = 0;
  lastReceiptSum = parseInt(document.getElementById('receipt-sum').value) || 0;
  document.getElementById('done-message').textContent = 'Без списания';
  document.getElementById('done-balance').textContent = `Баланс остался: ${currentClient.balance}`;
  show('screen-done');
});

// ---- 5. Кнопка "Чек пробит — начислить баллы" ----
document.getElementById('btn-accrue').addEventListener('click', async () => {
  const btn = document.getElementById('btn-accrue');
  btn.disabled = true;
  try {
    const paidSum = lastReceiptSum - lastWriteoff;
    if (paidSum <= 0) {
      showError('Оплаченная сумма должна быть больше 0');
      return;
    }
    const res = await fetch(`${API}/api/accrual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr: currentClient.qr, receipt_sum: paidSum })
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Ошибка');
      return;
    }
    document.getElementById('accrued-message').textContent = `Начислено ${data.accrued} баллов за ${paidSum} ₽`;
    document.getElementById('accrued-balance').textContent = `Итоговый баланс: ${data.new_balance} (${data.level})`;
    show('screen-accrued');
  } catch (err) {
    showError('Ошибка сети: ' + err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---- 6. Кнопки возврата к экрану скана ----
['btn-reset', 'btn-next', 'btn-finish'].forEach(id => {
  document.getElementById(id).addEventListener('click', () => {
    show('screen-scan');
    focusQR();
  });
});

// При запуске — фокус на поле QR
focusQR();
