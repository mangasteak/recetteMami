/* ============================================================
   MON CARNET DE RECETTES — Refonte senior
   Wizard étape par étape + commande vocale Gemini
   Tous les boutons/liens sont associés de manière centralisée.
   ============================================================ */

const API_BASE = (window.API_CONFIG && window.API_CONFIG.apiBaseUrl
  ? window.API_CONFIG.apiBaseUrl.replace(/\/$/, '')
  : '') + '/api/recipes';

// ---------- Configuration Gemini ----------
const GEMINI_CONFIG = window.GEMINI_CONFIG || {
  apiKey: '',
  model: 'gemini-flash-latest',
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
};

// ---------- État ----------
let recipes = [];
let editingId = null;
let currentStep = 1;
const TOTAL_STEPS = 5;
let currentFilter = 'all';

// ---------- Helpers DOM ----------
function getEl(id) {
  const el = document.getElementById(id);
  if (!el) console.warn('[app.js] Élément introuvable : #' + id);
  return el;
}

function $q(sel, root = document) {
  return root.querySelector(sel);
}

function $qAll(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

// ---------- Références DOM ----------
const recipeForm = getEl('recipe-form');
const wizardSteps = $qAll('.wizard-step');
const progressSteps = $qAll('.progress-step');
const progressText = getEl('progress-text');
const btnPrev = getEl('btn-prev');
const btnNext = getEl('btn-next');
const btnSave = getEl('btn-save');
const btnCancelWizard = getEl('btn-cancel-wizard');

const btnAddHome = getEl('btn-add-home');
const btnAddNav = getEl('btn-add-nav');
const btnAddEmpty = getEl('btn-add-empty');
const btnBackDetail = getEl('btn-back-detail');
const btnPrint = getEl('btn-print');
const btnEditDetail = getEl('btn-edit-detail');
const btnDeleteDetail = getEl('btn-delete-detail');

// Voix
const btnVoiceHome = getEl('btn-voice-home');
const btnStartVoice = getEl('btn-start-voice');
const btnStopVoice = getEl('btn-stop-voice');
const btnCloseVoice = getEl('btn-close-voice');
const voicePanel = getEl('voice-result');
const voiceStatus = getEl('voice-status');
const voiceTranscript = getEl('voice-transcript');
const voiceTextInput = getEl('voice-text');
const voiceRecipePreview = getEl('voice-recipe-preview');
const voiceRecipeContent = getEl('voice-recipe-content');
const btnUseVoiceRecipe = getEl('btn-use-voice-recipe');
const btnRetryVoice = getEl('btn-retry-voice');
const btnRetryVoiceTop = getEl('btn-retry-voice-top');

// Import d'image
const imageFileInput = getEl('image-file');
const imagePreview = getEl('image-preview');
const imagePreviewImg = getEl('image-preview-img');
const imageRemoveBtn = getEl('image-remove');

const messageEl = getEl('message');

// ---------- État voix ----------
let recognition = null;
let isListening = false;
let voiceGeneratedRecipe = null;

// ============================================================
// NAVIGATION ENTRE PAGES
// ============================================================

function showPage(pageName) {
  try {
    $qAll('.page').forEach((p) => {
      p.classList.remove('active');
      p.classList.add('hidden');
      p.style.display = 'none';
    });

    const target = document.getElementById(pageName);
    if (target) {
      target.classList.remove('hidden');
      target.classList.add('active');
      target.style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      console.error('[app.js] Page introuvable : #' + pageName);
    }

    if (pageName !== 'accueil') {
      toggleVoicePanel(false);
    }
  } catch (err) {
    console.error('[app.js] Erreur changement de page :', err);
  }
}

// ---------- Panneau vocal ----------
function toggleVoicePanel(show) {
  if (!voicePanel) return;
  if (show) {
    voicePanel.classList.remove('hidden');
    voicePanel.style.display = 'block';
    const firstFocusable = voicePanel.querySelector('button');
    if (firstFocusable) firstFocusable.focus();
  } else {
    voicePanel.classList.add('hidden');
    voicePanel.style.display = 'none';
  }
}

// ============================================================
// GEMINI — APPEL OPTIMISÉ
// ============================================================

function geminiIsConfigured() {
  return !!(GEMINI_CONFIG.apiKey && GEMINI_CONFIG.apiKey.trim());
}

async function generateRecipeFromVoice(texte) {
  if (!geminiIsConfigured()) {
    showMessage('Clé API Gemini non configurée. Ajoutez GEMINI_CONFIG.apiKey dans js/config.js.', 'error');
    return;
  }

  showLoading(true);

  try {
    const prompt = `Tu es un assistant culinaire expert. L'utilisateur a dicté la recette suivante : "${texte}".
Transforme-la en une recette structurée et complète en français.
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, sans markdown, sans blocs de code.
L'objet doit avoir EXACTEMENT ces 5 clés, même si certaines sont vides :
- "title" (string) : nom de la recette
- "category" (string) : l'une de ces valeurs : "Entrée", "Plat principal", "Dessert", "Boisson"
- "time" (string) : temps de préparation en minutes, ex: "45 min"
- "ingredients" (array de strings) : liste des ingrédients, ex: ["3 pommes", "200g de farine"]
- "steps" (array de strings) : étapes de préparation numérotées, ex: ["Préchauffer le four à 180°C", "Mélanger les ingrédients"]

Si une information est manquante dans le dictée, propose une valeur raisonnable. Ne laisse jamais un tableau vide si tu peux l'inférer.`;

    // Log requête Gemini
    addLog('request', {
      model: GEMINI_CONFIG.model,
      endpoint: GEMINI_CONFIG.endpoint,
      prompt: prompt.substring(0, 200) + (prompt.length > 200 ? '…' : ''),
      texte_utilisateur: texte
    });

    const response = await fetch(
      `${GEMINI_CONFIG.endpoint}/${GEMINI_CONFIG.model}:generateContent?key=${GEMINI_CONFIG.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 800 },
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      addLog('error', {
        status: response.status,
        error: errorText
      });
      throw new Error(`Erreur Gemini (${response.status}) : ${errorText}`);
    }

    const data = await response.json();

    // Log réponse Gemini
    addLog('response', {
      status: response.status,
      modelVersion: data.modelVersion,
      usageMetadata: data.usageMetadata,
      candidates: data.candidates
    });

    const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!generatedText) {
      throw new Error('Aucune réponse générée par Gemini.');
    }

    let recipe;
    try {
      recipe = parseGeminiRecipe(generatedText);
    } catch (parseErr) {
      console.error('[app.js] Réponse brute Gemini:', generatedText);
      recipe = {
        title: 'Recette générée (dictée)',
        category: 'Plat principal',
        time: '—',
        ingredients: generatedText,
        steps: generatedText,
        image: '',
      };
      showMessage('La recette a été générée en mode texte (format JSON inattendu).', 'error');
    }

    voiceGeneratedRecipe = recipe;
    displayVoiceRecipe(recipe, "Voici la recette générée à partir de votre dictée :");
    if (voiceRecipePreview) voiceRecipePreview.hidden = false;
  } catch (err) {
    console.error('[app.js] Erreur Gemini:', err);
    showMessage('Erreur génération recette : ' + err.message, 'error');
  } finally {
    showLoading(false);
  }
}

function parseGeminiRecipe(text) {
  console.log('[app.js] Réponse brute Gemini:', text);

  let clean = text.trim();

  // Supprime les blocs markdown ```json ... ``` ou ``` ... ```
  clean = clean.replace(/```(?:json)?\s*\n?/gi, '').trim();

  // Stratégie 1 : JSON pur
  try {
    const normalized = normalizeRecipe(JSON.parse(clean));
    if (!normalized.ingredients && !normalized.steps) {
      throw new Error('Listes vides dans le JSON');
    }
    console.log('[app.js] Recette parsée (JSON):', normalized);
    return normalized;
  } catch (_) {}

  // Stratégie 2 : isoler l'objet entre le premier { et le dernier }
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    try {
      const normalized = normalizeRecipe(JSON.parse(clean.slice(firstBrace, lastBrace + 1)));
      if (!normalized.ingredients && !normalized.steps) {
        throw new Error('Listes vides dans le JSON isolé');
      }
      console.log('[app.js] Recette parsée (JSON isolé):', normalized);
      return normalized;
    } catch (_) {}
  }

  // Stratégie 3 : extraction par regex des champs clés
  const extractString = (key) => {
    const m = clean.match(new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`, 'i'));
    return m ? m[1] : null;
  };

  const extractArray = (key) => {
    const m = clean.match(new RegExp(`"${key}"\\s*:\\s*\\[([^\\]]*)\\]`, 'i'));
    if (!m) return null;
    const items = m[1].split(',').map(s => s.replace(/"/g, '').trim()).filter(Boolean);
    return items.length > 0 ? items.join('\n') : null;
  };

  // Fallback : chercher des listes non JSON (lignes commençant par - ou •)
  const extractListFallback = (key) => {
    const lines = clean.split('\n');
    const items = [];
    let inSection = false;
    for (const line of lines) {
      const lower = line.toLowerCase();
      if (lower.includes(key)) {
        inSection = true;
        continue;
      }
      if (inSection && /^[-\u2022\d]\s/.test(line.trim())) {
        items.push(line.replace(/^[-\u2022\d]\s*/, '').trim());
      } else if (inSection && line.trim() === '') {
        break;
      }
    }
    return items.length > 0 ? items.join('\n') : null;
  };

  const title = extractString('title') || '';
  const category = extractString('category') || '';
  const time = extractString('time') || '';
  const ingredients = extractArray('ingredients') || extractListFallback('ingrédient') || extractString('ingredients') || '';
  const steps = extractArray('steps') || extractListFallback('étape') || extractString('steps') || '';

  if (!title && !ingredients && !steps) {
    throw new Error('Aucun champ recette trouvé dans la réponse de Gemini.');
  }

  console.log('[app.js] Recette parsée (regex):', { title, category, time, ingredients, steps });
  return {
    title: title || 'Recette sans nom',
    category: category || 'Plat principal',
    time: time || '—',
    ingredients,
    steps,
    image: '',
  };
}

function normalizeRecipe(parsed) {
  const toString = (val) => {
    if (val == null) return '';
    if (Array.isArray(val)) return val.join('\n');
    return String(val);
  };
  return {
    title: toString(parsed.title) || 'Recette sans nom',
    category: toString(parsed.category) || 'Plat principal',
    time: toString(parsed.time) || '—',
    ingredients: toString(parsed.ingredients),
    steps: toString(parsed.steps),
    image: '',
  };
}

function displayVoiceRecipe(recipe, message) {
  let html = '';
  if (message) {
    html += '<p class="voice-note">' + escapeHtml(message) + '</p>';
  }
  html += '<p><strong>📝 Titre :</strong> ' + escapeHtml(recipe.title) + '</p>';
  html += '<p><strong>🏷️ Catégorie :</strong> ' + escapeHtml(recipe.category) + '</p>';
  html += '<p><strong>⏱️ Temps :</strong> ' + escapeHtml(recipe.time) + '</p>';
  html += '<p><strong>📋 Ingrédients :</strong><br>' + escapeHtml(recipe.ingredients).replace(/\n/g, '<br>') + '</p>';
  html += '<p><strong>👩‍🍳 Étapes :</strong><br>' + escapeHtml(recipe.steps).replace(/\n/g, '<br>') + '</p>';
  if (voiceRecipeContent) voiceRecipeContent.innerHTML = html;
}

// ============================================================
// WIZARD
// ============================================================

function startWizard() {
  try {
    editingId = null;
    currentStep = 1;
    if (recipeForm) recipeForm.reset();
    if (getEl('recipe-id')) getEl('recipe-id').value = '';
    if (getEl('ingredients-field')) getEl('ingredients-field').value = '';
    if (getEl('steps-field')) getEl('steps-field').value = '';
    if (getEl('image')) getEl('image').value = '';

    resetItemList('ingredients-container', 'ingredient-input');
    resetItemList('steps-container', 'step-input');

    // Réinitialiser l'import d'image
    if (imageFileInput) imageFileInput.value = '';
    if (getEl('image')) getEl('image').value = '';
    if (imagePreviewImg) imagePreviewImg.src = '';
    if (imagePreview) {
      imagePreview.classList.add('hidden');
      imagePreview.style.display = 'none';
    }

    showWizardStep(1);
    showPage('wizard');
  } catch (err) {
    console.error('[app.js] Erreur ouverture wizard :', err);
    showMessage('Impossible d\'ouvrir l\'assistant de création.', 'error');
  }
}

function showWizardStep(step) {
  try {
    wizardSteps.forEach((s) => s.classList.add('hidden'));
    progressSteps.forEach((p, index) => {
      p.classList.toggle('active', index + 1 === step);
    });

    const stepEl = document.querySelector('.wizard-step[data-step="' + step + '"]');
    if (stepEl) stepEl.classList.remove('hidden');

    const stepLabels = [
      'Nom de la recette',
      'Ingrédients',
      'Étapes de préparation',
      'Temps et catégorie',
      'Photo (optionnel)'
    ];
    if (progressText) progressText.textContent = 'Étape ' + step + ' sur ' + TOTAL_STEPS + ' : ' + stepLabels[step - 1];

    if (btnPrev) btnPrev.style.display = step === 1 ? 'none' : 'inline-flex';
    if (step === TOTAL_STEPS) {
      if (btnNext) btnNext.style.display = 'none';
      if (btnSave) btnSave.style.display = 'inline-flex';
    } else {
      if (btnNext) btnNext.style.display = 'inline-flex';
      if (btnSave) btnSave.style.display = 'none';
    }
  } catch (err) {
    console.error('[app.js] Erreur showWizardStep :', err);
  }
}

function validateCurrentStep() {
  if (currentStep === 1) {
    const title = getEl('title');
    if (!title || !title.value.trim()) {
      showMessage('Veuillez entrer le nom de la recette.', 'error');
      if (title) title.focus();
      return false;
    }
  }
  return true;
}

async function saveWizardRecipe() {
  const id = getEl('recipe-id') ? getEl('recipe-id').value : '';
  const title = getEl('title') ? getEl('title').value.trim() : '';
  const category = getEl('category') ? getEl('category').value : '';
  const timeInput = getEl('time') ? getEl('time').value.trim() : '';
  const time = timeInput ? timeInput + ' min' : '';
  const ingredients = getEl('ingredients-field') ? getEl('ingredients-field').value : '';
  const steps = getEl('steps-field') ? getEl('steps-field').value : '';
  const image = getEl('image') ? getEl('image').value.trim() : '';

  if (!title) {
    showMessage('Veuillez donner un nom à votre recette.', 'error');
    return;
  }
  if (!ingredients) {
    showMessage('Veuillez ajouter au moins un ingrédient.', 'error');
    return;
  }
  if (!steps) {
    showMessage('Veuillez ajouter au moins une étape.', 'error');
    return;
  }

  const recipe = { id, title, category, time, ingredients, steps, image };

  try {
    await saveRecipeToApi(recipe);
    await loadRecipes();
    showMessage(id ? 'Recette modifiée avec succès !' : 'Recette enregistrée avec succès !');
    renderHome();
    showPage('accueil');
  } catch (err) {
    showMessage(err.message, 'error');
  }
}

function populateWizardWithVoiceRecipe() {
  if (!voiceGeneratedRecipe) {
    showMessage('Aucune recette vocale à importer.', 'error');
    return;
  }

  console.log('[app.js] Recette vocale à importer:', voiceGeneratedRecipe);

  // Remplir les champs simples
  const titleEl = getEl('title');
  const categoryEl = getEl('category');
  const timeEl = getEl('time');

  if (titleEl) titleEl.value = voiceGeneratedRecipe.title || '';
  if (categoryEl) categoryEl.value = voiceGeneratedRecipe.category || '';
  if (timeEl) timeEl.value = voiceGeneratedRecipe.time ? voiceGeneratedRecipe.time.replace(' min', '') : '';
  if (getEl('image')) getEl('image').value = voiceGeneratedRecipe.image || '';

  // Peupler les listes de manière explicite
  populateList('ingredients-container', 'ingredient-input', voiceGeneratedRecipe.ingredients);
  populateList('steps-container', 'step-input', voiceGeneratedRecipe.steps);

  updateHiddenFields();

  currentStep = 1;  // ← Réinitialisation obligatoire pour le bouton Suivant
  showWizardStep(1);
  showPage('wizard');
}

// Remplit un conteneur de liste (ingrédients / étapes) ligne par ligne
function populateList(containerId, inputClass, textValue) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const items = textValue ? String(textValue).split('\n').filter((l) => l.trim()) : [];

  container.innerHTML = '';

  if (items.length === 0) {
    addItemRow(containerId, inputClass, 'btn-remove-item');
    return;
  }

  items.forEach((item) => {
    addItemRow(containerId, inputClass, 'btn-remove-item', item);
  });
}

// ---------- Gestion des lignes dynamiques ----------
function resetItemList(containerId, inputClass) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';
  addItemRow(containerId, inputClass, 'btn-remove-item');
}

function addItemRow(containerId, inputClass, removeClass, value = '') {
  const container = document.getElementById(containerId);
  if (!container) return;
  const row = document.createElement('div');
  const isStep = containerId === 'steps-container';
  row.className = isStep ? 'step-row' : 'input-row';

  if (isStep) {
    const stepNumber = container.children.length + 1;
    row.innerHTML = '<span class="step-number">' + stepNumber + '</span>' +
      '<input type="text" class="' + inputClass + '" placeholder="Étape ' + stepNumber + '" value="' + escapeHtml(value) + '">' +
      '<button type="button" class="' + removeClass + '" aria-label="Supprimer">✕</button>';
  } else {
    const placeholder = containerId === 'ingredients-container'
      ? 'Ex: 3 pommes'
      : 'Ex: Ingrédient';
    row.innerHTML = '<input type="text" class="' + inputClass + '" placeholder="' + placeholder + '" value="' + escapeHtml(value) + '">' +
      '<button type="button" class="' + removeClass + '" aria-label="Supprimer">✕</button>';
  }

  container.appendChild(row);
  updateHiddenFields();
}

function addStepRow(value = '') {
  addItemRow('steps-container', 'step-input', 'btn-remove-item', value);
}

function renumberSteps() {
  const container = document.getElementById('steps-container');
  if (!container) return;
  container.querySelectorAll('.step-row').forEach((row, index) => {
    const num = row.querySelector('.step-number');
    const input = row.querySelector('.step-input');
    if (num) num.textContent = index + 1;
    if (input) input.placeholder = 'Étape ' + (index + 1);
  });
}

function updateHiddenFields() {
  const getValues = (containerId, inputClass) => {
    const container = document.getElementById(containerId);
    if (!container) return '';
    return Array.from(container.querySelectorAll('.' + inputClass))
      .map((input) => input.value.trim())
      .filter((v) => v !== '')
      .join('\n');
  };

  if (getEl('ingredients-field')) getEl('ingredients-field').value = getValues('ingredients-container', 'ingredient-input');
  if (getEl('steps-field')) getEl('steps-field').value = getValues('steps-container', 'step-input');
}

// ---------- Modifier une recette ----------
function editRecipe(id) {
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) return;
  fillWizardForm(recipe);
  showPage('wizard');
}

function fillWizardForm(r) {
  editingId = r.id;
  currentStep = 1;  // ← Réinitialisation obligatoire pour le bouton Suivant
  if (getEl('recipe-id')) getEl('recipe-id').value = r.id;
  if (getEl('title')) getEl('title').value = r.title;
  if (getEl('category')) getEl('category').value = r.category;
  if (getEl('time')) getEl('time').value = r.time ? r.time.replace(' min', '').trim() : '';
  if (getEl('image')) getEl('image').value = r.image;

  populateList('ingredients-container', 'ingredient-input', r.ingredients);
  populateList('steps-container', 'step-input', r.steps);

  updateHiddenFields();
  showWizardStep(1);
}

// ============================================================
// API RECETTES
// ============================================================

async function loadRecipes() {
  const response = await fetch(API_BASE);
  if (!response.ok) throw new Error('Erreur serveur');
  recipes = await response.json();
}

async function saveRecipeToApi(recipe) {
  if (recipe.id) {
    const response = await fetch(API_BASE + '/' + recipe.id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: recipe.title,
        category: recipe.category,
        time: recipe.time,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        image: recipe.image
      })
    });
    if (!response.ok) throw new Error('Erreur lors de la modification');
  } else {
    const response = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: Date.now().toString(),
        title: recipe.title,
        category: recipe.category,
        time: recipe.time,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        image: recipe.image,
        createdAt: new Date().toISOString()
      })
    });
    if (!response.ok) throw new Error('Erreur lors de l enregistrement');
  }
}

async function deleteRecipeFromApi(id) {
  const response = await fetch(API_BASE + '/' + id, { method: 'DELETE' });
  if (!response.ok) throw new Error('Erreur lors de la suppression');
}

// ============================================================
// AFFICHAGE ACCUEIL
// ============================================================

function renderHome() {
  const container = getEl('home-recipe-list');
  const empty = getEl('home-empty');
  const countEl = getEl('recipes-count');

  // Filtrer les recettes selon la catégorie sélectionnée
  const filteredRecipes = currentFilter === 'all'
    ? recipes
    : recipes.filter((r) => normalizeCategory(r.category) === currentFilter);

  if (countEl) countEl.textContent = filteredRecipes.length + ' recette' + (filteredRecipes.length > 1 ? 's' : '') + ' au total';

  if (filteredRecipes.length === 0) {
    if (container) container.innerHTML = '';
    if (empty) empty.classList.remove('hidden');
    return;
  }

  if (empty) empty.classList.add('hidden');
  if (container) container.innerHTML = filteredRecipes.map((r) => createCardHTML(r)).join('');
}

function createCardHTML(r) {
  const ingCount = r.ingredients ? r.ingredients.split('\n').filter((l) => l.trim()).length : 0;
  const stepCount = r.steps ? r.steps.split('\n').filter((l) => l.trim()).length : 0;

  let html = '';
  html += '<article class="card recipe-card" data-id="' + r.id + '">';
  html += '<div class="recipe-media">';
  if (r.image) {
    html += '<img src="' + escapeHtml(r.image) + '" alt="Photo de ' + escapeHtml(r.title) + '" class="recipe-image" loading="lazy" width="400" height="240">';
  } else {
    html += '<div class="recipe-placeholder">🍽️</div>';
  }
  html += '<span class="recipe-badge">' + escapeHtml(r.category) + '</span>';
  html += '</div>';
  html += '<div class="recipe-content">';
  html += '<h3>' + escapeHtml(r.title) + '</h3>';
  html += '<div class="recipe-meta">';
  html += '<span class="meta-item"><span>⏱️</span> ' + escapeHtml(r.time || '—') + '</span>';
  html += '<span class="meta-item"><span>📝</span> ' + ingCount + ' ingrédient' + (ingCount > 1 ? 's' : '') + '</span>';
  html += '<span class="meta-item"><span>👩‍🍳</span> ' + stepCount + ' étape' + (stepCount > 1 ? 's' : '') + '</span>';
  html += '</div>';
  html += '<div class="recipe-actions">';
  html += '<button class="btn btn-outline" data-id="' + r.id + '">Voir</button>';
  html += '<button class="btn btn-outline" data-id="' + r.id + '">Modifier</button>';
  html += '<button class="btn btn-danger" data-id="' + r.id + '">Supprimer</button>';
  html += '</div>';
  html += '</div>';
  html += '</article>';
  return html;
}

// ============================================================
// DÉTAIL
// ============================================================

async function openDetail(id) {
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) return;

  editingId = id;

  if (getEl('detail-title')) getEl('detail-title').textContent = recipe.title;
  if (getEl('detail-category')) getEl('detail-category').textContent = '🏷️ ' + escapeHtml(recipe.category);
  if (getEl('detail-time')) getEl('detail-time').textContent = recipe.time ? '⏱️ ' + escapeHtml(recipe.time) : '';

  const imgEl = getEl('detail-image');
  const placeholderEl = getEl('detail-placeholder');
  if (recipe.image) {
    if (imgEl) {
      imgEl.src = recipe.image;
      imgEl.alt = 'Photo de ' + escapeHtml(recipe.title);
      imgEl.style.display = 'block';
    }
    if (placeholderEl) placeholderEl.style.display = 'none';
  } else if (imgEl) {
    imgEl.style.display = 'none';
    if (placeholderEl) placeholderEl.style.display = 'flex';
  }

  const ingList = getEl('detail-ingredients');
  const ingText = recipe.ingredients || '';
  if (ingList) {
    const ingArray = ingText.split('\n').filter((l) => l.trim());
    if (ingArray.length === 0) {
      ingList.innerHTML = '<li style="color: var(--text-muted); font-style: italic;">Aucun ingrédient défini.</li>';
    } else {
      ingList.innerHTML = ingArray.map((l) => '<li>' + escapeHtml(l.trim()) + '</li>').join('');
    }
  }

  const stepsList = getEl('detail-steps');
  const stepsText = recipe.steps || '';
  if (stepsList) {
    const stepsArray = stepsText.split('\n').filter((l) => l.trim());
    if (stepsArray.length === 0) {
      stepsList.innerHTML = '<li style="color: var(--text-muted); font-style: italic;">Aucune étape définie.</li>';
    } else {
      stepsList.innerHTML = stepsArray.map((l) => '<li>' + escapeHtml(l.trim()) + '</li>').join('');
    }
  }

  showPage('detail');
}

async function deleteRecipe(id) {
  if (!confirm('Êtes-vous sûr de vouloir supprimer cette recette ?')) return;
  try {
    await deleteRecipeFromApi(id);
    await loadRecipes();
    showMessage('Recette supprimée.');
    renderHome();
  } catch (err) {
    showMessage(err.message, 'error');
  }
}

// ============================================================
// ASTUCES
// ============================================================

// ============================================================
// MESSAGES & CHARGEMENT
// ============================================================

function showMessage(text, type = 'success') {
  if (!messageEl) return;
  messageEl.textContent = text;
  messageEl.className = 'message ' + type;
  messageEl.classList.remove('hidden');
  setTimeout(() => {
    messageEl.classList.add('hidden');
  }, 4000);
}

function showLoading(show) {
  const overlay = getEl('loading-overlay');
  if (!overlay) return;
  if (show) {
    overlay.classList.remove('hidden');
    overlay.style.display = 'flex';
  } else {
    overlay.classList.add('hidden');
    overlay.style.display = 'none';
  }
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Normalise les anciennes catégories pour la rétrocompatibilité
// (ex: les recettes sauvegardées avec "Plat" avant la correction)
function normalizeCategory(cat) {
  if (!cat) return cat;
  const mapping = {
    'Plat': 'Plat principal',
    'Plat principal': 'Plat principal'
  };
  return mapping[cat] || cat;
}

// ============================================================
// RECONNAISSANCE VOCALE
// ============================================================

function initSpeechRecognition() {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    showMessage('La reconnaissance vocale n\'est pas supportée par ce navigateur.', 'error');
    return false;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.lang = 'fr-FR';
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    isListening = true;
    if (btnStartVoice) btnStartVoice.hidden = true;
    if (btnStopVoice) btnStopVoice.hidden = false;
    if (voiceStatus) voiceStatus.hidden = false;
    if (voiceTranscript) voiceTranscript.hidden = true;
    if (voiceRecipePreview) voiceRecipePreview.hidden = true;
    if (voiceTextInput) voiceTextInput.value = '';
  };

  recognition.onend = () => {
    isListening = false;
    if (btnStartVoice) btnStartVoice.hidden = false;
    if (btnStopVoice) btnStopVoice.hidden = true;
    if (voiceStatus) voiceStatus.hidden = true;
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    if (voiceTextInput) voiceTextInput.value = transcript;
    if (voiceTranscript) voiceTranscript.hidden = false;
    generateRecipeFromVoice(transcript);
  };

  recognition.onerror = (event) => {
    console.error('[app.js] Erreur reconnaissance vocale:', event.error);
    isListening = false;
    if (btnStartVoice) btnStartVoice.hidden = false;
    if (btnStopVoice) btnStopVoice.hidden = true;
    if (voiceStatus) voiceStatus.hidden = true;
    if (event.error === 'not-allowed') {
      showMessage('Microphone non autorisé. Veuillez autoriser l\'accès au microphone.', 'error');
    } else {
      showMessage('Erreur de reconnaissance vocale. Réessayez.', 'error');
    }
  };

  return true;
}

// ============================================================
// ÉCOUTEURS
// ============================================================

function setupListeners() {
  // Création de recette — tous les boutons
  if (btnAddHome) btnAddHome.addEventListener('click', () => startWizard());
  if (btnAddNav) btnAddNav.addEventListener('click', () => startWizard());
  if (btnAddEmpty) btnAddEmpty.addEventListener('click', () => startWizard());

  // Retour
  if (btnBackDetail) btnBackDetail.addEventListener('click', () => showPage('accueil'));

  // Voix
  if (btnVoiceHome) {
    btnVoiceHome.addEventListener('click', () => {
      toggleVoicePanel(true);
      showPage('accueil');
    });
  }

  if (btnStartVoice) {
    btnStartVoice.addEventListener('click', () => {
      if (!recognition) {
        if (!initSpeechRecognition()) return;
      }
      try {
        recognition.start();
      } catch (err) {
        showMessage('Impossible de démarrer la reconnaissance vocale.', 'error');
      }
    });
  }

  if (btnStopVoice) {
    btnStopVoice.addEventListener('click', () => {
      if (recognition && isListening) {
        recognition.stop();
      }
    });
  }

  if (btnCloseVoice) {
    btnCloseVoice.addEventListener('click', () => toggleVoicePanel(false));
  }

  if (btnUseVoiceRecipe) {
    btnUseVoiceRecipe.addEventListener('click', () => {
      populateWizardWithVoiceRecipe();
    });
  }

  if (btnRetryVoice) {
    btnRetryVoice.addEventListener('click', () => {
      if (voiceRecipePreview) voiceRecipePreview.hidden = true;
      if (voiceTranscript) voiceTranscript.hidden = true;
      if (voiceTextInput) voiceTextInput.value = '';
      voiceGeneratedRecipe = null;
      if (recognition) recognition.start();
    });
  }

  if (btnRetryVoiceTop) {
    btnRetryVoiceTop.addEventListener('click', () => {
      if (voiceRecipePreview) voiceRecipePreview.hidden = true;
      if (voiceTranscript) voiceTranscript.hidden = true;
      if (voiceTextInput) voiceTextInput.value = '';
      voiceGeneratedRecipe = null;
      if (recognition) recognition.start();
    });
  }

  // Wizard navigation
  if (btnPrev) {
    btnPrev.addEventListener('click', () => {
      if (currentStep > 1) {
        currentStep--;
        showWizardStep(currentStep);
      }
    });
  }

  if (btnNext) {
    btnNext.addEventListener('click', () => {
      if (validateCurrentStep()) {
        if (currentStep < TOTAL_STEPS) {
          currentStep++;
          showWizardStep(currentStep);
        }
      }
    });
  }

  if (btnSave) {
    btnSave.addEventListener('click', (e) => {
      e.preventDefault();
      saveWizardRecipe();
    });
  }

  if (btnCancelWizard) {
    btnCancelWizard.addEventListener('click', () => {
      if (confirm('Voulez-vous vraiment annuler ? Toutes les informations saisies seront perdues.')) {
        showPage('accueil');
      }
    });
  }

  // Import d'image depuis l'appareil
  if (imageFileInput) {
    imageFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        showMessage('Veuillez sélectionner un fichier image.', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = (evt) => {
        const dataUrl = evt.target.result;
        if (getEl('image')) getEl('image').value = dataUrl;
        if (imagePreviewImg) imagePreviewImg.src = dataUrl;
        if (imagePreview) {
          imagePreview.classList.remove('hidden');
          imagePreview.style.display = 'flex';
        }
        showMessage('Photo importée avec succès !', 'success');
      };
      reader.readAsDataURL(file);
    });
  }

  if (imageRemoveBtn) {
    imageRemoveBtn.addEventListener('click', () => {
      if (imageFileInput) imageFileInput.value = '';
      if (getEl('image')) getEl('image').value = '';
      if (imagePreviewImg) imagePreviewImg.src = '';
      if (imagePreview) {
        imagePreview.classList.add('hidden');
        imagePreview.style.display = 'none';
      }
    });
  }

  // Listes dynamiques (ingrédients et étapes uniquement)
  const btnAddIngredient = getEl('btn-add-ingredient');
  const btnAddStep = getEl('btn-add-step');

  if (btnAddIngredient) btnAddIngredient.addEventListener('click', () => addItemRow('ingredients-container', 'ingredient-input', 'btn-remove-item'));
  if (btnAddStep) btnAddStep.addEventListener('click', () => addStepRow());

  const ingredientsContainer = getEl('ingredients-container');
  const stepsContainer = getEl('steps-container');

  if (ingredientsContainer) {
    ingredientsContainer.addEventListener('click', (e) => {
      if (e.target.classList.contains('btn-remove-item')) {
        e.target.closest('.input-row').remove();
        updateHiddenFields();
      }
    });
    ingredientsContainer.addEventListener('input', updateHiddenFields);
  }

  if (stepsContainer) {
    stepsContainer.addEventListener('click', (e) => {
      if (e.target.classList.contains('btn-remove-item')) {
        e.target.closest('.step-row').remove();
        renumberSteps();
        updateHiddenFields();
      }
    });
    stepsContainer.addEventListener('input', updateHiddenFields);
  }

  // Liste recettes accueil
  const homeList = getEl('home-recipe-list');
  if (homeList) {
    homeList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-id]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.textContent.trim();
      if (action === 'Voir') {
        openDetail(id);
        return;
      }
      if (action === 'Modifier') {
        editRecipe(id);
        return;
      }
      if (action === 'Supprimer') {
        deleteRecipe(id);
        return;
      }
    });

    homeList.addEventListener('click', (e) => {
      if (e.target.closest('.recipe-actions')) return;
      const card = e.target.closest('.recipe-card');
      if (card) openDetail(card.dataset.id);
    });
  }

  // Filtres par catégorie
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const category = btn.dataset.category;
      currentFilter = category;

      // Mettre à jour l'état visuel des boutons
      document.querySelectorAll('.filter-btn').forEach((b) => {
        b.classList.toggle('filter-active', b.dataset.category === category);
      });

      renderHome();
    });
  });

  if (btnPrint) btnPrint.addEventListener('click', () => window.print());

  if (btnEditDetail) {
    btnEditDetail.addEventListener('click', () => {
      if (!editingId) return;
      const recipe = recipes.find((r) => r.id === editingId);
      if (!recipe) return;
      fillWizardForm(recipe);
      showPage('wizard');
    });
  }

  if (btnDeleteDetail) {
    btnDeleteDetail.addEventListener('click', async () => {
      if (!editingId) return;
      if (!confirm('Êtes-vous sûr de vouloir supprimer cette recette ?')) return;
      try {
        await deleteRecipeFromApi(editingId);
        await loadRecipes();
        showMessage('Recette supprimée.');
        renderHome();
        showPage('accueil');
      } catch (err) {
        showMessage(err.message, 'error');
      }
    });
  }
}

// ============================================================
// INITIALISATION
// ============================================================

async function init() {
  try {
    initLogger();
    await loadRecipes();
    renderHome();
    setupListeners();
    initSpeechRecognition();
  } catch (err) {
    showMessage('Impossible de se connecter au serveur. Vérifiez que le backend est démarré.', 'error');
    console.error('[app.js] Erreur init:', err);
    setupListeners();
    initSpeechRecognition();
  } finally {
    showPage('accueil');
  }
}

init();

// Expose pour debug via console
window.__carnet = { showPage, startWizard, recipes };
window.__carnetLogs = { addLog, getLogs, clearLogs, setDebugMode, renderLogPanel };
