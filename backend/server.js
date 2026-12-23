const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
require('dotenv').config();
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares
const corsOptions = {
  origin: [
    'https://recepe.leo-maman.workers.dev',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));
app.use(express.json());

// Créer le dossier database s'il n'existe pas
fs.mkdirSync(path.join(__dirname, 'database'), { recursive: true });

// Connexion à la base de données SQLite
const db = new Database(path.join(__dirname, 'database', 'recipes.db'));

// Création des tables
db.exec(`
  CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT,
    time TEXT,
    ingredients TEXT,
    steps TEXT,
    ustensiles TEXT,
    image TEXT,
    created_at TEXT
  );

  CREATE TABLE IF NOT EXISTS astuces (
    id TEXT PRIMARY KEY,
    titre TEXT NOT NULL,
    contenu TEXT NOT NULL,
    categorie TEXT,
    created_at TEXT
  );
`);

// Migration : ajouter la colonne ustensiles si elle n'existe pas
try {
  db.prepare('ALTER TABLE recipes ADD COLUMN ustensiles TEXT').run();
} catch (e) {
  // Colonne déjà existante
}

// ---------- API RECETTES ----------

app.get('/api/recipes', (req, res) => {
  try {
    const recipes = db.prepare('SELECT * FROM recipes ORDER BY created_at DESC').all();
    res.json(recipes);
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la lecture des recettes.' });
  }
});

