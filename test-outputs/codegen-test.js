// Test 14 (usage meter): code generation, experiment-only. Tiny turn-based resource sim.
// Not part of any game.

const RESOURCES = ["energy", "minerals", "food", "research"];

function makeEmpire(name, seed) {
  return {
    name,
    rng: mulberry32(seed),
    stock: { energy: 50, minerals: 50, food: 50, research: 0 },
    planets: [makePlanet("Capital", 3)],
    techs: [],
    turn: 0,
    log: [],
  };
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlanet(name, size) {
  return { name, size, pops: 1, buildings: [], happiness: 60 };
}

const BUILDINGS = {
  generator: { cost: { minerals: 30 }, yield: { energy: 4 } },
  mine: { cost: { minerals: 20, energy: 10 }, yield: { minerals: 4 } },
  farm: { cost: { minerals: 20 }, yield: { food: 4 } },
  lab: { cost: { minerals: 40, energy: 20 }, yield: { research: 3 } },
};

const TECHS = [
  { id: "fusion", cost: 40, effect: { energy: 1.2 } },
  { id: "deepmining", cost: 50, effect: { minerals: 1.2 } },
  { id: "hydroponics", cost: 45, effect: { food: 1.25 } },
  { id: "colonyships", cost: 80, effect: { unlockColony: true } },
];

function canAfford(stock, cost) {
  return Object.entries(cost).every(([k, v]) => (stock[k] || 0) >= v);
}

function pay(stock, cost) {
  for (const [k, v] of Object.entries(cost)) stock[k] -= v;
}

function multiplier(empire, res) {
  let m = 1;
  for (const id of empire.techs) {
    const t = TECHS.find((x) => x.id === id);
    if (t && t.effect[res]) m *= t.effect[res];
  }
  return m;
}

function produce(empire) {
  const gain = { energy: 0, minerals: 0, food: 0, research: 0 };
  for (const p of empire.planets) {
    gain.energy += p.pops;
    gain.food += p.pops;
    for (const b of p.buildings) {
      for (const [k, v] of Object.entries(BUILDINGS[b].yield)) gain[k] += v;
    }
    const mood = p.happiness >= 50 ? 1 : 0.75;
    for (const k of RESOURCES) gain[k] *= mood;
  }
  for (const k of RESOURCES) {
    gain[k] = Math.round(gain[k] * multiplier(empire, k) * 10) / 10;
    empire.stock[k] += gain[k];
  }
  return gain;
}

function upkeep(empire) {
  let pops = 0;
  for (const p of empire.planets) pops += p.pops;
  empire.stock.food -= pops * 2;
  empire.stock.energy -= empire.planets.reduce((s, p) => s + p.buildings.length, 0);
  if (empire.stock.food < 0) {
    for (const p of empire.planets) p.happiness = Math.max(0, p.happiness - 10);
    empire.log.push(`T${empire.turn}: famine`);
    empire.stock.food = 0;
  }
  if (empire.stock.energy < 0) {
    empire.log.push(`T${empire.turn}: blackout`);
    empire.stock.energy = 0;
  }
}

function grow(empire) {
  for (const p of empire.planets) {
    if (p.pops < p.size * 2 && empire.stock.food > 20 && empire.rng() < 0.3) {
      p.pops += 1;
      empire.log.push(`T${empire.turn}: ${p.name} grew to ${p.pops}`);
    }
  }
}

function chooseBuilding(empire) {
  const s = empire.stock;
  if (s.food < 30) return "farm";
  if (s.energy < 30) return "generator";
  if (s.minerals < 40) return "mine";
  return "lab";
}

function build(empire) {
  for (const p of empire.planets) {
    if (p.buildings.length >= p.size) continue;
    const pick = chooseBuilding(empire);
    const cost = BUILDINGS[pick].cost;
    if (canAfford(empire.stock, cost)) {
      pay(empire.stock, cost);
      p.buildings.push(pick);
      empire.log.push(`T${empire.turn}: built ${pick} on ${p.name}`);
      return;
    }
  }
}

function research(empire) {
  const next = TECHS.find((t) => !empire.techs.includes(t.id));
  if (next && empire.stock.research >= next.cost) {
    empire.stock.research -= next.cost;
    empire.techs.push(next.id);
    empire.log.push(`T${empire.turn}: researched ${next.id}`);
  }
}

function colonize(empire) {
  if (!empire.techs.includes("colonyships")) return;
  const cost = { minerals: 80, food: 40 };
  if (empire.planets.length < 5 && canAfford(empire.stock, cost)) {
    pay(empire.stock, cost);
    const size = 2 + Math.floor(empire.rng() * 3);
    const name = `Colony ${empire.planets.length}`;
    empire.planets.push(makePlanet(name, size));
    empire.log.push(`T${empire.turn}: founded ${name} (size ${size})`);
  }
}

function events(empire) {
  const r = empire.rng();
  if (r < 0.05) {
    empire.stock.minerals += 30;
    empire.log.push(`T${empire.turn}: asteroid strike, +30 minerals`);
  } else if (r < 0.08) {
    const p = empire.planets[Math.floor(empire.rng() * empire.planets.length)];
    p.happiness = Math.max(0, p.happiness - 20);
    empire.log.push(`T${empire.turn}: unrest on ${p.name}`);
  } else if (r < 0.12) {
    for (const p of empire.planets) p.happiness = Math.min(100, p.happiness + 10);
    empire.log.push(`T${empire.turn}: festival`);
  }
}

function step(empire) {
  empire.turn += 1;
  produce(empire);
  upkeep(empire);
  grow(empire);
  build(empire);
  research(empire);
  colonize(empire);
  events(empire);
}

function score(empire) {
  const pops = empire.planets.reduce((s, p) => s + p.pops, 0);
  return pops * 10 + empire.techs.length * 25 + empire.planets.length * 15;
}

function run(turns, seed) {
  const e = makeEmpire("Test Empire", seed);
  for (let i = 0; i < turns; i++) step(e);
  return { score: score(e), planets: e.planets.length, techs: e.techs, stock: e.stock, events: e.log.length };
}

if (typeof module !== "undefined" && require.main === module) {
  const results = [];
  for (let seed = 1; seed <= 20; seed++) results.push(run(100, seed));
  const avg = results.reduce((s, r) => s + r.score, 0) / results.length;
  console.log(`20 runs x 100 turns: avg score ${avg.toFixed(1)}`);
  console.log(`planets: ${results.map((r) => r.planets).join(",")}`);
}

module.exports = { run, makeEmpire, step, score };
