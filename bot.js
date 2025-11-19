const { Telegraf } = require('telegraf');
const { Markup } = require('telegraf');
const bot = new Telegraf('8446250046:AAF9NH4TWq9Tkrx9c0rIZuG9leuKS3atj1k');
const fs = require('fs');
const data_base = './base.json';
const tempDB = {
  games: {},
};

// Загружаем базу
let players = {};
if (fs.existsSync(data_base)) {
  players = JSON.parse(fs.readFileSync(data_base, 'utf8'));
}

// ===== Функции работы с базой =====
function saveDB() {
  try {
    fs.writeFileSync(data_base, JSON.stringify(players, null, 2));
  } catch (e) {
    console.error('Ошибка сохранения DB', e);
  }
}

// === Добавляем bot_id при создании игрока ===
function addPlayer(id, name) {
  if (!players[id]) players[id] = {}; // если игрока нет — создаём пустой объект
  const existingIds = Object.values(players).map(p => p.bot_id || 0);
  const nextBotId = existingIds.length ? Math.max(...existingIds) + 1 : 1;
  const baseTemplate = {
    id,
    bot_id: nextBotId,
    nick: name,
    role: 'Player',
    balance: 0,
    lvl: 1,
    xp0: 0,
    xp1: 10,
    car: {
      id: 0,
      name: 'Нету',
      price: 0,
      lvl: 0
    },
    work: {
      id: 0,
      name: 'Безработный',
      pay: 5
    },
    pc: {
      id: 0,
      name: 'Нету',
      price: 0,
      pay: 0,
      balance: 0,
      activemining: false
    },
    business: {
      id: 0,
      name: 'Нету',
      price: 0,
      oneowner: 0,
      pay: 0
    },
    bank: {
      balance: 0,
      deposit: 0
    },
    timer: {
        bonus: 0,
        work: 0,
        business: 0,
        mining: 0,
        grab: 0,
        deposit: 0
    },
    joinedAt: new Date().toISOString()
  };
  for (const key in baseTemplate) {
    if (players[id][key] === undefined) players[id][key] = baseTemplate[key];
  }
  saveDB();
  return players[id];
}

function getPlayer(id) {
  return players[id];
}
function getPlayerByBotId(botId) {
  return Object.values(players).find(p => p.bot_id == botId);
}

function updatePlayer(id, newData) {
  if (!players[id]) return null;
  players[id] = { ...players[id], ...newData };
  saveDB();
  return players[id];
}

