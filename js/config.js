// Configuration Gemini — injectée depuis .env
// ⚠️ Ce fichier contient une clé API. Ne le publiez pas sur un dépôt public.
window.GEMINI_CONFIG = {
  apiKey: 'AQ.Ab8RN6JO7ODjguL_Rq0gA7D5hLVCZMm3SGzUd34et90eypD8fA',
  model: 'gemini-flash-latest',
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
};

// Configuration API Backend — À CONFIGURER selon votre tunnel
// Si votre backend tourne en local et est exposé via ngrok/cloudflared,
// mettez l'URL publique ici (ex: 'https://abc123.ngrok.io')
// Laissez vide pour utiliser des appels relatifs (développement local uniquement)
window.API_CONFIG = {
  apiBaseUrl: 'https://dash.cloudflare.com/3a6bd66215218cc471793d822464af8f/tunnels/265a5140-af38-46a5-93f8-a4863369a79f/api', // Ex: 'https://votre-tunnel.ngrok.io' ou 'https://recepe.leo-maman.workers.dev/api'
};
