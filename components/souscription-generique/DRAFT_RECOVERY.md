# Spécification cible — Système de Draft Recovery (brouillon)

**Composant :** `GeneriqueFormulaire.tsx`
**Dossier :** `/root/FEDPAWA-CODEBASE/fedpawa-next/components/souscription-generique/`
**Fichier source :** `GeneriqueFormulaire.tsx`
**Statut :** Spécification cible (comportement attendu idéal, pas état actuel du code)
**Version :** 1.0
**Date :** 2026-11-27

---

## 1. Objectif de ce document

Ce document définit le **comportement attendu idéal** du système de récupération de brouillon (Draft Recovery). Il sert de référence pour toute future session (humaine ou IA) afin de comparer le code réel à cet idéal et détecter toute régression ou retour en arrière circulaire.

Si le code dévie de ce qui est décrit ci-dessous, c'est une régression à corriger.

---

## 2. Comportement attendu global

Un utilisateur qui remplit un formulaire de souscription (domiciliation, etc.) doit pouvoir :

1. Quitter la page ou rafraîchir le navigateur sans perdre ses données saisies.
2. À son retour, voir un modal lui proposer de reprendre son brouillon ou de recommencer.
3. Cliquer sur **Reprendre** pour restaurer ses valeurs et continuer là où il en était, sans que le brouillon ne soit effacé du stockage.
4. Cliquer sur **Recommencer** pour effacer définitivement le brouillon et repartir de zéro.
5. Fermer le modal en cliquant sur l'un ou l'autre bouton ; le modal ne doit pas réapparaître automatiquement après cela (tant qu'un nouveau brouillon n'est pas créé).

---

## 3. État et variables clés (cible)

| Variable | Type | Rôle attendu |
|----------|------|--------------|
| `savedDraft` | `any` \| `null` | Contient les données du brouillon chargé depuis le localStorage. Non-null uniquement quand un brouillon existe et n'a pas encore été résolu. |
| `draftResolved` | `boolean` | `true` dès que l'utilisateur a cliqué sur "Reprendre" **ou** "Recommencer". Empêche le modal de réapparaître et bloque la ré-sauvegarde automatique. Réinitialisé à `false` uniquement au démontage/remontage complet du composant (nouvelle session). |
| `showResumeModal` | `boolean` (calculé) | `true` uniquement si `savedDraft !== null` **ET** `draftResolved === false` **ET** aucune autre modal (email gate, smart) n'est ouverte. |
| `DRAFT_KEY` | `string` | Clé de stockage dans le localStorage, définie par `spec.localStorageKey`. |

---

## 4. Règle de sauvegarde automatique (cible)

**Déclencheur :** à chaque changement de `form` ou `step`.

**Conditions attendues :**
1. Si `draftResolved === true` → **ne rien faire** (retour immédiat). Après une reprise ou un recommencement, le composant ne doit pas réécrire dans le stockage tant qu'une nouvelle saisie n'a pas eu lieu.
2. Si le formulaire est vide (comparaison avec `emptyState(spec)`) → **ne rien sauvegarder**. Les clés `options` et `files` sont ignorées dans le calcul de vide.
3. Sinon → construire un objet `draft = { ...form, step, savedAt: now }`, supprimer les clés `files` et `options`, puis écrire :
   ```js
   localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
   ```

**Pourquoi :** éviter d'écraser un brouillon restauré ou réinitialisé, et éviter d'enregistrer un formulaire vierge.

---

## 5. Règle de chargement au mount (cible)

**Déclencheur :** premier rendu du composant (dépend uniquement de `DRAFT_KEY`).

**Étapes attendues :**
1. Lire `localStorage.getItem(DRAFT_KEY)`.
2. Si absent ou null → ne rien faire.
3. Parser le JSON. Comparer avec `emptyState(spec)` pour détecter si le brouillon est vide.
   - Clés ignorées dans la comparaison de vide : `step`, `savedAt`, `options`, `files`, `statutStructure`.
4. Si le brouillon est vide (aucune donnée saisie) → supprimer le localStorage (`removeItem`) pour éviter d'afficher un modal avec un formulaire vierge.
5. Si le brouillon est non vide → appeler `setSavedDraft(d)` **ET** `setForm({ ...prev, ...d })`. Les valeurs du brouillon sont restaurées immédiatement dans le formulaire.

