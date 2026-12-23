/* ============================================================
   MON CARNET DE RECETTES — Système de logs Gemini
   Monitor les requêtes et réponses de l'API Gemini
   ============================================================ */

const LOGGER_KEY = 'carnet_gemini_logs';
const MAX_LOGS = 50; // nombre de logs conservés en localStorage

let debugMode = false;
let logPanelEl = null;

/**
 * Ajoute une entrée de log
 * @param {string} type - 'request' | 'response' | 'error' | 'info'
 * @param {object} data - données à logger
 */
function addLog(type, data) {
  const entry = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    type,
    data
  };

  // 1. Console avec couleur selon le type
  const styles = {
    request: 'color: #2563eb; font-weight: bold;',
    response: 'color: #059669; font-weight: bold;',
    error: 'color: #dc2626; font-weight: bold;',
    info: 'color: #6b7280;'
  };
  console.log(
    `%c[Gemini ${type.toUpperCase()}] %c${entry.timestamp}`,
    styles[type] || styles.info,
    'color: #9ca3af;'
  );
  console.log(data);

  // 2. Stocker en localStorage
  try {
    let logs = JSON.parse(localStorage.getItem(LOGGER_KEY) || '[]');
    logs.push(entry);
    if (logs.length > MAX_LOGS) logs = logs.slice(-MAX_LOGS);
    localStorage.setItem(LOGGER_KEY, JSON.stringify(logs));
  } catch (e) {
    console.warn('[Logger] Impossible de stocker en localStorage:', e);
  }

  // 3. Afficher dans le panneau UI si activé
  if (debugMode && logPanelEl) {
    renderLogPanel();
  }
}

/**
 * Récupère tous les logs stockés
 */
function getLogs() {
  try {
    return JSON.parse(localStorage.getItem(LOGGER_KEY) || '[]');
  } catch (e) {
    return [];
  }
}

/**
 * Vide les logs
 */
function clearLogs() {
  localStorage.removeItem(LOGGER_KEY);
  if (debugMode && logPanelEl) {
    renderLogPanel();
  }
}

/**
 * Active/désactive le mode debug (affiche le panneau de logs)
 */
function setDebugMode(enabled) {
  debugMode = enabled;
  if (!logPanelEl) {
    logPanelEl = document.getElementById('gemini-log-panel');
  }
  if (logPanelEl) {
    logPanelEl.style.display = enabled ? 'block' : 'none';
    if (enabled) renderLogPanel();
  }
}

/**
 * Rend le panneau de logs dans l'UI
 */
function renderLogPanel() {
  if (!logPanelEl) return;
  const logs = getLogs();
  logPanelEl.innerHTML = '';

  if (logs.length === 0) {
    logPanelEl.innerHTML = '<div class="log-empty">Aucun log Gemini pour le moment.</div>';
    return;
  }

  const html = logs.map(entry => {
    const typeClass = 'log-entry-' + entry.type;
    const dataStr = typeof entry.data === 'string'
      ? entry.data
      : JSON.stringify(entry.data, null, 2);
    const truncated = dataStr.length > 300 ? dataStr.substring(0, 300) + '…' : dataStr;
    return `
      <div class="log-entry ${typeClass}">
        <div class="log-meta">
          <span class="log-time">${new Date(entry.timestamp).toLocaleTimeString('fr-FR')}</span>
          <span class="log-type">${entry.type}</span>
        </div>
        <div class="log-content">${escapeHtml(truncated)}</div>
      </div>
    `;
  }).join('');

  logPanelEl.innerHTML = '<div class="log-header"><strong>🔍 Logs Gemini</strong> <button class="btn-log-clear" id="btn-log-clear">Vider</button></div>' + html;

  const btnClear = logPanelEl.querySelector('#btn-log-clear');
  if (btnClear) btnClear.addEventListener('click', () => {
    clearLogs();
    renderLogPanel();
  });
}

/**
 * Échappement HTML pour l'affichage des logs
 */
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Initialise le système de logs
 * Crée le panneau UI s'il n'existe pas
 */
function initLogger() {
  // Crée le panneau de logs s'il n'existe pas déjà
  if (!document.getElementById('gemini-log-panel')) {
    const panel = document.createElement('div');
    panel.id = 'gemini-log-panel';
    panel.className = 'gemini-log-panel';
    panel.style.display = 'none';
    document.body.appendChild(panel);
    logPanelEl = panel;
  } else {
    logPanelEl = document.getElementById('gemini-log-panel');
  }

  // Bouton toggle debug (caché par défaut, accessible via clic sur le logo 3 fois)
  let clickCount = 0;
  const logo = document.querySelector('.logo');
  if (logo) {
    logo.addEventListener('click', () => {
      clickCount++;
      if (clickCount >= 3) {
        clickCount = 0;
        setDebugMode(!debugMode);
        showMessage(debugMode ? 'Mode debug activé (logs Gemini)' : 'Mode debug désactivé', 'info');
      }
    });
  }

  // Charge les logs existants si debug déjà actif
  if (debugMode) renderLogPanel();
}

// Expose globalement pour debug console
window.__carnetLogs = { addLog, getLogs, clearLogs, setDebugMode, renderLogPanel };
