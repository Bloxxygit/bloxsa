const STORAGE_KEY = "pixel_gacha_uptie_save_v6";

const UPTIE_COST = {
  "0": { 2: 20, 3: 40, 4: 70 },
  "00": { 2: 40, 3: 80, 4: 120 },
  "000": { 2: 80, 3: 160, 4: 240 },
};

const THREAD_GAIN = { "0": 5, "00": 12, "000": 25 };
const DEFAULT_PULL_COST = { single: 130, ten: 1300 };

const state = {
  manifest: null,
  pulls: 0,
  thread: 0,
  lunacy: 1300,
  collection: {},
  cantoProgress: {},
  selectedIdentityId: null,
  combat: null,
  player: { poise: { potency: 0, count: 0 } },
  screen: "menu",
};

const canvas = document.getElementById("viewport");
const ctx = canvas.getContext("2d");
const logNode = document.getElementById("log");

const dom = {
  mainMenu: document.getElementById("mainMenu"),
  gameApp: document.getElementById("gameApp"),
  storyOverlay: document.getElementById("storyOverlay"),
  storyTitle: document.getElementById("storyTitle"),
  storyPortrait: document.getElementById("storyPortrait"),
  storySpeaker: document.getElementById("storySpeaker"),
  storyText: document.getElementById("storyText"),
};

const ui = {
  startGame: document.getElementById("btnStartGame"),
  openStoryTheater: document.getElementById("btnOpenStoryTheater"),
  menuSettings: document.getElementById("btnMenuSettings"),
  closeStory: document.getElementById("btnCloseStory"),
  backToMenu: document.getElementById("btnBackToMenu"),

  pull: document.getElementById("btnPull"),
  pull10: document.getElementById("btnPull10"),
  battle: document.getElementById("btnBattle"),
  claimLunacy: document.getElementById("btnClaimLunacy"),
  nextIdentity: document.getElementById("btnNextIdentity"),
  uptie: document.getElementById("btnUptie"),
  playStory: document.getElementById("btnPlayStory"),
  nextCantoNode: document.getElementById("btnNextCantoNode"),
  startCombat: document.getElementById("btnStartCombat"),
  attack: document.getElementById("btnAttack"),
  endTurn: document.getElementById("btnEndTurn"),
  burstTremor: document.getElementById("btnBurstTremor"),
  addBurn: document.getElementById("btnAddBurn"),
  addBleed: document.getElementById("btnAddBleed"),
  addRupture: document.getElementById("btnAddRupture"),
  addSinking: document.getElementById("btnAddSinking"),
  addTremor: document.getElementById("btnAddTremor"),
  addPoise: document.getElementById("btnAddPoise"),
  reset: document.getElementById("btnReset"),
};

init().catch((error) => {
  appendLog(`Startup error: ${error.message}`);
  console.error(error);
});

async function init() {
  state.manifest = await loadManifest();
  validateManifest();
  restoreSave();
  ensureCollectionDefaults();
  ensureCantoDefaults();
  wireButtons();
  syncScreen();
  render();
  appendLog("Ready. Main menu + story portrait dialogue are now in place.");
}

function syncScreen() {
  const inMenu = state.screen === "menu";
  dom.mainMenu.classList.toggle("hidden", !inMenu);
  dom.gameApp.classList.toggle("hidden", inMenu);
}

async function loadManifest() {
  const fallback = await fetch("./src/assetManifest.example.json").then((r) => r.json());
  try {
    const custom = await fetch("./src/assetManifest.json");
    if (custom.ok) return await custom.json();
  } catch {
    // fallback usage is expected on first run
  }
  return fallback;
}

function validateManifest() {
  const mains = state.manifest.mainCharacters || [];
  const identities = state.manifest.identities || [];
  if (mains.length !== 10) appendLog(`Manifest warning: expected 10 main characters, got ${mains.length}.`);

  const mainSet = new Set(mains.map((m) => m.id));
  for (const identity of identities) {
    if (!mainSet.has(identity.mainCharacterId)) appendLog(`Manifest warning: ${identity.id} has unknown mainCharacterId.`);
  }
}