> **Note :** La restauration du formulaire (`setForm`) se fait au chargement, pas dans le bouton "Reprendre". Le bouton "Reprendre" ne fait que confirmer et fermer le modal.

---

## 6. Règle du modal de reprise (cible)

**Condition d'affichage :**
```js
const resumePending = !!savedDraft && !draftResolved;
const showResumeModal = resumePending && !gateModalOpen && smartModal === "closed";
```

Le modal apparaît uniquement quand :
- Un brouillon non vide existe dans le stockage (`savedDraft !== null`)
- L'utilisateur n'a pas encore résolu (`draftResolved === false`)
- Aucune modal de vérification email n'est ouverte
- Aucune modal "smart" n'est ouverte

**Contenu attendu :**
- Titre : "Reprise de votre progression"
- Texte : "Vous avez une progression enregistrée. Voulez-vous la reprendre ou recommencer ?"
- Deux boutons côte à côte (ou empilés sur mobile).

### Bouton "Reprendre" — comportement cible

```ts
const resumeDraft = () => {
  const d = savedDraft;
  if (d) {
    setForm((prev: any) => ({ ...prev, ...d })); // restaure les valeurs du brouillon
    if (d.step >= 1 && d.step <= TOTAL_STEPS) setStep(d.step); // va à l'étape sauvegardée
  }
  setSavedDraft(null);       // ferme le modal
  setDraftResolved(true);    // empêche la réapparition du modal
};
```

**Ce que ce bouton doit faire :**
- Restaurer les valeurs du brouillon dans le formulaire.
- Aller à l'étape du brouillon si elle est valide.
- Fermer le modal.

**Ce que ce bouton ne doit PAS faire :**
- **Ne PAS** vider le localStorage. Le brouillon reste stocké.
- **Ne PAS** réinitialiser le formulaire.
- **Ne PAS** déclencher de sauvegarde automatique immédiate (bloquée par `draftResolved`).

### Bouton "Recommencer" — comportement cible

```ts
const restartDraft = () => {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignoré */ }
  setSavedDraft(null);
  setDraftResolved(true);
  hasUserEdited.current = false;
  setForm({ ...emptyState(spec), options: [], files: {} });
  setStep(1);
  // pré-remplissage depuis /me si disponible
};
```

**Ce que ce bouton doit faire :**
- Supprimer définitivement le brouillon du localStorage.
- Réinitialiser le formulaire à l'état vierge (`emptyState`).
- Aller à l'étape 1.
- Fermer le modal.

**Ce que ce bouton ne doit PAS faire :**
- **Ne PAS** restaurer un ancien brouillon.
- **Ne PAS** laisser le localStorage contenant des données obsolètes.

---

## 7. Règle de validation des fichiers (cible)

**Champ requis de type fichier :** un fichier est considéré comme présent uniquement s'il est une instance de `File`.

**Code attendu :**
```ts
if (file.required && !(f.files?.[file.id] instanceof File)) {
  errs.push(`Le fichier ${file.title} est requis`);
}
```

**Interdit :**
- `!f.files?.[file.id]` seul (un objet vide `{}` est truthy et passerait à tort la validation).
- Toute autre forme de vérification qui considère `{}` comme un fichier valide.

---

## 8. Règle d'upload des fichiers (cible)

Dans `uploadAllFiles`, pour chaque entrée de `form.files` :

1. Si l'entrée est une instance de `File` → procéder à l'upload via `apiAuthPostForm`.
2. Si l'entrée est une chaîne non vide (`typeof file === "string" && file`) → conserver la valeur (chemin de fichier déjà uploadé précédemment).
3. Sinon (objet vide `{}`, `null`, `undefined`, etc.) → **ne rien stocker** dans `uploaded`, passer à l'entrée suivante (`continue`).

**Code attendu :**
```ts
if (!(file instanceof File)) {
  if (typeof file === "string" && file) {
    uploaded[fieldId] = file;
  }
  continue;
}
```

**Interdit :** stocker un objet vide `{}` dans le payload d'envoi à l'API.

---

