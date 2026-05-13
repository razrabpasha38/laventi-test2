// Laventi MVP-test — простой backend
// Хранит данные в файле data.json (никаких настоящих БД для теста не нужно)

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');
const PORT = process.env.PORT || 3000;

// --- Авто-сид при старте (для деплоя на Render, где файлы эфемерны) ---
function ensureSeeded() {
  if (fs.existsSync(DATA_FILE)) {
    const existing = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (existing.clients && existing.clients.length > 0) return; // уже засидено
  }
  const seed = {
    clients: [
      { id: 'c001', name: 'Иван Петров', qr_code: 'LAV-TEST-001', balance: 1000, level: 'Золото', total_spent: 35000, created_at: new Date().toISOString() },
      { id: 'c002', name: 'Мария Иванова', qr_code: 'LAV-TEST-002', balance: 250, level: 'Серебро', total_spent: 8000, created_at: new Date().toISOString() },
      { id: 'c003', name: 'Алексей Сидоров', qr_code: 'LAV-TEST-003', balance: 5000, level: 'Платина', total_spent: 75000, created_at: new Date().toISOString() }
    ],
    transactions: []
  };
  fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2));
  console.log('✓ Авто-сид выполнен: 3 тестовых клиента созданы');
}
ensureSeeded();

// --- Работа с "базой" (JSON-файл) ---
function readData() {
  if (!fs.existsSync(DATA_FILE)) {
    return { clients: [], transactions: [] };
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// --- Бизнес-логика уровней ---
function calcLevel(totalSpent) {
  if (totalSpent >= 50000) return { level: 'Платина', percent: 10 };
  if (totalSpent >= 20000) return { level: 'Золото', percent: 7 };
  return { level: 'Серебро', percent: 5 };
}

// --- Express ---
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 1. Получить клиента по QR
app.get('/api/client/:qr', (req, res) => {
  const data = readData();
  const c = data.clients.find(x => x.qr_code === req.params.qr);
  if (!c) return res.status(404).json({ error: 'Клиент не найден' });
  const { level, percent } = calcLevel(c.total_spent);
  res.json({
    id: c.id,
    name: c.name,
    qr: c.qr_code,
    balance: c.balance,
    level,
    level_percent: percent,
    max_writeoff: Math.floor(c.balance * 0.3)
  });
});

// 2. Списать баллы
app.post('/api/writeoff', (req, res) => {
  const { qr, amount, receipt_sum } = req.body;
  const data = readData();
  const c = data.clients.find(x => x.qr_code === qr);
  if (!c) return res.status(404).json({ error: 'Клиент не найден' });
  if (!Number.isInteger(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Сумма списания должна быть больше 0' });
  }
  if (amount > c.balance) {
    return res.status(400).json({ error: 'Недостаточно баллов' });
  }
  const maxFromBalance = Math.floor(c.balance * 0.3);
  if (amount > maxFromBalance) {
    return res.status(400).json({ error: `Превышен лимит 30% от баланса (макс. ${maxFromBalance})` });
  }
  if (amount > receipt_sum) {
    return res.status(400).json({ error: 'Списание не может превышать сумму чека' });
  }

  c.balance -= amount;
  const tx = {
    id: 'tx_' + Date.now(),
    client_id: c.id,
    type: 'writeoff',
    amount,
    receipt_sum,
    created_at: new Date().toISOString()
  };
  data.transactions.push(tx);
  writeData(data);

  res.json({ ok: true, new_balance: c.balance, transaction_id: tx.id });
});

// 3. Начислить баллы за покупку (вызывается ПОСЛЕ пробития чека)
app.post('/api/accrual', (req, res) => {
  const { qr, receipt_sum } = req.body;
  const data = readData();
  const c = data.clients.find(x => x.qr_code === qr);
  if (!c) return res.status(404).json({ error: 'Клиент не найден' });
  if (!Number.isInteger(receipt_sum) || receipt_sum <= 0) {
    return res.status(400).json({ error: 'Сумма чека должна быть больше 0' });
  }

  const newTotal = c.total_spent + receipt_sum;
  const { level, percent } = calcLevel(newTotal);
  const accrued = Math.round(receipt_sum * percent / 100);

  c.balance += accrued;
  c.total_spent = newTotal;
  c.level = level;

  const tx = {
    id: 'tx_' + Date.now(),
    client_id: c.id,
    type: 'accrual',
    amount: accrued,
    receipt_sum,
    created_at: new Date().toISOString()
  };
  data.transactions.push(tx);
  writeData(data);

  res.json({ ok: true, accrued, new_balance: c.balance, level });
});

// 4. Админ — список клиентов
app.get('/api/admin/clients', (req, res) => {
  res.json(readData().clients);
});

// 5. Админ — список транзакций
app.get('/api/admin/transactions', (req, res) => {
  res.json(readData().transactions);
});

// ====================================================================
// Дебаг-логирование событий от плагина-кассы
// Плагин шлёт сюда все события, которые ловит на кассе.
// Мы их складываем в файл debug-events.json (последние 500).
// Просматривать через GET /debug/events (HTML-страница с автообновлением).
// ====================================================================

const DEBUG_FILE = path.join(__dirname, 'debug-events.json');

function readDebugEvents() {
  if (!fs.existsSync(DEBUG_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(DEBUG_FILE, 'utf8'));
  } catch (e) {
    return [];
  }
}

function writeDebugEvents(events) {
  fs.writeFileSync(DEBUG_FILE, JSON.stringify(events, null, 2));
}

// 6. Плагин шлёт событие
app.post('/api/debug/log', (req, res) => {
  const events = readDebugEvents();
  const ev = {
    id: 'ev_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    received_at: new Date().toISOString(),
    source: req.body.source || 'plugin',
    action: req.body.action || 'unknown',
    extras: req.body.extras || {},
    note: req.body.note || null
  };
  events.unshift(ev);
  // Храним только последние 500 событий
  if (events.length > 500) events.length = 500;
  writeDebugEvents(events);
  console.log('[DEBUG]', ev.received_at, ev.source, ev.action, JSON.stringify(ev.extras).slice(0, 200));
  res.json({ ok: true });
});

// 7. Сбросить дебаг-лог
app.post('/api/debug/clear', (req, res) => {
  writeDebugEvents([]);
  res.json({ ok: true });
});

// 8. JSON всех событий (для интеграций)
app.get('/api/debug/events', (req, res) => {
  res.json(readDebugEvents());
});

// 9. HTML-страница с автообновлением — основной интерфейс для просмотра
app.get('/debug/events', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Laventi — события кассы (live)</title>
  <meta http-equiv="refresh" content="2">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, 'Segoe UI', sans-serif; background: #1e1e1e; color: #d4d4d4; padding: 16px; }
    h1 { font-size: 20px; margin-bottom: 8px; color: #4ec9b0; }
    .meta { color: #888; font-size: 13px; margin-bottom: 16px; }
    .controls { margin-bottom: 12px; }
    .controls button, .controls a { background: #0e639c; color: white; padding: 8px 16px; border: none; cursor: pointer; text-decoration: none; display: inline-block; font-size: 14px; border-radius: 4px; margin-right: 8px; }
    .event { background: #252526; border-left: 3px solid #4ec9b0; padding: 10px 14px; margin-bottom: 8px; border-radius: 4px; }
    .event-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; }
    .action { font-weight: bold; color: #4ec9b0; font-size: 14px; }
    .time { color: #888; font-size: 12px; }
    .source { display: inline-block; background: #0e639c; color: white; padding: 2px 8px; border-radius: 3px; font-size: 11px; margin-right: 8px; }
    .extras { font-family: 'Consolas', monospace; font-size: 12px; background: #1e1e1e; padding: 8px; border-radius: 3px; white-space: pre-wrap; word-break: break-all; color: #d4d4d4; max-height: 200px; overflow: auto; }
    .note { color: #ce9178; font-size: 13px; margin-top: 4px; font-style: italic; }
    .empty { color: #888; text-align: center; padding: 40px; font-style: italic; }
  </style>
</head>
<body>
  <h1>📡 Laventi — события кассы (live)</h1>
  <div class="meta">Страница обновляется каждые 2 секунды. Последние события — сверху.</div>
  <div class="controls">
    <a href="/debug/events">🔄 Обновить сейчас</a>
    <a href="javascript:fetch('/api/debug/clear',{method:'POST'}).then(()=>location.reload())">🗑️ Очистить</a>
    <a href="/api/admin/clients" target="_blank">👥 Клиенты</a>
    <a href="/api/admin/transactions" target="_blank">💰 Транзакции</a>
  </div>
  <div id="events">
    ${(() => {
      const events = readDebugEvents();
      if (events.length === 0) {
        return '<div class="empty">Событий пока нет. Откройте плагин на кассе и попробуйте что-нибудь сделать (сосканировать товар, открыть чек).</div>';
      }
      return events.map(ev => `
        <div class="event">
          <div class="event-header">
            <div>
              <span class="source">${ev.source}</span>
              <span class="action">${ev.action}</span>
            </div>
            <span class="time">${ev.received_at}</span>
          </div>
          ${ev.note ? `<div class="note">📝 ${ev.note}</div>` : ''}
          <div class="extras">${JSON.stringify(ev.extras, null, 2)}</div>
        </div>
      `).join('');
    })()}
  </div>
</body>
</html>`);
});

// --- Запуск ---
app.listen(PORT, () => {
  console.log('');
  console.log('====================================');
  console.log('  Laventi test server запущен');
  console.log('====================================');
  console.log('  Главная:    http://localhost:' + PORT);
  console.log('  Клиенты:    http://localhost:' + PORT + '/api/admin/clients');
  console.log('  Транзакции: http://localhost:' + PORT + '/api/admin/transactions');
  console.log('  События:    http://localhost:' + PORT + '/debug/events');
  console.log('====================================');
  console.log('  Чтобы остановить — нажми Ctrl+C');
  console.log('');
});