function ensureCollectionDefaults() {
  for (const identity of state.manifest.identities || []) {
    if (!state.collection[identity.id]) state.collection[identity.id] = { copies: 0, uptieLevel: 1, storyPlayed: false };
  }
  state.selectedIdentityId ||= state.manifest.identities?.[0]?.id ?? null;
}

function ensureCantoDefaults() {
  for (const main of state.manifest.mainCharacters || []) {
    if (!state.cantoProgress[main.id]) state.cantoProgress[main.id] = { nodeIndex: 0, completed: false };
  }
}

function wireButtons() {
  ui.startGame.addEventListener("click", () => {
    state.screen = "game";
    syncScreen();
    save();
  });
  ui.backToMenu.addEventListener("click", () => {
    state.screen = "menu";
    syncScreen();
    save();
  });
  ui.openStoryTheater.addEventListener("click", () => openStoryNode({ text: "Story Theater placeholder. Add cutscene selection here." }, "Narrator"));
  ui.menuSettings.addEventListener("click", () => appendLog("Settings menu placeholder."));
  ui.closeStory.addEventListener("click", closeStoryOverlay);

  ui.pull.addEventListener("click", () => runPulls(1));
  ui.pull10.addEventListener("click", () => runPulls(10));
  ui.battle.addEventListener("click", simulateBattleReward);
  ui.claimLunacy.addEventListener("click", claimLunacyReward);
  ui.nextIdentity.addEventListener("click", selectNextIdentity);
  ui.uptie.addEventListener("click", uptieSelectedIdentity);
  ui.playStory.addEventListener("click", playUptieStory);
  ui.nextCantoNode.addEventListener("click", playNextCantoNode);

  ui.startCombat.addEventListener("click", startCombatTest);
  ui.attack.addEventListener("click", () => playerAttack(3));
  ui.endTurn.addEventListener("click", endTurn);
  ui.burstTremor.addEventListener("click", burstTremor);
  ui.addBurn.addEventListener("click", () => addEnemyStatus("burn", 4, 3));
  ui.addBleed.addEventListener("click", () => addEnemyStatus("bleed", 3, 6));
  ui.addRupture.addEventListener("click", () => addEnemyStatus("rupture", 2, 5));
  ui.addSinking.addEventListener("click", () => addEnemyStatus("sinking", 3, 4));
  ui.addTremor.addEventListener("click", () => addEnemyStatus("tremor", 10, 3));
  ui.addPoise.addEventListener("click", () => addPoise(2, 3));

  ui.reset.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });
}

function runPulls(count) {
  const cost = count === 10 ? pullCosts().ten : pullCosts().single;
  if (state.lunacy < cost) return appendLog(`Not enough Lunacy. Need ${cost}.`);
  state.lunacy -= cost;

  let lastIdentity = null;
  for (let i = 0; i < count; i += 1) {
    const identity = weightedPick(state.manifest.identities || []);
    if (!identity) break;
    state.collection[identity.id].copies += 1;
    state.thread += THREAD_GAIN[identity.tier] ?? 0;
    state.pulls += 1;
    lastIdentity = identity;
  }

  appendLog(`Pulled ${count}. Lunacy ${state.lunacy}, Thread ${state.thread}.`);
  save();
  render(lastIdentity);
}

function pullCosts() {
  return state.manifest.pullCosts || DEFAULT_PULL_COST;
}