## 9. Règle des alertes / debug (cible)

**Interdit :** tout appel à `window.alert()` ou `alert()` dans le composant. Les alertes bloquantes ne doivent plus apparaître aux utilisateurs.

**Remplacement attendu :** un modal personnalisé (`debugDialog`) avec :
- Un titre indiquant le blocage (ex: "BLOCAGE 4 — UPLOAD FICHIERS")
- Le message complet du debug (toutes les données pertinentes)
- Un bouton **COPIER** qui copie le message dans le presse-papiers (`navigator.clipboard.writeText`) puis ferme le modal.
- Un bouton **FERMER** qui ferme simplement le modal.

**Inclusion des réponses backend :** chaque message de debug relatif à un appel API (`/upload`, `/souscription`) doit inclure la réponse brute **complète** du backend, sans aucune troncature : `JSON.stringify(res)` (plus de `substring(0, 30)`).

---

## 10. Règle du verrou du scroll (cible)

Quand `savedDraft` est présent et `draftResolved` est `false`, le défilement de la page doit être bloqué (`document.body.style.overflow = "hidden"`). Un nettoyage (cleanup) doit restaurer `overflow = ""` au démontage ou quand le modal se ferme.

---

## 11. Anti-régressions — ce qui est INTERDIT

Toute déviation ci-dessous constitue une régression à corriger immédiatement :

| Interdiction | Pourquoi |
|--------------|----------|
| `resumeDraft` vide le localStorage | Seul "Recommencer" doit effacer le stockage. |
| Le modal réapparaît automatiquement après un clic sur "Reprendre" ou "Recommencer" | `setSavedDraft(null)` + `setDraftResolved(true)` doivent le fermer définitivement. |
| `!f.files?.[file.id]` utilisé pour valider un fichier requis | L'objet vide `{}` passe à tort. Utiliser `instanceof File`. |
| Un objet vide `{}` stocké dans `uploaded` puis envoyé à l'API | Provoque l'erreur "erreur système réseau". |
| Appel à `alert()` n'importe où dans le composant | Remplacé par DebugDialog. |
| Sauvegarde automatique qui s'exécute alors que `draftResolved === true` | Risque d'écraser un brouillon restauré. |
| Chargement du brouillon qui ne restaure pas `setForm` | L'utilisateur ne récupère pas ses données. |

---

## 12. Schéma de flux cible

```
Utilisateur remplit le formulaire
         │
         ▼
   setForm() → effet de sauvegarde
         │
         ├─ draftResolved === true ? ── Ne rien faire
         ├─ formulaire vide ? ── Ne rien sauvegarder
         │
         ▼
   localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
         │
         ▼
   Utilisateur quitte / rafraîchit
         │
         ▼
   useEffect chargement lit localStorage
         │
         ├─ absent ou vide ? ── Ne rien afficher (nettoyer storage si vide)
         │
         ▼
   setSavedDraft(d) + setForm(d) → showResumeModal = true
         │
         ▼
   Modal "Reprise de votre progression"
         │
         ├─ Clic "Reprendre" ── resumeDraft()
         │   • setForm(d) + setStep(d.step)
         │   • setSavedDraft(null) + setDraftResolved(true)
         │   • localStorage : CONSERVÉ (rien n'effacé)
         │   → modal fermé, pas de réapparition
         │
         └─ Clic "Recommencer" ── restartDraft()
             • localStorage.removeItem(DRAFT_KEY)
             • setForm(emptyState) + setStep(1)
             • setSavedDraft(null) + setDraftResolved(true)
             → modal fermé, formulaire vierge, stockage vidé
```

---

## 13. Comment utiliser ce document

Ce fichier est la **spécification de référence**. Pour toute modification ou debug du composant `GeneriqueFormulaire.tsx` :

1. Lire ce document pour connaître le comportement attendu.
2. Lire le code source correspondant.
3. Comparer : le code réel respecte-t-il chaque règle ci-dessus ?
4. Si non → corriger le code pour le ramener à la spécification, et noter la correction dans le journal d'actions (`KORE-OS_ACTION_LOG.md`).

Ce document doit être mis à jour si le comportement cible évolue, mais uniquement après accord explicite sur le nouveau comportement.

---
