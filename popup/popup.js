const DEFAULT_WHITELIST = ["docs.google.com", "meet.google.com"];
const LITE_CSS = `
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
    box-shadow: none !important;
    text-shadow: none !important;
    backdrop-filter: none !important;
  }
`;

document.addEventListener("DOMContentLoaded", async () => {
  // 1. Exibe RAM livre
  const mem = await chrome.system.memory.getInfo();
  const freeGB = (mem.availableCapacity / (1024 ** 3)).toFixed(2);
  const totalGB = (mem.capacity / (1024 ** 3)).toFixed(1);
  document.getElementById("ram-status").textContent = `RAM Livre: ${freeGB} GB de ${totalGB} GB`;

  const { whitelist = DEFAULT_WHITELIST } = await chrome.storage.local.get("whitelist");

  // 2. Botão de limpeza imediata (agora respeita a whitelist)
  document.getElementById("discard-now").addEventListener("click", async () => {
    const tabs = await chrome.tabs.query({ active: false, discarded: false, pinned: false, audible: false });
    for (const tab of tabs) {
      if (!tab.url || tab.url.startsWith("chrome://")) continue;
      if (whitelist.some((domain) => tab.url.includes(domain))) continue;

      try {
        await chrome.tabs.discard(tab.id);
      } catch {}
    }
    window.close();
  });

  const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isHttp = currentTab?.url?.startsWith("http");

  // 3. Modo Lite CSS (desativa animações e sombras pesadas na aba atual)
  const btnLiteCss = document.getElementById("toggle-lite-css");
  if (isHttp) {
    const key = `liteCss_${currentTab.id}`;
    const state = await chrome.storage.session.get(key);
    let isLite = Boolean(state[key]);

    btnLiteCss.textContent = isLite ? "Desativar Lite CSS" : "Ativar Modo Lite CSS";

    btnLiteCss.addEventListener("click", async () => {
      if (!isLite) {
        await chrome.scripting.insertCSS({ target: { tabId: currentTab.id }, css: LITE_CSS });
        await chrome.storage.session.set({ [key]: true });
      } else {
        await chrome.scripting.removeCSS({ target: { tabId: currentTab.id }, css: LITE_CSS });
        await chrome.storage.session.remove(key);
      }
      window.close();
    });
  } else {
    btnLiteCss.disabled = true;
  }

  // 4. Whitelist do domínio atual
  const btnWhitelist = document.getElementById("toggle-whitelist");
  if (isHttp) {
    const domain = new URL(currentTab.url).hostname;
    const isProtected = whitelist.includes(domain);

    btnWhitelist.textContent = isProtected ? `Remover ${domain}` : `Proteger ${domain}`;

    btnWhitelist.addEventListener("click", async () => {
      const updated = isProtected
        ? whitelist.filter((d) => d !== domain)
        : [...whitelist, domain];
      await chrome.storage.local.set({ whitelist: updated });
      window.close();
    });
  } else {
    btnWhitelist.disabled = true;
  }
});