function weightedPick(items) {
  if (!items.length) return null;
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

function simulateBattleReward() {
  const gained = randomInt(40, 120);
  state.lunacy += gained;
  appendLog(`Battle reward +${gained} Lunacy.`);
  save();
  render();
}

function claimLunacyReward() {
  state.lunacy += 60;
  appendLog("Claimed reward +60 Lunacy.");
  save();
  render();
}

function selectNextIdentity() {
  const ids = (state.manifest.identities || []).map((i) => i.id);
  if (!ids.length) return;
  const idx = ids.indexOf(state.selectedIdentityId);
  state.selectedIdentityId = ids[(idx + 1) % ids.length];
  appendLog(`Selected ${getSelectedIdentity().name}.`);
  save();
  render();
}

function uptieSelectedIdentity() {
  const identity = getSelectedIdentity();
  if (!identity) return;

  const entry = state.collection[identity.id];
  const nextLevel = entry.uptieLevel + 1;
  const cost = UPTIE_COST[identity.tier]?.[nextLevel];
  if (!cost) return appendLog("Already max uptie.");
  if (state.thread < cost) return appendLog(`Need ${cost} Thread.`);

  state.thread -= cost;
  entry.uptieLevel = nextLevel;
  appendLog(`${identity.name} uptied to ${roman(nextLevel)}.`);
  save();
  render(identity);
}

function playUptieStory() {
  const identity = getSelectedIdentity();
  if (!identity) return;
  const entry = state.collection[identity.id];
  if (entry.uptieLevel < 3) return appendLog("Uptie III required.");

  openStoryNode({ text: identity.uptieStory }, identity.name);
  if (identity.tier === "000") {
    appendLog(`[Uptie Combat] ${identity.combatEncounter || "Encounter triggered."}`);
    state.lunacy += 100;
  }

  entry.storyPlayed = true;
  save();
  render(identity);
}

function playNextCantoNode() {
  const identity = getSelectedIdentity();
  if (!identity) return;

  const mainId = identity.mainCharacterId;
  const canto = state.manifest.cantos?.[mainId];
  if (!canto?.nodes?.length) return appendLog("No canto nodes.");

  const progress = state.cantoProgress[mainId] || { nodeIndex: 0, completed: false };
  if (progress.completed) return appendLog(`${canto.title} completed.`);

  const node = canto.nodes[progress.nodeIndex];
  if (!node) {
    progress.completed = true;
  } else if (node.type === "story") {
    openStoryNode(node, getMainCharacterName(mainId));
  } else if (node.type === "combat") {
    appendLog(`[Canto Combat] ${node.text}`);
    startCombatTest(node.lunacyReward || 70, node.threadReward || 15);
  }

  progress.nodeIndex += 1;
  if (progress.nodeIndex >= canto.nodes.length) progress.completed = true;
  state.cantoProgress[mainId] = progress;

  save();
  render();
}

function openStoryNode(node, speakerName) {
  const speaker = speakerName || "Narrator";
  dom.storyTitle.textContent = "Story Node";
  dom.storySpeaker.textContent = speaker;
  dom.storyText.textContent = node.text || "...";
  dom.storyPortrait.textContent = (speaker[0] || "?").toUpperCase();
  dom.storyOverlay.style.display = "grid";
}

function closeStoryOverlay() {
  dom.storyOverlay.style.display = "none";
}

function startCombatTest(victoryLunacy = 70, victoryThread = 15) {
  state.combat = {
    turn: 1,
    enemy: {
      maxHp: 180,
      hp: 180,
      sp: 30,
      staggerThreshold: 90,
      staggeredTurns: 0,
      statuses: {
        burn: { potency: 0, count: 0 },
        bleed: { potency: 0, count: 0 },
        rupture: { potency: 0, count: 0 },
        sinking: { potency: 0, count: 0 },
        tremor: { potency: 0, count: 0 },
      },
    },
    rewards: { lunacy: Number(victoryLunacy), thread: Number(victoryThread) },
  };
  appendLog("Combat started.");
  save();
  render();
}

function addEnemyStatus(name, potency, count) {
  if (!state.combat) return appendLog("Start combat first.");
  const status = state.combat.enemy.statuses[name];
  status.potency += potency;
  status.count += count;
  appendLog(`Applied ${name} ${potency}/${count}.`);
  save();
  render();
}

function addPoise(potency, count) {
  state.player.poise.potency += potency;
  state.player.poise.count += count;
  appendLog(`Poise +${potency}/${count}.`);
  save();
  render();
}

function playerAttack(coins) {
  if (!state.combat) return appendLog("Start combat first.");
  const enemy = state.combat.enemy;

  for (let i = 0; i < coins; i += 1) {
    triggerBleedCoinFlip(enemy);

    let dmg = randomInt(8, 14);
    if (tryCrit()) dmg = Math.floor(dmg * 1.5);
    dealEnemyHpDamage(dmg, "Hit");

    triggerRuptureOnHit(enemy);
    triggerSinkingOnHit(enemy);
    if (enemy.hp <= 0) break;
  }

  checkCombatVictory();
  save();
  render();
}

function tryCrit() {
  const poise = state.player.poise;
  if (poise.count <= 0 || poise.potency <= 0) return false;
  const critChance = Math.min(0.95, poise.potency * 0.05);
  const crit = Math.random() < critChance;
  if (crit) poise.count = Math.max(0, poise.count - 1);
  return crit;
}

function triggerBleedCoinFlip(enemy) {
  const bleed = enemy.statuses.bleed;
  if (bleed.count > 0 && bleed.potency > 0) {
    dealEnemyHpDamage(bleed.potency, "Bleed");
    bleed.count -= 1;
  }
}

function triggerRuptureOnHit(enemy) {
  const rupture = enemy.statuses.rupture;
  if (rupture.count > 0 && rupture.potency > 0) {
    dealEnemyHpDamage(rupture.potency, "Rupture");
    rupture.count -= 1;
  }
}

function triggerSinkingOnHit(enemy) {
  const sinking = enemy.statuses.sinking;
  if (sinking.count > 0 && sinking.potency > 0) {
    enemy.sp = Math.max(0, enemy.sp - sinking.potency);
    appendLog(`Sinking -${sinking.potency} SP.`);
    sinking.count -= 1;
  }
}

function burstTremor() {
  if (!state.combat) return appendLog("Start combat first.");
  const tremor = state.combat.enemy.statuses.tremor;
  if (tremor.potency <= 0) return appendLog("No Tremor potency.");

  state.combat.enemy.staggerThreshold = Math.max(0, state.combat.enemy.staggerThreshold - tremor.potency);
  appendLog(`Tremor Burst: stagger threshold reduced by ${tremor.potency}.`);
  checkStagger();
  save();
  render();
}

function endTurn() {
  if (!state.combat) return appendLog("Start combat first.");
  const enemy = state.combat.enemy;

  if (enemy.statuses.burn.count > 0 && enemy.statuses.burn.potency > 0) {
    dealEnemyHpDamage(enemy.statuses.burn.potency, "Burn");
    enemy.statuses.burn.count -= 1;
  }

  if (enemy.statuses.tremor.count > 0) enemy.statuses.tremor.count -= 1;
  if (state.player.poise.count > 0) state.player.poise.count -= 1;

  if (enemy.staggeredTurns > 0) {
    enemy.staggeredTurns -= 1;
    appendLog(`Enemy staggered; cannot act (${enemy.staggeredTurns} turns left).`);
  } else {
    appendLog("Enemy acts (placeholder).");
  }

  state.combat.turn += 1;
  checkCombatVictory();
  save();
  render();
}

function dealEnemyHpDamage(amount, source) {
  if (!state.combat) return;
  const enemy = state.combat.enemy;
  enemy.hp = Math.max(0, enemy.hp - amount);
  appendLog(`${source}: ${amount} damage.`);
  checkStagger();
}

function checkStagger() {
  if (!state.combat) return;
  const enemy = state.combat.enemy;
  if (enemy.hp > 0 && enemy.hp <= enemy.staggerThreshold && enemy.staggeredTurns === 0) {
    enemy.staggeredTurns = 3;
    appendLog("Enemy staggered for 3 turns.");
  }
}

function checkCombatVictory() {
  if (!state.combat || state.combat.enemy.hp > 0) return;
  state.lunacy += state.combat.rewards.lunacy;
  state.thread += state.combat.rewards.thread;
  appendLog(`Enemy defeated. +${state.combat.rewards.lunacy} Lunacy, +${state.combat.rewards.thread} Thread.`);
  state.combat = null;
}

function getSelectedIdentity() {
  return (state.manifest.identities || []).find((i) => i.id === state.selectedIdentityId) ?? null;
}

function getMainCharacterName(mainCharacterId) {
  return (state.manifest.mainCharacters || []).find((m) => m.id === mainCharacterId)?.name ?? "Unknown";
}

function getCurrentCantoStatus() {
  const identity = getSelectedIdentity();
  if (!identity) return "-";
  const canto = state.manifest.cantos?.[identity.mainCharacterId];
  if (!canto) return "No canto";
  const p = state.cantoProgress[identity.mainCharacterId] || { nodeIndex: 0, completed: false };
  return p.completed ? `${canto.title}: complete` : `${canto.title}: node ${p.nodeIndex + 1}/${canto.nodes.length}`;
}

function combatSummary() {
  if (!state.combat) return "No active combat";
  const e = state.combat.enemy;
  const s = e.statuses;
  return `HP ${e.hp}/${e.maxHp} | Stagger ${e.staggerThreshold} | Staggered ${e.staggeredTurns} | Burn ${s.burn.potency}/${s.burn.count} | Bleed ${s.bleed.potency}/${s.bleed.count} | Rupture ${s.rupture.potency}/${s.rupture.count} | Sinking ${s.sinking.potency}/${s.sinking.count} | Tremor ${s.tremor.potency}/${s.tremor.count}`;
}

function render(lastPulled) {
  const identity = getSelectedIdentity();
  const entry = identity ? state.collection[identity.id] : null;

  ctx.fillStyle = "#101322";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  label(10, 22, `Lunacy: ${state.lunacy}`);
  label(10, 42, `Thread: ${state.thread}`);
  label(10, 62, `Pulls: ${state.pulls}`);
  label(10, 82, `Selected: ${identity?.name ?? "none"}`);
  label(10, 102, `Uptie: ${roman(entry?.uptieLevel ?? 1)} | Canto: ${getCurrentCantoStatus()}`);
  if (lastPulled) label(10, 122, `Last pull: ${lastPulled.name}`);

  label(10, 160, `Combat: ${combatSummary().slice(0, 95)}`);
  label(10, 180, combatSummary().slice(95));
  label(10, 206, `Poise: ${state.player.poise.potency}/${state.player.poise.count}`);

  ctx.fillStyle = "#1f2a59";
  ctx.fillRect(408, 50, 222, 260);
  label(416, 82, "Portrait Placeholder");
  if (identity) {
    label(416, 106, identity.name);
    label(416, 126, identity.universe || "-");
    label(416, 146, identity.sprite || "No sprite");
  }
}

function label(x, y, text) {
  ctx.font = "13px monospace";
  ctx.fillStyle = "#d8e0ff";
  ctx.fillText(text, x, y);
}

function roman(level) {
  return ({ 1: "I", 2: "II", 3: "III", 4: "IV" }[level] || String(level));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function save() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      pulls: state.pulls,
      thread: state.thread,
      lunacy: state.lunacy,
      collection: state.collection,
      cantoProgress: state.cantoProgress,
      selectedIdentityId: state.selectedIdentityId,
      combat: state.combat,
      player: state.player,
      screen: state.screen,
    })
  );
}

function restoreSave() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    state.pulls = Number(parsed.pulls || 0);
    state.thread = Number(parsed.thread || 0);
    state.lunacy = Number(parsed.lunacy || 1300);
    state.collection = parsed.collection || {};
    state.cantoProgress = parsed.cantoProgress || {};
    state.selectedIdentityId = parsed.selectedIdentityId || null;
    state.combat = parsed.combat || null;
    state.player = parsed.player || state.player;
    state.screen = parsed.screen || "menu";
  } catch {
    appendLog("Save restore failed.");
  }
}

function appendLog(message) {
  const line = document.createElement("div");
  line.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
  logNode.prepend(line);
}