function formatNumber(num) {
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function declOfNum(n, forms) {
  n = Math.abs(n) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return forms[2];
  if (n1 > 1 && n1 < 5) return forms[1];
  if (n1 === 1) return forms[0];
  return forms[2];
}

function formatTime(ms) {
  if (ms < 0) ms = 0;

  const date = new Date(ms);
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = date.getUTCSeconds();

  const parts = [];
  if (hours > 0) parts.push(`${hours} ${declOfNum(hours, ['час', 'часа', 'часов'])}`);
  if (minutes > 0) parts.push(`${minutes} ${declOfNum(minutes, ['минута', 'минуты', 'минут'])}`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds} ${declOfNum(seconds, ['секунда', 'секунды', 'секунд'])}`);

  return parts.join(' ');
}

function updatePcMenu(ctx, player) {
  const remaining = player.pc.activemining
    ? Math.max(0, player.timer?.mining - Date.now())
    : 0;
  const timeText = player.pc.activemining
    ? `\n⏳ До выплаты: ${formatTime(remaining)}`
    : '';
  const stats = player.pc.activemining ? '✅ Статус: Активно' : '❌Статус: Неактивно';
  const text =
    `🖥️ ${player.nick}, ваша конфигурация ПК: ${player.pc.name}\n` +
    `📈 Баланс майнинг-кошелька: ${formatNumber(player.pc.balance)} btc\n` +
    `${stats}${timeText}\n\n💰 Курс BTC: 1 btc = 5 р`;
  const buttons = [];
  if (player.pc.activemining) {
    buttons.push(Markup.button.callback('📉 Остановить майнинг', 'stopmining'));
  } else {
    buttons.push(Markup.button.callback('📈 Запустить майнинг', 'startmining'));
  }
  buttons.push(Markup.button.callback('💶 Вывести средства', 'sellbtc'));
  return ctx.editMessageText(text, {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: [buttons] }
  }).catch(() => {}); // чтобы не падало, если сообщение не то
}

function payBusinessOwner(businessName, amount) {
  for (const id in players) {
    const p = players[id];
    if (!p.business) continue;
    if (p.business.name != 'Нету' && p.business.name.toLowerCase() === businessName.toLowerCase()) {
      const bonus = Math.floor(amount * 0.10);
      p.business.balance += bonus;
      return bonus;
    }
  }
  return 0;
}

function checkLevelUp(player, ctx) {
  if (!player) return;
  let leveled = false;
  while (player.xp0 >= player.xp1) {
    player.xp0 -= player.xp1;
    player.lvl += 1;
    player.xp1 = Math.floor(player.xp1 + 15);
    leveled = true;
    const msg = `⬆️🎉 ${player.nick} получил ${player.lvl} уровень!`;
    if (ctx) ctx.reply(msg).catch(()=>{});
    else console.log(msg);
  }
}

setInterval(() => {
  const now = Date.now();
  let pay = 0
  for (const id in players) {
    const p = players[id];
    if (!p.bank || p.bank.deposit <= 0 ) continue; // нет депозита
    if (!p.timer) p.timer = {};
    if (!p.timer.deposit) p.timer.deposit = 0;
    if (now >= p.timer.deposit) {
      pay = Math.floor(p.bank.deposit * 0.005) //5 процентов
      p.bank.deposit += pay;
      p.timer.deposit = now + 3600000; // следующая выплата через час
    }
  }
  saveDB();
}, 60000);

setInterval(async () => {
  const now = Date.now();
  for (const [id, game] of Object.entries(tempDB.games)) {
    if (game.state === 'waiting' && now - game.ts > 2 * 60 * 1000) {
      const p1 = getPlayer(game.player1);
      const p2 = getPlayer(game.player2);
      delete tempDB.games[id];
      try {
        await bot.telegram.sendMessage(
          game.chatId,
          `⏰ Игра между ${p1?.nick ?? 'игроком'} и ${p2?.nick ?? 'игроком'} отменена по таймауту (никто не принял вызов).`
        );
      } catch (err) {
        console.log('Ошибка при удалении кнопок по таймауту:', err.message);
      }
      continue;
    }
    // --- 2. таймаут активной игры ("playing")
    if (game.state === 'playing' && now - game.lastAction > 2 * 60 * 1000) {
      const p1 = getPlayer(game.player1);
      const p2 = getPlayer(game.player2);
      if (!p1 || !p2) {
        delete tempDB.games[id];
        continue;
      }
      const winner = game.turn === p1.id ? p2 : p1;
      const loser = game.turn === p1.id ? p1 : p2;
      const prize = Math.floor(game.bet * 2 * 0.9);
      winner.balance += prize;
      delete tempDB.games[id];
      try {
        await bot.telegram.sendMessage(
          game.chatId,
          `🏁 ${loser.nick} не осмелился выстрелить за 2 минуты.\n🏆 Победитель — ${winner.nick}, он получает ${prize}₽!`
        );
      } catch (err) {
        console.log('Ошибка при уведомлении о победителе(таймаут):', err.message);
      }
    }
  }
}, 5000);

setInterval(() => {
  for (const id in players) {
    const p = players[id];
    if (!p.business || p.business.name == 'Нету') continue; // нет бизнеса
    const now = Date.now();
    if (!p.timer) p.timer = {};
    if (!p.timer.business) p.timer.business = 0;
    if (now >= p.timer.business) {
      p.business.balance += p.business.pay;
      p.timer.business = now + 3600000; // следующая выплата через час
    }
  }
}, 60000);

setInterval(() => {
  const now = Date.now();
  for (const id in players) {
    const player = players[id];
    if (!player.pc || player.pc.name === 'Нету') continue;
    if (!player.pc.activemining) continue;
    if (!player.timer) player.timer = {};
    if (!player.timer.mining) player.timer.mining = now + 3600000
    if (now >= player.timer.mining) {
      player.pc.balance += player.pc.pay;
      player.timer.mining = now + 3600000; // следующее начисление через 1 час
    }
  }
}, 60 * 1000);


// При любом сообщении — добавить игрока, если его нет
bot.on('message', (ctx, next) => {
  const id = ctx.from.id;
  const nick = ctx.from.first_name;
  addPlayer(id, nick);
  next(); // продолжаем обработку других команд
});

// Обработчик команды /start
bot.start((ctx) => ctx.reply('Привет лысый! Играй сука\n/help для помощи по командам'));
// Обработчик команды /help
bot.help((ctx) => ctx.reply('Список команд:\n👤 Профиль\n💶 Баланс\n💼 Работы\n🛒 Магазины\n🏦 Банк\n🎁 Бонус\n🎰 Казино <ставка>\n🎰 Мказино <ставка>\n🖥️ МПК\n🏆 /top\n\n🎮 Мини-игры:\n🔫 БРулетка <id> <ставка>\n🚪 Двери <ставка>'));

bot.command('top', (ctx) => {
  try {
    const data_base = './base.json';
    const raw = fs.readFileSync(data_base, 'utf8');
    const db = JSON.parse(raw);
    const players = Object.values(db);
    if (!players.length) return ctx.reply('😕 В базе пока нет игроков.');
    // 📊 Считаем общий баланс
    const sorted = players
      .filter(p => p && (typeof p.balance === 'number' || (p.bank && typeof p.bank.balance === 'number')))
      .map(p => {
        const balance = (p.balance || 0) +
                        (p.bank?.balance || 0) +
                        (p.bank?.deposit || 0);
        return { ...p, totalBalance: balance };
      })
      .sort((a, b) => b.totalBalance - a.totalBalance);
    const top5 = sorted.slice(0, 5);
    let text = '🏆 Топ 5 игроков по общему балансу:\n\n';
    top5.forEach((p, i) => {
      text += `${i + 1}. (${p.bot_id})${p.nick || 'Без имени'} — 💰 ${formatNumber(p.totalBalance)}р\n`;
    });

    ctx.reply(text);
  } catch (err) {
    console.error('Top error:', err);
    ctx.reply('⚠️ Ошибка при формировании топа.');
  }
});

bot.command('helpbusiness', (ctx) => {
  const player = getPlayer(ctx.from.id);
  ctx.reply(`💸 ${player.nick}, вот команды для бизнеса:\nПродать бизнес`)
});

bot.command('helpbank', (ctx) => {
  ctx.reply(
`🏦 Команды банка:
бперевести <сумма> — Перевести деньги в банк для защиты от краж.
бснять <сумма> — Снять средства из банка.
депозит <сумма> — Открыть депозит под 0.5% / час. Минимум 1000 р.
сдепозит — Снять все деньги с депозита (проценты сохраняются).`
  );
});

// profile
bot.hears(/^проф/i, (ctx) => {
  try{
  const player = getPlayer(ctx.from.id);
  ctx.reply(
    `🆔: ${player.bot_id}\n👤 Ник: ${player.nick}\n🎭 Роль: ${player.role}\n💶 Баланс: ${formatNumber(player.balance)}\n⬆️ Уровень: ${player.lvl}\n⭐ Опыт: ${player.xp0}/${player.xp1}\n💼 Работа: ${player.work.name}\n💸 Бизнес: ${player.business.name}\n🚗 Автомобиль: ${player.car.name}\n🖥️ Компьютер: ${player.pc.name}`
  );
  }
  catch(err){
    ctx.reply(`Произошла ошибка. Команда: "проф"\n`+ err)
  }
});

bot.hears(/^баланс$/i, (ctx) => {
  try{
  const player = getPlayer(ctx.from.id);
  ctx.reply(
    `💶 ${player.nick}, ваш баланс: ${formatNumber(player.balance)} р`
  );
  }
  catch(err){
    ctx.reply(`Произошла ошибка. Команда: "баланс"\n`+ err)
  }
});

bot.hears(/^банк$/i, (ctx) => {
  try {
    const player = getPlayer(ctx.from.id);
    if (!player) return ctx.reply('❌ Профиль не найден.');
    const remaining = Math.max(0, player.timer.deposit - Date.now());
    let text = `🏦 ${player.nick}, это bearbank\n💳 Баланс: ${formatNumber(player.bank.balance)} р\n💰 Депозит: ${formatNumber(player.bank.deposit)} р`
    if (player.timer.deposit > 0){text += `\n⌛ До выплаты: ${formatTime(remaining)}`}
    ctx.reply(text + `\n\nДля помощи по командам в банке исп. /helpbank`);
  } catch (err) {
    ctx.reply(`Произошла ошибка в команде "банк":\n${err}`);
  }
});

bot.hears(/^бперевести (.*)$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const isAll = (str) => ['все', 'всё'].includes(str?.toLowerCase());
  let amount = 0;
    amount = isAll(ctx.match[1]) ? player.balance : Number(ctx.match[1]);
  if (Number.isNaN(amount) || amount <= 0)
    return ctx.reply(`❌ ${player.nick}, неверная сумма.`);
  if (amount > player.balance)
    return ctx.reply(`❌ ${player.nick}, у вас недостаточно средств.`);
  // 🔹 Перевод
  player.balance -= amount;
  player.bank.balance += amount
  ctx.reply(`✅ ${player.nick}, вы перевели на свой счёт в банке ${formatNumber(amount)} р!`);
});

bot.hears(/^бснять (.*)$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const isAll = (str) => ['все', 'всё'].includes(str?.toLowerCase());
  let amount = 0;
    amount = isAll(ctx.match[1]) ? player.bank.balance : Number(ctx.match[1]);
  if (Number.isNaN(amount) || amount <= 0)
    return ctx.reply(`❌ ${player.nick}, неверная сумма.`);
  if (amount > player.bank.balance)
    return ctx.reply(`❌ ${player.nick}, недостаточно средств.`);
  // 🔹 Перевод
  player.balance += amount;
  player.bank.balance -= amount
  ctx.reply(`✅ ${player.nick}, вы перевели на свой счёт с банка ${formatNumber(amount)} р!`);
});

bot.hears(/^депозит (.*)$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const isAll = (str) => ['все', 'всё'].includes(str?.toLowerCase());
  const amount = isAll(ctx.match[1]) ? player.balance : Number(ctx.match[1]);
  if (Number.isNaN(amount) || amount <= 0)
    return ctx.reply(`❌ ${player.nick}, неверная сумма.`);
  if (amount > player.balance)
    return ctx.reply(`❌ ${player.nick}, у вас недостаточно средств.`);
  if (amount < 1000)
    return ctx.reply(`❌ Минимальная сумма депозита — 1000 р.`);
  player.balance -= amount;
  player.bank.deposit += amount;
  player.timer.deposit = Date.now() + 3600000; // первая выплата через 1 час
  saveDB();
  ctx.reply(`💰 ${player.nick}, ты открыл депозит на сумму ${formatNumber(amount)} р.\nПроцентная ставка: 0.5% / час.`);
});

bot.hears(/^сдепозит$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  if (player.bank.deposit <= 0) return ctx.reply('❌ У тебя нет активного депозита.');
  const amount = player.bank.deposit;
  player.bank.deposit = 0;
  player.timer.deposit = 0;
  player.balance += amount;
  saveDB();
  ctx.reply(`🏦 ${player.nick}, ты снял депозит на сумму ${formatNumber(amount)} р. Проценты сохранены.`);
});

bot.hears(/^ник\s+(.+)/i, (ctx) => {
  const id = ctx.from.id;
  const player = getPlayer(id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const newnick = ctx.match[1].trim()
  if (newnick.length <= 16) {
    if(player.nick == newnick) return ctx.reply(`⚠️ ${player.nick}, этот ник уже установлен.`)
    const isTaken = Object.values(players).some(p => p.nick && p.nick.toLowerCase() === newnick.toLowerCase());
    if (isTaken) return ctx.reply(`❌ Ник "${newnick}" уже занят! Выберите другой.`);
    ctx.reply(`✅ ${player.nick} успешно сменил ник на: ${newnick}.`)
    player.nick = newnick
    saveDB()
  }
  else {return ctx.reply(`❌ ${player.nick} ваш ник слишком большой, должно быть не более 16 символов!`)}
});

bot.hears(/^get(?:\s+(\d+))?(?:\s+(\d+))?$/i, (ctx) => {
  try{
  const player = getPlayer(ctx.from.id);
  let player2;
  if (player.role == 'Player') return ctx.reply(`❌ ${player.nick}, у вас недостаточно прав. Команда доступна от VIP и выше`);
  // если reply
  if (ctx.message.reply_to_message) {
    const uid = ctx.message.reply_to_message.from.id;
    player2 = getPlayer(uid);
    if (!player2) return ctx.reply('❌ Профиль пользователя не найден.');
  }
  else {
    const arg = ctx.match[1];
    if (!arg) return ctx.reply('❌ Укажи bot id или ответь на сообщение пользователя.');
    let botId = Number(ctx.match[1]);
    player2 = getPlayerByBotId(botId);
    if (!player2) return ctx.reply('❌ Игрок с таким bot id не найден.');
  }
  const text = `🆔: ${player2.bot_id}\n👤 Ник: ${player2.nick}\n🎭 Роль: ${player2.role}\n💶 Баланс: ${formatNumber(player2.balance)}\n⬆️ Уровень: ${player2.lvl}\n⭐ Опыт: ${player2.xp0}/${player2.xp1}\n💼 Работа: ${player2.work.name}\n💸 Бизнес: ${player2.business.name}\n🚗 Автомобиль: ${player2.car.name}\n🖥️ Компьютер: ${player2.pc.name}`;
  ctx.reply(text);
  }
  catch(err){
    ctx.reply(`Произошла ошибка. Команда: "get"\n`+ err)
  }
});

bot.hears(/^гет(?:\s+(\d+))?(?:\s+(\d+))?$/i, (ctx) => {
  try{
  const player = getPlayer(ctx.from.id);
  let player2;
  if (player.role == 'Player') return ctx.reply(`❌ ${player.nick}, у вас недостаточно прав. Команда доступна от VIP и выше`);
  // если reply
  if (ctx.message.reply_to_message) {
    const uid = ctx.message.reply_to_message.from.id;
    player2 = getPlayer(uid);
    if (!player2) return ctx.reply('❌ Профиль пользователя не найден.');
  }
  else {
    const arg = ctx.match[1];
    if (!arg) return ctx.reply('❌ Укажи bot id или ответь на сообщение пользователя.');
    let botId = Number(ctx.match[1]);
    player2 = getPlayerByBotId(botId);
    if (!player2) return ctx.reply('❌ Игрок с таким bot id не найден.');
  }
  const text = `🆔: ${player2.bot_id}\n👤 Ник: ${player2.nick}\n🎭 Роль: ${player2.role}\n💶 Баланс: ${formatNumber(player2.balance)}\n⬆️ Уровень: ${player2.lvl}\n⭐ Опыт: ${player2.xp0}/${player2.xp1}\n💼 Работа: ${player2.work.name}\n💸 Бизнес: ${player2.business.name}\n🚗 Автомобиль: ${player2.car.name}\n🖥️ Компьютер: ${player2.pc.name}`;
  ctx.reply(text);
  }
  catch(err){
    ctx.reply(`Произошла ошибка. Команда: "get"\n`+ err)
  }
});

const jobs = {
  1: [{ id: 0, name: 'Безработный', pay: 5 }, { id: 1, name: 'Дворник', pay: 40 }, { id: 2, name: 'Пеший курьер', pay: 70 }],
  2: [{ id: 3, name: 'Официант', pay: 75 }, { id: 4, name: 'Велокурьер', pay: 125, rCarLvl: 1 }],
  3: [{ id: 5, name: 'Шаурмастер', pay: 160 }, { id: 6, name: 'Заряженный Курьер', pay: 200, rCarLvl: 2 }, ],
  4: [{ id: 7, name: 'Бармен', pay: 180 }, { id: 8, name: 'Проститутка', pay: 200 }, { id: 9, name: 'Таксист', pay: 260, rCarLvl: 3 }],
  5: [{ id: 10, name: 'Менеджер', pay: 300 }, { id: 11, name: 'Премиум-таксист', pay: 375, rCarLvl: 4 }],
  6: [{ id: 12, name: 'Инженер', pay: 400 }, { id: 13, name: 'Связист', pay: 440 }, { id: 14, name: 'Частный извозчик', pay: 500, rCarLvl: 4 }],
  7: [{ id: 15, name: 'Учёный', pay: 480 }, { id: 16, name: 'Говновочист', pay: 700, rCarLvl: 5 }],
  8: [{ id: 17, name: 'Предприниматель', pay: 800 }, { id: 18, name: 'Аналитик', pay: 850 }],
  9: [{ id: 19, name: 'IT-разработчик', pay: 1000 }, { id: 20, name: 'Стартапер', pay: 1200 }],
  10: [{ id: 21, name: 'Инвестор', pay: 1500 }, { id: 22, name: 'Политик', pay: 1800 }],
};

const cars = [
  { id: 1, name: 'Инвалидная коляска', price: 500, lvl: 0, img: "./images/cars/invalid.jpg" },
  { id: 2, name: 'Велосипед', price: 1000, lvl: 1, img: "./images/cars/bike.jpg" },
  { id: 3, name: 'Мопед', price: 1500, lvl: 2, img: "./images/cars/мопедик.jpg" },
  { id: 4, name: 'Ваз 2101', price: 2000, lvl: 3, img: "./images/cars/ваз2101.jpg" },
  { id: 5, name: 'Ваз 2109', price: 3000, lvl: 3, img: "./images/cars/ваз2109.jpg" },
  { id: 6, name: 'Ваз 2114', price: 5000, lvl: 3, img: "./images/cars/ваз2114.jpg" },
  { id: 7, name: 'Лада Гранта(Такси)', price: 7500, lvl: 4, img: "./images/cars/гранта.jpg" },
  { id: 8, name: 'Говновоз', price: 12500, lvl: 5, img: "./images/cars/говновоз.jpg" },
  { id: 9, name: 'Honda Accord', price: 20000, lvl: 4, img: "./images/cars/Accord.jpg" },
  { id: 10, name: 'Peugeot(Такси)', price: 27500, lvl: 4, img: "./images/cars/пежо406.jpg" },
  { id: 11, name: 'Лимузин', price: 30000, lvl: 4, img: "./images/cars/лимузин.jpg" },
  { id: 12, name: 'Nissan Skyline R32', price: 50000, lvl: 4, img: "./images/cars/sky32.jpg" }
];

const pcs = [
  { id: 1, name: 'Intel Core i3 & GTX 550', price: 500, pay: 2, activemining: false, balance: 0 },
  { id: 2, name: 'Intel Core i3 & GTX 660', price: 800, pay: 3, activemining: false, balance: 0 },
  { id: 3, name: 'Intel Core i3 & GTX 750TI', price: 1500, pay: 6, activemining: false, balance: 0 },
  { id: 4, name: 'Intel Core i5 & GTX 960', price: 3000, pay: 8, activemining: false, balance: 0 },
  { id: 5, name: 'Intel Core i5 & GTX 1660', price: 4000, pay: 12, activemining: false, balance: 0 },
  { id: 6, name: 'Intel Core i5 & RTX 2080S', price: 6400, pay: 18, activemining: false, balance: 0 },
  { id: 7, name: 'Intel Core i7 & RTX 3070', price: 10000, pay: 25, activemining: false, balance: 0 },
  { id: 8, name: 'Intel Core i7 & RTX 3090', price: 15000, pay: 33, activemining: false, balance: 0 },
  { id: 9, name: 'Intel Core i9 & RTX 4080', price: 18000, pay: 40, activemining: false, balance: 0 },
  { id: 10, name: 'Intel Core i9 & RTX 5070', price: 25000, pay: 50, activemining: false, balance: 0 },
  { id: 11, name: 'Intel Core i9 & RTX 5090', price: 37500, pay: 65, activemining: false, balance: 0 },
];

const businesses = [
  { id: 1, name: 'Бордель <Тайландский сюрприз>', price: 10000, pay: 75, oneowner: 0, balance: 0, img: './images/businesses/бордель.png' },
  { id: 2, name: 'Пельменная <Мясные фекалии>', price: 50000, pay: 400, oneowner: 0, balance: 0, img: './images/businesses/пельменная.png' },
  { id: 3, name: 'Ритуальное агентство <Пока тёпленькие>', price: 75000, pay: 700, oneowner: 0, balance: 0, img: './images/businesses/ритуальное.jpg' },
  { id: 4, name: 'Микрокредит <Утони в долгах>', price: 80000, pay: 1000, oneowner: 0, balance: 0, img: './images/businesses/микрокредит.png' },
  { id: 5, name: 'Свиноферма', price: 85000, pay: 1250, oneowner: 0, balance: 0, img: './images/businesses/Свиноферма.jpg' },
  { id: 6, name: 'Спермбанк', price: 100000, pay: 1500, oneowner: 0, balance: 0, img: './images/businesses/Спермбанк.png' },
  { id: 7, name: 'Автосалон <Всё для жопы>', price: 175000, pay: 2250, oneowner: 1, balance: 0, img: './images/businesses/автосалон.png' },
  { id: 8, name: 'PCShop <Золотой бомж>', price: 190000, pay: 2500, oneowner: 1, balance: 0, img: './images/businesses/PCShop.png' },
  { id: 9, name: 'Подвал бакшот деда', price: 225000, pay: 2750, oneowner: 1, balance: 0, img: './images/businesses/бакшот.png' },
  { id: 9, name: 'Медвежье казино', price: 750000, pay: 5000, oneowner: 1, balance: 0, img: './images/businesses/Казино.png' },
];

bot.hears(/^магазины$/i, (ctx) => {
  ctx.reply(
    '🛒 Доступные магазины:',
    Markup.inlineKeyboard([
      [Markup.button.callback('🚗 Автосалон', 'shop_cars'), Markup.button.callback('🖥️ Кибершоп', 'shop_pc')],
      [Markup.button.callback('💼 Бизнесы', 'shop_businesses')],
      [Markup.button.callback('⚜️ Премиальный магазин', 'shop_premium')],
    ]),
  );
});

bot.hears(/^работы$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const level = player.lvl || 1;
  let text = `💼 Доступные работы для уровня (${level}) и ниже:\n\n`;
  for (let i = 1; i <= level; i++) {
    if (!jobs[i]) continue;
    for (const job of jobs[i]) {
      text += `${job.id}. ${job.name} — 💰 ${job.pay}\n`;
    }
  }
  ctx.reply(text + `\nДля трудоустройства введите: Работа <id>`);
});

bot.hears(/^бизнесы$/i, (ctx) => {
  let db = {};
    const raw = fs.readFileSync('./base.json', 'utf8');
    db = JSON.parse(raw);
    const players = Object.values(db || {});
    const allBusinesses = Object.values(businesses || {});
    const ownedPremiumBusinesses = players
    .filter(p => p && p.business && Number(p.business.oneowner) === 1)
    .map(p => Number(p.business.id));
    let text = '💼 Бизнесы:\n';
    // Обычные бизнесы (oneowner === 0)
    const common = allBusinesses.filter(b => Number(b.oneowner) === 0);
    if (common.length > 0) {
      for (const b of common) {
        text += `${b.id}: ${b.name} — ${formatNumber(b.price)} р | 💰 Доход: ${formatNumber(b.pay)} р/час\n`;
      }
    }
    const premium = allBusinesses.filter(b => Number(b.oneowner) === 1);
    if (premium.length > 0) {
      text += '\n🌟 Премиальные бизнесы:\n';
      for (const b of premium) {
        const status = ownedPremiumBusinesses.includes(Number(b.id)) ? '❌ Занято' : '✅ Свободно';
        text += `${b.id}: ${b.name} — ${formatNumber(b.price)} р | 💰 ${formatNumber(b.pay)} р/час | ${status}\n`;
      }
    }
    return ctx.reply(text + '\nВыбери ID бизнеса командой:\n`Бизнес <id>`', { parse_mode: 'Markdown' });
});

bot.hears(/^машины$/i, (ctx) => {
  let text = '🚗 Магазин машин:\n';
    for (const car of cars) {
      text += `${car.id}: (${car.lvl}) ${car.name} — ${formatNumber(car.price)} р\n`;
    }
    ctx.reply(text + '\n(4) - lvl авто\n\nВыбери ID машины командой:\n`Машина <id>`', { parse_mode: 'Markdown' });
});

bot.hears(/^компьютеры$/i, (ctx) => {
  let text = '🖥️ Магазин компьютеров(сборка):\n';
    for (const pc of pcs) {
      text += `${pc.id}: ${pc.name} — ${formatNumber(pc.price)} р | Прибыль: ${formatNumber(pc.pay)} btc / час\n`;
    }
    ctx.reply(text + '\n\nКурс btc: 1 btc — 5 р\nВыбери ID компьютера командой:\n`Компьютер <id>`', { parse_mode: 'Markdown' });
});

bot.hears(/^машина\s+(\d+)$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const args = ctx.message.text.split(' ');
  const id = Number(ctx.match[1]);
  const car = cars.find(c => c.id === id);
  if (!car) return ctx.reply('❌ Машина не найдена.');
  if (player.balance < car.price) return ctx.reply('💸 Недостаточно денег.');
  if (player.car.name != 'Нету') return ctx.reply(`❌ У тебя уже есть авто: ${player.car.name}. Продай, чтобы купить новое т/c.\nПримечание: продажа обходится в пол цены`,
  Markup.inlineKeyboard([
    [
      Markup.button.callback('💸 Продать т/c', `sellcar`)
    ]
  ]));
  player.balance -= car.price;
  player.car = car;
  payBusinessOwner('Автосалон <Всё для жопы>', car.price)
  ctx.replyWithPhoto(
      {source: car.img },
      {caption: `✅ ${player.nick}, ты купил машину "${car.name}" за ${formatNumber(car.price)} р`,}
    );
});

bot.hears(/^компьютер\s+(\d+)$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const args = ctx.message.text.split(' ');
  const id = Number(ctx.match[1]);
  const pc = pcs.find(c => c.id === id);
  if (!pc) return ctx.reply('❌ Компьютер не найден.');
  if (player.balance < pc.price) return ctx.reply('💸 Недостаточно денег.');
  if (player.pc.name != 'Нету') return ctx.reply(`❌ У тебя уже есть ПК: ${player.pc.name}. Продай, чтобы купить новый.\nПримечание: продажа обходится в пол цены`,
  Markup.inlineKeyboard([
    [
      Markup.button.callback('💸 Продать ПК', `sellpc`)
    ]
  ]));
  player.balance -= pc.price;
  player.pc = pc;
  payBusinessOwner('PCShop <Золотой бомж>', pc.price)
  ctx.reply(`✅ ${player.nick}, ты купил сборку пк с "${pc.name}" за ${formatNumber(pc.price)} р\n\nДля открытия меню ПК воспользуйтесь кнопкой, либо введите: МПК`,
  Markup.inlineKeyboard([
    [
      Markup.button.callback('🖥️ Меню ПК', `menupc`)
    ]
  ]));
});

bot.hears(/^бизнес\s+(\d+)$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const args = ctx.message.text.split(' ');
  const id = Number(ctx.match[1]);
  const business = businesses.find(c => c.id === id);
  if (!business) return ctx.reply('❌ Бизнес не найден.');
  let db = {};
  const raw = fs.readFileSync('./base.json', 'utf8');
  db = JSON.parse(raw);
  const players = Object.values(db || {});
  const allBusinesses = Object.values(businesses || {});
  const ownedPremiumBusinesses = players
  .filter(p => p && p.business && Number(p.business.oneowner) === 1)
  .map(p => Number(p.business.id));
  if (player.balance < business.price) return ctx.reply(`❌ ${player.nick}, у вас недостаточно средств.`);
  if (player.business.name != 'Нету') return ctx.reply(`❌ ${player.nick}, у тебя уже есть бизнес: ${player.business.name}. Продай его, чтобы купить новый.\nПримечание: продажа обходится в пол цены`);
  if (business.oneowner === 1 && ownedPremiumBusinesses.includes(business.id)) {
    return ctx.reply(`❌ ${player.nick}, этот премиальный бизнес уже занят!`);
  }
  player.balance -= business.price;
  player.business = business;
  player.timer.business = Date.now() + 3600000
  ctx.reply(`✅ ${player.nick}, вы купили ${business.name} за ${formatNumber(business.price)} р!`);
});

bot.hears(/^бизнес$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const remaining = player.timer.business - Date.now();
  if (!player.business || player.business.name == 'Нету') return ctx.reply('❌ Бизнес не найден. Приобритите его на',
    Markup.inlineKeyboard([[Markup.button.callback('💼 Бирже бизнесов', 'shop_businesses')]]),);
  ctx.replyWithPhoto(
    { source: player.business.img },
    {
      caption: `💸 ${player.nick}, вот ваш бизнес "${player.business.name}":\n` +
               `💶 Баланс: ${formatNumber(player.business.balance)} р\n` +
               `💰 Прибыль: ${formatNumber(player.business.pay)} р / час\n` +
               `⏳ До выплаты: ${formatTime(remaining)}\n\n` +
               `Для помощи по командам бизнеса: /helpbusiness`,
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '💶 Вывести всё', callback_data: 'businessoutput' }
          ]
        ]
      }
    }
  );
});

bot.hears(/^МПК$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  if (!player.pc || player.pc.name === 'Нету') {
    return ctx.reply(
      '❌ Компьютер не найден. Приобретите его в:',
      Markup.inlineKeyboard([
        [Markup.button.callback('🖥️ Магазине компьютеров', 'shop_pc')]
      ])
    );
  }
  let stats, stk, timepay;
  if (!player.pc.activemining) {
    stats = 'Неактивно';
    stk = '❌ ';
    timepay = '';
  } else {
    stats = 'Активно';
    stk = '✅ ';
    const remaining = player.timer?.mining
      ? `${formatTime(player.timer.mining - Date.now())}`
      : '—';
    timepay = `\n⏳ До выплаты: ${remaining}`;
  }
  // 🔧 Горизонтальное расположение кнопок
  const buttons = [];
  if (!player.pc.activemining) {
    buttons.push(Markup.button.callback('📈 Запустить майнинг', 'startmining'));
  } else {
    buttons.push(Markup.button.callback('📉 Остановить майнинг', 'stopmining'));
  }
  buttons.push(Markup.button.callback('💶 Вывести средства', 'sellbtc'));
  ctx.reply(
    `🖥️ ${player.nick}, ваша конфигурация ПК: ${player.pc.name}\n` +
      `📈 Баланс майнинг-кошелька: ${player.pc.balance} btc\n` +
      `${stk}Статус: ${stats}${timepay}\n\n` +
      `💰 Курс BTC: 1 btc = 5 р`,
    Markup.inlineKeyboard([buttons]) // <-- всё в одной строке
  );
});

bot.hears(/^продать (.*)/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const args = ctx.message.text.split(' ');
  const cost = (ctx.match[1]);
  if(cost == 'машину' || 'бизнес' || 'компьютер' || 'пк'){
    if(cost == 'машину'){
      const car = cars.find(c => c.id === player.car.id);
      if (!car) return ctx.reply('❌ Машина не найдена.');
      if (player.car.name == 'Нету') return ctx.reply(`❌ ${player.nick}, у тебя нет машины.`);
      player.balance += (car.price / 2);
      ctx.reply(`✅ ${player.nick}, вы продали ${car.name} за ${formatNumber(car.price/2)} р!\n💶 Ваш баланс: ${formatNumber(player.balance)} р`);
      player.car.name = 'Нету';
      player.car.lvl = 0
      player.car.price = 0
      player.car.id = 0
    }
    if(cost == 'бизнес'){
      const business = businesses.find(c => c.id === player.business.id);
      if (!business) return ctx.reply('❌ Бизнес не найден.');
      if (player.business.name == 'Нету') return ctx.reply(`❌ ${player.nick}, у тебя нет бизнеса.`);
      player.balance += (business.price / 2);
      player.balance += business.balance
      ctx.reply(`✅ ${player.nick}, вы продали ${business.name} за ${formatNumber(business.price/2)} р!\n💶 Ваш баланс: ${formatNumber(player.balance)} р`);
      player.business.name = 'Нету'
      player.business.balance = 0
      player.business.cost = 0
      player.business.pay = 0
      player.business.id = 0
    }
    if(cost == ('компьютер' || 'пк')){
      const pc = pcs.find(c => c.id === player.pc.id);
      if (!pc) return ctx.reply('❌ Бизнес не найден.');
      if (player.pc.name == 'Нету') return ctx.reply(`❌ ${player.nick}, у тебя нет бизнеса.`);
      player.balance += (pc.price / 2);
      player.balance += (pc.balance*5)
      ctx.reply(`✅ ${player.nick}, вы продали ${pc.name} за ${formatNumber(pc.price/2)} р!\n💶 Ваш баланс: ${formatNumber(player.balance)} р`);
      player.pc.name = 'Нету'
      player.pc.price = 0
      player.pc.balance = 0
      player.pc.activemining = 0
      player.pc.pay = 0
      player.pc.id = 0
    }
  }
  else{ctx.reply(`❌ Значение продажи неверное, пошёл отсюда лысый!`);}
});

bot.hears(/^передать(?:\s+(\S+))?(?:\s+(\S+))?$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const isAll = (str) => ['все', 'всё'].includes(str?.toLowerCase());
  let player2 = null;
  let amount = 0;
  // 🔹 Если ответом на сообщение
  if (ctx.message.reply_to_message) {
    player2 = getPlayer(ctx.message.reply_to_message.from.id);
    if (!player2) return ctx.reply('❌ Профиль не найден.');
    amount = isAll(ctx.match[1]) ? player.balance : Number(ctx.match[1]);
  }
  // 🔹 Если указали bot_id и сумму
  else if (ctx.match[1] && ctx.match[2]) {
    const botId = Number(ctx.match[1]);
    player2 = getPlayerByBotId(botId);
    if (!player2) return ctx.reply('❌ Второй игрок не найден.');
    amount = isAll(ctx.match[2]) ? player.balance : Number(ctx.match[2]);
  }
  // 🔹 Если указана только сумма (без bot_id)
  else if (ctx.match[1] && !ctx.match[2]) {
    return ctx.reply('❌ Укажите, кому вы хотите передать деньги.');
  }
  else {
    return ctx.reply('❌ Укажите игрока и сумму.');
  }
  // 🔹 Проверки
  if (player2.id === player.id)
    return ctx.reply('❌ Вы не можете переводить деньги самому себе.');

  if (Number.isNaN(amount) || amount <= 0)
    return ctx.reply(`❌ ${player.nick}, неверная сумма.`);
  if (amount > player.balance)
    return ctx.reply(`❌ ${player.nick}, у вас недостаточно средств.`);
  // 🔹 Перевод
  player.balance -= amount;
  player2.balance += amount;
  ctx.reply(`✅ ${player.nick}, вы передали игроку ${player2.nick} ${formatNumber(amount)} р!`);
});

bot.hears(/^работа\s+(\d+)$/i, (ctx) => {
  const id = ctx.from.id;
  const player = getPlayer(id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const jid = Number(ctx.match[1]);
  if (jid === 0) {
    if (!player.work) return ctx.reply('Ты и так нигде не работаешь.');
    const oldJob = player.work.name;
    player.work = null;
    saveDB();
    return ctx.reply(`👋 Ты уволился с работы "${oldJob}".`);
  }
  let available = [];
  for (let i = 1; i <= player.lvl; i++) {
    if (jobs[i]) available = available.concat(jobs[i]);
  }
  const job = available.find(j => j.id === jid);
  if (!job) return ctx.reply('❌ Эта работа недоступна тебе по уровню.');
  player.work = job;
  saveDB();
  ctx.reply(`✅ ${player.nick} устроился на работу "${player.work.name}" (💰 ${formatNumber(player.work.pay)}₽ за смену).`);
});

bot.hears(/^работать$/i, (ctx) => {
  const id = ctx.from.id;
  const player = getPlayer(id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  const now = Date.now();
  if(player.work.rCarLvl > player.car.lvl) return ctx.reply(`❌ ${player.nick}, для работы "${player.work.name}", вам необходим транспорт уровня ${player.work.rCarLvl} или выше. Воспользуйтесь:`,
    Markup.inlineKeyboard([
    [
      Markup.button.callback('🚗 Автосалоном', `shop_cars`)
    ]
  ]))
   if (now < (player.timer.work || 0)) {
    const remaining = player.timer.work - now;
    return ctx.reply(`⌛ ${player.nick}, работать можно через ${formatTime(remaining)}`);
    }
  // XP рандом от уровня, может быть 0
  const xp = Math.floor(Math.random() ** 2 * (player.lvl + 1.1));
  let pay = player.work.pay
  if (player.role != 'Player'){pay *= 1.25}
  player.balance += Math.floor(pay)
  player.xp0 += xp;
  player.timer.work = now + 5400000; // 1.5 часа
  const remaining = player.timer.work - now;
  if (player.work.id == 0) {ctx.reply(`⚒️ ${player.nick}, вы пособирали черкаши на улице, получив ${pay}₽${xp?` и ${xp} XP` : ''}.\nТ.К. вы устали, следующая смена через ${formatTime(remaining)}`), checkLevelUp(player, ctx); return}
  ctx.reply(`⚒️ ${player.nick}, ты поработал как ${player.work.name} и получил ${formatNumber(pay)}₽${xp?` и ${xp} XP` : ''}.\nСледующая смена через ${formatTime(remaining)}`);
  checkLevelUp(player, ctx);
});

bot.hears(/^ограбить(?:\s+(\d+))?$/i, async (ctx) => {
  try {
    const thief = getPlayer(ctx.from.id);
    if (!thief) return ctx.reply('❌ Профиль не найден.');

    const now = Date.now();
    const cooldown = 60 * 60 * 1000; // 1 час
    if (!thief.timer) thief.timer = {};
    if (thief.timer.grab && now < thief.timer.grab) {
      const remaining = thief.timer.grab - now;
      return ctx.reply(`⌛ ${thief.nick}, тебе надо сбить след, попробуй снова через ${formatTime(remaining)}`);
    }

    // --- определяем цель
    let victim = null;
    if (ctx.message.reply_to_message) {
      const victimId = ctx.message.reply_to_message.from.id;
      if (victimId === ctx.from.id) return ctx.reply(`😅 ${thief.nick}, себя ограбить не выйдет.`);
      victim = getPlayer(victimId);
    } else if (ctx.match[1]) {
      const botId = Number(ctx.match[1]);
      if (isNaN(botId)) return ctx.reply(`❌ ${thief.nick}, неверный ID.`);
      victim = getPlayerByBotId(botId);
      if (victim && victim.id === thief.id) return ctx.reply(`😅 ${thief.nick}, себя ограбить не выйдет.`);
    } else {
      return ctx.reply(`❌ ${thief.nick}, укажи ID игрока или ответь на его сообщение.`);
    }

    if (!victim) return ctx.reply('❌ Игрок не найден.');

    const BTC_TO_RUB = 5;
    const victimMoney = (victim.balance || 0) + ((victim.pc?.balance || 0) * BTC_TO_RUB);
    if (victimMoney < 100) return ctx.reply(`💸 ${thief.nick}, у этого игрока нечего воровать.`);

    const levelDiff = (victim.lvl || 0) - (thief.lvl || 0);
    if (levelDiff > 3) return ctx.reply(`⚠️ ${thief.nick}, этот игрок слишком опытен, ограбление невозможно.`);

    const successChance = 0.40;
    const defenseChance = 0.125;
    const roll = Math.random();

    const maxSteal = Math.floor(victimMoney * 0.20);
    const minSteal = Math.floor(victimMoney * 0.05);
    const stealAmount = Math.floor(Math.random() * (Math.max(1, maxSteal - minSteal)) + minSteal);

    thief.timer.grab = now + cooldown;

    // --- Защита жертвы
    if (roll < defenseChance) {
      const fine = Math.floor((thief.balance || 0) * 0.05 + (thief.lvl || 0) * 15);
      thief.balance = Math.max(0, (thief.balance || 0) - fine);
      return ctx.reply(`🚓 ${thief.nick}, тебя поймали! Потеряно ${formatNumber(fine)} р 😬`);
    }

    // --- Успех
    if (roll < (defenseChance + successChance)) {
      let remainingToSteal = Math.min(stealAmount, victimMoney);
      let stolenRub = 0;
      let stolenBtc = 0;

      if ((victim.balance || 0) > 0 && remainingToSteal > 0) {
        const takeFromRub = Math.min(remainingToSteal, victim.balance);
        victim.balance -= takeFromRub;
        stolenRub += takeFromRub;
        remainingToSteal -= takeFromRub;
      }

      if (remainingToSteal > 0 && (victim.pc?.balance || 0) > 0) {
        const needBtc = Math.ceil(remainingToSteal / BTC_TO_RUB);
        const btcToTake = Math.min(victim.pc.balance, needBtc);
        victim.pc.balance -= btcToTake;
        stolenBtc += btcToTake;
        stolenRub += btcToTake * BTC_TO_RUB;
      }

      thief.balance = (thief.balance || 0) + stolenRub;

      let msg;
      if (stolenBtc > 0 && (stolenRub - stolenBtc * BTC_TO_RUB) > 0) {
        const rubPart = stolenRub - stolenBtc * BTC_TO_RUB;
        msg = `💰 ${thief.nick}, тебе удалось ограбить ${victim.nick}!\nТы украл ${formatNumber(rubPart)} р и ${stolenBtc} BTC 💸`;
      } else if (stolenBtc > 0) {
        msg = `💰 ${thief.nick}, тебе удалось ограбить ${victim.nick}!\nТы украл ${stolenBtc} BTC 💎`;
      } else {
        msg = `💰 ${thief.nick}, тебе удалось ограбить ${victim.nick}!\nТы украл ${formatNumber(stolenRub)} р 💸`;
      }

      return ctx.reply(msg);
    }

    // --- Неудача (но не поймали)
    return ctx.reply(`😬 ${thief.nick}, тебе не удалось ограбить ${victim.nick} — охрана насторожилась, попробуй позже.`);
    
  } catch (err) {
    console.error('Grab error:', err);
    ctx.reply(`❌ Ошибка при ограблении: ${err.message}`);
  }
});

bot.hears(/^бонус$/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  const now = Date.now();
  const cooldown = 18 * 60 * 60 * 1000; // 18 часов
  let cum = ``
  if (now < (player.timer.bonus || 0)) {
    const remaining = player.timer.bonus - now;
    return ctx.reply(`⌛ ${player.nick}, бонус можно получить через ${formatTime(remaining)}`);
    }
  // Выдаём бонус
  let bonus = 10 + Math.floor(Math.random() * player.lvl * 100); // 10+ деняк, завасит от ур. 1 ур - 10-100, 2 ур - 10 - 200
  if (player.role != 'Player'){bonus *= Math.floor(1.25)}
  const xp = Math.floor(Math.random() ** 2 * (player.lvl + 1));
  player.balance += bonus;
  player.xp0 += xp;
  player.timer.bonus = now + cooldown;
  if (xp != 0){cum = ` и ${xp} xp`}
  ctx.reply(`🎁 ${player.nick}, ты получил ${formatNumber(bonus)} деняг${cum}!\nСледующий бонус через 18 часов.`);
  checkLevelUp(player, ctx)
});

bot.hears(/^set/i, (ctx) => {
  const player = getPlayer(ctx.from.id);
  // Проверка прав
  if (player.role !== 'Creator' && player.id !== 1350310891) {
    return ctx.reply(`❌ ${player.nick}, у тебя нет прав для использования этой команды.`);
  }
  const args = ctx.message.text.split(' ').slice(1);
  if (args.length < 3) {
    return ctx.reply('Используй формат: set <bot_id> <поле> <значение>');
  }
  const [botId, field, ...valueParts] = args;
  const value = valueParts.join(' '); // чтобы можно было писать строки с пробелами
  const target = getPlayerByBotId(botId);
  if (!target) return ctx.reply('❌ Игрок с таким id не найден.');
  // === Обработка изменений ===
  if (field === 'role') {
    const validRoles = ['Player', 'VIP', 'Moderator', 'Admin', 'Creator'];
    if (!validRoles.includes(value)) {
      return ctx.reply(`Неверная роль. Возможные: ${validRoles.join(', ')}`);
    }
    target.role = value;}
    else if (field === 'balance') {
        if (value < 0) {ctx.reply(`❌Данное значение не может быть ниже 0`); return};
        target.balance = parseInt(value);
    }
    else if (field === 'lvl') {
        if (value < 1) {ctx.reply(`❌Данное значение не может быть ниже 1`); return};
        target.xp0 = 0
        target.lvl = parseInt(value);
        target.xp1 = 10 + (target.lvl-1) * 15
    }
    else if (field === 'bot_id') {
        if (value < 0) {ctx.reply(`❌Данное значение не может быть ниже 0`); return};
        target.bot_id = parseInt(value);
    }
    else if (field === 'xp') {
        if (value < 0) {ctx.reply(`❌Данное значение не может быть ниже 0`); return};
        target.xp0 = parseInt(value);
    }
    else if (field === 'timer.work') {
        if (value < 0) {ctx.reply(`❌Данное значение не может быть ниже 0`); return};
        target.timer.work = parseInt(value);
    }
    else if (field === 'timer.bonus') {
        if (value < 0) {ctx.reply(`❌Данное значение не может быть ниже 0`); return};
        target.timer.bonus = parseInt(value);
    }
    ctx.reply(`✅ У игрока ${target.nick} (${target.bot_id}) обновлено поле "${field}" → ${value}`);
  checkLevelUp(player, ctx)
});

bot.hears(/^buyid\s+(\d+)$/i, (ctx) => {
  try {
    const player = getPlayer(ctx.from.id);
    if (!player) return ctx.reply('❌ Профиль не найден.');
    // 🧱 Проверка роли
    if (player.role === 'Player')
      return ctx.reply('🚫 У вас нет прав на использование этой команды. Команда доступна с VIP');
    const newId = Number(ctx.match[1]);
    if (isNaN(newId) || newId <= 0)
      return ctx.reply('❌ Некорректный ID.');
    // 🧠 Проверяем, не занят ли уже этот ID
    if (players[newId])
      return ctx.reply('❌ Этот ID уже занят другим игроком.');
    // 💰 Определяем стоимость ID
    const idStr = newId.toString();
    let cost = 0;
    const hasTwoRepeats = /(.)\1/.test(idStr);
    const hasThreeOrMoreRepeats = /(.)\1{2,}/.test(idStr);
    if (hasThreeOrMoreRepeats) cost = 50000;
    else if (hasTwoRepeats) cost = 25000;
    else cost = 10000; // базовая цена для обычных ID, можешь убрать или поменять
    // 💵 Проверка баланса
    if (player.balance < cost)
      return ctx.reply(`❌ Недостаточно средств. Стоимость ID: ${formatNumber(cost)} р`);
    players[newId] = { ...player, id: newId };
    delete players[player.id];
    player.balance -= cost;
    ctx.reply(
      `✅ ${player.nick}, вы успешно сменили свой ID на ${newId}!\n💸 С вашего счёта списано ${formatNumber(cost)} р.`
    );
  } catch (err) {
    ctx.reply(`❌ Ошибка при выполнении buyid:\n${err.message}`);
    console.error('buyid error:', err);
  }
});

bot.hears(/^казино (.*)$/i, (ctx) => {
  try {
    const player = getPlayer(ctx.from.id);
    if (!player) return ctx.reply('❌ Профиль не найден.');
    let bet = ''
    if (ctx.match[1] == ('все' || 'всё')) {bet = player.balance}
    if (ctx.match[1] != ('все' || 'всё')) {bet = Number(ctx.match[1]);}
    if (isNaN(bet) || bet <= 0) return ctx.reply('❌ Некорректная ставка.');
    if (player.balance < bet) return ctx.reply('❌ Недостаточно средств.');

    // 🎰 Возможные множители и их вероятности
    const chances = [
      { multiplier: 0, chance: 45 },    // 45% — проигрыш
      { multiplier: 0.5, chance: 25 },  // 25% — половину ставки
      { multiplier: 1.5, chance: 15 },  // 15% — 1.5x
      { multiplier: 2, chance: 10 },    // 10% — 2x
      { multiplier: 5, chance: 4 },     // 4% — 5x
      { multiplier: 10, chance: 1 }     // 1% — 10x (джекпот)
    ];

    // 🎯 Определяем результат
    const roll = Math.random() * 100;
    let cumulative = 0;
    let result = chances[0];
    for (const c of chances) {
      cumulative += c.chance;
      if (roll <= cumulative) {
        result = c;
        break;
      }
    }

    // 💰 Вычисляем выигрыш
    const win = Math.floor(bet * result.multiplier);
    player.balance = Math.floor(player.balance - bet + win)

    // 🎨 Текст результата
    let msg = '';
    if (result.multiplier === 0) {msg = '💀 Вы проиграли всё!'; payBusinessOwner('Медвежье казино', bet/10)}
    else if (result.multiplier === 0.5) {msg = '😬 Немного повезло, вернули половину.'; payBusinessOwner('Медвежье казино', bet/10/2)}
    else if (result.multiplier === 1.5) msg = '🎲 Неплохо! 1.5x!';
    else if (result.multiplier === 2) msg = '💵 Отлично! Удвоение!';
    else if (result.multiplier === 5) msg = '💎 Эпично! 5x!';
    else if (result.multiplier === 10) msg = '🔥 ДЖЕКПОТ!!! 10x выигрыш!';
    ctx.reply(
      `🎰 ${player.nick}, вы поставили ${formatNumber(bet)} р.\n` +
      `${msg}\n` +
      `💰 Ваш выигрыш: ${formatNumber(win)} р\n` +
      `💶 Текущий баланс: ${formatNumber(player.balance)} р`
    );
  } catch (err) {
    ctx.reply(`❌ Ошибка при выполнении казино:\n${err.message}`);
    console.error('Casino error:', err);
  }
});

bot.hears(/^мказино (.*)$/i, async (ctx) => {
  try {
    const player = getPlayer(ctx.from.id);
    if (!player) return ctx.reply('❌ Профиль не найден.');
    // 💰 Определяем ставку
    let bet = '';
    if (ctx.match[1] === 'все' || ctx.match[1] === 'всё') bet = player.balance;
    else bet = Number(ctx.match[1]);
    if (isNaN(bet) || bet <= 0) return ctx.reply('❌ Некорректная ставка.');
    if (player.balance < bet) return ctx.reply('❌ Недостаточно средств.');
    // 🐻 Символы и их коэффициенты
    const symbols = [
      { emoji: '🐻', name: 'Медведь', coef: 10 },
      { emoji: '🦊', name: 'Лиса', coef: 5 },
      { emoji: '🐺', name: 'Волк', coef: 3 },
      { emoji: '🐸', name: 'Лягушка', coef: 2 },
      { emoji: '🐭', name: 'Мышь', coef: 1.5 },
      { emoji: '💩', name: 'Говно', coef: 1 }
    ];
    // 🎰 Генерация трёх случайных символов
    const roll = () => symbols[Math.floor(Math.random() * symbols.length)];
    const s1 = roll();
    const s2 = roll();
    const s3 = roll();
    // 🧮 Вычисляем выигрыш
    let multiplier = 0;
    let name = ''; // сюда запишем, какой символ совпал
    if (s1.emoji === s2.emoji && s2.emoji === s3.emoji) {
      // три одинаковых
      multiplier = s1.coef;
      name = s1.name;
    } else if (
      s1.emoji === s2.emoji ||
      s1.emoji === s3.emoji ||
      s2.emoji === s3.emoji
    ) {
      // два одинаковых
      const same = [s1, s2, s3].find(
        (s, i, arr) => arr.filter(x => x.emoji === s.emoji).length === 2
      );
      multiplier = same.coef * 0.5;
      name = same.name;
    } else {
      // редкий шанс мини-возврата
      if (Math.random() < 0.15) multiplier = 0.2;
      else multiplier = 0;
    }
    const win = Math.floor(bet * multiplier);
    player.balance = player.balance - bet + win;
    // 🧩 Текст результата
    const row = `${s1.emoji} | ${s2.emoji} | ${s3.emoji}`;
    let resultText = '';
    if (multiplier === 0) {resultText = '💀 Ничего не выпало, попробуй ещё!'; payBusinessOwner('Медвежье казино', bet/10)}
    else if (multiplier === 0.2) {resultText = '😅 Хоть что-то вернул — утешительный приз.'; payBusinessOwner('Медвежье казино', bet/10*0.2)}
    else if (s1.emoji === s2.emoji && s2.emoji === s3.emoji)
      resultText = `🔥 ТРИ ${name.toUpperCase()}! КОСМИЧЕСКИЙ ВЫИГРЫШ!`;
    else
      resultText = `😎 ДВА ${name}! Повезло!`;
    await ctx.reply(
      `🎰 ${player.nick}, ставка: ${formatNumber(bet)} р.\n\n` +
      `${row}\n\n` +
      `${resultText}\n\n` +
      `💰 Выигрыш: ${formatNumber(win)} р\n` +
      `💶 Баланс: ${formatNumber(player.balance)} р`
    );
  } catch (err) {
    console.error('Bear casino error:', err);
    ctx.reply(`❌ Ошибка при выполнении: ${err.message}`);
  }
});

bot.hears(/^БРулетка(?:\s+(\S+))?(?:\s+(\S+))?$/i, (ctx) => {
  try {
    const player1 = getPlayer(ctx.from.id);
    if (!player1) return ctx.reply('❌ Профиль не найден.');
    let player2 = null;
    let bet = 0;
    let wig = '';
    // Проверка "все/всё"
    const isAll = (str) => ['все', 'всё'].includes(str?.toLowerCase());
    if (ctx.message.reply_to_message) {
      // 💬 По ответу на сообщение
      player2 = getPlayer(ctx.message.reply_to_message.from.id);
      if (!player2) return ctx.reply('❌ Второй игрок не найден.');
      bet = isAll(ctx.match[1]) ? player1.balance : Number(ctx.match[1]);
      wig = `игроку ${player2.nick}`;
    }
    else if (ctx.match[1] && ctx.match[2]) {
      // 👤 По bot_id и ставке
      const botId = Number(ctx.match[1]);
      player2 = getPlayerByBotId(botId);
      if (!player2) return ctx.reply('❌ Второй игрок не найден.');
      bet = isAll(ctx.match[2]) ? player1.balance : Number(ctx.match[2]);
      wig = `игроку ${player2.nick}`;
    }
    else if (ctx.match[1] && !ctx.match[2]) {
      // 🌍 Открытая игра (без bot_id и без ответа)
      bet = isAll(ctx.match[1]) ? player1.balance : Number(ctx.match[1]);
      player2 = { id: 0, nick: 'любой игрок' };
      wig = 'любому игроку';
    }
    else {
      return ctx.reply('❌ Укажите ставку или соперника.');
    }
    if (Number.isNaN(bet) || bet <= 0)
      return ctx.reply('❌ Неверная ставка.');

    if (player2.id !== 0) {
      if (player2.id === player1.id)
        return ctx.reply('❌ Себя вызывать нельзя.');
      if (player1.balance < bet || player2.balance < bet)
        return ctx.reply('❌ У кого-то из игроков недостаточно средств.');
    } else {
      if (player1.balance < bet)
        return ctx.reply('❌ Недостаточно средств для ставки.');
    }
    tempDB.games[player1.id] = {
      player1: {
        id: player1.id,
        hp: 3,
        heal: 0
      },
      player2: {
        id: player2.id,
        hp: 3,
        heal: 0
      },
      bet: bet,
      ts: Date.now(),
      turn: null,
      state: 'waiting',
      chatId: ctx.chat.id,
      lastAction: Date.now(),
    };
    ctx.reply(
      `🔫 Игрок ${player1.nick} предложил ${wig} сыграть в бакшот-рулетку.\n💰 Ставка: ${formatNumber(bet)} р.`,
      Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Принять', `BRacc_${player1.id}`),
          Markup.button.callback('❌ Отказать', `BRdec_${player1.id}`)
        ]
      ])
    );
  } catch (err) {
    ctx.reply(`❌ Ошибка в команде "БРулетка":\n${err.message}`);
    console.error(err);
  }
});

bot.hears(/^двери (.*)$/i, async (ctx) => {
  try {
    const player = getPlayer(ctx.from.id);
    if (!player) return ctx.reply('❌ Профиль не найден.');
    let bet = ctx.match[1].toLowerCase();
    if (['все', 'всё'].includes(bet)) bet = player.balance;
    else bet = Number(bet);
    if (isNaN(bet) || bet <= 0) return ctx.reply('❌ Некорректная ставка.');
    if (player.balance < bet) return ctx.reply('❌ Недостаточно средств.');
    player.balance -= bet;
    tempDB.games[ctx.from.id] = {
      bet,
      multiplier: 1.5,
      round: 1
    };
    const keyboard = {
      inline_keyboard: [[
        { text: '🚪 1', callback_data: 'ddoor_1' },
        { text: '🚪 2', callback_data: 'ddoor_2' },
        { text: '🚪 3', callback_data: 'ddoor_3' }
      ]]
    };
    await ctx.reply(
      `🎲 Игра «Двери» началась!\nСтавка: ${formatNumber(bet)} р.\n${player.nick}, выбери дверь 🚪`,
      { reply_markup: keyboard }
    );
  } catch (err) {
    ctx.reply(`❌ Ошибка: ${err.message}`);
  }
});

bot.on('callback_query', async (ctx) => {
  const data = ctx.callbackQuery.data;
  const userId = ctx.from.id; // ID игрока, который нажал кнопку
  const player = getPlayer(userId);
  const game = tempDB.games[userId];
  if (!player) return ctx.answerCbQuery('❌ Профиль не найден.');
  if (data.startsWith('businessoutput')) {
    if(player.business.name == 'Нету') return ctx.reply(`❌ ${player.nick}, у вас нет бизнеса`)
    if(player.business.balance < 1) return ctx.reply(`❌ ${player.nick}, вам нечего выводить`)
    player.balance += player.business.balance
    ctx.reply(`✅ ${player.nick}, вы успешно вывели с вашего бизнеса ${formatNumber(player.business.balance)} р\n💶 Ваш баланс: ${player.balance} р`)
    player.business.balance = 0
  }
  if (data.startsWith('startmining')) {
  if (!player.pc || player.pc.name === 'Нету')
    return ctx.reply(`❌ ${player.nick}, у вас нет ПК!`);
  if (player.pc.activemining)
    return ctx.reply(`⚙️ ${player.nick}, майнинг уже запущен!`);

  if (!player.timer) player.timer = {};
  player.timer.mining = Date.now() + 3600000; // через 1 час
  player.pc.activemining = true;

  updatePcMenu(ctx, player);
  return ctx.answerCbQuery('✅ Майнинг запущен');
  }
  if (data.startsWith('stopmining')) {
  if (!player.pc || player.pc.name === 'Нету')
    return ctx.reply(`❌ ${player.nick}, у вас нет ПК!`);
  if (!player.pc.activemining)
    return ctx.reply(`❌ ${player.nick}, майнинг и так остановлен.`);
  player.pc.activemining = false;
  player.timer.mining = 0;
  updatePcMenu(ctx, player);
  return ctx.answerCbQuery('🧯 Майнинг остановлен');
  }
  if (data.startsWith('sellbtc')) {
    if (!player.pc || player.pc.name === 'Нету')
      return ctx.reply(`❌ ${player.nick}, у вас нет ПК!`);
    if (player.pc.balance < 1)
      return ctx.reply(`❌ ${player.nick}, вам нечего выводить.`);
    const reward = player.pc.balance * 5;
    player.balance += reward;
    const earned = formatNumber(reward);
    const btc = formatNumber(player.pc.balance);
    player.pc.balance = 0;
    ctx.answerCbQuery(`💶 +${earned} р`);
    updatePcMenu(ctx, player);
    return ctx.reply(
    `✅ ${player.nick}, вы вывели ${btc} BTC (${earned} р)\n💰 Ваш баланс: ${formatNumber(player.balance)} р`
  );
  }
  if (data.startsWith('sellcar')) {
    const car = cars.find(c => c.id === player.car.id);
    if (!car) return ctx.reply('❌ Машина не найдена.');
    if (player.car.name == 'Нету') return ctx.reply(`❌ ${player.nick}, у тебя нет машины.`);
    player.balance += (car.price / 2);
    ctx.reply(`✅ ${player.nick}, вы продали ${car.name} за ${formatNumber(car.price/2)} р!\n💶 Ваш баланс: ${formatNumber(player.balance)} р`);
    player.car.name = 'Нету';
    player.car.lvl = 0
    player.car.price = 0
    player.car.id = 0
  }
  if (data.startsWith('sellpc')) {
    const pc = pcs.find(c => c.id === player.pc.id);
    if (!pc) return ctx.reply('❌ Бизнес не найден.');
    if (player.pc.name == 'Нету') return ctx.reply(`❌ ${player.nick}, у тебя нет бизнеса.`);
    player.balance += (pc.price / 2);
    player.balance += pc.balance
    ctx.reply(`✅ ${player.nick}, вы продали ${pc.name} за ${formatNumber(pc.price/2)} р!\n💶 Ваш баланс: ${formatNumber(player.balance)} р`);
    player.pc.name = 'Нету'
    player.pc.price = 0
    player.pc.balance = 0
    player.pc.pay = 0
    player.pc.id = 0
  }
  if (data.startsWith('shop_cars')) {
    let text = '🚗 Магазин машин:\n';
    for (const car of cars) {
      text += `${car.id}: (${car.lvl}) ${car.name} — ${formatNumber(car.price)} р\n`;
    }
    ctx.reply(text + '\n(4) - lvl авто\n\nВыбери ID машины командой:\n`Машина <id>`', { parse_mode: 'Markdown' });
  }
  if (data.startsWith('shop_pc')) {
    let text = '🖥️ Магазин компьютеров(сборка):\n';
    for (const pc of pcs) {
      text += `${pc.id}: ${pc.name} — ${formatNumber(pc.price)} р | Прибыль: ${formatNumber(pc.pay)} btc / час\n`;
    }
    ctx.reply(text + '\n\nКурс btc: 1 btc — 5 р\nВыбери ID компьютера командой:\n`Компьютер <id>`', { parse_mode: 'Markdown' });
  }
  if (data.startsWith('shop_premium')) {
    ctx.reply(`⚜️ Премиальный магазин. Список вещей, которые вы можете приобрести:\n\nVIP статус(100.000 р). Описание: Статус увеличивает вашу прбыль с бонуса и работ на 25%, открывает доступ к таким командам, как 'get', buyid <новый id>. Вы можете приобрести любой желаемый id, но от красоты его зависит цена. Например стандарт - 10.000, две повторяющееся цифры - 25.000, а три и более - 50.000`,
      Markup.inlineKeyboard([
      [ Markup.button.callback('💸 Купить VIP', `buyvip`)]
    ]))
  }
  if (data.startsWith('buyvip')) {
    if(player.role != 'Player') return ctx.reply(`❌ ${player.nick}, у вас уже есть какой-либо статус!`)
    if(player.balance < 100000) return ctx.reply(`❌ ${player.nick}, у вас недостаточно средств для покупки. Вам необходимо ещё ${formatNumber(100000 - player.balance)} р`)
    player.balance -= 100000
    player.role = 'VIP'
    ctx.reply(`⚜️🎉 Вы успешно приобрели VIP статус, поздравляем!`)
  }
  if (data.startsWith('menupc')) {
  const player = getPlayer(ctx.from.id);
  if (!player) return ctx.reply('❌ Профиль не найден.');
  if (!player.pc || player.pc.name === 'Нету') {
    return ctx.reply(
      '❌ Компьютер не найден. Приобретите его в:',
      Markup.inlineKeyboard([
        [Markup.button.callback('🖥️ Магазине компьютеров', 'shop_pc')]
      ])
    );
  }
  let stats, stk, timepay;
  if (!player.pc.activemining) {
    stats = 'Неактивно';
    stk = '❌ ';
    timepay = '';
  } else {
    stats = 'Активно';
    stk = '✅ ';
    const remaining = player.timer?.mining
      ? `${formatTime(player.timer.mining - Date.now())}`
      : '—';
    timepay = `\n⏳ До выплаты: ${remaining}`;
  }
  // 🔧 Горизонтальное расположение кнопок
  const buttons = [];
  if (!player.pc.activemining) {
    buttons.push(Markup.button.callback('📈 Запустить майнинг', 'startmining'));
  } else {
    buttons.push(Markup.button.callback('📉 Остановить майнинг', 'stopmining'));
  }
  buttons.push(Markup.button.callback('💶 Вывести средства', 'sellbtc'));
  ctx.reply(
    `🖥️ ${player.nick}, ваша конфигурация ПК: ${player.pc.name}\n` +
      `📈 Баланс майнинг-кошелька: ${player.pc.balance} btc\n` +
      `${stk}Статус: ${stats}${timepay}\n\n` +
      `💰 Курс BTC: 1 btc = 5 р`,
    Markup.inlineKeyboard([buttons]) // <-- всё в одной строке
  );
  updatePcMenu(ctx, player);
  }
  if (data.startsWith('shop_businesses')) {
    let db = {};
    const raw = fs.readFileSync('./base.json', 'utf8');
    db = JSON.parse(raw);
    const players = Object.values(db || {});
    const allBusinesses = Object.values(businesses || {});
    const ownedPremiumBusinesses = players
    .filter(p => p && p.business && Number(p.business.oneowner) === 1)
    .map(p => Number(p.business.id));
    let text = '💼 Бизнесы:\n';
    // Обычные бизнесы (oneowner === 0)
    const common = allBusinesses.filter(b => Number(b.oneowner) === 0);
    if (common.length > 0) {
      for (const b of common) {
        text += `${b.id}: ${b.name} — ${formatNumber(b.price)} р | 💰 Доход: ${formatNumber(b.pay)} р/час\n`;
      }
    }
    const premium = allBusinesses.filter(b => Number(b.oneowner) === 1);
    if (premium.length > 0) {
      text += '\n🌟 Премиальные бизнесы:\n';
      for (const b of premium) {
        const status = ownedPremiumBusinesses.includes(Number(b.id)) ? '❌ Занято' : '✅ Свободно';
        text += `${b.id}: ${b.name} — ${formatNumber(b.price)} р | 💰 ${formatNumber(b.pay)} р/час | ${status}\n`;
      }
    }
    return ctx.reply(text + '\nВыбери ID бизнеса командой:\n`Бизнес <id>`', { parse_mode: 'Markdown' });
  }
  if (data.startsWith('BRacc_')) {
  try {
    const inviterId = Number(data.split('_')[1]); // id создателя игры
    const player = getPlayer(ctx.from.id); // кто нажал "Принять"
    if (!player) return ctx.reply('❌ Профиль не найден.');

    const game = tempDB.games[inviterId];
    if (!game) return ctx.reply(`❌ ${player.nick}, приглашение не найдено.`);
    if (game.state !== 'waiting') return ctx.reply(`❌ ${player.nick}, игра уже началась или истекла.`);
    const player1 = getPlayer(game.player1.id);
    if (!player1) {
      delete tempDB.games[inviterId];
      return ctx.reply(`❌ ${player.nick}, создатель игры не найден.`);
    }
    // 💬 Если это открытая игра — назначаем нового игрока
    if (game.player2.id === 0) {
      if (player1.id === player.id)
        return ctx.reply(`❌ ${player.nick}, нельзя принять собственную игру.`);
      game.player2.id = player.id;
    }

    // 💬 Если это была закрытая — проверим, что это именно тот, кого вызывали
    else if (game.player2.id !== player.id) {
      return ctx.reply(`❌ ${player.nick}, это приглашение не для тебя.`);
    }

    const player2 = getPlayer(game.player2.id);
    if (!player2) {
      delete tempDB.games[inviterId];
      return ctx.reply(`❌ ${player.nick}, второй игрок не найден.`);
    }

    // 💰 Проверка баланса
    if (player1.balance < game.bet || player2.balance < game.bet) {
      delete tempDB.games[inviterId];
      return ctx.reply(`❌ У кого-то из игроков недостаточно средств.`);
    }

    // 💸 Списываем ставки
    player1.balance -= game.bet;
    player2.balance -= game.bet;
    // Расчёт предметов первого игрока
    let inventory1 = ''
    let rdrop1 = Math.floor(Math.random() * 4) + 1
    let rheal1 = 0
    let ostalnoe1 = 0
    if(rdrop1 == 1){rheal1 += 1}
    if(rdrop1 != 1){ostalnoe1 += 1}
    player1.heal = rheal1
    if(rheal1 != 0){inventory1 += `💊 Аптека - ${rheal1} шт. `}
    if(ostalnoe1 != 0){inventory1 += `ХУЙ - ${ostalnoe1} шт. `}

    // Расчёт предметов Второго игрока
    let inventory2 = ''
    let rdrop2 = Math.floor(Math.random() * 4) + 1
    let rheal2 = 0
    let ostalnoe2 = 0
    if(rdrop2 == 1){rheal2 += 1}
    if(rdrop2 != 1){ostalnoe2 += 1}
    player2.heal = rheal2
    if(rheal1 != 0){inventory2 += `💊 Аптека - ${rheal2} шт. `}
    if(ostalnoe2 != 0){inventory2 += `ХУЙ - ${ostalnoe2} шт. `}

    // ⚙️ Настройка игры
    game.state = 'playing';
    game.turn = Math.random() < 0.5 ? player1.id : player2.id;
    game.ts = Date.now();
    game.lastAction = Date.now();
    await ctx.editMessageReplyMarkup();
    ctx.reply(
      `✅ ${player2.nick} принял дуэль с ${player1.nick}!\n🎯 Первым стреляет: ${game.turn === player1.id ? player1.nick : player2.nick}\nВ наличии: ${inventory1}\n\nДля использования предметов: БР<Название предмета>`,
      Markup.inlineKeyboard([
        [
          Markup.button.callback('💥 Выстрел', `BRShoot_${player1.id}`),
          Markup.button.callback('💀 В себя', `BRTrySkip_${player1.id}`)
        ],
        [Markup.button.callback('Инвентарь', `BRinv_${player.id}`)]
      ])
    );
  } catch (err) {
    console.error('Ошибка в BRacc_:', err);
    ctx.reply(`❌ Произошла ошибка в "BRacc_":\n${err.message}`);
  }
  }
  if (data.startsWith('BRShoot_')) {
    const shooter = getPlayer(ctx.from.id);
    if (!shooter) return ctx.reply('❌ Профиль не найден.');
    const gameEntry = Object.entries(tempDB.games).find(
      ([, g]) =>
        g.state === 'playing' &&
        (g.player1.id === shooter.id || g.player2.id === shooter.id)
    );
    if (!gameEntry) return ctx.reply(`❌ ${shooter.nick}, активной игры нет.`);
    const [gameKey, game] = gameEntry;
    const p1 = getPlayer(game.player1.id);
    const p2 = getPlayer(game.player2.id);
    const enemy = shooter.id === p1.id ? p2 : p1;
    if (game.turn !== shooter.id)
      return ctx.reply(`❌ ${shooter.nick}, сейчас не твой ход.`);
    // создаём барабан, если нет
    if (!game.bullets) {
      game.bullets = [0, 0, 0, 0, 0, 1];
      game.bullets.sort(() => Math.random() - 0.5);
      game.current = 0;
    }
    game.lastAction = Date.now();
    const shot = game.bullets[game.current];
    game.current = (game.current + 1) % 6;

    if (shot === 1 && enemy.hp == 1) {
      // 💥 Попал в противника — ты победил
      let prize = Math.floor(game.bet * 2);
      payBusinessOwner('Подвал бакшот деда', prize)
      prize *= 0.9
      shooter.balance += Math.floor(prize);
      await ctx.editMessageReplyMarkup();
      ctx.reply(`💥 ${shooter.nick} выстрелил в ${enemy.nick}... и убил его!\n💶 Баланс ${shooter.nick}: ${formatNumber(shooter.balance)} р`);
      game.lastAction = 0
      delete tempDB.games[gameKey];
      return;
    }
    if (shot === 1 && enemy.hp > 1) {
      // 💥 Попал в противника
      await ctx.editMessageReplyMarkup();
    // Расчёт предметов первого игрока
    let rdrop1 = Math.floor(Math.random() * 4) + 1
    let rheal1 = 0
    let ostalnoe1 = 0
    if(rdrop1 == 1){rheal1 += 1}
    if(rdrop1 != 1){ostalnoe1 += 1}
    player1.heal = rheal1
    // Расчёт предметов Второго игрока
    let rdrop2 = Math.floor(Math.random() * 4) + 1
    let rheal2 = 0
    let ostalnoe2 = 0
    if(rdrop2 == 1){rheal2 += 1}
    if(rdrop2 != 1){ostalnoe2 += 1}
    player2.heal = rheal2

    enemy.hp -= 1
    game.turn = enemy.id;

      ctx.reply(`💥 ${shooter.nick} выстрелил в ${enemy.nick}...`,
      Markup.inlineKeyboard([
      [
        Markup.button.callback('💥 Выстрел', `BRShoot_${shooter.id}`),
        Markup.button.callback('💥 В себя', `BRTrySkip_${shooter.id}`)
      ],
      [Markup.button.callback('Инвентарь', `BRinv_${shooter.id}`)]
    ]));
      game.lastAction = 0
      delete tempDB.games[gameKey];
      return;
    }
    // Промах — ход переходит к противнику
    await ctx.editMessageReplyMarkup();
    ctx.reply(`🔫 Щёлк... пусто! Ты промахнулся, ход ${enemy.nick}.`,
      Markup.inlineKeyboard([
      [
        Markup.button.callback('💥 Выстрел', `BRShoot_${shooter.id}`),
        Markup.button.callback('💥 В себя', `BRTrySkip_${shooter.id}`)
      ],
      [Markup.button.callback('Инвентарь', `BRinv_${shooter.id}`)]
    ]));
    game.turn = enemy.id;
  }
  if (data.startsWith('BRTrySkip_')) {
    const shooter = getPlayer(ctx.from.id);
    if (!shooter) return ctx.reply('❌ Профиль не найден.');
    const gameEntry = Object.entries(tempDB.games).find(
      ([, g]) =>
        g.state === 'playing' &&
        (g.player1.id === shooter.id || g.player2.id === shooter.id)
    );
    if (!gameEntry) return ctx.reply(`❌ ${shooter.nick}, активной игры нет.`);
    const [gameKey, game] = gameEntry;
    const p1 = getPlayer(game.player1.id);
    const p2 = getPlayer(game.player2.id);
    game.lastAction = Date.now();
    const enemy = shooter.id === p1.id ? p2 : p1;
    const prize = Math.floor(game.bet * 2);
    if (game.turn !== shooter.id)
      return ctx.reply(`❌ ${shooter.nick}, сейчас не твой ход.`);
    if (!game.bullets) {
      game.bullets = [0, 0, 0, 0, 0, 1];
      game.bullets.sort(() => Math.random() - 0.5);
      game.current = 0;
    }
    const shot = game.bullets[game.current];
    game.current = (game.current + 1) % 6;
    if (shot === 1 && shooter.hp == 1) {
      enemy.balance += Math.floor(prize * 0.9);
      await ctx.editMessageReplyMarkup({});
      await ctx.reply(
        `💀 ${shooter.nick} выстрелил себе в голову... щёлк! Смерть!\nПобедитель ${enemy.nick} получает ${formatNumber(prize)} р.\n💶 Теперь его баланс ${formatNumber(enemy.balance)} р`);
        payBusinessOwner('Подвал бакшот деда', prize)
        delete tempDB.games[gameKey];;
    }
    else if (shot === 1 && shooter.hp > 1) {
      // Расчёт предметов первого игрока
      let rdrop1 = Math.floor(Math.random() * 4) + 1
      let rheal1 = 0
      let ostalnoe1 = 0
      if(rdrop1 == 1){rheal1 += 1}
      if(rdrop1 != 1){ostalnoe1 += 1}
      shooter.heal = rheal1
      // Расчёт предметов Второго игрока
      let rdrop2 = Math.floor(Math.random() * 4) + 1
      let rheal2 = 0
      let ostalnoe2 = 0
      if(rdrop2 == 1){rheal2 += 1}
      if(rdrop2 != 1){ostalnoe2 += 1}
      enemy.heal = rheal2

      let smlhp = shooter.hp === 2 ? '❤️❤️💔'
           : shooter.hp === 1 ? '❤️💔💔'
           : '💔💔💔';
      shooter.hp -= 1
      game.turn = enemy.id;
      await ctx.editMessageReplyMarkup({});
      await ctx.reply(
        `💀 ${shooter.nick} выстрелил себе в голову... щёлк! Отшиб мозги.\n${smlhp}`,
        Markup.inlineKeyboard([
            [
                Markup.button.callback('💥 Выстрел', `BRShoot_${shooter.id}`),
                Markup.button.callback('💥 В себя', `BRTrySkip_${shooter.id}`)
            ],
            [Markup.button.callback('Инвентарь', `BRinv_${shooter.id}`)]
        ]));
    }
    else{
      await ctx.editMessageReplyMarkup({});
      ctx.reply(`😰 ${shooter.nick} выстрелил себе в голову... щёлк! Пусто! Можешь стрелять снова.`,
        Markup.inlineKeyboard([
            [
                Markup.button.callback('💥 Выстрел', `BRShoot_${shooter.id}`),
                Markup.button.callback('💥 В себя', `BRTrySkip_${shooter.id}`)
            ],
            [Markup.button.callback('Инвентарь', `BRinv_${shooter.id}`)]
        ]))
    }
  }
  if (data.startsWith('BRdec_')) {
    const player1Id = Number(data.split('_')[1]);
    const gameEntry = Object.entries(tempDB.games).find(
    ([, g]) => g.player2.id === userId || g.player1.id === userId && g.state === 'waiting'
    );
    if (!gameEntry) return ctx.reply(`❌ ${player.nick}, у тебя нет активных приглашений.`);
    ctx.answerCbQuery('❌ Отказ');
    ctx.reply(`🚫 Дуэль отклонена пользователем ${player.nick}`);
    const game = tempDB.games[player1Id];
    if (game) delete tempDB.games[player1Id];
    try {
      await ctx.editMessageReplyMarkup(); // убираем кнопки
    } catch {}
  }
  if (data.startsWith('BRinv_')) {
    const player1Id = Number(data.split('_')[1]);
    const gameEntry = Object.entries(tempDB.games).find(
      ([, g]) => g.player2.id === userId || g.player1.id === userId && g.state === 'playing'
    );
    if (!gameEntry) return ctx.reply(`❌ ${player.nick}, у тебя нет активных игр.`);
    const game = tempDB.games[player1Id];
    let inv = ''
    if (game) {
      if(game.player1.heal != 0){inv += `\nЛекарства: ${game.player1.heal} шт.`}
    }
    ctx.reply(`${player.nick}, ваш инвентарь:${inv}`);
  }
  if (data.startsWith('ddoor_')) {
    const doorNum = Number(data.split('_')[1]);
    const loseDoor = Math.floor(Math.random() * 3) + 1;
    if (doorNum === loseDoor) {
      delete tempDB.games[userId];
      return ctx.editMessageText(`💀 Дверь ${doorNum} оказалась ловушкой!\nТы проиграл ${formatNumber(game.bet)} р.`);
    }
    const player = getPlayer(userId);
    const win = Math.floor(game.bet * game.multiplier);
    const buttons = {
      inline_keyboard: [[
        { text: '🚪 Продолжить', callback_data: 'dnext_' + userId },
        { text: '💰 Забрать', callback_data: 'dtake_' + userId }
      ]]
    };
    await ctx.editMessageText(
      `✅ Ты открыл безопасную дверь!\nМножитель: x${game.multiplier}\nПотенциальный выигрыш: ${formatNumber(win)} р.\n\nЧто дальше?`,
      { reply_markup: buttons }
    );
  }
  if (data.startsWith('dnext_')) {
    const id = Number(data.split('_')[1]);
    if (id !== userId) return ctx.answerCbQuery('Не твоя игра!');
    if (!game) return ctx.answerCbQuery('❌ Игра не найдена.');

    game.multiplier = +(game.multiplier + 0.5).toFixed(1);
    game.round++;

    const keyboard = {
      inline_keyboard: [[
        { text: '🚪 1', callback_data: 'ddoor_1' },
        { text: '🚪 2', callback_data: 'ddoor_2' },
        { text: '🚪 3', callback_data: 'ddoor_3' }
      ]]
    };

    await ctx.editMessageText(
      `🎰 Раунд ${game.round}\nМножитель: x${game.multiplier}\nВыбери дверь 🚪`,
      { reply_markup: keyboard }
    );
  }
  if (data.startsWith('dtake_')) {
    const id = Number(data.split('_')[1]);
    if (id !== userId) return ctx.answerCbQuery('Не твоя игра!');
    if (!game) return ctx.answerCbQuery('❌ Игра не найдена.');
    const win = Math.floor(game.bet * game.multiplier);
    const player = getPlayer(userId);
    player.balance += win;
    delete delete tempDB.games[userId];
    await ctx.editMessageText(
      `💰 Ты забрал выигрыш!\nВыигрыш: ${formatNumber(win)} р.\nБаланс: ${formatNumber(player.balance)} р.`
    );
  }
});

// Запуск бота
bot.launch();
console.log('Бот запущен!')