const ALARM_NAME = "check_tabs_memory";
const CRITICAL_RAM_MB = 600; // Limite crítico de RAM livre
const DEFAULT_WHITELIST = ["docs.google.com", "meet.google.com"];

// Inicializa o alarme e a whitelist padrão ao instalar
chrome.runtime.onInstalled.addListener(async () => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  const { whitelist } = await chrome.storage.local.get("whitelist");
  if (!whitelist) {
    await chrome.storage.local.set({ whitelist: DEFAULT_WHITELIST });
  }
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
});

// Atualiza o timestamp sempre que uma aba for acessada
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const { tabTimestamps = {} } = await chrome.storage.session.get("tabTimestamps");
  tabTimestamps[tabId] = Date.now();
  await chrome.storage.session.set({ tabTimestamps });
});

// Remove o registro quando a aba é fechada
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { tabTimestamps = {} } = await chrome.storage.session.get("tabTimestamps");
  delete tabTimestamps[tabId];
  await chrome.storage.session.set({ tabTimestamps });
  await chrome.storage.session.remove(`liteCss_${tabId}`);
});

// Verifica a memória e descarta abas ociosas
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  const memInfo = await chrome.system.memory.getInfo();
  const availableMB = memInfo.availableCapacity / (1024 * 1024);

  // Se a RAM livre estiver baixa, descarta após 3 minutos; caso contrário, 15 minutos
  const idleLimitMs = (availableMB < CRITICAL_RAM_MB ? 3 : 15) * 60 * 1000;
  const now = Date.now();

  const { tabTimestamps = {} } = await chrome.storage.session.get("tabTimestamps");
  const { whitelist = DEFAULT_WHITELIST } = await chrome.storage.local.get("whitelist");
  const tabs = await chrome.tabs.query({ discarded: false, active: false });

  for (const tab of tabs) {
    if (tab.pinned || tab.audible || !tab.url || tab.url.startsWith("chrome://")) continue;

    const isWhitelisted = whitelist.some((domain) => tab.url.includes(domain));
    if (isWhitelisted) continue;

    const lastActive = tabTimestamps[tab.id] || now;
    if (!tabTimestamps[tab.id]) {
      tabTimestamps[tab.id] = now;
      continue;
    }

    if (now - lastActive > idleLimitMs) {
      try {
        await chrome.tabs.discard(tab.id);
      } catch (err) {
        // Ignora abas protegidas pelo navegador
      }
    }
  }
});

// Bloqueia autoplay de vídeos e mídia em abas carregadas em segundo plano
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "loading" || tab.active) return;
  if (!tab.url || !tab.url.startsWith("http")) return;

  const { whitelist = DEFAULT_WHITELIST } = await chrome.storage.local.get("whitelist");
  if (whitelist.some((domain) => tab.url.includes(domain))) return;

  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: "MAIN",
      func: () => {
        const originalPlay = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function (...args) {
          if (navigator.userActivation && navigator.userActivation.isActive) {
            return originalPlay.apply(this, args);
          }
          this.pause();
          return Promise.reject(new DOMException("Autoplay bloqueado pelo Pler", "NotAllowedError"));
        };
      }
    });
  } catch (err) {
    // Ignora páginas restritas ou abas fechadas
  }
});