app.post('/api/recipes', (req, res) => {
  try {
    const { id, title, category, time, ingredients, steps, image, ustensiles, createdAt } = req.body;

    if (!title) {
      return res.status(400).json({ error: 'Le titre est requis.' });
    }

    const stmt = db.prepare(
      'INSERT INTO recipes (id, title, category, time, ingredients, steps, image, ustensiles, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    stmt.run(id, title, category, time, ingredients, steps, image, ustensiles, createdAt);

    res.status(201).json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de l enregistrement de la recette.' });
  }
});

app.put('/api/recipes/:id', (req, res) => {
  try {
    const { id } = req.params;
    const { title, category, time, ingredients, steps, image, ustensiles } = req.body;

    const stmt = db.prepare(
      'UPDATE recipes SET title = ?, category = ?, time = ?, ingredients = ?, steps = ?, image = ?, ustensiles = ? WHERE id = ?'
    );
    const result = stmt.run(title, category, time, ingredients, steps, image, ustensiles, id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Recette non trouvée.' });
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la modification.' });
  }
});

app.delete('/api/recipes/:id', (req, res) => {
  try {
    const { id } = req.params;
    const stmt = db.prepare('DELETE FROM recipes WHERE id = ?');
    const result = stmt.run(id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Recette non trouvée.' });
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la suppression.' });
  }
});

// ---------- API ASTUCES ----------

app.get('/api/astuces', (req, res) => {
  try {
    const astuces = db.prepare('SELECT * FROM astuces ORDER BY created_at DESC').all();
    res.json(astuces);
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la lecture des astuces.' });
  }
});

app.post('/api/astuces', (req, res) => {
  try {
    const { id, titre, contenu, categorie, createdAt } = req.body;

    if (!titre || !contenu) {
      return res.status(400).json({ error: 'Titre et contenu requis.' });
    }

    const stmt = db.prepare(
      'INSERT INTO astuces (id, titre, contenu, categorie, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    stmt.run(id, titre, contenu, categorie, createdAt);

    res.status(201).json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de l enregistrement de l astuce.' });
  }
});

app.delete('/api/astuces/:id', (req, res) => {
  try {
    const { id } = req.params;
    const stmt = db.prepare('DELETE FROM astuces WHERE id = ?');
    const result = stmt.run(id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Astuce non trouvée.' });
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la suppression.' });
  }
});

// ---------- API IA : Générer une recette depuis un texte vocal ----------

function genererRecetteSimulee(texte) {
  const t = texte.toLowerCase();

  let category = 'Plat';
  if (t.includes('gateau') || t.includes('tarte') || t.includes('creme') || t.includes('mousse') || t.includes('flan') || t.includes('clafoutis') || t.includes('dessert') || t.includes('sucre')) {
    category = 'Dessert';
  } else if (t.includes('soupe') || t.includes('salade') || t.includes('entree') || t.includes('aperitif')) {
    category = 'Entree';
  } else if (t.includes('cafe') || t.includes('the') || t.includes('jus') || t.includes('smoothie') || t.includes('boisson') || t.includes('cocktail')) {
    category = 'Boisson';
  }

  const mots = t.split(/[,\s;.]+/).filter(m => m.length > 2);
  const ingredientsCommuns = ['pomme', 'poire', 'banane', 'orange', 'citron', 'fraise', 'framboise', 'tomate', 'carotte', 'pomme de terre', 'oignon', 'ail', 'oeuf', 'farine', 'sucre', 'beurre', 'lait', 'creme', 'fromage', 'jambon', 'poulet', 'boeuf', 'poisson', 'saumon', 'thon', 'riz', 'pates', 'chocolat', 'vanille', 'cannelle'];
  const ingredientsDetectes = [];
  ingredientsCommuns.forEach(ing => {
    if (mots.some(m => m.includes(ing) || ing.includes(m))) {
      ingredientsDetectes.push(ing);
    }
  });
  if (ingredientsDetectes.length === 0) {
    ingredientsDetectes.push('ingredient principal');
  }

  const titreDetecte = texte.length > 3 ? texte.substring(0, 40) : 'Ma recette';

  return {
    title: titreDetecte.charAt(0).toUpperCase() + titreDetecte.slice(1),
    category: category,
    time: 45,
    ingredients: ingredientsDetectes.join('\n'),
    ustensiles: 'Couteau\nPlanche a decouper\nSaladier\nCuillere en bois\nMoule ou plat',
    steps: '1. Laver et preparer les ingredients\n2. Couper les ingredients en morceaux\n3. Melanger tous les ingredients dans un saladier\n4. Cuire selon la recette choisie\n5. Servir chaud ou froid',
    image: ''
  };
}

app.post('/api/recipe-from-voice', async (req, res) => {
  try {
    const { texte } = req.body;

    if (!texte || texte.trim().length === 0) {
      return res.status(400).json({ error: 'Aucun texte fourni.' });
    }

    let recipeData;
    let iaUtilisee = false;
    let messageIA = '';

    // TENTATIVE APPEL GEMINI (Google AI)
    try {
      const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

      if (GEMINI_API_KEY && GEMINI_API_KEY !== 'VOTRE_CLE_GEMINI_ICI' && GEMINI_API_KEY.length > 20) {
        const prompt = `Tu es un chef cuisinier expert. L'utilisateur dit (par voix, texte peut etre approximatif ou incomplet) : "${texte}"

MISSION : Creer une recette COMPLETE, PRECISE et REALISABLE. Tu dois LISTER TOUS LES INGREDIENTS necessaires, pas juste quelques-uns.

CONSIGNES STRICTES :

1. TITRE : Donne un nom complet et appétissant à la recette.

2. CATEGORIE : Choisis parmi : Entree, Plat, Dessert, Boisson.

3. TEMPS : Indique le temps total en minutes (nombre entier seulement).

4. INGREDIENTS (OBLIGATOIRE - LISTE COMPLETE) :
   - Liste TOUS les ingrédients nécessaires pour réaliser la recette
   - Un ingrédient par ligne
   - Format : "quantité + unité + nom" (ex: "2 pommes", "200 g de farine", "3 oeufs", "1 pincée de sel")
   - N'oublie AUCUN ingrédient (sel, poivre, huile, beurre, levure, etc. selon la recette)
   - Ne mets pas de tirets, pas de puces, pas de numérotation devant

5. USTENSILES (LISTE COMPLETE) :
   - Liste TOUS les ustensiles nécessaires
   - Un ustensile par ligne
   - Ex: "Couteau", "Planche à découper", "Saladier", "Fouet", "Moule à tarte", "Casserole"

6. ETAPES (LISTE COMPLETE ET NUMEROTEE) :
   - Une etape par ligne
   - Commence chaque ligne par "Etape 1 :", "Etape 2 :", etc.
   - Soyez très precis : decrivez chaque action, temperature, temps de cuisson
   - N'oublie aucune étape (preparation, cuisson, dressage)

FORMAT DE REPONSE : JSON UNIQUEMENT, aucun texte avant ou après.

Exemple de format attendu :
{
  "title": "Tarte aux pommes classique",
  "category": "Dessert",
  "time": 60,
  "ingredients": "1 pâte feuilletée\n4 pommes Golden\n100 g de sucre\n2 oeufs\n20 cl de crème fraîche\n1 sachet de sucre vanillé\n1 pincée de cannelle\n30 g de beurre",
  "ustensiles": "Moule à tarte de 24 cm\nRouleau à pâtisserie\nCouteau éplucheur\nPlanche à découper\nSaladier\nFouet\nPinceau de cuisine",
  "steps": "Etape 1 : Prechauffer le four a 180 degres Celsius (thermostat 6).\nEtape 2 : Etaler la pate feuilletee dans le moule a tarte et piquer le fond avec une fourchette.\nEtape 3 : Eplucher les pommes, les couper en fines lamelles.\nEtape 4 : Disposer les pommes sur le fond de tarte.\nEtape 5 : Dans un saladier, melanger les oeufs, le sucre, le sucre vanille et la creme fraiche.\nEtape 6 : Verser ce melange sur les pommes.\nEtape 7 : Saupoudrer de cannelle et ajouter quelques noisettes de beurre.\nEtape 8 : Cuire au four pendant 35 a 40 minutes jusqu'a ce que la pate soit dorée.\nEtape 9 : Laisser tiédir avant de demouler et de servir."
}`

        // Modeles disponibles dans votre liste (generation de texte)
        const MODELS = [
          'models/gemini-2.5-flash',
          'models/gemini-2.5-pro',
          'models/gemini-flash-latest',
          'models/gemini-pro-latest',
          'models/gemini-flash-lite-latest'
        ];
        let aiResponse = null;
        let lastError = null;

        for (const model of MODELS) {
          try {
            const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/' + model + ':generateContent?key=' + GEMINI_API_KEY;
            aiResponse = await axios.post(
              GEMINI_ENDPOINT,
              {
                contents: [
                  {
                    parts: [{ text: prompt }]
                  }
                ],
                generationConfig: {
                  temperature: 0.3,
                  maxOutputTokens: 2000
                }
              },
              {
                headers: {
                  'Content-Type': 'application/json'
                },
                timeout: 20000
              }
            );
            // Si on arrive ici, l'appel a reussi
            console.log('Modele utilise avec succes : ' + model);
            break;
          } catch (err) {
            lastError = err;
            console.log('Modele ' + model + ' echoue, essai du suivant...');
          }
        }

        if (!aiResponse) {
          throw lastError || new Error('Tous les modeles Gemini ont echoue');
        }

        const content = aiResponse.data.candidates[0].content.parts[0].text;
        try {
          recipeData = JSON.parse(content);
        } catch (e) {
          const jsonMatch = content.match(/\{[\s\S]*\}/);
          if (jsonMatch) recipeData = JSON.parse(jsonMatch[0]);
          else throw new Error('Format JSON invalide');
        }
        iaUtilisee = true;
      } else {
        throw new Error('Cle API Gemini non configuree');
      }
    } catch (aiErr) {
      console.log('Gemini non disponible, utilisation du mode simulation:', aiErr.message);
      recipeData = genererRecetteSimulee(texte);
      messageIA = 'L IA externe n est pas disponible. Voici une recette creee automatiquement a partir de vos mots :';
    }

    if (!recipeData.title) recipeData.title = 'Recette vocale';
    if (!recipeData.category) recipeData.category = 'Plat';
    if (!recipeData.time) recipeData.time = 30;
    if (!recipeData.ingredients) recipeData.ingredients = '';
    if (!recipeData.ustensiles) recipeData.ustensiles = '';
    if (!recipeData.steps) recipeData.steps = '';

    res.json({
      success: true,
      iaUtilisee: iaUtilisee,
      message: messageIA,
      recipe: {
        title: recipeData.title,
        category: recipeData.category,
        time: recipeData.time + ' min',
        ingredients: recipeData.ingredients,
        ustensiles: recipeData.ustensiles,
        steps: recipeData.steps,
        image: ''
      }
    });

  } catch (err) {
    res.status(500).json({ error: 'Erreur serveur lors de la generation vocale.' });
  }
});

// ---------- Fichiers statiques ----------

app.use(express.static(path.join(__dirname, '..')));

// Route de secours : renvoie index.html pour toute autre URL (SPA)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Serveur demarre sur http://localhost:${PORT}`);
});