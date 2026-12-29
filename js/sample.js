// Invented sample data for a student budget. It always covers this month up to today, plus the two months before.
import { STARTERS } from './budget.js';
import { dayOf, daysIn, monthOf, shiftMonth } from './dates.js';

const two = n => String(n).padStart(2, '0');
const plan = (food, transport, study, phone, fun, shopping, savings) => ({ food, transport, study, phone, fun, shopping, savings });

const TWO_AGO = [
  [1,'Monthly allowance','in',90000],[1,'Tutoring pay','in',24000],[1,'Phone plan','phone',3500],[2,'Groceries','food',5230],[3,'Train card top-up','transport',3000],
  [4,'To savings','savings',35000],[5,'Dinner with friends','food',3140],[6,'Lab manual','study',4500],[8,'Groceries','food',6180],[9,'Bowling','fun',2400],
  [10,'Ride home','transport',1650],[12,'Lunch','food',1280],[13,'Groceries','food',5890],[14,'Rain jacket','shopping',7900],[15,'Printing','study',860],
  [17,'Nasi kandar','food',1450],[18,'Bus tickets','transport',4200],[19,'Groceries','food',6420],[21,'Cinema ticket','fun',1800],[22,'Dinner','food',2360],
  [24,'Groceries','food',5170],[25,'Music subscription','fun',1790],[26,'Ride to campus','transport',1100],[27,'Notebooks','study',1870],[28,'Groceries','food',3840],
];
const LAST = [
  [1,'Monthly allowance','in',90000],[1,'Tutoring pay','in',24000],[1,'Phone plan','phone',3500],[2,'Groceries','food',4980],[3,'Train card top-up','transport',3000],
  [4,'To savings','savings',35000],[5,'Birthday dinner','food',4260],[6,'Calculator','study',6900],[7,'Groceries','food',5510],[9,'Futsal court','fun',1500],
  [10,'Bus tickets','transport',4200],[11,'Lunch','food',1190],[12,'Groceries','food',6030],[14,'Printing','study',1130],[15,'Theme park','fun',7800],
  [16,'Dinner','food',2150],[18,'Groceries','food',5620],[20,'Backpack repair','shopping',4500],[21,'Ride home','transport',1480],[22,'Banana leaf rice','food',1680],
  [24,'Groceries','food',5940],[25,'Music subscription','fun',1790],[26,'T-shirt','shopping',3990],[27,'Ride to campus','transport',900],[28,'Groceries','food',3370],
];
const NOW = [
  [1,'Monthly allowance','in',90000],[1,'Tutoring pay','in',24000],[1,'Phone plan','phone',3500],[1,'Breakfast','food',720],[2,'Train card top-up','transport',3000],
  [2,'Nasi lemak and teh tarik','food',850],[3,'Groceries','food',4620],[3,'Running shoes','shopping',8900],[4,'Lab printing','study',1240],[4,'To savings','savings',10000],
  [5,'Dinner with friends','food',2780],[5,'Shoe laces and socks','shopping',2190],[6,'Cinema ticket','fun',1800],[7,'Groceries','food',3890],[8,'Ride home','transport',1400],
  [9,'Reference book','study',5200],[10,'Lunch at the cafe','food',1350],[11,'Badminton court','fun',1500],[13,'Groceries','food',5140],[14,'Bus tickets','transport',3600],
  [15,'Dinner','food',2460],[16,'Lunch','food',1100],[17,'Groceries','food',4370],[17,'Ride to campus','transport',900],[19,'Board game cafe','fun',2600],
  [20,'Roti canai','food',540],[21,'Groceries','food',4180],[22,'To savings','savings',5000],[23,'Printing','study',980],[24,'Dinner','food',2230],
  [25,'Music subscription','fun',1790],[26,'Groceries','food',3860],[28,'Ride home','transport',1450],[30,'Lunch','food',980],
];

export function makeSample(now) {
  const m = monthOf(now), a = shiftMonth(m, -2), b = shiftMonth(m, -1);
  const tx = [];
  let seq = 1;
  for (const [month, list, last] of [[a, TWO_AGO, 31], [b, LAST, 31], [m, NOW, dayOf(now)]]) {
    list.forEach(([day, what, env, sen], i) => {
      if (day > Math.min(last, daysIn(month))) return;
      const at = `${month}-${two(day)}T${two(8 + (i * 5) % 13)}:${two((i * 17) % 60)}`;
      tx.push({ id: `s${seq}`, seq: seq++, type: env === 'in' ? 'in' : 'out', env: env === 'in' ? null : env, what, sen, at: at > now ? now : at });
    });
  }
  return {
    version: 1, name: 'Sample student', opening: 15000, start: a, seq, sampleOf: m, touched: false, envelopes: structuredClone(STARTERS),
    plans: {
      [a]: plan(42000, 12000, 8000, 4500, 7000, 8000, 35000),
      [b]: plan(42000, 12000, 9000, 4500, 10000, 9000, 35000),
      [m]: plan(43000, 12000, 10000, 4500, 11000, 10000, 20000),
    },
    tx,
  };
}
