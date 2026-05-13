// Скрипт наполнения тестовыми клиентами.
// Запуск:  node seed.js

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');

const data = {
  clients: [
    {
      id: 'c001',
      name: 'Иван Петров',
      qr_code: 'LAV-TEST-001',
      balance: 1000,
      level: 'Золото',
      total_spent: 35000,
      created_at: new Date().toISOString()
    },
    {
      id: 'c002',
      name: 'Мария Иванова',
      qr_code: 'LAV-TEST-002',
      balance: 250,
      level: 'Серебро',
      total_spent: 8000,
      created_at: new Date().toISOString()
    },
    {
      id: 'c003',
      name: 'Алексей Сидоров',
      qr_code: 'LAV-TEST-003',
      balance: 5000,
      level: 'Платина',
      total_spent: 75000,
      created_at: new Date().toISOString()
    }
  ],
  transactions: []
};

fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

console.log('');
console.log('✓ База засидена: ' + data.clients.length + ' клиентов');
console.log('  Файл: ' + DATA_FILE);
console.log('');
console.log('Тестовые QR-коды:');
data.clients.forEach(c => {
  console.log('  ' + c.qr_code + ' — ' + c.name + ' (' + c.balance + ' баллов, ' + c.level + ')');
});
console.log('');
